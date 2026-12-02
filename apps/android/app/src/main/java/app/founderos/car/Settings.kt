package app.founderos.car

import android.content.Context

/** The BFF address lives in app preferences. The build only supplies a placeholder default. */
object Settings {
    private const val PREFS = "founderos"
    private const val KEY_URL = "bff_url"
    private const val KEY_SEEN = "seen_decisions"

    private const val KEY_CAR = "car_address"
    private const val KEY_CAR_NAME = "car_name"
    private const val KEY_OPEN_DRIVE = "open_drive"
    private const val KEY_PENDING = "pending_drives"
    private const val KEY_BRIEF_ON = "brief_on_connect"
    private const val KEY_LAST_BRIEF = "last_brief_at"
    private const val KEY_LAST_SUMMARY = "last_summary_drive"

    private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun bffUrl(c: Context): String = (prefs(c).getString(KEY_URL, null) ?: BuildConfig.DEFAULT_BFF_URL).trimEnd('/')

    fun setBffUrl(c: Context, url: String) = prefs(c).edit().putString(KEY_URL, url.trim()).apply()

    /** True once a real address is set. The placeholder host never resolves, so polling it would only drain the battery. */
    fun isConfigured(c: Context): Boolean = !bffUrl(c).endsWith(".invalid")

    fun seen(c: Context): Set<String> = prefs(c).getStringSet(KEY_SEEN, emptySet()) ?: emptySet()

    fun markSeen(c: Context, id: String) {
        val next = (seen(c) + id).toList().takeLast(200).toSet()
        prefs(c).edit().putStringSet(KEY_SEEN, next).apply()
    }

    /** The Bluetooth device that counts as the car, picked once from the bonded devices. */
    fun carAddress(c: Context): String? = prefs(c).getString(KEY_CAR, null)

    fun carName(c: Context): String? = prefs(c).getString(KEY_CAR_NAME, null)

    fun setCar(c: Context, address: String, name: String) = prefs(c).edit().putString(KEY_CAR, address).putString(KEY_CAR_NAME, name).remove(KEY_OPEN_DRIVE).apply()

    /** The drive in progress, kept here because the receiver's process can die between connect and disconnect. */
    fun openDrive(c: Context): Drive? = prefs(c).getString(KEY_OPEN_DRIVE, null)?.let { Drive.decode(it) }

    fun setOpenDrive(c: Context, d: Drive?) = prefs(c).edit().apply { if (d == null) remove(KEY_OPEN_DRIVE) else putString(KEY_OPEN_DRIVE, d.encode()) }.apply()

    /** Drives the BFF has not accepted yet (offline). One per id; the newest version of a drive wins. */
    fun pending(c: Context): List<Drive> = (prefs(c).getStringSet(KEY_PENDING, emptySet()) ?: emptySet()).mapNotNull { Drive.decode(it) }

    fun setPending(c: Context, drives: List<Drive>) = prefs(c).edit().putStringSet(KEY_PENDING, drives.takeLast(50).map { it.encode() }.toSet()).apply()

    /** Read the Brief aloud when the car connects. On by default. */
    fun briefEnabled(c: Context): Boolean = prefs(c).getBoolean(KEY_BRIEF_ON, true)

    fun setBriefEnabled(c: Context, on: Boolean) = prefs(c).edit().putBoolean(KEY_BRIEF_ON, on).apply()

    /** When the last drive Brief started; kept here so the 2 h rule survives the process dying. */
    fun lastBrief(c: Context): Long? = if (prefs(c).contains(KEY_LAST_BRIEF)) prefs(c).getLong(KEY_LAST_BRIEF, 0) else null

    fun setLastBrief(c: Context, at: Long) = prefs(c).edit().putLong(KEY_LAST_BRIEF, at).apply()

    /** The drive whose "what was decided" sentence was last started, so a second disconnect never says it again. */
    fun lastSummary(c: Context): String? = prefs(c).getString(KEY_LAST_SUMMARY, null)

    fun setLastSummary(c: Context, driveId: String) = prefs(c).edit().putString(KEY_LAST_SUMMARY, driveId).apply()
}
