package app.founderos.car

import java.time.Instant

data class Loc(val lat: Double, val lng: Double)

/** One drive seen over the car's Bluetooth. A missing `start` or `end` means the location was denied or unknown. */
data class Drive(val id: String, val startedAt: Long, val start: Loc?, val endedAt: Long? = null, val end: Loc? = null) {
    val finished: Boolean get() = endedAt != null

    /** One line for app preferences: id,startedAt,startLat,startLng,endedAt,endLat,endLng (empty when absent). */
    fun encode(): String = listOf(id, startedAt, start?.lat, start?.lng, endedAt, end?.lat, end?.lng).joinToString(",") { it?.toString() ?: "" }

    /** The BFF's trip body: ISO times, locations only when known. Built here so the shape is unit-tested. */
    fun fields(): Map<String, Any> = buildMap {
        put("id", id)
        put("startedAt", Instant.ofEpochMilli(startedAt).toString())
        start?.let { put("start", mapOf("lat" to it.lat, "lng" to it.lng)) }
        endedAt?.let { put("endedAt", Instant.ofEpochMilli(it).toString()) }
        end?.let { put("end", mapOf("lat" to it.lat, "lng" to it.lng)) }
    }

    companion object {
        fun decode(line: String): Drive? {
            val p = line.split(",")
            if (p.size != 7 || p[0].isEmpty()) return null
            val started = p[1].toLongOrNull() ?: return null
            fun loc(a: String, b: String): Loc? {
                val lat = a.toDoubleOrNull()
                val lng = b.toDoubleOrNull()
                return if (lat == null || lng == null) null else Loc(lat, lng)
            }
            return Drive(p[0], started, loc(p[2], p[3]), p[4].toLongOrNull(), loc(p[5], p[6]))
        }
    }
}

/** What one Bluetooth event changes: the drive still open afterwards, and a drive to send to the BFF (null for nothing). */
data class Step(val open: Drive?, val post: Drive?)

/** The event to trip state machine. Pure: no Android, no clock, no network, so fake connect and disconnect events test it. */
object DriveEvents {
    const val ACTION_ACL_CONNECTED = "android.bluetooth.device.action.ACL_CONNECTED"
    const val ACTION_ACL_DISCONNECTED = "android.bluetooth.device.action.ACL_DISCONNECTED"

    /** The receiver is exported, so any app can aim an intent at it: only the two system ACL actions count. true = connect, false = disconnect, null = ignore. */
    fun carEventFrom(action: String?): Boolean? = when (action) {
        ACTION_ACL_CONNECTED -> true
        ACTION_ACL_DISCONNECTED -> false
        else -> null
    }

    /** Only the car picked in settings counts. Addresses compare ignoring case. */
    fun isCar(car: String?, address: String): Boolean = car != null && car.equals(address, ignoreCase = true)

    const val MAX_FIX_AGE_MS = 10 * 60 * 1000L
    const val FIX_TIMEOUT_MS = 20_000L

    /** A fix is usable when it is no older than maxAgeMs. A time in the future (clock skew) is not trusted. */
    fun freshEnough(fixTimeMs: Long, nowMs: Long, maxAgeMs: Long = MAX_FIX_AGE_MS): Boolean {
        val age = nowMs - fixTimeMs
        return age in 0..maxAgeMs
    }

    fun reduce(open: Drive?, car: String?, address: String, connected: Boolean, atMs: Long, loc: Loc?, newId: () -> String): Step {
        if (!isCar(car, address)) return Step(open, null)
        if (connected) {
            // A second connect with a drive already open (the disconnect was missed) keeps the first start.
            if (open != null) return Step(open, null)
            val drive = Drive(newId(), atMs, loc)
            return Step(drive, drive)
        }
        // A disconnect with nothing open (the app missed the connect) still records where the car was left.
        val done = (open ?: Drive(newId(), atMs, null)).copy(endedAt = atMs, end = loc)
        return Step(null, done)
    }
}
