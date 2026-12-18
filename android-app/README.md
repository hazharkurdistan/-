# ReceiptLens — Offline Persian & English Gallery OCR Search (Android)

## Build & Run Steps

1. Download the offline Persian (`fas`) and English (`eng`) Tesseract LSTM models into `app/src/main/assets/tessdata/`:
   ```bash
   cd android-app
   bash scripts/fetch_tessdata.sh
   ```
2. Run unit & Robolectric tests (Persian normalization, dark-mode receipt preprocessing, Room FTS4 search):
   ```bash
   ./gradlew testDebugUnitTest
   ```
3. Open `android-app/` in Android Studio Ladybug+ (JDK 17) and run on an Android 8.0+ (API 26–35) device or emulator.
