package com.gallerysearch.app.data.local.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

enum class OcrStatus {
    INDEXED,
    NO_TEXT,
    FAILED
}

@Entity(
    tableName = "indexed_images",
    indices = [
        Index(value = ["date_added_epoch_sec"]),
        Index(value = ["ocr_status"])
    ]
)
data class IndexedImageEntity(
    @PrimaryKey
    @ColumnInfo(name = "media_store_id")
    val mediaStoreId: Long,

    @ColumnInfo(name = "content_uri")
    val contentUri: String,

    @ColumnInfo(name = "display_name")
    val displayName: String,

    @ColumnInfo(name = "bucket_name")
    val bucketName: String,

    @ColumnInfo(name = "date_added_epoch_sec")
    val dateAddedEpochSec: Long,

    @ColumnInfo(name = "date_modified_epoch_sec")
    val dateModifiedEpochSec: Long,

    @ColumnInfo(name = "width")
    val width: Int,

    @ColumnInfo(name = "height")
    val height: Int,

    @ColumnInfo(name = "raw_ocr_text")
    val rawOcrText: String,

    @ColumnInfo(name = "normalized_text")
    val normalizedText: String,

    @ColumnInfo(name = "ocr_status")
    val ocrStatus: OcrStatus,

    @ColumnInfo(name = "indexed_at_epoch_sec")
    val indexedAtEpochSec: Long
)
