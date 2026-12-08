package com.uzairbukhari.photon.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight

object Hues {
    val Solar = Color(0xFFFACC15)
    val Battery = Color(0xFF4ADE80)
    val Charging = Color(0xFF34D399)
    val Discharging = Color(0xFFFB923C)
    val Home = Color(0xFF22D3EE)
    val Grid = Color(0xFF60A5FA)
    val Idle = Color(0xFF334155)
    val Warning = Color(0xFFF59E0B)
}

/** Digits keep one width ("tnum") so live values do not jitter as they change. */
private val Tabular = "tnum"

private val PhotonTypography: Typography = Typography().let { base ->
    fun TextStyle.numeric(weight: FontWeight? = null) = copy(fontFeatureSettings = Tabular, fontWeight = weight ?: fontWeight)
    base.copy(
        headlineSmall = base.headlineSmall.numeric(),
        titleLarge = base.titleLarge.numeric(FontWeight.SemiBold),
        titleMedium = base.titleMedium.numeric(),
        bodyMedium = base.bodyMedium.numeric(),
        bodySmall = base.bodySmall.numeric(),
        labelLarge = base.labelLarge.numeric(),
        labelMedium = base.labelMedium.numeric(),
        labelSmall = base.labelSmall.numeric(),
    )
}

private val Dark = darkColorScheme(
    primary = Color(0xFF58E1F7),
    onPrimary = Color(0xFF07101E),
    background = Color(0xFF09111F),
    onBackground = Color(0xFFE6EDF7),
    surface = Color(0xFF09111F),
    onSurface = Color(0xFFE6EDF7),
    surfaceVariant = Color(0xFF121E33),
    onSurfaceVariant = Color(0xFF9FB0C8),
    surfaceContainer = Color(0xFF0F1A2D),
    outline = Color(0xFF2A3A55),
    error = Color(0xFFFF8A80),
)

private val Light = lightColorScheme(
    primary = Color(0xFF0A7C93),
    onPrimary = Color.White,
    background = Color(0xFFF4F8FC),
    onBackground = Color(0xFF0B1626),
    surface = Color(0xFFF4F8FC),
    onSurface = Color(0xFF0B1626),
    surfaceVariant = Color(0xFFE3ECF6),
    onSurfaceVariant = Color(0xFF475A75),
    surfaceContainer = Color(0xFFFFFFFF),
    outline = Color(0xFFB8C6D9),
    error = Color(0xFFB3261E),
)

/** Candy Pop: light lavender with violet highlights. */
private val Candy = lightColorScheme(
    primary = Color(0xFF7C3AED),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE9DDFF),
    onPrimaryContainer = Color(0xFF2A0F5E),
    secondaryContainer = Color(0xFFFFD6EC),
    onSecondaryContainer = Color(0xFF4A0A2A),
    background = Color(0xFFF3EFFF),
    onBackground = Color(0xFF231942),
    surface = Color(0xFFF3EFFF),
    onSurface = Color(0xFF231942),
    surfaceVariant = Color(0xFFECE6FF),
    onSurfaceVariant = Color(0xFF5F5288),
    surfaceContainer = Color(0xFFFFFFFF),
    outline = Color(0xFFD0C4F5),
    error = Color(0xFFBE123C),
)

/** Ocean Vivid: dark teal with bold yellow highlights. */
private val Ocean = darkColorScheme(
    primary = Color(0xFFFFD23F),
    onPrimary = Color(0xFF1D1500),
    primaryContainer = Color(0xFF5C4A00),
    onPrimaryContainer = Color(0xFFFFE9A0),
    secondaryContainer = Color(0xFF0F4B63),
    onSecondaryContainer = Color(0xFFEEFBFF),
    background = Color(0xFF04293A),
    onBackground = Color(0xFFEEFBFF),
    surface = Color(0xFF04293A),
    onSurface = Color(0xFFEEFBFF),
    surfaceVariant = Color(0xFF0F4B63),
    onSurfaceVariant = Color(0xFFA6D0DC),
    surfaceContainer = Color(0xFF0A3A50),
    outline = Color(0xFF176683),
    error = Color(0xFFFF9B8F),
)

@Composable
fun PhotonTheme(mode: String = "system", dynamic: Boolean = false, content: @Composable () -> Unit) {
    val dark = when (mode) {
        "dark", "ocean" -> true
        "light", "candy" -> false
        else -> isSystemInDarkTheme()
    }
    val context = androidx.compose.ui.platform.LocalContext.current
    val scheme = when {
        mode == "candy" -> Candy
        mode == "ocean" -> Ocean
        dynamic && android.os.Build.VERSION.SDK_INT >= 31 ->
            if (dark) androidx.compose.material3.dynamicDarkColorScheme(context) else androidx.compose.material3.dynamicLightColorScheme(context)
        dark -> Dark
        else -> Light
    }
    // Keep status and navigation bar icons readable when the chosen theme differs from the phone's own light/dark setting.
    val view = androidx.compose.ui.platform.LocalView.current
    androidx.compose.runtime.SideEffect {
        val window = (view.context as? android.app.Activity)?.window ?: return@SideEffect
        val controller = androidx.core.view.WindowCompat.getInsetsController(window, view)
        controller.isAppearanceLightStatusBars = !dark
        controller.isAppearanceLightNavigationBars = !dark
    }
    MaterialTheme(colorScheme = scheme, typography = PhotonTypography, content = content)
}
