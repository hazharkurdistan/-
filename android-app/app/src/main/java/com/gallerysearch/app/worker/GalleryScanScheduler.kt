package com.gallerysearch.app.worker

import android.content.Context
import android.provider.MediaStore
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import com.gallerysearch.app.permissions.GalleryPermissions
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import java.util.concurrent.TimeUnit

data class ScanProgressState(
    val isScanning: Boolean = false,
    val processed: Int = 0,
    val total: Int = 0
)

object GalleryScanScheduler {

    fun enqueueInitialOrManualScan(context: Context, forceReplace: Boolean = false) {
        val request = OneTimeWorkRequestBuilder<InitialGalleryScanWorker>()
            .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()

        WorkManager.getInstance(context).enqueueUniqueWork(
            InitialGalleryScanWorker.UNIQUE_WORK_NAME,
            if (forceReplace) ExistingWorkPolicy.REPLACE else ExistingWorkPolicy.KEEP,
            request
        )
    }

    fun scheduleContentObserver(context: Context, replaceExisting: Boolean) {
        val constraints = Constraints.Builder()
            .addContentUriTrigger(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, true)
            .setTriggerContentUpdateDelay(2, TimeUnit.SECONDS)
            .setTriggerContentMaxDelay(10, TimeUnit.SECONDS)
            .build()

        val request = OneTimeWorkRequestBuilder<GalleryContentObserverWorker>()
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()

        WorkManager.getInstance(context).enqueueUniqueWork(
            GalleryContentObserverWorker.UNIQUE_WORK_NAME,
            if (replaceExisting) ExistingWorkPolicy.REPLACE else ExistingWorkPolicy.KEEP,
            request
        )
    }

    fun schedulePeriodicFallbackSync(context: Context) {
        val constraints = Constraints.Builder()
            .setRequiresBatteryNotLow(true)
            .build()

        val request = PeriodicWorkRequestBuilder<PeriodicGallerySyncWorker>(6, TimeUnit.HOURS)
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.MINUTES)
            .build()

        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            PeriodicGallerySyncWorker.UNIQUE_WORK_NAME,
            ExistingPeriodicWorkPolicy.KEEP,
            request
        )
    }

    fun ensureBackgroundMonitoringIfPermitted(context: Context) {
        if (!GalleryPermissions.hasAnyGalleryAccess(context)) return
        scheduleContentObserver(context, replaceExisting = false)
        schedulePeriodicFallbackSync(context)
    }

    fun observeInitialScanProgress(context: Context): Flow<ScanProgressState> {
        return WorkManager.getInstance(context)
            .getWorkInfosForUniqueWorkFlow(InitialGalleryScanWorker.UNIQUE_WORK_NAME)
            .map { infos ->
                val active = infos.firstOrNull {
                    it.state == WorkInfo.State.RUNNING || it.state == WorkInfo.State.ENQUEUED
                }
                if (active == null) {
                    ScanProgressState(isScanning = false)
                } else {
                    ScanProgressState(
                        isScanning = true,
                        processed = active.progress.getInt(InitialGalleryScanWorker.KEY_PROCESSED, 0),
                        total = active.progress.getInt(InitialGalleryScanWorker.KEY_TOTAL, 0)
                    )
                }
            }
    }
}
