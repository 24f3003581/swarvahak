package com.swarvahak.app.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val Emerald = Color(0xFF0F9D6B)
val EmeraldBright = Color(0xFF24C58B)
val EmeraldDeep = Color(0xFF0B6949)
val WhatsAppGreen = Color(0xFF25D366)
val AmberWarn = Color(0xFFE8971E)
val CoralStop = Color(0xFFE2504D)

private val LightColors = lightColorScheme(
    primary = Emerald,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFD5F3E6),
    onPrimaryContainer = EmeraldDeep,
    secondary = Color(0xFF3377D2),
    background = Color(0xFFF3F6F5),
    surface = Color.White,
    onSurface = Color(0xFF0F1B17)
)

private val DarkColors = darkColorScheme(
    primary = EmeraldBright,
    onPrimary = Color(0xFF04261B),
    primaryContainer = EmeraldDeep,
    onPrimaryContainer = Color(0xFFB5F5DC),
    secondary = Color(0xFF6FA8FF),
    background = Color(0xFF0A1412),
    surface = Color(0xFF12211E),
    onSurface = Color(0xFFF2F7F5)
)

@Composable
fun SwarVahakTheme(content: @Composable () -> Unit) {
    val scheme = if (isSystemInDarkTheme()) DarkColors else LightColors
    MaterialTheme(colorScheme = scheme, content = content)
}
