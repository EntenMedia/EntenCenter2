package de.entencenter.app.ui.theme

import de.entencenter.app.model.AutoThemeConfig
import de.entencenter.app.model.AutoThemeMode
import de.entencenter.app.model.ThemePresetId
import java.util.Calendar
import java.util.TimeZone
import kotlin.math.*

data class SolarTimesResult(
    val sunriseMinutes: Int,
    val sunsetMinutes: Int,
    val sunriseLabel: String,
    val sunsetLabel: String,
    val polarState: String // "normal" | "polar-day" | "polar-night"
)

data class AutoThemeEvaluation(
    val isAutoActive: Boolean,
    val mode: AutoThemeMode,
    val phase: String, // "day" | "night"
    val targetTheme: ThemePresetId,
    val source: String, // "manual" | "schedule" | "gps" | "timezone-fallback"
    val reason: String,
    val sunriseLabel: String? = null,
    val sunsetLabel: String? = null,
    val nextSwitchLabel: String? = null
)

object AutoThemeEvaluator {
    private const val DEG_TO_RAD = Math.PI / 180.0
    private const val RAD_TO_DEG = 180.0 / Math.PI

    private fun parseTimeToMinutes(hhmm: String, fallback: Int): Int {
        val m = Regex("^(\\d{1,2}):(\\d{2})$").find(hhmm.trim()) ?: return fallback
        val hh = m.groupValues[1].toIntOrNull() ?: return fallback
        val mm = m.groupValues[2].toIntOrNull() ?: return fallback
        if (hh !in 0..23 || mm !in 0..59) return fallback
        return hh * 60 + mm
    }

    fun formatMinutesToHHMM(totalMinutes: Int): String {
        val norm = ((totalMinutes % 1440) + 1440) % 1440
        val hh = norm / 60
        val mm = norm % 60
        return "${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')} Uhr"
    }

    fun computeSolarTimes(cal: Calendar, latitude: Double, longitude: Double): SolarTimesResult {
        val dayOfYear = cal.get(Calendar.DAY_OF_YEAR)
        val lngHour = longitude / 15.0

        fun calcEventUtcHours(isSunrise: Boolean): Double {
            val t = dayOfYear + ((if (isSunrise) 6.0 else 18.0) - lngHour) / 24.0
            val meanAnomaly = 0.9856 * t - 3.289
            var sunTrueLong = meanAnomaly +
                1.916 * sin(meanAnomaly * DEG_TO_RAD) +
                0.02 * sin(2 * meanAnomaly * DEG_TO_RAD) +
                282.634
            sunTrueLong = ((sunTrueLong % 360.0) + 360.0) % 360.0

            var rightAscension = RAD_TO_DEG * atan(0.91764 * tan(sunTrueLong * DEG_TO_RAD))
            rightAscension = ((rightAscension % 360.0) + 360.0) % 360.0

            val lQuadrant = floor(sunTrueLong / 90.0) * 90.0
            val raQuadrant = floor(rightAscension / 90.0) * 90.0
            rightAscension = (rightAscension + (lQuadrant - raQuadrant)) / 15.0

            val sinDec = 0.39782 * sin(sunTrueLong * DEG_TO_RAD)
            val cosDec = cos(asin(sinDec))
            val zenithCos = cos(90.833 * DEG_TO_RAD)
            val cosH = (zenithCos - sinDec * sin(latitude * DEG_TO_RAD)) /
                (cosDec * cos(latitude * DEG_TO_RAD))

            if (cosH > 1.0) return -1.0
            if (cosH < -1.0) return -2.0

            val hourAngleDeg = if (isSunrise) 360.0 - RAD_TO_DEG * acos(cosH) else RAD_TO_DEG * acos(cosH)
            val hourAngle = hourAngleDeg / 15.0
            val localMeanTime = hourAngle + rightAscension - 0.06571 * t - 6.622
            return (((localMeanTime - lngHour) % 24.0) + 24.0) % 24.0
        }

        val riseUtc = calcEventUtcHours(true)
        val setUtc = calcEventUtcHours(false)
        if (riseUtc == -1.0 || setUtc == -1.0) {
            return SolarTimesResult(0, 0, "Polarnacht", "Polarnacht", "polar-night")
        }
        if (riseUtc == -2.0 || setUtc == -2.0) {
            return SolarTimesResult(0, 1440, "Polartag", "Polartag", "polar-day")
        }

        val offsetMs = cal.timeZone.getOffset(cal.timeInMillis)
        val offsetHours = offsetMs / 3_600_000.0
        val sunriseMinutes = (((((riseUtc + offsetHours) % 24.0) + 24.0) % 24.0) * 60.0).roundToInt()
        val sunsetMinutes = (((((setUtc + offsetHours) % 24.0) + 24.0) % 24.0) * 60.0).roundToInt()

        return SolarTimesResult(
            sunriseMinutes = sunriseMinutes,
            sunsetMinutes = sunsetMinutes,
            sunriseLabel = formatMinutesToHHMM(sunriseMinutes),
            sunsetLabel = formatMinutesToHHMM(sunsetMinutes),
            polarState = "normal"
        )
    }

    private fun isWithinDayInterval(nowMin: Int, startMin: Int, endMin: Int): Boolean {
        if (startMin == endMin) return true
        return if (startMin < endMin) {
            nowMin in startMin until endMin
        } else {
            nowMin >= startMin || nowMin < endMin
        }
    }

    fun evaluate(
        config: AutoThemeConfig,
        manualFallback: ThemePresetId,
        cal: Calendar = Calendar.getInstance()
    ): AutoThemeEvaluation {
        if (config.mode == AutoThemeMode.OFF) {
            return AutoThemeEvaluation(
                isAutoActive = false,
                mode = AutoThemeMode.OFF,
                phase = if (manualFallback.isDay) "day" else "night",
                targetTheme = manualFallback,
                source = "manual",
                reason = "Manuelle Theme-Auswahl aktiv."
            )
        }

        val nowMinutes = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
        if (config.mode == AutoThemeMode.TIME) {
            val dayStart = parseTimeToMinutes(config.dayStartTime, 7 * 60)
            val nightStart = parseTimeToMinutes(config.nightStartTime, 19 * 60)
            val isDay = isWithinDayInterval(nowMinutes, dayStart, nightStart)
            val nextSwitch = if (isDay) nightStart else dayStart
            return AutoThemeEvaluation(
                isAutoActive = true,
                mode = AutoThemeMode.TIME,
                phase = if (isDay) "day" else "night",
                targetTheme = if (isDay) config.dayTheme else config.nightTheme,
                source = "schedule",
                reason = if (isDay) {
                    "Systemzeit (${config.dayStartTime}–${config.nightStartTime} Uhr): Tagphase aktiv."
                } else {
                    "Systemzeit (${config.nightStartTime}–${config.dayStartTime} Uhr): Nachtphase aktiv."
                },
                nextSwitchLabel = formatMinutesToHHMM(nextSwitch)
            )
        }

        val hasCoords = config.latitude != null && config.longitude != null
        val tzOffsetHours = cal.timeZone.getOffset(cal.timeInMillis) / 3_600_000.0
        val lat = config.latitude ?: 51.1
        val lon = config.longitude ?: (tzOffsetHours * 15.0).coerceIn(-180.0, 180.0)
        val solar = computeSolarTimes(cal, lat, lon)

        val isDay = when (solar.polarState) {
            "polar-day" -> true
            "polar-night" -> false
            else -> isWithinDayInterval(nowMinutes, solar.sunriseMinutes, solar.sunsetMinutes)
        }
        val nextLabel = if (solar.polarState == "normal") {
            if (isDay) solar.sunsetLabel else solar.sunriseLabel
        } else null
        val tzName = TimeZone.getDefault().id

        return AutoThemeEvaluation(
            isAutoActive = true,
            mode = AutoThemeMode.LOCATION,
            phase = if (isDay) "day" else "night",
            targetTheme = if (isDay) config.dayTheme else config.nightTheme,
            source = if (hasCoords) "gps" else "timezone-fallback",
            sunriseLabel = solar.sunriseLabel,
            sunsetLabel = solar.sunsetLabel,
            nextSwitchLabel = nextLabel,
            reason = if (hasCoords) {
                val label = config.locationLabel ?: "${"%.2f".format(lat)}°, ${"%.2f".format(lon)}°"
                if (isDay) "Standort ($label): Tageslicht bis ${solar.sunsetLabel}."
                else "Standort ($label): Nach Sonnenuntergang aktiv bis ${solar.sunriseLabel}."
            } else {
                if (isDay) "Standort-Fallback ($tzName): Tageslicht bis ca. ${solar.sunsetLabel}."
                else "Standort-Fallback ($tzName): Nachtphase bis ca. ${solar.sunriseLabel}."
            }
        )
    }
}
