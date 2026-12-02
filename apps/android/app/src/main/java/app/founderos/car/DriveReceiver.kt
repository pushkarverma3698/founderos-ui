package app.founderos.car

import android.Manifest
import android.bluetooth.BluetoothDevice
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import java.util.UUID
import kotlin.concurrent.thread

/** The picked car's Bluetooth connect and disconnect become drives. Locations go to the BFF only. */
class DriveReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val connected = when (intent.action) {
            BluetoothDevice.ACTION_ACL_CONNECTED -> true
            BluetoothDevice.ACTION_ACL_DISCONNECTED -> false
            else -> return
        }
        @Suppress("DEPRECATION")
        val address = intent.getParcelableExtra<BluetoothDevice>(BluetoothDevice.EXTRA_DEVICE)?.address ?: return
        val app = context.applicationContext
        if (!DriveEvents.isCar(Settings.carAddress(app), address)) return
        val step = DriveEvents.reduce(Settings.openDrive(app), Settings.carAddress(app), address, connected, System.currentTimeMillis(), lastLocation(app)) { UUID.randomUUID().toString() }
        Settings.setOpenDrive(app, step.open)
        DriveBriefSpeaker.onCarEvent(app, connected)
        val drive = step.post ?: return
        Settings.setPending(app, Settings.pending(app).filter { it.id != drive.id } + drive)
        if (!Settings.isConfigured(app)) return
        val pending = goAsync()
        thread(name = "drive-post") {
            try {
                flush(app)
            } finally {
                pending.finish()
            }
        }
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

        /** The newest known fix, or null when location permission is denied or the phone has none. The time is stored either way. */
        fun lastLocation(c: Context): Loc? {
            if (c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) return null
            val lm = c.getSystemService(Context.LOCATION_SERVICE) as LocationManager
            return try {
                lm.getProviders(true).mapNotNull { lm.getLastKnownLocation(it) }.maxByOrNull { it.time }?.let { Loc(it.latitude, it.longitude) }
            } catch (e: SecurityException) {
                null
            }
        }
    }
}
