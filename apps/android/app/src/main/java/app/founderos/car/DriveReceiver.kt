package app.founderos.car

import android.Manifest
import android.bluetooth.BluetoothDevice
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import android.os.Build
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import java.util.concurrent.atomic.AtomicBoolean
import java.util.UUID
import kotlin.concurrent.thread

/** The picked car's Bluetooth connect and disconnect become drives. Locations go to the BFF only. */
class DriveReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        // Exported receiver: an explicit intent from another app can carry any action, so drop anything but the ACL ones.
        val connected = DriveEvents.carEventFrom(intent.action) ?: return
        @Suppress("DEPRECATION")
        val address = intent.getParcelableExtra<BluetoothDevice>(BluetoothDevice.EXTRA_DEVICE)?.address ?: return
        val app = context.applicationContext
        if (!DriveEvents.isCar(Settings.carAddress(app), address)) return
        val pending = goAsync()
        // The fix may take up to 20 s, so the receiver stays open (goAsync) and the main thread is never blocked.
        // Every path, including the timeout, reaches the callback once, and the callback always finishes `pending`.
        try {
            fix(app, connected) { loc ->
                thread(name = "drive-event") {
                    try {
                        handle(app, address, connected, loc)
                    } finally {
                        pending.finish()
                    }
                }
            }
        } catch (e: Exception) {
            pending.finish()
            throw e
        }
    }

    private fun handle(app: Context, address: String, connected: Boolean, loc: Loc?) {
        val wasOpen = Settings.openDrive(app) != null
        val step = DriveEvents.reduce(Settings.openDrive(app), Settings.carAddress(app), address, connected, System.currentTimeMillis(), loc) { UUID.randomUUID().toString() }
        Settings.setOpenDrive(app, step.open)
        DriveBriefSpeaker.onCarEvent(app, connected)
        val drive = step.post ?: return
        Settings.setPending(app, Settings.pending(app).filter { it.id != drive.id } + drive)
        if (!Settings.isConfigured(app)) return
        flush(app)
        if (!connected) DriveBriefSpeaker.onDriveEnd(app, drive.id, closedOpenDrive = wasOpen)
    }

    companion object {
        /** Sends every waiting drive; one the BFF refused with a 4xx is dropped, one that failed to connect stays for the next event. */
        fun flush(app: Context) {
            val bff = Bff(Settings.bffUrl(app))
            val keep = Settings.pending(app).filter { d ->
                val out = bff.trip(d)
                !out.ok && (out.status == 0 || out.status >= 500)
            }
            Settings.setPending(app, keep)
        }

        /**
         * Calls done exactly once with a fresh place or null. A connect uses only a fresh last-known fix.
         * A disconnect asks for a new fix (API 30+, 20 s timeout) and falls back to a fresh last-known one.
         * A fix older than 10 minutes is never used: no place is better than a wrong one.
         */
        fun fix(c: Context, connected: Boolean, done: (Loc?) -> Unit) {
            val lm = c.getSystemService(Context.LOCATION_SERVICE) as LocationManager
            if (c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) return done(null)
            val known = freshLastKnown(lm)
            val provider = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER).firstOrNull { safe { lm.isProviderEnabled(it) } == true }
            if (connected || Build.VERSION.SDK_INT < Build.VERSION_CODES.R || provider == null) return done(known)
            val once = AtomicBoolean(false)
            fun finish(l: Loc?) { if (once.compareAndSet(false, true)) done(l ?: known) }
            val cancel = CancellationSignal()
            val handler = Handler(Looper.getMainLooper())
            val timeout = Runnable { cancel.cancel(); finish(null) }
            handler.postDelayed(timeout, DriveEvents.FIX_TIMEOUT_MS)
            try {
                lm.getCurrentLocation(provider, cancel, { r -> handler.post(r) }) { l ->
                    handler.removeCallbacks(timeout)
                    finish(l?.takeIf { DriveEvents.freshEnough(it.time, System.currentTimeMillis()) }?.let { Loc(it.latitude, it.longitude) })
                }
            } catch (e: SecurityException) { // allow-failopen: permission revoked mid-call; no place is stored, never a wrong one
                handler.removeCallbacks(timeout)
                finish(null)
            }
        }

        private fun freshLastKnown(lm: LocationManager): Loc? {
            val now = System.currentTimeMillis()
            return try {
                lm.getProviders(true).mapNotNull { lm.getLastKnownLocation(it) }
                    .filter { DriveEvents.freshEnough(it.time, now) }
                    .maxByOrNull { it.time }?.let { Loc(it.latitude, it.longitude) }
            } catch (e: SecurityException) { // allow-failopen: permission revoked; null means no place is stored
                null
            }
        }

        private fun <T> safe(f: () -> T): T? = try { f() } catch (e: IllegalArgumentException) { null } // allow-failopen: provider unknown to this phone; treated as not enabled, so no fresh fix is requested
    }
}
