package expo.modules.t3apkupdater

import android.app.ActivityManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import expo.modules.kotlin.Promise
import java.io.File
import java.util.concurrent.ConcurrentHashMap

internal object InstallSession {
  /** Writes the APK into a new session and commits it; the result arrives at InstallStatusReceiver. */
  fun commit(context: Context, apk: File, promise: Promise) {
    val installer = context.packageManager.packageInstaller
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
      setAppPackageName(context.packageName)
      setSize(apk.length())
      // Silent once "Install unknown apps" is on and UPDATE_PACKAGES_WITHOUT_USER_ACTION is declared.
      if (Build.VERSION.SDK_INT >= 31) {
        setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
      }
    }
    val sessionId = installer.createSession(params)
    InstallStatusReceiver.await(sessionId, promise)
    try {
      installer.openSession(sessionId).use { session ->
        apk.inputStream().use { input ->
          session.openWrite("base.apk", 0, apk.length()).use { output ->
            input.copyTo(output, 64 * 1024)
            session.fsync(output)
          }
        }
        val status = Intent(context, InstallStatusReceiver::class.java)
        // Mutable: the installer adds the status extras to this intent.
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
          (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
        session.commit(PendingIntent.getBroadcast(context, sessionId, status, flags).intentSender)
      }
    } catch (error: Exception) {
      InstallStatusReceiver.forget(sessionId)
      installer.abandonSession(sessionId)
      throw error
    }
  }
}

class InstallStatusReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val sessionId = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)
    val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
    val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
    if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
      // Android still wants a tap (no toggle yet, or a second update within its 30 s throttle).
      @Suppress("DEPRECATION")
      val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT) ?: return
      confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      // Android 14+ silently drops an activity start from the background; keep it for showPending.
      if (isForeground()) context.startActivity(confirm) else pendingConfirm = confirm
      return
    }
    pendingConfirm = null
    // On success Android kills the app right away, so this rarely runs; PackageReplacedReceiver follows.
    val promise = pending.remove(sessionId) ?: return
    when (status) {
      PackageInstaller.STATUS_SUCCESS -> promise.resolve("installed")
      PackageInstaller.STATUS_FAILURE_ABORTED -> {
        UpdatedNotification.forget(context)
        promise.reject("ABORTED", message ?: "The update was cancelled", null)
      }
      else -> {
        UpdatedNotification.forget(context)
        promise.reject("INSTALL_FAILED", message ?: "Android could not install the update ($status)", null)
      }
    }
  }

  companion object {
    private val pending = ConcurrentHashMap<Int, Promise>()

    @Volatile private var pendingConfirm: Intent? = null

    private fun isForeground(): Boolean {
      val info = ActivityManager.RunningAppProcessInfo()
      ActivityManager.getMyMemoryState(info)
      return info.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
    }

    /** Shows Android's install confirmation that arrived while the app was in the background. */
    internal fun showPending(context: Context): Boolean {
      val confirm = pendingConfirm ?: return false
      pendingConfirm = null
      context.startActivity(confirm)
      return true
    }

    internal fun await(sessionId: Int, promise: Promise) {
      pending[sessionId] = promise
    }

    internal fun forget(sessionId: Int) {
      pending.remove(sessionId)
    }
  }
}
