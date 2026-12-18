package com.gallerysearch.app.data.mediastore

import android.content.ContentResolver
import android.content.ContentUris
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import javax.inject.Inject
import javax.inject.Singleton

data class GalleryImageItem(
    val mediaStoreId: Long,
    val contentUri: Uri,
    val displayName: String,
    val bucketName: String,
    val dateAddedEpochSec: Long,
    val dateModifiedEpochSec: Long,
    val width: Int,
    val height: Int
)

/**
 * Queries Android's scoped MediaStore for all readable gallery photos & screenshots.
 * Prioritizes Screenshots folders first so bank transaction receipts are indexed fastest.
 */
@Singleton
class MediaStoreScanner @Inject constructor(
    private val contentResolver: ContentResolver
) {
    suspend fun queryAllImages(): List<GalleryImageItem> = withContext(Dispatchers.IO) {
        val collection = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
        } else {
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI
        }

        val projection = arrayOf(
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.BUCKET_DISPLAY_NAME,
            MediaStore.Images.Media.DATE_ADDED,
            MediaStore.Images.Media.DATE_MODIFIED,
            MediaStore.Images.Media.WIDTH,
            MediaStore.Images.Media.HEIGHT,
            MediaStore.Images.Media.MIME_TYPE
        )

        val selection = "${MediaStore.Images.Media.MIME_TYPE} LIKE ?"
        val selectionArgs = arrayOf("image/%")
        val sortOrder = "${MediaStore.Images.Media.DATE_ADDED} DESC"

        val results = mutableListOf<GalleryImageItem>()

        contentResolver.query(
            collection,
            projection,
            selection,
            selectionArgs,
            sortOrder
        )?.use { cursor ->
            val idCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
            val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
            val bucketCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.BUCKET_DISPLAY_NAME)
            val addedCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_ADDED)
            val modifiedCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_MODIFIED)
            val widthCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.WIDTH)
            val heightCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.HEIGHT)

            while (cursor.moveToNext()) {
                val id = cursor.getLong(idCol)
                val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
                val displayName = cursor.getString(nameCol) ?: "image_$id"
                val bucketName = cursor.getString(bucketCol) ?: "Gallery"
                val dateAdded = cursor.getLong(addedCol)
                val dateModified = cursor.getLong(modifiedCol)
                val width = cursor.getInt(widthCol)
                val height = cursor.getInt(heightCol)

                results.add(
                    GalleryImageItem(
                        mediaStoreId = id,
                        contentUri = uri,
                        displayName = displayName,
                        bucketName = bucketName,
                        dateAddedEpochSec = dateAdded,
                        dateModifiedEpochSec = dateModified,
                        width = width,
                        height = height
                    )
                )
            }
        }

        // Prioritize Screenshots & messaging download folders before camera DCIM photos
        results.sortedWith(
            compareByDescending<GalleryImageItem> { isLikelyReceiptBucket(it.bucketName, it.displayName) }
                .thenByDescending { it.dateAddedEpochSec }
        )
    }

    private fun isLikelyReceiptBucket(bucket: String, name: String): Boolean {
        val b = bucket.lowercase()
        val n = name.lowercase()
        return b.contains("screenshot") ||
            b.contains("telegram") ||
            b.contains("whatsapp") ||
            b.contains("download") ||
            n.contains("screenshot")
    }
}
