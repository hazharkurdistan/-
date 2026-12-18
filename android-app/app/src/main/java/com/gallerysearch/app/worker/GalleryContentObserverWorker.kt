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
 * Triggered automatically by WorkManager's MediaStore ContentUri trigger whenever
 * new photos or screenshots are added to the gallery, even while the app is closed.
 * Re-schedules itself in `finally` so continuous background observation stays active.
 */
@HiltWorker
class GalleryContentObserverWorker @AssistedInject constructor(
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
            Result.success()
        } catch (_: Exception) {
            if (runAttemptCount < 2) Result.retry() else Result.failure()
        } finally {
            // Re-arm the MediaStore ContentUri trigger for the next new screenshot/photo
            GalleryScanScheduler.scheduleContentObserver(
                context = applicationContext,
                replaceExisting = true
            )
        }
    }

    companion object {
        const val UNIQUE_WORK_NAME = "gallery_mediastore_content_observer"
    }
}
