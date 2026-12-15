# Backend (NestJS, port 4000) with ffmpeg, speaker separation (sherpa-onnx), Typhoon live draft and kiro-cli.
# Build from the repo root with docker compose, or:  docker build -t meeting-voice-backend ./backend
#
#   --build-arg WITH_KIRO=0   leave kiro-cli out (summaries then do not work)

# ---- 1. compile TypeScript ----
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json nest-cli.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

# ---- 2. download the models once (about 200 MB; the final image then needs no internet) ----
FROM debian:bookworm-slim AS models
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl bzip2 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /models
# speaker separation: pyannote segmentation 3.0 + NeMo TitaNet-small
RUN curl -fsSL -O https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2 \
    && tar xjf sherpa-onnx-pyannote-segmentation-3-0.tar.bz2 && rm sherpa-onnx-pyannote-segmentation-3-0.tar.bz2 \
    && curl -fsSL -O https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/nemo_en_titanet_small.onnx
# live draft: Typhoon ASR Real-time (SCB 10X, CC BY 4.0) + Silero VAD
RUN mkdir typhoon-asr-realtime && cd typhoon-asr-realtime \
    && for f in encoder.int8.onnx decoder.int8.onnx joiner.int8.onnx tokens.txt; do \
         curl -fsSL -O "https://huggingface.co/juti-ai/typhoon-asr-realtime-onnx/resolve/main/$f"; done \
    && curl -fsSL -O https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx

# ---- 3. run ----
FROM node:24-bookworm-slim
ARG WITH_KIRO=1
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates curl unzip \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json diarize-worker.js live-typhoon-worker.js ./
COPY --from=models /models ./models
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

# /data holds jobs, transcripts and settings: mount a volume here
RUN mkdir -p /data && chown -R node:node /data /app/models && chmod +x /usr/local/bin/docker-entrypoint.sh
USER node

# kiro-cli writes the meeting summary. Sign in with KIRO_API_KEY (see .env.example).
ENV PATH="/home/node/.local/bin:${PATH}"
RUN if [ "$WITH_KIRO" = "1" ]; then curl -fsSL https://cli.kiro.dev/install | bash; fi

ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000 DATA_DIR=/data
VOLUME ["/data"]
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "dist/main.js"]
