package xyz.meerafoodi.rider

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File

class MainActivity : FlutterActivity() {
    private val channelName = "xyz.meerafoodi.rider/installer"
    private val ringtoneChannelName = "xyz.meerafoodi.rider/ringtone"
    private val permissionsChannelName = "xyz.meerafoodi.rider/permissions"
    private var ringPlayer: MediaPlayer? = null
    private var ringVibrator: Vibrator? = null
    private var pendingNotificationResult: MethodChannel.Result? = null
    private var pendingBackgroundResult: MethodChannel.Result? = null

    private companion object {
        const val REQ_BACKGROUND_LOCATION = 4101
        const val REQ_NOTIFICATIONS = 4102
        // Same channel id the geolocator plugin uses for its foreground service
        // notification. Pre-creating it with IMPORTANCE_LOW keeps it visible but
        // silent (no sound/vibration) and battery-friendly.
        const val LOCATION_CHANNEL_ID = "geolocator_channel_01"
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java)
            val offers = NotificationChannel("meera_updates", "Meera Foodi Rider offers", NotificationManager.IMPORTANCE_HIGH)
            offers.description = "New ride, parcel and delivery requests"
            manager?.createNotificationChannel(offers)
            val live = NotificationChannel(
                LOCATION_CHANNEL_ID,
                "Meera Foodi Rider — live location",
                NotificationManager.IMPORTANCE_LOW,
            )
            live.description = "Shown while you are online or on an active trip so customers can follow your live location."
            live.setSound(null, null)
            live.enableVibration(false)
            live.lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            manager?.createNotificationChannel(live)
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, ringtoneChannelName).setMethodCallHandler { call, result ->
            when (call.method) {
                "start" -> {
                    startOfferAlert()
                    result.success(true)
                }
                "stop" -> {
                    stopOfferAlert()
                    result.success(true)
                }
                else -> result.notImplemented()
            }
        }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, permissionsChannelName).setMethodCallHandler { call, result ->
            when (call.method) {
                "status" -> result.success(permissionStatus())
                "requestBackgroundLocation" -> requestBackgroundLocation(result)
                "requestNotifications" -> requestNotifications(result)
                "openInstallSettings" -> {
                    openInstallSettings()
                    result.success(true)
                }
                "openAppSettings" -> {
                    openAppDetails()
                    result.success(true)
                }
                "openNotificationSettings" -> {
                    try {
                        val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        intent.putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        startActivity(intent)
                    } catch (e: Exception) {
                        openAppDetails()
                    }
                    result.success(true)
                }
                "openLocationSettings" -> {
                    try {
                        startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    } catch (e: Exception) {
                        // Ignore: the system location settings page is unavailable.
                    }
                    result.success(true)
                }
                else -> result.notImplemented()
            }
        }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, channelName).setMethodCallHandler { call, result ->
            when (call.method) {
                "canInstall" -> result.success(canInstall())
                "installApk" -> {
                    val path = call.argument<String>("path")
                    if (path.isNullOrEmpty()) {
                        result.success("missing_path")
                        return@setMethodCallHandler
                    }
                    try {
                        val file = File(path)
                        if (!file.exists()) {
                            result.success("missing_file")
                            return@setMethodCallHandler
                        }
                        if (!canInstall()) {
                            val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName"))
                            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            startActivity(intent)
                            result.success("permission_required")
                            return@setMethodCallHandler
                        }
                        val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
                        val intent = Intent(Intent.ACTION_VIEW).apply {
                            setDataAndType(uri, "application/vnd.android.package-archive")
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        startActivity(intent)
                        result.success("started")
                    } catch (e: Exception) {
                        result.success("error")
                    }
                }
                else -> result.notImplemented()
            }
        }
    }

    private fun canInstall(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls()

    private fun granted(permission: String): Boolean =
        ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

    private fun notificationsEnabled(): Boolean {
        val manager = getSystemService(NotificationManager::class.java)
        return manager?.areNotificationsEnabled() ?: true
    }

    private fun permissionStatus(): Map<String, Boolean> = mapOf(
        "fineLocation" to granted(Manifest.permission.ACCESS_FINE_LOCATION),
        "coarseLocation" to granted(Manifest.permission.ACCESS_COARSE_LOCATION),
        "backgroundLocation" to (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || granted(Manifest.permission.ACCESS_BACKGROUND_LOCATION)),
        "notifications" to notificationsEnabled(),
        "canInstall" to canInstall(),
    )

    /**
     * Android 10 asks for ACCESS_BACKGROUND_LOCATION with a normal dialog; on
     * Android 11+ the system only allows "Allow all the time" from the app's
     * settings page, so open that page and let Dart re-check on resume.
     * The method result is completed from onRequestPermissionsResult so Dart
     * sees the user's actual answer on Android 10.
     */
    private fun requestBackgroundLocation(result: MethodChannel.Result) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || granted(Manifest.permission.ACCESS_BACKGROUND_LOCATION)) {
            result.success("granted")
            return
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            openAppDetails()
            result.success("settings")
            return
        }
        pendingBackgroundResult?.success("cancelled")
        pendingBackgroundResult = result
        ActivityCompat.requestPermissions(
            this,
            arrayOf(Manifest.permission.ACCESS_BACKGROUND_LOCATION),
            REQ_BACKGROUND_LOCATION,
        )
    }

    /**
     * Android 13+ asks for POST_NOTIFICATIONS with a standard runtime dialog.
     * The response is delivered from onRequestPermissionsResult.
     */
    private fun requestNotifications(result: MethodChannel.Result) {
        if (notificationsEnabled()) {
            result.success(true)
            return
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            pendingNotificationResult?.success(false)
            pendingNotificationResult = result
            ActivityCompat.requestPermissions(
                this,
                arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                REQ_NOTIFICATIONS,
            )
            return
        }
        result.success(false)
    }

    private fun openAppDetails() {
        try {
            val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(intent)
        } catch (e: Exception) {
            // Ignore: settings page unavailable.
        }
    }

    private fun openInstallSettings() {
        try {
            val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName"))
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(intent)
        } catch (e: Exception) {
            openAppDetails()
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        when (requestCode) {
            REQ_BACKGROUND_LOCATION -> {
                val granted = granted(Manifest.permission.ACCESS_BACKGROUND_LOCATION)
                pendingBackgroundResult?.success(if (granted) "granted" else "denied")
                pendingBackgroundResult = null
            }
            REQ_NOTIFICATIONS -> {
                val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED && notificationsEnabled()
                pendingNotificationResult?.success(granted)
                pendingNotificationResult = null
            }
        }
    }

    /**
     * Loops the original Meera Foodi Rider request tone (bundled WAV) on the
     * notification-ringtone stream and vibrates in a repeating pulse while an
     * incoming request offer is counting down. Called only in the foreground.
     */
    private fun startOfferAlert() {
        if (ringPlayer == null) {
            try {
                val afd = assets.openFd("flutter_assets/assets/sounds/offer_ring.wav")
                val mp = MediaPlayer()
                mp.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
                afd.close()
                mp.setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                mp.isLooping = true
                mp.prepare()
                mp.start()
                ringPlayer = mp
            } catch (e: Exception) {
                ringPlayer = null
            }
        }
        if (ringVibrator == null) {
            try {
                val vib: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
                } else {
                    @Suppress("DEPRECATION")
                    getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                }
                if (vib != null && vib.hasVibrator()) {
                    val pattern = longArrayOf(0, 550, 350, 550, 900)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        vib.vibrate(VibrationEffect.createWaveform(pattern, 0))
                    } else {
                        @Suppress("DEPRECATION")
                        vib.vibrate(pattern, 0)
                    }
                    ringVibrator = vib
                }
            } catch (e: Exception) {
                ringVibrator = null
            }
        }
    }

    private fun stopOfferAlert() {
        try {
            ringPlayer?.let {
                if (it.isPlaying) it.stop()
                it.release()
            }
        } catch (e: Exception) {
            // Player already released.
        }
        ringPlayer = null
        try {
            ringVibrator?.cancel()
        } catch (e: Exception) {
            // Vibrator unavailable.
        }
        ringVibrator = null
    }

    override fun onDestroy() {
        stopOfferAlert()
        super.onDestroy()
    }
}
