package de.entencenter.app.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.view.View
import android.widget.RemoteViews
import de.entencenter.app.R

class EntenLargeWidgetProvider : AppWidgetProvider() {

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
        private val ROW_CONTAINER_IDS = intArrayOf(
            R.id.large_row_1,
            R.id.large_row_2,
            R.id.large_row_3,
            R.id.large_row_4
        )
        private val ROW_BADGE_IDS = intArrayOf(
            R.id.large_row_1_badge,
            R.id.large_row_2_badge,
            R.id.large_row_3_badge,
            R.id.large_row_4_badge
        )
        private val ROW_TITLE_IDS = intArrayOf(
            R.id.large_row_1_title,
            R.id.large_row_2_title,
            R.id.large_row_3_title,
            R.id.large_row_4_title
        )
        private val ROW_SUBTITLE_IDS = intArrayOf(
            R.id.large_row_1_subtitle,
            R.id.large_row_2_subtitle,
            R.id.large_row_3_subtitle,
            R.id.large_row_4_subtitle
        )
        private val ROW_PROGRESS_IDS = intArrayOf(
            R.id.large_row_1_progress,
            R.id.large_row_2_progress,
            R.id.large_row_3_progress,
            R.id.large_row_4_progress
        )

        fun updateAppWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val views = RemoteViews(context.packageName, R.layout.widget_large)
            val snapshot = EntenWidgetStore.loadSnapshot(context)

            val combined = ArrayList<WidgetMediaItem>(4)
            val seenIds = HashSet<String>()
            for (item in snapshot.continueWatching) {
                if (seenIds.add(item.id)) combined.add(item)
                if (combined.size >= 4) break
            }
            if (combined.size < 4) {
                for (item in snapshot.movies) {
                    if (seenIds.add(item.id)) combined.add(item)
                    if (combined.size >= 4) break
                }
            }
            if (combined.size < 4) {
                for (item in snapshot.series) {
                    if (seenIds.add(item.id)) combined.add(item)
                    if (combined.size >= 4) break
                }
            }

            val statsText = if (snapshot.totalCount > 0) {
                "${snapshot.totalCount} Titel · ${snapshot.continueWatching.size} Weiter schauen"
            } else {
                "NAS-Mediathek Übersicht"
            }
            views.setTextViewText(R.id.large_widget_stats, statsText)

            val openIntent = EntenWidgetStore.buildOpenAppPendingIntent(
                context = context,
                requestCode = 3100 + appWidgetId
            )
            views.setOnClickPendingIntent(R.id.large_widget_open_btn, openIntent)
            views.setOnClickPendingIntent(R.id.large_widget_header_area, openIntent)

            if (combined.isEmpty()) {
                views.setViewVisibility(R.id.large_widget_empty, View.VISIBLE)
                views.setOnClickPendingIntent(R.id.large_widget_empty, openIntent)
                for (rowId in ROW_CONTAINER_IDS) {
                    views.setViewVisibility(rowId, View.GONE)
                }
            } else {
                views.setViewVisibility(R.id.large_widget_empty, View.GONE)
                for (i in 0 until ROW_CONTAINER_IDS.size) {
                    if (i < combined.size) {
                        val item = combined[i]
                        views.setViewVisibility(ROW_CONTAINER_IDS[i], View.VISIBLE)
                        views.setTextViewText(
                            ROW_BADGE_IDS[i],
                            EntenWidgetStore.formatKindLabel(item.kind)
                        )
                        views.setTextViewText(ROW_TITLE_IDS[i], item.title)
                        val sub = if (item.progressPct > 0) {
                            "${item.subtitle.ifBlank { "Fortsetzen" }} · ${item.progressPct}%"
                        } else {
                            item.subtitle.ifBlank { "Bereit zum Abspielen" }
                        }
                        views.setTextViewText(ROW_SUBTITLE_IDS[i], sub)
                        if (item.progressPct > 0) {
                            views.setViewVisibility(ROW_PROGRESS_IDS[i], View.VISIBLE)
                            views.setProgressBar(ROW_PROGRESS_IDS[i], 100, item.progressPct, false)
                        } else {
                            views.setViewVisibility(ROW_PROGRESS_IDS[i], View.GONE)
                        }
                        val rowIntent = EntenWidgetStore.buildPlayMediaPendingIntent(
                            context = context,
                            mediaId = item.id,
                            requestCode = 3200 + appWidgetId * 10 + i
                        )
                        views.setOnClickPendingIntent(ROW_CONTAINER_IDS[i], rowIntent)
                    } else {
                        views.setViewVisibility(ROW_CONTAINER_IDS[i], View.GONE)
                    }
                }
            }

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
