package com.gallerysearch.app.worker

import android.content.Context
import androidx.hilt.work.HiltWorker
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.gallerysearch.app.data.repository.GallerySearchRepository
import com.gallerysearch.app.permissions.GalleryPermissions
import dagger.assisted.Assisted
import dagger.assisted.AssistedInject

/**
 * Periodic safety-net background worker (every 6 hours) to reconcile deleted photos
 * or any images missed if an OEM battery manager deferred ContentUri triggers.
 */
@HiltWorker
class PeriodicGallerySyncWorker @AssistedInject constructor(
    @Assisted appContext: Context,
    @Assisted params: WorkerParameters,
    private val repository: GallerySearchRepository
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        if (!GalleryPermissions.hasAnyGalleryAccess(applicationContext)) {
            return Result.success()
        }

        return try {
            repository.syncAndScanGallery()
            GalleryScanScheduler.scheduleContentObserver(applicationContext, replaceExisting = false)
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }

    companion object {
        const val UNIQUE_WORK_NAME = "periodic_gallery_ocr_sync"
    }
}
