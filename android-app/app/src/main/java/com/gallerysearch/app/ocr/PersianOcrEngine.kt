package com.gallerysearch.app.ocr

import android.content.ContentResolver
import android.graphics.Bitmap
import android.net.Uri
import com.googlecode.tesseract.android.TessBaseAPI
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import javax.inject.Inject
import javax.inject.Singleton

data class OcrResult(
    val rawText: String,
    val normalizedText: String,
    val meanConfidence: Int
)

interface PersianOcrEngine {
    suspend fun recognizeUri(contentResolver: ContentResolver, uri: Uri): OcrResult
    suspend fun recognizeBitmap(bitmap: Bitmap): OcrResult
    fun release()
}

/**
 * On-device offline OCR engine backed by Tesseract4Android (OpenMP LSTM)
 * loaded with both Persian (`fas`) and English (`eng`) traineddata models.
 */
@Singleton
class TesseractPersianOcrEngine @Inject constructor(
    private val assetInstaller: TessDataAssetInstaller
) : PersianOcrEngine {

    private val mutex = Mutex()
    private var tessApi: TessBaseAPI? = null

    private fun getOrInitApi(): TessBaseAPI {
        tessApi?.let { return it }

        val dataPath = assetInstaller.ensureTessDataReady()
        val api = TessBaseAPI().apply {
            val initialized = init(dataPath, "fas+eng", TessBaseAPI.OEM_LSTM_ONLY)
            if (!initialized) {
                recycle()
                throw IllegalStateException("Failed to initialize Tesseract with fas+eng at $dataPath")
            }
            pageSegMode = TessBaseAPI.PageSegMode.PSM_AUTO
            setVariable("preserve_interword_spaces", "1")
            setVariable("user_defined_dpi", "300")
        }
        tessApi = api
        return api
    }

    override suspend fun recognizeUri(contentResolver: ContentResolver, uri: Uri): OcrResult =
        withContext(Dispatchers.IO) {
            val prepared = ImagePreprocessor.decodeAndPrepareForOcr(contentResolver, uri)
                ?: return@withContext OcrResult("", "", 0)
            try {
                recognizePreparedBitmap(prepared)
            } finally {
                prepared.recycle()
            }
        }

    override suspend fun recognizeBitmap(bitmap: Bitmap): OcrResult =
        withContext(Dispatchers.Default) {
            val prepared = ImagePreprocessor.prepareBitmapForOcr(bitmap)
            try {
                recognizePreparedBitmap(prepared)
            } finally {
                prepared.recycle()
            }
        }

    private suspend fun recognizePreparedBitmap(preparedBitmap: Bitmap): OcrResult =
        mutex.withLock {
            val api = getOrInitApi()
            api.setImage(preparedBitmap)
            val raw = api.utF8Text?.trim().orEmpty()
            val confidence = api.meanConfidence()
            api.clear()
            OcrResult(
                rawText = raw,
                normalizedText = PersianTextNormalizer.normalizeForSearch(raw),
                meanConfidence = confidence
            )
        }

    override fun release() {
        tessApi?.recycle()
        tessApi = null
    }
}
