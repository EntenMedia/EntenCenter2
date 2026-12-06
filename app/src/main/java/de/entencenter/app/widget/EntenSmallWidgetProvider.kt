package de.entencenter.app.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.view.View
import android.widget.RemoteViews
import de.entencenter.app.R

class EntenSmallWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId)
        }
    }

    companion object {
        fun updateAppWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val views = RemoteViews(context.packageName, R.layout.widget_small)
            val snapshot = EntenWidgetStore.loadSnapshot(context)

            val featured = snapshot.continueWatching.firstOrNull()
                ?: snapshot.movies.firstOrNull()
                ?: snapshot.series.firstOrNull()

            if (featured != null) {
                val badgeText = if (snapshot.continueWatching.isNotEmpty()) {
                    "WEITER SCHAUEN"
                } else {
                    "EMPFOHLEN"
                }
                views.setTextViewText(R.id.small_widget_badge, badgeText)
                views.setTextViewText(
                    R.id.small_widget_kind,
                    EntenWidgetStore.formatKindLabel(featured.kind)
                )
                views.setViewVisibility(R.id.small_widget_kind, View.VISIBLE)
                views.setTextViewText(R.id.small_widget_title, featured.title)
                views.setTextViewText(
                    R.id.small_widget_subtitle,
                    featured.subtitle.ifBlank { "Tippen zum Abspielen" }
                )
                if (featured.progressPct > 0) {
                    views.setViewVisibility(R.id.small_widget_progress, View.VISIBLE)
                    views.setProgressBar(R.id.small_widget_progress, 100, featured.progressPct, false)
                } else {
                    views.setViewVisibility(R.id.small_widget_progress, View.GONE)
                }

                val launchIntent = EntenWidgetStore.buildPlayMediaPendingIntent(
                    context = context,
                    mediaId = featured.id,
                    requestCode = 2100 + appWidgetId
                )
                views.setOnClickPendingIntent(R.id.small_widget_root, launchIntent)
                views.setOnClickPendingIntent(R.id.small_widget_play_btn, launchIntent)
            } else {
                views.setTextViewText(R.id.small_widget_badge, "ENTENCENTER")
                views.setViewVisibility(R.id.small_widget_kind, View.GONE)
                views.setTextViewText(R.id.small_widget_title, "Mediathek öffnen")
                views.setTextViewText(
                    R.id.small_widget_subtitle,
                    "Noch kein aktiver Verlauf geladen"
                )
                views.setViewVisibility(R.id.small_widget_progress, View.GONE)

                val openIntent = EntenWidgetStore.buildOpenAppPendingIntent(
                    context = context,
                    requestCode = 2100 + appWidgetId
                )
                views.setOnClickPendingIntent(R.id.small_widget_root, openIntent)
                views.setOnClickPendingIntent(R.id.small_widget_play_btn, openIntent)
            }

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
