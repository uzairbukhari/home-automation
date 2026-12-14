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

/** Forest: deep green with fresh mint highlights. */
private val Forest = darkColorScheme(
    primary = Color(0xFF6EE7A8), onPrimary = Color(0xFF05210F),
    primaryContainer = Color(0xFF14532D), onPrimaryContainer = Color(0xFFD1FAE5),
    secondaryContainer = Color(0xFF1D4A33), onSecondaryContainer = Color(0xFFE3FBEC),
    background = Color(0xFF0A1A12), onBackground = Color(0xFFE5F5EB),
    surface = Color(0xFF0A1A12), onSurface = Color(0xFFE5F5EB),
    surfaceVariant = Color(0xFF16301F), onSurfaceVariant = Color(0xFFA3C4B0),
    surfaceContainer = Color(0xFF102418), outline = Color(0xFF2A5439), error = Color(0xFFFF8A80),
)

/** Midnight: true black (saves battery on OLED screens) with violet highlights. */
private val Midnight = darkColorScheme(
    primary = Color(0xFFB69CFF), onPrimary = Color(0xFF1B0B45),
    primaryContainer = Color(0xFF3B2A78), onPrimaryContainer = Color(0xFFEADFFF),
    secondaryContainer = Color(0xFF2A2250), onSecondaryContainer = Color(0xFFEDE7FF),
    background = Color(0xFF000000), onBackground = Color(0xFFECE8F7),
    surface = Color(0xFF000000), onSurface = Color(0xFFECE8F7),
    surfaceVariant = Color(0xFF17142B), onSurfaceVariant = Color(0xFFA9A3C4),
    surfaceContainer = Color(0xFF0E0C1C), outline = Color(0xFF2E2950), error = Color(0xFFFF8A80),
)

/** Sunset: warm cream with orange highlights. */
private val Sunset = lightColorScheme(
    primary = Color(0xFFD9480F), onPrimary = Color.White,
    primaryContainer = Color(0xFFFFE0CC), onPrimaryContainer = Color(0xFF4A1700),
    secondaryContainer = Color(0xFFFFEBB8), onSecondaryContainer = Color(0xFF3F2C00),
    background = Color(0xFFFFF6EC), onBackground = Color(0xFF2B1B10),
    surface = Color(0xFFFFF6EC), onSurface = Color(0xFF2B1B10),
    surfaceVariant = Color(0xFFFCE7D2), onSurfaceVariant = Color(0xFF7A5A44),
    surfaceContainer = Color(0xFFFFFFFF), outline = Color(0xFFEBCDB0), error = Color(0xFFB3261E),
)

/** Rose: soft blush with raspberry highlights. */
private val Rose = lightColorScheme(
    primary = Color(0xFFBE185D), onPrimary = Color.White,
    primaryContainer = Color(0xFFFFD9E8), onPrimaryContainer = Color(0xFF45082A),
    secondaryContainer = Color(0xFFFBD5E0), onSecondaryContainer = Color(0xFF3F0B22),
    background = Color(0xFFFFF1F5), onBackground = Color(0xFF2E1520),
    surface = Color(0xFFFFF1F5), onSurface = Color(0xFF2E1520),
    surfaceVariant = Color(0xFFFCE4EC), onSurfaceVariant = Color(0xFF80566A),
    surfaceContainer = Color(0xFFFFFFFF), outline = Color(0xFFF1C7D6), error = Color(0xFFB3261E),
)

/** Themes with their own fixed colours: key to (dark?, scheme). */
private val Custom = mapOf("candy" to (false to Candy), "ocean" to (true to Ocean), "forest" to (true to Forest), "midnight" to (true to Midnight), "sunset" to (false to Sunset), "rose" to (false to Rose))
fun isCustomTheme(mode: String) = mode in Custom

@Composable
fun PhotonTheme(mode: String = "system", dynamic: Boolean = false, content: @Composable () -> Unit) {
    val dark = Custom[mode]?.first ?: when (mode) {
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }
    val context = androidx.compose.ui.platform.LocalContext.current
    val scheme = when {
        Custom[mode] != null -> Custom.getValue(mode).second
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
