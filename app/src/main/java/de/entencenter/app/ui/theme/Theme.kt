package de.entencenter.app.ui.theme

import android.app.Activity
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import de.entencenter.app.R
import de.entencenter.app.model.CustomThemePalette
import de.entencenter.app.model.CustomThemeSettings
import de.entencenter.app.model.ThemePresetId

val OutfitFontFamily = FontFamily(
    Font(R.font.outfit, FontWeight.Normal),
    Font(R.font.outfit, FontWeight.SemiBold),
    Font(R.font.outfit, FontWeight.Bold)
)

val DmSansFontFamily = FontFamily(
    Font(R.font.dm_sans, FontWeight.Normal),
    Font(R.font.dm_sans, FontWeight.Medium),
    Font(R.font.dm_sans, FontWeight.Bold)
)

val JetBrainsMonoFontFamily = FontFamily(
    Font(R.font.jetbrains_mono, FontWeight.Normal),
    Font(R.font.jetbrains_mono, FontWeight.Medium)
)

val EntenTypography = Typography(
    displaySmall = TextStyle(
        fontFamily = OutfitFontFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 28.sp,
        lineHeight = 34.sp
    ),
    headlineMedium = TextStyle(
        fontFamily = OutfitFontFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 22.sp,
        lineHeight = 28.sp
    ),
    headlineSmall = TextStyle(
        fontFamily = OutfitFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 18.sp,
        lineHeight = 24.sp
    ),
    titleLarge = TextStyle(
        fontFamily = OutfitFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 17.sp,
        lineHeight = 22.sp
    ),
    titleMedium = TextStyle(
        fontFamily = DmSansFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 20.sp
    ),
    bodyLarge = TextStyle(
        fontFamily = DmSansFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 15.sp,
        lineHeight = 22.sp
    ),
    bodyMedium = TextStyle(
        fontFamily = DmSansFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 13.sp,
        lineHeight = 19.sp
    ),
    labelLarge = TextStyle(
        fontFamily = DmSansFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 13.sp,
        lineHeight = 18.sp
    ),
    labelSmall = TextStyle(
        fontFamily = JetBrainsMonoFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 15.sp
    )
)

val EntenShapes = Shapes(
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(18.dp),
    extraLarge = RoundedCornerShape(24.dp)
)

data class EntenExtendedColors(
    val sidebar: Color,
    val surfaceElevated: Color,
    val borderSubtle: Color,
    val success: Color = Color(0xFF10B981),
    val warning: Color = Color(0xFFF59E0B),
    val danger: Color = Color(0xFFEF4444),
    val info: Color = Color(0xFF38BDF8),
    val isGlassy: Boolean = false,
    val isLight: Boolean = false
)

val LocalEntenColors = staticCompositionLocalOf {
    EntenExtendedColors(
        sidebar = Color(0xFF0F141E),
        surfaceElevated = Color(0xFF161B26),
        borderSubtle = Color(0xFF1E293B)
    )
}

fun parseHexColor(hex: String, fallback: Color): Color {
    val clean = hex.trim().removePrefix("#")
    return try {
        when (clean.length) {
            6 -> Color(("FF$clean").toLong(16))
            8 -> Color(clean.toLong(16))
            else -> fallback
        }
    } catch (_: Exception) {
        fallback
    }
}

fun colorToHex(color: Color): String {
    val argb = color.toArgb()
    return String.format("#%06X", 0xFFFFFF and argb)
}

private fun presetColors(preset: ThemePresetId): Triple<ColorScheme, EntenExtendedColors, Boolean> {
    return when (preset) {
        ThemePresetId.CINEMA_AMBER -> Triple(
            darkColorScheme(
                primary = Color(0xFFFBBF24),
                onPrimary = Color(0xFF0B0E14),
                primaryContainer = Color(0xFF451A03),
                onPrimaryContainer = Color(0xFFFDE68A),
                secondary = Color(0xFFF59E0B),
                onSecondary = Color(0xFF0B0E14),
                background = Color(0xFF0B0E14),
                onBackground = Color(0xFFF1F5F9),
                surface = Color(0xFF121722),
                onSurface = Color(0xFFF1F5F9),
                surfaceVariant = Color(0xFF161B26),
                onSurfaceVariant = Color(0xFF94A3B8),
                outline = Color(0xFF1E293B)
            ),
            EntenExtendedColors(Color(0xFF0F141E), Color(0xFF161B26), Color(0xFF1E293B)),
            false
        )
        ThemePresetId.NORDIC_CYAN -> Triple(
            darkColorScheme(
                primary = Color(0xFF38BDF8),
                onPrimary = Color(0xFF060D18),
                primaryContainer = Color(0xFF0C4A6E),
                onPrimaryContainer = Color(0xFFBAE6FD),
                secondary = Color(0xFF0EA5E9),
                onSecondary = Color(0xFF060D18),
                background = Color(0xFF060D18),
                onBackground = Color(0xFFF1F5F9),
                surface = Color(0xFF0F1B2E),
                onSurface = Color(0xFFF1F5F9),
                surfaceVariant = Color(0xFF15243B),
                onSurfaceVariant = Color(0xFF94A3B8),
                outline = Color(0xFF1E3A5F)
            ),
            EntenExtendedColors(Color(0xFF0A1424), Color(0xFF15243B), Color(0xFF1E3A5F)),
            false
        )
        ThemePresetId.EMERALD_VAULT -> Triple(
            darkColorScheme(
                primary = Color(0xFF34D399),
                onPrimary = Color(0xFF06100D),
                primaryContainer = Color(0xFF064E3B),
                onPrimaryContainer = Color(0xFFA7F3D0),
                secondary = Color(0xFF10B981),
                onSecondary = Color(0xFF06100D),
                background = Color(0xFF06100D),
                onBackground = Color(0xFFF1F5F9),
                surface = Color(0xFF0E221B),
                onSurface = Color(0xFFF1F5F9),
                surfaceVariant = Color(0xFF142C23),
                onSurfaceVariant = Color(0xFF94A3B8),
                outline = Color(0xFF1E4034)
            ),
            EntenExtendedColors(Color(0xFF0A1914), Color(0xFF142C23), Color(0xFF1E4034)),
            false
        )
        ThemePresetId.CRIMSON_PREMIERE -> Triple(
            darkColorScheme(
                primary = Color(0xFFFB7185),
                onPrimary = Color(0xFF11090D),
                primaryContainer = Color(0xFF881337),
                onPrimaryContainer = Color(0xFFFECDD3),
                secondary = Color(0xFFF43F5E),
                onSecondary = Color(0xFFFFFFFF),
                background = Color(0xFF11090D),
                onBackground = Color(0xFFF1F5F9),
                surface = Color(0xFF21131A),
                onSurface = Color(0xFFF1F5F9),
                surfaceVariant = Color(0xFF2A1922),
                onSurfaceVariant = Color(0xFFCBD5E1),
                outline = Color(0xFF4C1D30)
            ),
            EntenExtendedColors(Color(0xFF190E14), Color(0xFF2A1922), Color(0xFF4C1D30)),
            false
        )
        ThemePresetId.AMETHYST_STUDIO -> Triple(
            darkColorScheme(
                primary = Color(0xFFA78BFA),
                onPrimary = Color(0xFF0B0914),
                primaryContainer = Color(0xFF4C1D95),
                onPrimaryContainer = Color(0xFFDDD6FE),
                secondary = Color(0xFF8B5CF6),
                onSecondary = Color(0xFFFFFFFF),
                background = Color(0xFF0B0914),
                onBackground = Color(0xFFF1F5F9),
                surface = Color(0xFF171329),
                onSurface = Color(0xFFF1F5F9),
                surfaceVariant = Color(0xFF1E1935),
                onSurfaceVariant = Color(0xFFC4B5FD),
                outline = Color(0xFF3B2D66)
            ),
            EntenExtendedColors(Color(0xFF110E1F), Color(0xFF1E1935), Color(0xFF3B2D66)),
            false
        )
        ThemePresetId.SILVER_GLASS -> Triple(
            darkColorScheme(
                primary = Color(0xFFCBD5E1),
                onPrimary = Color(0xFF1C2026),
                primaryContainer = Color(0xFF3A404C),
                onPrimaryContainer = Color(0xFFF8FAFC),
                secondary = Color(0xFF94A3B8),
                onSecondary = Color(0xFF1C2026),
                background = Color(0xFF1C2026),
                onBackground = Color(0xFFF8FAFC),
                surface = Color(0xFF2E3440),
                onSurface = Color(0xFFF8FAFC),
                surfaceVariant = Color(0xFF3E4554),
                onSurfaceVariant = Color(0xFFCBD5E1),
                outline = Color(0xFF64748B)
            ),
            EntenExtendedColors(Color(0xFF252A34), Color(0xFF3A404C), Color(0xFF64748B), isGlassy = true),
            false
        )
        ThemePresetId.LIGHT -> Triple(
            lightColorScheme(
                primary = Color(0xFFD97706),
                onPrimary = Color(0xFFFFFFFF),
                primaryContainer = Color(0xFFFEF3C7),
                onPrimaryContainer = Color(0xFF78350F),
                secondary = Color(0xFFF59E0B),
                onSecondary = Color(0xFF0F172A),
                background = Color(0xFFF1F5F9),
                onBackground = Color(0xFF0F172A),
                surface = Color(0xFFFFFFFF),
                onSurface = Color(0xFF0F172A),
                surfaceVariant = Color(0xFFE2E8F0),
                onSurfaceVariant = Color(0xFF475569),
                outline = Color(0xFFCBD5E1)
            ),
            EntenExtendedColors(Color(0xFFFFFFFF), Color(0xFFF8FAFC), Color(0xFFCBD5E1), isLight = true),
            true
        )
        ThemePresetId.HIGH_CONTRAST -> Triple(
            darkColorScheme(
                primary = Color(0xFFFACC15),
                onPrimary = Color(0xFF000000),
                primaryContainer = Color(0xFF422006),
                onPrimaryContainer = Color(0xFFFEF08A),
                secondary = Color(0xFFEAB308),
                onSecondary = Color(0xFF000000),
                background = Color(0xFF000000),
                onBackground = Color(0xFFFFFFFF),
                surface = Color(0xFF0A0A0A),
                onSurface = Color(0xFFFFFFFF),
                surfaceVariant = Color(0xFF141414),
                onSurfaceVariant = Color(0xFFF1F5F9),
                outline = Color(0xFFD4D4D8)
            ),
            EntenExtendedColors(Color(0xFF050505), Color(0xFF141414), Color(0xFFD4D4D8)),
            false
        )
    }
}

private fun customPaletteToColors(
    palette: CustomThemePalette,
    isGlassy: Boolean
): Triple<ColorScheme, EntenExtendedColors, Boolean> {
    val bg = parseHexColor(palette.background, Color(0xFF0B0E14))
    val sidebar = parseHexColor(palette.sidebar, Color(0xFF0F141E))
    val surface = parseHexColor(palette.surface, Color(0xFF121722))
    val accent = parseHexColor(palette.accent, Color(0xFFFBBF24))
    val text = parseHexColor(palette.text, Color(0xFFF1F5F9))
    val border = parseHexColor(palette.border, Color(0xFF1E293B))
    val isLight = bg.luminance() > 0.5f

    val scheme = if (isLight) {
        lightColorScheme(
            primary = accent,
            onPrimary = if (accent.luminance() > 0.5f) Color.Black else Color.White,
            background = bg,
            onBackground = text,
            surface = surface,
            onSurface = text,
            surfaceVariant = sidebar,
            onSurfaceVariant = text.copy(alpha = 0.72f),
            outline = border
        )
    } else {
        darkColorScheme(
            primary = accent,
            onPrimary = if (accent.luminance() > 0.5f) Color.Black else Color.White,
            background = bg,
            onBackground = text,
            surface = surface,
            onSurface = text,
            surfaceVariant = sidebar,
            onSurfaceVariant = text.copy(alpha = 0.75f),
            outline = border
        )
    }
    return Triple(
        scheme,
        EntenExtendedColors(
            sidebar = sidebar,
            surfaceElevated = surface,
            borderSubtle = border,
            isGlassy = isGlassy,
            isLight = isLight
        ),
        isLight
    )
}

@Composable
fun EntenCenterTheme(
    preset: ThemePresetId = ThemePresetId.CINEMA_AMBER,
    customSettings: CustomThemeSettings = CustomThemeSettings(),
    content: @Composable () -> Unit
) {
    val (colorScheme, extended, isLight) = when (customSettings.activeFor) {
        "design1" -> customPaletteToColors(customSettings.design1, isGlassy = false)
        "design2" -> customPaletteToColors(customSettings.design2, isGlassy = true)
        else -> presetColors(preset)
    }

    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val activity = view.context as? Activity
            activity?.window?.let { win ->
                val controller = WindowCompat.getInsetsController(win, view)
                controller.isAppearanceLightStatusBars = isLight
                controller.isAppearanceLightNavigationBars = isLight
            }
        }
    }

    CompositionLocalProvider(LocalEntenColors provides extended) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = EntenTypography,
            shapes = EntenShapes,
            content = content
        )
    }
}
