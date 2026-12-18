# Bundled Offline OCR Models (`tessdata`)

Place the following two Tesseract LSTM traineddata files in this directory before building the APK:

- `fas.traineddata` (Persian / Farsi Arabic-script + Persian numerals)
- `eng.traineddata` (English + Western numerals)

Run the helper script from the `android-app/` root:

```bash
bash scripts/fetch_tessdata.sh
```

At first launch, `TessDataAssetInstaller` copies both files from `assets/tessdata/` into `context.filesDir/tesseract/tessdata/` so `TessBaseAPI` can memory-map them offline without internet access.
