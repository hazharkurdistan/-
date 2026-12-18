package com.gallerysearch.app.data

import android.content.Context
import androidx.room.Room
import com.gallerysearch.app.data.local.GalleryDatabase
import com.gallerysearch.app.data.local.dao.GallerySearchDao
import com.gallerysearch.app.data.local.entity.IndexedImageEntity
import com.gallerysearch.app.data.local.entity.OcrStatus
import com.gallerysearch.app.ocr.PersianTextNormalizer
import com.google.common.truth.Truth.assertThat
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class GallerySearchDaoTest {

    private lateinit var db: GalleryDatabase
    private lateinit var dao: GallerySearchDao

    @Before
    fun setup() {
        val context: Context = RuntimeEnvironment.getApplication()
        db = Room.inMemoryDatabaseBuilder(context, GalleryDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        dao = db.gallerySearchDao()
    }

    @After
    fun teardown() {
        db.close()
    }

    @Test
    fun `fts4 query matches Persian receipt by amount in Western or Persian digits`() = runTest {
        val rawText = "بانک سامان\nمبلغ: ۳,۲۰۰,۰۰۰ ریال\nبه نام: زهرا نوری\nتاریخ: ۱۴۰۳/۱۰/۰۴"
        dao.upsertImage(
            IndexedImageEntity(
                mediaStoreId = 101L,
                contentUri = "content://media/external/images/media/101",
                displayName = "Screenshot_saman.png",
                bucketName = "Screenshots",
                dateAddedEpochSec = 1735000000L,
                dateModifiedEpochSec = 1735000000L,
                width = 1080,
                height = 2400,
                rawOcrText = rawText,
                normalizedText = PersianTextNormalizer.normalizeForSearch(rawText),
                ocrStatus = OcrStatus.INDEXED,
                indexedAtEpochSec = 1735000010L
            )
        )

        val amountResults = dao.searchFts(PersianTextNormalizer.buildFtsQuery("3200000")).first()
        assertThat(amountResults).hasSize(1)
        assertThat(amountResults.first().mediaStoreId).isEqualTo(101L)

        val nameResults = dao.searchFts(PersianTextNormalizer.buildFtsQuery("زهرا")).first()
        assertThat(nameResults).hasSize(1)

        val partialRef = dao.searchSubstring("1403/10").first()
        assertThat(partialRef).hasSize(1)
    }
}
