package com.gallerysearch.app.data.local

import androidx.room.Database
import androidx.room.RoomDatabase
import androidx.room.TypeConverter
import androidx.room.TypeConverters
import com.gallerysearch.app.data.local.dao.GallerySearchDao
import com.gallerysearch.app.data.local.entity.ImageOcrFtsEntity
import com.gallerysearch.app.data.local.entity.IndexedImageEntity
import com.gallerysearch.app.data.local.entity.OcrStatus

class OcrStatusConverters {
    @TypeConverter
    fun fromStatus(status: OcrStatus): String = status.name

    @TypeConverter
    fun toStatus(value: String): OcrStatus = OcrStatus.valueOf(value)
}

@Database(
    entities = [IndexedImageEntity::class, ImageOcrFtsEntity::class],
    version = 1,
    exportSchema = true
)
@TypeConverters(OcrStatusConverters::class)
abstract class GalleryDatabase : RoomDatabase() {
    abstract fun gallerySearchDao(): GallerySearchDao
}
