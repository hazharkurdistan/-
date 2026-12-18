package com.gallerysearch.app.data.local.dao

import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.gallerysearch.app.data.local.entity.IndexedImageEntity
import kotlinx.coroutines.flow.Flow

data class KnownImageStamp(
    @ColumnInfo(name = "media_store_id") val mediaStoreId: Long,
    @ColumnInfo(name = "date_modified_epoch_sec") val dateModifiedEpochSec: Long
)

@Dao
interface GallerySearchDao {

    /**
     * Primary fast FTS4 search across normalized OCR text, file name, and folder name.
     */
    @Query(
        """
        SELECT indexed_images.*
        FROM indexed_images
        INNER JOIN image_ocr_fts ON indexed_images.rowid = image_ocr_fts.rowid
        WHERE image_ocr_fts MATCH :ftsQuery
          AND indexed_images.ocr_status = 'INDEXED'
        ORDER BY indexed_images.date_added_epoch_sec DESC
        LIMIT :limit
        """
    )
    fun searchFts(ftsQuery: String, limit: Int = 200): Flow<List<IndexedImageEntity>>

    /**
     * Substring fallback for partial numeric matches (e.g. last 4 digits of a card/reference number)
     * that occur mid-token and would not be matched by prefix-only FTS queries.
     */
    @Query(
        """
        SELECT *
        FROM indexed_images
        WHERE ocr_status = 'INDEXED'
          AND normalized_text LIKE '%' || :normalizedSubstring || '%'
        ORDER BY date_added_epoch_sec DESC
        LIMIT :limit
        """
    )
    fun searchSubstring(normalizedSubstring: String, limit: Int = 200): Flow<List<IndexedImageEntity>>

    @Query(
        """
        SELECT *
        FROM indexed_images
        WHERE ocr_status = 'INDEXED'
        ORDER BY date_added_epoch_sec DESC
        LIMIT :limit
        """
    )
    fun observeRecentIndexedWithText(limit: Int = 60): Flow<List<IndexedImageEntity>>

    @Query("SELECT COUNT(*) FROM indexed_images")
    fun observeTotalScannedCount(): Flow<Int>

    @Query("SELECT COUNT(*) FROM indexed_images WHERE ocr_status = 'INDEXED'")
    fun observeTotalWithTextCount(): Flow<Int>

    @Query("SELECT media_store_id, date_modified_epoch_sec FROM indexed_images")
    suspend fun getAllKnownStamps(): List<KnownImageStamp>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertImage(entity: IndexedImageEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertImages(entities: List<IndexedImageEntity>)

    @Query("DELETE FROM indexed_images WHERE media_store_id IN (:ids)")
    suspend fun deleteByMediaStoreIds(ids: List<Long>)

    @Query("SELECT MAX(date_added_epoch_sec) FROM indexed_images")
    suspend fun getLatestIndexedDateAdded(): Long?
}
