package com.gallerysearch.app.di

import android.content.ContentResolver
import android.content.Context
import androidx.room.Room
import com.gallerysearch.app.data.local.GalleryDatabase
import com.gallerysearch.app.data.local.dao.GallerySearchDao
import com.gallerysearch.app.ocr.PersianOcrEngine
import com.gallerysearch.app.ocr.TesseractPersianOcrEngine
import dagger.Binds
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
abstract class OcrBindingModule {
    @Binds
    @Singleton
    abstract fun bindPersianOcrEngine(impl: TesseractPersianOcrEngine): PersianOcrEngine
}

@Module
@InstallIn(SingletonComponent::class)
object DatabaseModule {

    @Provides
    @Singleton
    fun provideContentResolver(@ApplicationContext context: Context): ContentResolver =
        context.contentResolver

    @Provides
    @Singleton
    fun provideGalleryDatabase(@ApplicationContext context: Context): GalleryDatabase {
        return Room.databaseBuilder(
            context,
            GalleryDatabase::class.java,
            "gallery_text_search.db"
        )
            .fallbackToDestructiveMigration()
            .build()
    }

    @Provides
    fun provideGallerySearchDao(database: GalleryDatabase): GallerySearchDao =
        database.gallerySearchDao()
}
