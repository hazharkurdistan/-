package com.gallerysearch.app.worker

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.hilt.work.HiltWorker
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.gallerysearch.app.R
import com.gallerysearch.app.data.repository.GallerySearchRepository
import dagger.assisted.Assisted
import dagger.assisted.AssistedInject

@HiltWorker
class InitialGalleryScanWorker @AssistedInject constructor(
    @Assisted appContext: Context,
    @Assisted params: WorkerParameters,
    private val repository: GallerySearchRepository
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        ensureNotificationChannel()
        setForeground(createForegroundInfo(processed = 0, total = 0))

        return try {
            repository.syncAndScanGallery { processed, total ->
                setProgress(
                    workDataOf(
                        KEY_PROCESSED to processed,
                        KEY_TOTAL to total
                    )
                )
                if (processed == 1 || processed == total || processed % 5 == 0) {
                    setForeground(createForegroundInfo(processed = processed, total = total))
                }
            }
            GalleryScanScheduler.scheduleContentObserver(applicationContext, replaceExisting = false)
            GalleryScanScheduler.schedulePeriodicFallbackSync(applicationContext)
            Result.success()
        } catch (e: SecurityException) {
            Result.failure()
        } catch (e: Exception) {
            if (runAttemptCount < 3) Result.retry() else Result.failure()
        }
    }

    private fun createForegroundInfo(processed: Int, total: Int): ForegroundInfo {
        val title = applicationContext.getString(R.string.scan_notification_title)
        val contentText = if (total > 0) "$processed / $total" else "Scanning gallery…"

        val notification = NotificationCompat.Builder(applicationContext, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_search)
            .setContentTitle(title)
            .setContentText(contentText)
            .setOngoing(true)
            .setSilent(true)
            .setProgress(total.coerceAtLeast(0), processed.coerceAtLeast(0), total <= 0)
            .build()

        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            )
        } else {
            ForegroundInfo(NOTIFICATION_ID, notification)
        }
    }

    private fun ensureNotificationChannel() {
        val manager = applicationContext.getSystemService(NotificationManager::class.java) ?: return
        if (manager.getNotificationChannel(CHANNEL_ID) == null) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                applicationContext.getString(R.string.scan_notification_channel_name),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = applicationContext.getString(R.string.scan_notification_channel_desc)
                setShowBadge(false)
            }
            manager.createNotificationChannel(channel)
        }
    }

    companion object {
        const val UNIQUE_WORK_NAME = "initial_gallery_ocr_scan"
        const val KEY_PROCESSED = "processed_count"
        const val KEY_TOTAL = "total_count"
        private const val CHANNEL_ID = "gallery_ocr_indexing"
        private const val NOTIFICATION_ID = 4011
    }
}
