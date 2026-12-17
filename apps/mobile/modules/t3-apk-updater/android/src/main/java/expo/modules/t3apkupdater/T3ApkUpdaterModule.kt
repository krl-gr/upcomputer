package expo.modules.t3apkupdater

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * Updates the GitHub APK of the app in place: a PackageInstaller session that needs no tap once
 * the user has allowed "Install unknown apps" for us (proof: research/android-self-update).
 * A Google Play build must not use this; it does not declare the permissions, so isSupported()
 * is false there.
 */
class T3ApkUpdaterModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("NO_CONTEXT", "No Android context", null)

  override fun definition() = ModuleDefinition {
    Name("T3ApkUpdater")

    Function("isSupported") { ApkUpdater.isSupported(context) }

    Function("canRequestInstalls") {
      Build.VERSION.SDK_INT < 26 || context.packageManager.canRequestPackageInstalls()
    }

    // D4: Android's "Allow from this source" toggle for our package, the one screen we cannot skip.
    Function("openInstallSettings") {
      try {
        context.startActivity(
          Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
        true
      } catch (_: ActivityNotFoundException) {
        false
      }
    }

    Function("showPendingInstall") { InstallStatusReceiver.showPending(context) }

    Function("installedVersionCode") { ApkUpdater.versionCode(ApkUpdater.installedInfo(context)).toDouble() }

    AsyncFunction("install") { path: String, labels: Map<String, String>?, promise: Promise ->
      ApkUpdater.install(context, File(path.removePrefix("file://")), labels.orEmpty(), promise)
    }
  }
}

internal object ApkUpdater {
  private const val UPDATE_WITHOUT_USER_ACTION = "android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION"

  fun installedInfo(context: Context): PackageInfo =
    context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS)

  @Suppress("DEPRECATION")
  fun versionCode(info: PackageInfo): Long =
    if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()

  // Below Android 8 installs from unknown sources are one global switch; not worth supporting.
  fun isSupported(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < 26) return false
    val requested = installedInfo(context).requestedPermissions.orEmpty()
    return Manifest.permission.REQUEST_INSTALL_PACKAGES in requested && UPDATE_WITHOUT_USER_ACTION in requested
  }

  fun install(context: Context, apk: File, labels: Map<String, String>, promise: Promise) {
    if (!isSupported(context)) {
      promise.reject("NOT_SUPPORTED", "This build cannot update itself", null)
      return
    }
    val archive = context.packageManager.getPackageArchiveInfo(apk.path, 0)
    if (archive == null || archive.packageName != context.packageName) {
      promise.reject("INVALID_APK", "The download is not an update of this app", null)
      return
    }
    // versionCode is the build time, so a build made earlier is a downgrade Android refuses.
    val target = versionCode(archive)
    if (target <= versionCode(installedInfo(context))) {
      promise.reject("NOT_NEWER", "The download is not newer than the installed app", null)
      return
    }
    try {
      UpdatedNotification.remember(context, target, labels)
      InstallSession.commit(context, apk, promise)
    } catch (error: Exception) {
      UpdatedNotification.forget(context)
      promise.reject("INSTALL_FAILED", error.message ?: error.toString(), error)
    }
  }
}
