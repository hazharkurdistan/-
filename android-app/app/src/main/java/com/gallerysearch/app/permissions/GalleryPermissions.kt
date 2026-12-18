package com.gallerysearch.app.permissions

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat

enum class GalleryAccessLevel {
    FULL,
    PARTIAL_SELECTED,
    NONE
}

object GalleryPermissions {

    fun requiredRuntimePermissions(): Array<String> {
        return when {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE -> arrayOf(
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED,
                Manifest.permission.POST_NOTIFICATIONS
            )
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> arrayOf(
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.POST_NOTIFICATIONS
            )
            else -> arrayOf(
                Manifest.permission.READ_EXTERNAL_STORAGE
            )
        }
    }

    fun getGalleryAccessLevel(context: Context): GalleryAccessLevel {
        return when {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE -> {
                val hasFull = isGranted(context, Manifest.permission.READ_MEDIA_IMAGES)
                val hasPartial = isGranted(context, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED)
                when {
                    hasFull -> GalleryAccessLevel.FULL
                    hasPartial -> GalleryAccessLevel.PARTIAL_SELECTED
                    else -> GalleryAccessLevel.NONE
                }
            }
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> {
                if (isGranted(context, Manifest.permission.READ_MEDIA_IMAGES)) {
                    GalleryAccessLevel.FULL
                } else {
                    GalleryAccessLevel.NONE
                }
            }
            else -> {
                if (isGranted(context, Manifest.permission.READ_EXTERNAL_STORAGE)) {
                    GalleryAccessLevel.FULL
                } else {
                    GalleryAccessLevel.NONE
                }
            }
        }
    }

    fun hasAnyGalleryAccess(context: Context): Boolean =
        getGalleryAccessLevel(context) != GalleryAccessLevel.NONE

    private fun isGranted(context: Context, permission: String): Boolean =
        ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED
}
