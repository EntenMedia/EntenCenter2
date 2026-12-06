package de.entencenter.app.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.view.View
import android.widget.RemoteViews
import de.entencenter.app.R

class EntenCategoryWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId)
        }
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        super.onDeleted(context, appWidgetIds)
        for (appWidgetId in appWidgetIds) {
            EntenWidgetStore.clearCategoryMode(context, appWidgetId)
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action != ACTION_SET_WIDGET_CATEGORY) return
        val appWidgetId = intent.getIntExtra(
            AppWidgetManager.EXTRA_APPWIDGET_ID,
            AppWidgetManager.INVALID_APPWIDGET_ID
        )
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return
        val mode = intent.getStringExtra(EXTRA_CATEGORY_MODE) ?: return

        EntenWidgetStore.setCategoryMode(context, appWidgetId, mode)
        val mgr = AppWidgetManager.getInstance(context.applicationContext)
        updateAppWidget(context.applicationContext, mgr, appWidgetId)
    }

    companion object {
        const val ACTION_SET_WIDGET_CATEGORY = "de.entencenter.app.widget.SET_CATEGORY"
        private const val EXTRA_CATEGORY_MODE = "category_mode"

        private val ROW_CONTAINER_IDS = intArrayOf(
            R.id.cat_row_1,
            R.id.cat_row_2,
            R.id.cat_row_3
        )
        private val ROW_TITLE_IDS = intArrayOf(
            R.id.cat_row_1_title,
            R.id.cat_row_2_title,
            R.id.cat_row_3_title
        )
        private val ROW_SUBTITLE_IDS = intArrayOf(
            R.id.cat_row_1_subtitle,
            R.id.cat_row_2_subtitle,
            R.id.cat_row_3_subtitle
        )
        private val ROW_PROGRESS_IDS = intArrayOf(
            R.id.cat_row_1_progress,
            R.id.cat_row_2_progress,
            R.id.cat_row_3_progress
        )

        private val COLOR_ACTIVE_TEXT = Color.parseColor("#0B0E14")
        private val COLOR_INACTIVE_TEXT = Color.parseColor("#CBD5E1")

        private fun buildCategorySwitchPendingIntent(
            context: Context,
            appWidgetId: Int,
            mode: String,
            requestCode: Int
        ): PendingIntent {
            val intent = Intent(context, EntenCategoryWidgetProvider::class.java).apply {
                action = ACTION_SET_WIDGET_CATEGORY
                setPackage(context.packageName)
                putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
                putExtra(EXTRA_CATEGORY_MODE, mode)
            }
            return PendingIntent.getBroadcast(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        private fun styleTab(
            views: RemoteViews,
            viewId: Int,
            isActive: Boolean
        ) {
            views.setInt(
                viewId,
                "setBackgroundResource",
                if (isActive) R.drawable.widget_btn_amber_bg else R.drawable.widget_btn_dark_bg
            )
            views.setTextColor(
                viewId,
                if (isActive) COLOR_ACTIVE_TEXT else COLOR_INACTIVE_TEXT
            )
        }

        fun updateAppWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val views = RemoteViews(context.packageName, R.layout.widget_category)
            val snapshot = EntenWidgetStore.loadSnapshot(context)
            val activeMode = EntenWidgetStore.getCategoryMode(context, appWidgetId)

            styleTab(views, R.id.cat_tab_continue, activeMode == EntenWidgetStore.MODE_CONTINUE)
            styleTab(views, R.id.cat_tab_movies, activeMode == EntenWidgetStore.MODE_MOVIES)
            styleTab(views, R.id.cat_tab_series, activeMode == EntenWidgetStore.MODE_SERIES)

            views.setOnClickPendingIntent(
                R.id.cat_tab_continue,
                buildCategorySwitchPendingIntent(
                    context,
                    appWidgetId,
                    EntenWidgetStore.MODE_CONTINUE,
                    5100 + appWidgetId * 10 + 1
                )
            )
            views.setOnClickPendingIntent(
                R.id.cat_tab_movies,
                buildCategorySwitchPendingIntent(
                    context,
                    appWidgetId,
                    EntenWidgetStore.MODE_MOVIES,
                    5100 + appWidgetId * 10 + 2
                )
            )
            views.setOnClickPendingIntent(
                R.id.cat_tab_series,
                buildCategorySwitchPendingIntent(
                    context,
                    appWidgetId,
                    EntenWidgetStore.MODE_SERIES,
                    5100 + appWidgetId * 10 + 3
                )
            )

            val openIntent = EntenWidgetStore.buildOpenAppPendingIntent(
                context = context,
                requestCode = 5000 + appWidgetId
            )
            views.setOnClickPendingIntent(R.id.cat_widget_open_btn, openIntent)

            val items = when (activeMode) {
                EntenWidgetStore.MODE_MOVIES -> snapshot.movies
                EntenWidgetStore.MODE_SERIES -> snapshot.series
                else -> snapshot.continueWatching
            }

            if (items.isEmpty()) {
                val emptyText = when (activeMode) {
                    EntenWidgetStore.MODE_MOVIES -> "Keine Filme synchronisiert – App öffnen"
                    EntenWidgetStore.MODE_SERIES -> "Keine Serien synchronisiert – App öffnen"
                    else -> "Keine angefangenen Titel – App öffnen"
                }
                views.setTextViewText(R.id.cat_widget_empty, emptyText)
                views.setViewVisibility(R.id.cat_widget_empty, View.VISIBLE)
                views.setOnClickPendingIntent(R.id.cat_widget_empty, openIntent)
                for (rowId in ROW_CONTAINER_IDS) {
                    views.setViewVisibility(rowId, View.GONE)
                }
            } else {
                views.setViewVisibility(R.id.cat_widget_empty, View.GONE)
                for (i in 0 until ROW_CONTAINER_IDS.size) {
                    if (i < items.size) {
                        val item = items[i]
                        views.setViewVisibility(ROW_CONTAINER_IDS[i], View.VISIBLE)
                        views.setTextViewText(ROW_TITLE_IDS[i], item.title)
                        val sub = if (item.progressPct > 0) {
                            "${item.subtitle.ifBlank { EntenWidgetStore.formatKindLabel(item.kind) }} · ${item.progressPct}%"
                        } else {
                            item.subtitle.ifBlank { EntenWidgetStore.formatKindLabel(item.kind) }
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
                            requestCode = 5200 + appWidgetId * 10 + i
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
