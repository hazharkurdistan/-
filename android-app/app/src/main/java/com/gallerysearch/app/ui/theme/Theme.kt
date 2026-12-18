package com.gallerysearch.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val LightColorScheme = lightColorScheme(
    primary = Color(0xFF0F6B54),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFD6F5EA),
    onPrimaryContainer = Color(0xFF05382B),
    secondary = Color(0xFF3F5165),
    onSecondary = Color.White,
    background = Color(0xFFF7F8FA),
    onBackground = Color(0xFF101418),
    surface = Color.White,
    onSurface = Color(0xFF101418),
    surfaceVariant = Color(0xFFECEFF3),
    onSurfaceVariant = Color(0xFF4A5563),
    outlineVariant = Color(0xFFDDE2E8)
)

private val DarkColorScheme = darkColorScheme(
    primary = Color(0xFF4ADEAC),
    onPrimary = Color(0xFF00291E),
    primaryContainer = Color(0xFF0A4D3B),
    onPrimaryContainer = Color(0xFFD6F5EA),
    secondary = Color(0xFFA7B8CC),
    onSecondary = Color(0xFF1A2530),
    background = Color(0xFF0D1117),
    onBackground = Color(0xFFF0F4F8),
    surface = Color(0xFF151B23),
    onSurface = Color(0xFFF0F4F8),
    surfaceVariant = Color(0xFF202833),
    onSurfaceVariant = Color(0xFF9AA7B8),
    outlineVariant = Color(0xFF2B3543)
)

@Composable
fun GalleryTextSearchTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme,
        content = content
    )
}
