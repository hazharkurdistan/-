#!/usr/bin/env bash
set -euo pipefail

DEST_DIR="app/src/main/assets/tessdata"
mkdir -p "$DEST_DIR"

BASE_URL="https://github.com/tesseract-ocr/tessdata_fast/raw/main"

echo "Downloading fas.traineddata (Persian LSTM)..."
curl -fL "$BASE_URL/fas.traineddata" -o "$DEST_DIR/fas.traineddata"

echo "Downloading eng.traineddata (English LSTM)..."
curl -fL "$BASE_URL/eng.traineddata" -o "$DEST_DIR/eng.traineddata"

echo "Done. Both traineddata files are ready in $DEST_DIR for offline APK packaging."
