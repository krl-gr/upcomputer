package expo.modules.t3apkupdater

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * Android kills the app when its update installs, and Android 16 blocks it from reopening itself
 * (BAL_BLOCK), so the new version posts "Updated. Tap to open" instead (D3 on task-f6794cfd).
 * Only after our own install of that exact build, so a manual or store update shows nothing.
 */
internal object UpdatedNotification {
  private const val PREFS = "t3_apk_updater"
  private const val TARGET = "targetVersionCode"
  private const val CHANNEL_ID = "app-updates"
  private const val NOTIFICATION_ID = 0x7570

  fun remember(context: Context, targetVersionCode: Long, labels: Map<String, String>) {
    val appName = context.applicationInfo.loadLabel(context.packageManager).toString()
    prefs(context).edit()
      .putLong(TARGET, targetVersionCode)
      .putString("title", labels["title"] ?: "$appName updated")
      .putString("body", labels["body"] ?: "Tap to open")
      .putString("channel", labels["channel"] ?: "App updates")
      .commit()
  }

  fun forget(context: Context) {
    prefs(context).edit().clear().commit()
  }

  fun postIfExpected(context: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val prefs = prefs(context)
    val target = prefs.getLong(TARGET, -1)
    val installed = ApkUpdater.versionCode(ApkUpdater.installedInfo(context))
    if (target != installed) return
    val title = prefs.getString("title", null) ?: return
    val body = prefs.getString("body", null) ?: return
    val channelName = prefs.getString("channel", null) ?: return
    forget(context)
    val open = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
    val manager = context.getSystemService(NotificationManager::class.java)
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL_ID, channelName, NotificationManager.IMPORTANCE_HIGH)
    )
    manager.notify(
      NOTIFICATION_ID,
      Notification.Builder(context, CHANNEL_ID)
        .setSmallIcon(smallIcon(context))
        .setContentTitle(title)
        .setContentText(body)
        .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE))
        .setAutoCancel(true)
        .build()
    )
  }

  // expo-notifications generates notification_icon from the app config's notification artwork.
  private fun smallIcon(context: Context): Int =
    context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
      .takeIf { it != 0 } ?: android.R.drawable.stat_sys_download_done

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}

class PackageReplacedReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) UpdatedNotification.postIfExpected(context)
  }
}
