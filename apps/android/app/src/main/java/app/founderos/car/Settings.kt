package app.founderos.car

import android.content.Context

/** The BFF address lives in app preferences. The build only supplies a placeholder default. */
object Settings {
    private const val PREFS = "founderos"
    private const val KEY_URL = "bff_url"
    private const val KEY_SEEN = "seen_decisions"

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
}
