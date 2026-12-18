package com.gallerysearch.app.ocr

import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.net.Uri
import com.google.common.truth.Truth.assertThat
import kotlinx.coroutines.test.runTest
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * Tests the end-to-end OCR preprocessing + normalization + snippet pipeline using a synthetic
 * dark-mode bank transaction receipt Bitmap under Robolectric.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PersianOcrPipelineTest {

    @Test
    fun `preprocessor inverts dark-mode bank receipt bitmap to light background for Tesseract`() {
        val darkReceipt = createSyntheticBankReceiptBitmap(darkMode = true)
        val prepared = ImagePreprocessor.prepareBitmapForOcr(darkReceipt)

        // Corner background pixel of dark-mode receipt should be inverted to light (> 200)
        val cornerPixel = prepared.getPixel(4, 4)
        val red = Color.red(cornerPixel)
        val green = Color.green(cornerPixel)
        val blue = Color.blue(cornerPixel)

        assertThat(red).isGreaterThan(200)
        assertThat(green).isGreaterThan(200)
        assertThat(blue).isGreaterThan(200)

        darkReceipt.recycle()
        prepared.recycle()
    }

    @Test
    fun `sample Persian bank receipt OCR output normalizes cleanly and highlights amount and name`() = runTest {
        val sampleBitmap = createSyntheticBankReceiptBitmap(darkMode = false)
        val sampleEngine = object : PersianOcrEngine {
            override suspend fun recognizeUri(contentResolver: ContentResolver, uri: Uri): OcrResult =
                recognizeBitmap(sampleBitmap)

            override suspend fun recognizeBitmap(bitmap: Bitmap): OcrResult {
                // Simulates Tesseract fas+eng output on the synthetic receipt
                val ocrText = """
                    بانک ملت - رسید انتقال وجه
                    مبلغ: ۲,۴۵۰,۰۰۰ ریال
                    به نام: محمدرضا احمدی
                    تاریخ: ۱۴۰۳/۰۹/۱۲ - ۱۴:۳۲
                    شماره مرجع: 84920144
                """.trimIndent()
                return OcrResult(
                    rawText = ocrText,
                    normalizedText = PersianTextNormalizer.normalizeForSearch(ocrText),
                    meanConfidence = 89
                )
            }

            override fun release() = Unit
        }

        val ocr = sampleEngine.recognizeBitmap(sampleBitmap)
        assertThat(ocr.normalizedText).contains("2450000")
        assertThat(ocr.normalizedText).contains("بانک ملت")
        assertThat(ocr.normalizedText).contains("1403/09/12")
        assertThat(ocr.normalizedText).contains("84920144")

        val snippet = PersianTextNormalizer.extractHighlightedSnippet(
            rawOcrText = ocr.rawText,
            rawQuery = "2450000"
        )
        assertThat(snippet.matchRanges).isNotEmpty()
        assertThat(snippet.snippet.substring(snippet.matchRanges.first())).isEqualTo("۲,۴۵۰,۰۰۰")

        sampleBitmap.recycle()
    }

    private fun createSyntheticBankReceiptBitmap(darkMode: Boolean): Bitmap {
        val bitmap = Bitmap.createBitmap(720, 1080, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(if (darkMode) Color.rgb(18, 22, 28) else Color.WHITE)

        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = if (darkMode) Color.WHITE else Color.rgb(20, 24, 31)
            textSize = 36f
        }
        canvas.drawText("Bank Mellat Receipt", 80f, 140f, paint)
        canvas.drawText("Amount: 2,450,000 IRR", 80f, 240f, paint)
        canvas.drawText("Ref: 84920144", 80f, 340f, paint)
        return bitmap
    }
}
