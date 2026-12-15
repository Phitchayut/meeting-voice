#!/bin/sh
# sherpa-onnx-node loads its shared libraries from the platform package; Linux needs this path set.
case "$(uname -m)" in
  aarch64|arm64) SHERPA_DIR=/app/node_modules/sherpa-onnx-linux-arm64 ;;
  *)             SHERPA_DIR=/app/node_modules/sherpa-onnx-linux-x64 ;;
esac
export LD_LIBRARY_PATH="$SHERPA_DIR${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
exec "$@"
