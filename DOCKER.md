# Run with Docker

Three containers, one command.

| Container | Port | What it is | Folder |
|---|---|---|---|
| `web` | 3200 | the pages (Next.js) | `web/` |
| `backend` | 4000 | upload, ffmpeg, speaker separation, live draft (Typhoon), summary (kiro-cli) | `backend/` |
| `worker` | 8000 | speech-to-text server (VISAI OpenSpeech, python) | `worker/` |

```
Browser --3200--> web
Browser --4000--> backend --http://worker:8000--> worker
```

The browser talks to `backend` directly (upload, live recording over WebSocket). `worker` is only for `backend`.

## Start

```bash
git clone https://github.com/Phitchayut/meeting-voice.git
cd meeting-voice
cp .env.example .env        # then edit .env: set SPEECH_API_KEY (a long random value)
docker compose up -d --build
```

- First build downloads about 200 MB of models into the backend image (speaker separation, Typhoon). Needs internet once.
- First start of `worker` downloads the VISAI model (about 6 GB) into the `speech-models` volume. It takes a few minutes. Then it is kept.
- Open http://127.0.0.1:3200

```bash
docker compose ps          # all three should say (healthy)
docker compose logs -f worker
docker compose stop        # stop, keep the data
docker compose down        # remove containers, keep the data (volumes)
```

## Settings (`.env`)

| Name | Meaning |
|---|---|
| `SPEECH_API_KEY` | key between `backend` and `worker`. Required. |
| `BIND` | where ports 3200 and 4000 are published. `127.0.0.1` = this computer only. |
| `PUBLIC_API_URL` | the backend address as the **browser** sees it. Fixed when the web image is built: after a change run `docker compose build web`. |
| `FRONTEND_ORIGIN` | the web address as the browser sees it. The backend refuses other origins. |
| `LIVE_ENGINE` | `visai` (needs `STREAM_MODEL_REPO`, about 7 GB more RAM) or `typhoon` (about 300 MB; also set `STREAM_MODEL_REPO=` empty). |
| `KIRO_API_KEY` | lets `kiro-cli` write summaries without a login. The transcript text is sent to Kiro. |
| `SONIOX_API_KEY` | optional cloud live draft. The audio is sent to Soniox. Leave empty to keep everything on your servers. |

## MeetingFlow GPU worker

With the SSH tunnel listening on `127.0.0.1:9444`, set these values in the Compose `.env` on Docker Desktop:

```dotenv
MEETINGFLOW_WORKER_URL=https://host.docker.internal:9444
MEETINGFLOW_WORKER_TLS_NAME=localhost
MEETINGFLOW_WORKER_CA=/run/meetingflow-worker/worker.crt
MEETINGFLOW_WORKER_TOKEN_FILE=/run/meetingflow-worker/token.txt
MEETINGFLOW_WORKER_MODEL=openthai-tdt
```

`MEETINGFLOW_WORKER_TLS_NAME` must match a name in the worker certificate. Add a read-only mount to your local `docker-compose.override.yml` for the directory holding the worker's CA certificate and token:

```yaml
services:
  backend:
    volumes:
      - "/path/to/worker-credentials:/run/meetingflow-worker:ro"
```

Run `docker compose up -d --build backend`, then select **MeetingFlow Worker** for file transcription under **หลังบ้าน → ตั้งค่าระบบ**. Audio goes through the tunnel to the selected worker. The worker supplies segment timestamps and the backend can use them to label each segment with a local speaker.

For a backend running directly on the host, use `https://127.0.0.1:9444` and point the CA and token file settings at host paths. You can also set `MEETINGFLOW_WORKER_TOKEN` in the backend environment instead of using a file.

To add destinations in the app, open **หลังบ้าน → ตั้งค่าระบบ → ปลายทาง MeetingFlow Worker**. Enter the worker's HTTPS origin and bearer token. For a private certificate, add the CA in PEM format and specify the certificate's hostname when it differs from the URL hostname. Admin-managed credentials are saved in `/data/workers.json` inside the backend volume. Protect that file and its backups as credentials.

For each upload, choose **ปลายทางถอดเสียง** and **โมเดลถอดเสียง**. The model list comes from the selected worker's authenticated `/health` response. After submission, the meeting page shows the saved worker and model.

## On a company server

1. Put nginx (or another reverse proxy) with HTTPS in front. The browser needs HTTPS to use the microphone, except on `localhost`.
   - `/` goes to `127.0.0.1:3200`
   - `/api` goes to `127.0.0.1:4000` (allow WebSocket upgrade on `/api/live`, and a large `client_max_body_size`)
2. In `.env` set `PUBLIC_API_URL=https://meeting.example.com/api` and `FRONTEND_ORIGIN=https://meeting.example.com`, then `docker compose up -d --build`.
3. Leave `BIND=127.0.0.1` so only nginx can reach the ports. `worker` is always `127.0.0.1` only.
4. The app has no sign-in yet. Anyone who can open the page can read every meeting. Restrict by network or add sign-in before real use.
5. Back up the `meeting-voice_backend-data` volume (jobs, transcripts, summaries, settings).

## What leaves the server

| Part | What is sent out |
|---|---|
| `worker`, speaker separation, Typhoon, ffmpeg | nothing |
| Summary and summary chat (`kiro-cli`) | the transcript **text** goes to Kiro |
| Soniox (only if you set the key and pick it) | live **audio** goes to Soniox |
| First build and first start | downloads models from GitHub and Hugging Face |

To keep everything inside, use `WITH_KIRO=0` (summaries off) or replace the summary engine with a local model.

## Memory

| Setup | RAM |
|---|---|
| `worker` without the stream model | about 5 GB |
| `worker` with `STREAM_MODEL_REPO` | about 12 GB |
| `backend` while transcribing | about 1 GB (more for long files) |
| `web` | about 100 MB |

Docker Desktop on Windows: WSL keeps memory it used. Limit it in `%UserProfile%\.wslconfig` (`[wsl2]` `memory=12GB`).
