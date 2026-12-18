package com.gallerysearch.app.ocr

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.File
import java.io.FileOutputStream
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Extracts bundled `fas.traineddata` and `eng.traineddata` from APK assets
 * into app-private storage (`filesDir/tesseract/tessdata`) for 100% offline Tesseract OCR.
 */
@Singleton
class TessDataAssetInstaller @Inject constructor(
    @ApplicationContext private val context: Context
) {
    private val baseDir = File(context.filesDir, "tesseract")
    private val tessDataDir = File(baseDir, "tessdata")

    @Synchronized
    fun ensureTessDataReady(): String {
        if (!tessDataDir.exists()) {
            tessDataDir.mkdirs()
        }

        val requiredModels = listOf("fas.traineddata", "eng.traineddata")
        val assetFiles = context.assets.list("tessdata")?.toSet().orEmpty()

        for (model in requiredModels) {
            val target = File(tessDataDir, model)
            if (target.exists() && target.length() > 0L) continue

            if (model !in assetFiles) {
                throw IllegalStateException(
                    "Missing offline OCR model assets/tessdata/$model. " +
                        "Run scripts/fetch_tessdata.sh before building the APK."
                )
            }

            context.assets.open("tessdata/$model").use { input ->
                FileOutputStream(target).use { output ->
                    input.copyTo(output, bufferSize = 32 * 1024)
                }
            }
        }

        return baseDir.absolutePath
    }
}
