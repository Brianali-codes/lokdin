package com.lokdin.audio

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

class LokdinWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (widgetId in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.lokdin_widget)
            views.setOnClickPendingIntent(R.id.widget_btn_prev, actionIntent(context, ACTION_PREV, 1))
            views.setOnClickPendingIntent(R.id.widget_btn_play, actionIntent(context, ACTION_TOGGLE, 2))
            views.setOnClickPendingIntent(R.id.widget_btn_next, actionIntent(context, ACTION_NEXT, 3))
            appWidgetManager.updateAppWidget(widgetId, views)
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        when (intent.action) {
            ACTION_TOGGLE -> LokdinPlaybackService.togglePlayPause(context)
            ACTION_NEXT -> LokdinPlaybackService.skipNext(context)
            ACTION_PREV -> LokdinPlaybackService.skipPrevious(context)
        }
    }

    private fun actionIntent(context: Context, action: String, reqCode: Int): PendingIntent {
        val intent = Intent(context, LokdinWidgetProvider::class.java).apply {
            this.action = action
        }
        return PendingIntent.getBroadcast(
            context,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    companion object {
        const val ACTION_TOGGLE = "com.lokdin.audio.WIDGET_TOGGLE"
        const val ACTION_NEXT = "com.lokdin.audio.WIDGET_NEXT"
        const val ACTION_PREV = "com.lokdin.audio.WIDGET_PREV"
    }
}