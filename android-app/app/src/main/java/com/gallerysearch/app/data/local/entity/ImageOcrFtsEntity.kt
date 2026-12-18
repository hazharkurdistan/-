package com.gallerysearch.app.data.local.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Fts4
import androidx.room.FtsOptions

/**
 * SQLite FTS4 virtual table backed by [IndexedImageEntity].
 * Room automatically maintains SQLite triggers to keep this index in sync on insert/update/delete.
 */
@Fts4(
    contentEntity = IndexedImageEntity::class,
    tokenizer = FtsOptions.TOKENIZER_UNICODE61
)
@Entity(tableName = "image_ocr_fts")
data class ImageOcrFtsEntity(
    @ColumnInfo(name = "normalized_text")
    val normalizedText: String,

    @ColumnInfo(name = "display_name")
    val displayName: String,

    @ColumnInfo(name = "bucket_name")
    val bucketName: String
)
