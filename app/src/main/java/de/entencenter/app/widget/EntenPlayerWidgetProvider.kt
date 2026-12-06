package de.entencenter.app.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import de.entencenter.app.MainActivity
import de.entencenter.app.R

class EntenPlayerWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId)
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action != ACTION_WIDGET_PLAYER_CMD) return
        val cmd = intent.getStringExtra(EXTRA_WIDGET_CMD) ?: return
        if (cmd !in ALLOWED_CMDS) return

        val appContext = context.applicationContext
        if (MainActivity.isMainActivityAlive) {
            // App läuft bereits im Speicher: Befehl direkt an MediaSession/WebView-Steuerung weiterleiten
            val controlIntent = Intent(MainActivity.ACTION_MEDIA_CONTROL)
                .setPackage(appContext.packageName)
                .putExtra(MainActivity.EXTRA_MEDIA_CMD, cmd)
            appContext.sendBroadcast(controlIntent)

            if (cmd == "toggle" || cmd == "play" || cmd == "pause") {
                val prevState = EntenWidgetStore.loadPlayerState(appContext)
                val nextPlaying = when (cmd) {
                    "play" -> true
                    "pause" -> false
                    else -> !prevState.isPlaying
                }
                EntenWidgetStore.setOptimisticPlaying(appContext, nextPlaying)
            }
        } else {
            // App-Prozess war beendet: App öffnen (falls bekannter Titel vorhanden, direkt starten)
            val playerState = EntenWidgetStore.loadPlayerState(appContext)
            val launchIntent = if (playerState.mediaId.isNotBlank()) {
                Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse("entencenter://play?mediaId=${Uri.encode(playerState.mediaId)}"),
                    appContext,
                    MainActivity::class.java
                )
            } else {
                Intent(appContext, MainActivity::class.java).apply {
                    action = Intent.ACTION_MAIN
                    addCategory(Intent.CATEGORY_LAUNCHER)
                }
            }
            launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            appContext.startActivity(launchIntent)
        }
    }

    companion object {
        const val ACTION_WIDGET_PLAYER_CMD = "de.entencenter.app.widget.PLAYER_CMD"
        private const val EXTRA_WIDGET_CMD = "widget_cmd"
        private val ALLOWED_CMDS = setOf("prev", "toggle", "play", "pause", "next")

        private fun buildControlPendingIntent(
            context: Context,
            cmd: String,
            requestCode: Int
        ): PendingIntent {
            val intent = Intent(context, EntenPlayerWidgetProvider::class.java).apply {
                action = ACTION_WIDGET_PLAYER_CMD
                setPackage(context.packageName)
                putExtra(EXTRA_WIDGET_CMD, cmd)
            }
            return PendingIntent.getBroadcast(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        fun updateAppWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val views = RemoteViews(context.packageName, R.layout.widget_player)
            val state = EntenWidgetStore.loadPlayerState(context)

            val statusLabel = when {
                state.isPlaying -> "WIEDERGABE LÄUFT"
                state.mediaId.isNotBlank() -> "PAUSIERT"
                else -> "PLAYER BEREIT"
            }
            views.setTextViewText(R.id.player_widget_status, statusLabel)
            views.setTextViewText(R.id.player_widget_title, state.title)
            views.setTextViewText(
                R.id.player_widget_subtitle,
                state.subtitle.ifBlank { "Tippen zum Öffnen des Players" }
            )

            val progressPct = if (state.durationSec > 1.0) {
                ((state.positionSec / state.durationSec) * 100.0).toInt().coerceIn(0, 100)
            } else {
                0
            }
            if (state.durationSec > 1.0) {
                views.setViewVisibility(R.id.player_widget_progress, View.VISIBLE)
                views.setProgressBar(R.id.player_widget_progress, 100, progressPct, false)
            } else {
                views.setViewVisibility(R.id.player_widget_progress, View.GONE)
            }

            views.setImageViewResource(
                R.id.player_btn_play_pause,
                if (state.isPlaying) R.drawable.ic_widget_pause else R.drawable.ic_widget_play
            )
            views.setContentDescription(
                R.id.player_btn_play_pause,
                if (state.isPlaying) "Pause" else "Abspielen"
            )

            val infoIntent = if (state.mediaId.isNotBlank() && !MainActivity.isMainActivityAlive) {
                EntenWidgetStore.buildPlayMediaPendingIntent(
                    context = context,
                    mediaId = state.mediaId,
                    requestCode = 4100 + appWidgetId
                )
            } else {
                EntenWidgetStore.buildOpenAppPendingIntent(
                    context = context,
                    requestCode = 4100 + appWidgetId
                )
            }
            views.setOnClickPendingIntent(R.id.player_widget_info_area, infoIntent)

            views.setOnClickPendingIntent(
                R.id.player_btn_prev,
                buildControlPendingIntent(context, "prev", 4200 + appWidgetId * 10 + 1)
            )
            views.setOnClickPendingIntent(
                R.id.player_btn_play_pause,
                buildControlPendingIntent(context, "toggle", 4200 + appWidgetId * 10 + 2)
            )
            views.setOnClickPendingIntent(
                R.id.player_btn_next,
                buildControlPendingIntent(context, "next", 4200 + appWidgetId * 10 + 3)
            )

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
