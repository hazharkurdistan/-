package com.gallerysearch.app.ocr

import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Matrix
import android.graphics.Paint
import android.net.Uri
import androidx.exifinterface.media.ExifInterface
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Prepares gallery photos & bank transaction screenshots for optimal Tesseract LSTM OCR:
 * 1. Subsamples huge camera photos to <= 1800px long edge to keep memory bounded.
 * 2. Applies EXIF orientation rotation.
 * 3. Converts to grayscale with mild contrast enhancement.
 * 4. Detects dark-mode banking screenshots (low mean luminance) and inverts them so
 *    Tesseract receives dark text on a light background, dramatically improving Persian accuracy.
 */
object ImagePreprocessor {

    private const val MAX_LONG_EDGE_PX = 1800
    private const val DARK_MODE_LUMINANCE_THRESHOLD = 108f

    fun decodeAndPrepareForOcr(
        contentResolver: ContentResolver,
        uri: Uri
    ): Bitmap? {
        val boundsOptions = BitmapFactory.Options().apply {
            inJustDecodeBounds = true
        }
        contentResolver.openInputStream(uri)?.use { stream ->
            BitmapFactory.decodeStream(stream, null, boundsOptions)
        } ?: return null

        if (boundsOptions.outWidth <= 0 || boundsOptions.outHeight <= 0) return null

        val sampleSize = calculateInSampleSize(
            width = boundsOptions.outWidth,
            height = boundsOptions.outHeight,
            maxDimension = MAX_LONG_EDGE_PX
        )

        val decodeOptions = BitmapFactory.Options().apply {
            inSampleSize = sampleSize
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }

        val rawBitmap = contentResolver.openInputStream(uri)?.use { stream ->
            BitmapFactory.decodeStream(stream, null, decodeOptions)
        } ?: return null

        val orientation = readExifOrientation(contentResolver, uri)
        val oriented = rotateBitmapIfNeeded(rawBitmap, orientation)
        if (oriented !== rawBitmap) rawBitmap.recycle()

        val scaled = scaleDownIfNeeded(oriented, MAX_LONG_EDGE_PX)
        if (scaled !== oriented) oriented.recycle()

        val enhanced = toHighContrastGrayscale(scaled)
        scaled.recycle()

        return enhanced
    }

    fun prepareBitmapForOcr(source: Bitmap): Bitmap {
        val scaled = scaleDownIfNeeded(source, MAX_LONG_EDGE_PX)
        val enhanced = toHighContrastGrayscale(scaled)
        if (scaled !== source) scaled.recycle()
        return enhanced
    }

    private fun readExifOrientation(contentResolver: ContentResolver, uri: Uri): Int {
        return try {
            contentResolver.openInputStream(uri)?.use { stream ->
                ExifInterface(stream).getAttributeInt(
                    ExifInterface.TAG_ORIENTATION,
                    ExifInterface.ORIENTATION_NORMAL
                )
            } ?: ExifInterface.ORIENTATION_NORMAL
        } catch (_: Exception) {
            ExifInterface.ORIENTATION_NORMAL
        }
    }

    private fun rotateBitmapIfNeeded(bitmap: Bitmap, orientation: Int): Bitmap {
        val matrix = Matrix()
        when (orientation) {
            ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
            ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
            ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
            ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.preScale(-1f, 1f)
            ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.preScale(1f, -1f)
            else -> return bitmap
        }
        return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
    }

    private fun scaleDownIfNeeded(bitmap: Bitmap, maxEdge: Int): Bitmap {
        val longEdge = max(bitmap.width, bitmap.height)
        if (longEdge <= maxEdge) return bitmap
        val ratio = maxEdge.toFloat() / longEdge.toFloat()
        val newW = (bitmap.width * ratio).roundToInt().coerceAtLeast(1)
        val newH = (bitmap.height * ratio).roundToInt().coerceAtLeast(1)
        return Bitmap.createScaledBitmap(bitmap, newW, newH, true)
    }

    private fun toHighContrastGrayscale(source: Bitmap): Bitmap {
        val isDarkBackground = estimateMeanLuminance(source) < DARK_MODE_LUMINANCE_THRESHOLD
        val result = Bitmap.createBitmap(source.width, source.height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(result)

        val grayMatrix = ColorMatrix().apply { setSaturation(0f) }

        val contrast = 1.25f
        val translate = (-0.5f * contrast + 0.5f) * 255f
        val contrastMatrix = ColorMatrix(
            floatArrayOf(
                contrast, 0f, 0f, 0f, translate,
                0f, contrast, 0f, 0f, translate,
                0f, 0f, contrast, 0f, translate,
                0f, 0f, 0f, 1f, 0f
            )
        )
        grayMatrix.postConcat(contrastMatrix)

        if (isDarkBackground) {
            val invertMatrix = ColorMatrix(
                floatArrayOf(
                    -1f, 0f, 0f, 0f, 255f,
                    0f, -1f, 0f, 0f, 255f,
                    0f, 0f, -1f, 0f, 255f,
                    0f, 0f, 0f, 1f, 0f
                )
            )
            grayMatrix.postConcat(invertMatrix)
        }

        val paint = Paint().apply {
            colorFilter = ColorMatrixColorFilter(grayMatrix)
            isFilterBitmap = true
        }
        canvas.drawBitmap(source, 0f, 0f, paint)
        return result
    }

    private fun estimateMeanLuminance(bitmap: Bitmap): Float {
        val stepX = max(1, bitmap.width / 24)
        val stepY = max(1, bitmap.height / 24)
        var sum = 0L
        var count = 0

        var y = 0
        while (y < bitmap.height) {
            var x = 0
            while (x < bitmap.width) {
                val pixel = bitmap.getPixel(x, y)
                val r = (pixel shr 16) and 0xFF
                val g = (pixel shr 8) and 0xFF
                val b = pixel and 0xFF
                sum += (0.299f * r + 0.587f * g + 0.114f * b).toLong()
                count++
                x += stepX
            }
            y += stepY
        }
        return if (count == 0) 255f else sum.toFloat() / count.toFloat()
    }

    private fun calculateInSampleSize(width: Int, height: Int, maxDimension: Int): Int {
        var inSampleSize = 1
        val longEdge = max(width, height)
        while ((longEdge / inSampleSize) > maxDimension * 1.5f) {
            inSampleSize *= 2
        }
        return inSampleSize
    }
}
