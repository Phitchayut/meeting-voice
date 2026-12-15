# Where this folder comes from

A copy of the VISAI OpenSpeech inference server (speech-to-text, Python, port 8000), Apache 2.0 (see `LICENSE`).

- Upstream: https://github.com/visai-ai/visai-openspeech-inference-server
- Commit copied: `0e972c6` ("Forced alignment: POST /v1/align ...")
- Changed here: nothing in the code. `docker-compose.yml` of the upstream was removed; use the one in the repo root.
- The model files are NOT here. They are downloaded on first start from Hugging Face (CC BY-SA 4.0) into the `speech-models` volume.
