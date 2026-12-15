# Meeting Transcriber

Upload audio or video, the system splits it if needed, transcribes each part, merges the result.

```
Browser (Next.js :3200)  ->  API (NestJS :4000)  ->  ffmpeg  ->  Speech server (Docker :8000)
```

**Run everything with Docker (web, backend, worker): see [DOCKER.md](DOCKER.md).**

## Flow

1. Upload (progress bar). Up to `MAX_UPLOAD_MB` (default 8192).
2. `ffprobe` checks the file. `ffmpeg` pulls out audio only (16 kHz mono WAV). A big video becomes a small WAV, so the speech server's 1 GB limit does not matter.
3. If the audio is longer than the part length (default 30 min, max 57 min), it is cut into equal parts. Each cut moves to the nearest pause (within 60 s).
4. Parts go to the speech server one by one. A failed part retries up to 3 times. If a decoder part loops (`capped`), it is redone with Flash.
5. Results are merged with time offsets. Download as txt, srt, json.

If a part still fails, the job stops and keeps the work files. "ถอดท่อนที่เหลือต่อ" resumes from the failed part.

## Speaker separation (who spoke)

Uses [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (pyannote segmentation 3.0 + NeMo TitaNet-small), running inside the backend (CPU, no Docker, no account).

1. The whole audio goes through diarization once, before it is cut into parts, so "ผู้พูด 1" is the same person in every part.
2. Parts are transcribed with word times (`timestamps=token`). Each word gets the speaker who talks at that moment, so one 30-second window can split into several lines.
3. A window that cannot be split safely (byte tokens, or token text not equal to window text) is kept whole and gets the speaker who talks longest in it.
4. In the result page: rename a speaker, merge two speakers, add a speaker, or click a line's tag to change that line. Downloads use the new names.

Models live in `backend/models/` (not in git). Download once:

```powershell
cd backend/models
curl.exe -sSL -O https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2
tar xf sherpa-onnx-pyannote-segmentation-3-0.tar.bz2
curl.exe -sSL -O https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/nemo_en_titanet_small.onnx
```

Settings: `DIAR_THREADS` (default 4), `DIAR_THRESHOLD` (default 0.8; bigger = fewer speakers; ignored when the user picks a number), `DIAR_MIN_SHARE` (default 0.03; speakers who talk less than 3% of all speech are dropped when the number is not given), `DIAR_EMB_MODEL` (swap the embedding model, for example a 3D-Speaker one).

If the models are missing, the checkbox is disabled and the job runs without speakers. If diarization fails mid-job, the job continues without speakers and says so in the notes.

Not measured on Thai meetings yet. TitaNet was trained mostly on English. Test on a real meeting before relying on it.

## Meeting summary (Kiro)

A "สรุปการประชุมด้วย Kiro" button on the result page. Click only, never automatic.

- Calls `kiro-cli chat --no-interactive --trust-tools=` (no tools allowed) from an empty temp folder. Needs `kiro-cli` on PATH and a signed-in Kiro account.
- The **transcript text** (with the speaker names as edited) is sent to Kiro in the cloud. The audio is not. It uses Kiro credits (about 0.4 credit for 38,000 characters in a test). The page asks for a confirmation before each run.
- Short transcripts: one call. Long ones: cut into ~16,000-character chunks, one note-taking call per chunk, then one call that writes the final summary.
- Output (Markdown): overview, topics with time, decisions, action items table, open questions, key numbers and dates. Missing facts are written as "ไม่ระบุ".
- The transcript is wrapped in tags and the prompt tells the model to treat it as data, but a meeting that says "ignore the rules" is still a risk. Read the summary before sharing it.
- Settings: `KIRO_CLI_PATH`, `KIRO_MODEL` (empty = Kiro default), `KIRO_TIMEOUT_S` (240), `KIRO_CHUNK_CHARS` (16000; a Windows command line holds about 32,000).
- API: `GET/POST /api/jobs/:id/summary`, `GET /api/jobs/:id/summary/download`.
## Live recording (บันทึกสด)

**Draft engine (default): Typhoon ASR Real-time** by SCB 10X (CC BY 4.0), ONNX int8 build from
[juti-ai/typhoon-asr-realtime-onnx](https://huggingface.co/juti-ai/typhoon-asr-realtime-onnx), run with sherpa-onnx
inside the backend (`live-typhoon-worker.js`, one shared process, about 300 MB RAM). Silero VAD cuts the audio at
pauses; each piece is decoded once (commit) and the piece in progress is decoded about once a second (draft).
No Docker stream model, no 12-minute limit. Word boost is not used for the draft (the final transcript still uses it).

Model files go in `backend/models/typhoon-asr-realtime/` (encoder/decoder/joiner `.int8.onnx`, `tokens.txt`,
`silero_vad.onnx`). Settings: `LIVE_ENGINE` (`typhoon` default, `visai` = old ctc-stream path), `TYPHOON_DIR`,
`LIVE_THREADS` (2). If the files are missing, the backend falls back to VISAI ctc-stream.

The section below describes the VISAI ctc-stream path.

Page `/live`. Speak into the mic, see draft text while you talk, then the full pipeline runs on the recording.

```
Browser mic -> AudioWorklet (16 kHz, 16-bit) -> ws://127.0.0.1:4000/api/live -> speech server /stream (ctc-stream)
                                                  |                                   |
                                                  +-> WAV file in data/uploads        +-> draft text -> browser
On stop: WAV -> normal job (speakers, chosen mode, merge) -> /?job=<id>
```

- The speech server needs the streaming model. Start Docker with `-e STREAM_MODEL_REPO=VISAI-AI/visai-openspeech-streaming-flash-preview -e MODES=ctc,decoder,ctc-stream`.
- The browser never gets the speech-server key; the backend holds it. Only pages from `FRONTEND_ORIGIN` may open the WebSocket (others get 403).
- A CTC stream stops after 720 s of audio, so the backend starts a new one every `LIVE_ROTATE_S` (690) seconds. A word at the joint may be lost in the draft only; the final transcript comes from the WAV.
- Draft text has no speakers and uses Flash. Max length `LIVE_MAX_S` (4 h, about 460 MB of WAV).
- If the page closes without "stop", recordings over 5 s are still saved and transcribed (job id = live session id).
- The mic works only on a secure page: `http://localhost`, `http://127.0.0.1` or HTTPS.
- Test without a mic: `node backend/test-live.mjs <16k-mono.wav> [speed] [lang]`.
## Run

Needs Node 20+, ffmpeg and ffprobe on PATH, and the speech server running.

```powershell
# 1. backend
cd backend
npm install
npm run build
$env:SPEECH_API_KEY = "<key of your speech server>"
$env:SPEECH_URL = "http://127.0.0.1:8000"
npm start                      # http://127.0.0.1:4000/api

# 2. frontend (new terminal)
cd frontend
npm install
npm run dev                    # http://localhost:3200
```

All settings are in `backend/.env.example` (set them as environment variables).
If you raise the speech server's `--max-audio-s` or `--max-body-mb`, set `SPEECH_MAX_AUDIO_S` and `SPEECH_MAX_BODY_MB` to match. The decode time limit (default 5 min per request) is separate; a longer part may need a higher limit there too.

## API

| Method | Path | Use |
|---|---|---|
| GET | `/api/config` | limits, accepted files, which modes the speech server serves |
| POST | `/api/jobs` | multipart: `file`, `lang`, `mode` (flash/normal/performance), `pnc`, `itn`, `partMinutes` |
| GET | `/api/jobs/:id` | status, percent, parts |
| GET | `/api/jobs/:id/result` | merged segments and text |
| GET | `/api/jobs/:id/download?format=txt\|srt\|json` | file download |
| PATCH | `/api/jobs/:id/speakers/:speakerId` | rename a speaker `{name}` |
| POST | `/api/jobs/:id/speakers` | add a speaker `{name}` |
| POST | `/api/jobs/:id/speakers/merge` | merge `{from, to}` |
| PATCH | `/api/jobs/:id/segments/:index` | set the speaker of one line `{speaker}` (null = none) |
| PATCH | `/api/jobs/:id/segments/:index` | edit one line: `{text}`, `{speaker}` or `{revert: true}` (machine text is kept in `original`) |
| POST | `/api/jobs/:id/segments/:index/split` | split a line `{at, speakerAfter?}` (time shared by text length) |
| POST | `/api/jobs/:id/segments/:index/merge-up` | join a line onto the one above |
| DELETE | `/api/jobs/:id/segments/:index` | delete a line |
| POST | `/api/jobs/:id/segments/move` | give many lines to one speaker `{indices, speaker}` |
| POST | `/api/jobs/:id/replace` | find and replace in all lines `{find, replace, matchCase}` |
| DELETE | `/api/jobs/:id/summary` | cancel a running summary (kills kiro-cli) |
| POST | `/api/jobs/:id/retry` | resume failed parts |
| DELETE | `/api/jobs/:id` | remove job and files |

Smoke test: `node backend/test-pipeline.mjs <audio-file> 1 flash`

## Limits of this version

- Jobs run one at a time (CPU is the limit). No login.
- Job state is in memory while running. After a restart, finished jobs reload, running ones are lost.
- Overlapping speech is assigned to one speaker.
- Bind is `127.0.0.1` only. For other machines, put HTTPS and a login in front first.


