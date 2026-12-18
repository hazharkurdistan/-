package com.gallerysearch.app.data.repository

import android.content.ContentResolver
import com.gallerysearch.app.data.local.dao.GallerySearchDao
import com.gallerysearch.app.data.local.entity.IndexedImageEntity
import com.gallerysearch.app.data.local.entity.OcrStatus
import com.gallerysearch.app.data.mediastore.GalleryImageItem
import com.gallerysearch.app.data.mediastore.MediaStoreScanner
import com.gallerysearch.app.ocr.PersianOcrEngine
import com.gallerysearch.app.ocr.PersianTextNormalizer
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton

data class IndexStats(
    val totalScanned: Int,
    val totalWithText: Int
)

@Singleton
class GallerySearchRepository @Inject constructor(
    private val dao: GallerySearchDao,
    private val mediaStoreScanner: MediaStoreScanner,
    private val ocrEngine: PersianOcrEngine,
    private val contentResolver: ContentResolver
) {
    fun observeStats(): Flow<IndexStats> = combine(
        dao.observeTotalScannedCount(),
        dao.observeTotalWithTextCount()
    ) { scanned, withText ->
        IndexStats(totalScanned = scanned, totalWithText = withText)
    }

    fun searchImages(rawQuery: String): Flow<List<IndexedImageEntity>> {
        val trimmed = rawQuery.trim()
        if (trimmed.isEmpty()) {
            return dao.observeRecentIndexedWithText()
        }

        val ftsQuery = PersianTextNormalizer.buildFtsQuery(trimmed)
        val terms = PersianTextNormalizer.extractSearchTerms(trimmed)

        if (ftsQuery.isEmpty() || terms.isEmpty()) {
            return dao.observeRecentIndexedWithText()
        }

        // Single-term numeric/short queries also merge mid-token LIKE fallback
        // (e.g. searching "6037" or "8492" inside a full card number or reference code).
        val ftsFlow = dao.searchFts(ftsQuery)
        return if (terms.size == 1 && terms.first().length >= 3) {
            combine(ftsFlow, dao.searchSubstring(terms.first())) { ftsResults, likeResults ->
                (ftsResults + likeResults).distinctBy { it.mediaStoreId }
            }
        } else {
            ftsFlow
        }
    }

    /**
     * Performs an incremental sync between Android MediaStore and the local Room FTS4 database:
     * - Removes deleted gallery entries from Room.
     * - Runs offline Persian+English OCR only on new or modified images.
     */
    suspend fun syncAndScanGallery(
        onProgress: suspend (processed: Int, total: Int) -> Unit = { _, _ -> }
    ): Int {
        val mediaItems = mediaStoreScanner.queryAllImages()
        val knownStamps = dao.getAllKnownStamps().associateBy { it.mediaStoreId }

        val currentMediaIds = mediaItems.mapTo(HashSet(mediaItems.size)) { it.mediaStoreId }
        val deletedIds = knownStamps.keys.filter { it !in currentMediaIds }
        if (deletedIds.isNotEmpty()) {
            deletedIds.chunked(500).forEach { batch ->
                dao.deleteByMediaStoreIds(batch)
            }
        }

        val pendingItems = mediaItems.filter { item ->
            val existing = knownStamps[item.mediaStoreId]
            existing == null || existing.dateModifiedEpochSec < item.dateModifiedEpochSec
        }

        if (pendingItems.isEmpty()) {
            onProgress(0, 0)
            return 0
        }

        var newlyIndexedCount = 0
        val total = pendingItems.size

        pendingItems.forEachIndexed { index, item ->
            val entity = scanSingleItem(item)
            dao.upsertImage(entity)
            newlyIndexedCount++
            onProgress(index + 1, total)
        }

        return newlyIndexedCount
    }

    private suspend fun scanSingleItem(item: GalleryImageItem): IndexedImageEntity {
        val nowEpoch = Instant.now().epochSecond
        return try {
            val ocr = ocrEngine.recognizeUri(contentResolver, item.contentUri)
            val status = if (ocr.normalizedText.isBlank()) OcrStatus.NO_TEXT else OcrStatus.INDEXED
            val searchableFolderAndName = PersianTextNormalizer.normalizeForSearch(
                "${item.displayName} ${item.bucketName}"
            )
            val combinedNormalized = listOf(ocr.normalizedText, searchableFolderAndName)
                .filter { it.isNotBlank() }
                .joinToString(" ")

            IndexedImageEntity(
                mediaStoreId = item.mediaStoreId,
                contentUri = item.contentUri.toString(),
                displayName = item.displayName,
                bucketName = item.bucketName,
                dateAddedEpochSec = item.dateAddedEpochSec,
                dateModifiedEpochSec = item.dateModifiedEpochSec,
                width = item.width,
                height = item.height,
                rawOcrText = ocr.rawText,
                normalizedText = combinedNormalized,
                ocrStatus = status,
                indexedAtEpochSec = nowEpoch
            )
        } catch (_: Exception) {
            IndexedImageEntity(
                mediaStoreId = item.mediaStoreId,
                contentUri = item.contentUri.toString(),
                displayName = item.displayName,
                bucketName = item.bucketName,
                dateAddedEpochSec = item.dateAddedEpochSec,
                dateModifiedEpochSec = item.dateModifiedEpochSec,
                width = item.width,
                height = item.height,
                rawOcrText = "",
                normalizedText = "",
                ocrStatus = OcrStatus.FAILED,
                indexedAtEpochSec = nowEpoch
            )
        }
    }
}
