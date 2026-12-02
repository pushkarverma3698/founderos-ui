package app.founderos.car

/** One project's line in the Brief, as the BFF built it. `lines` counts the events behind it. */
data class BriefItem(val name: String, val headline: String, val lines: Int)

/** The Brief-on-connect rules. Pure: no Android, no clock, no network, so fake connect events and fake times test it. */
object DriveBrief {
    /** One Brief per drive: a connect within this long of the last Brief is the same drive (a flaky link) and stays quiet. */
    const val GAP_MS = 2 * 60 * 60 * 1000L

    /** Connect of the picked car, setting on, and no Brief in the last 2 h. A disconnect never starts one. */
    fun shouldStart(enabled: Boolean, connected: Boolean, lastBriefAt: Long?, nowMs: Long): Boolean =
        enabled && connected && (lastBriefAt == null || nowMs - lastBriefAt >= GAP_MS || nowMs < lastBriefAt)

    private val STOP = setOf("stop", "stop it", "stop reading", "stop talking", "be quiet", "quiet", "enough", "thats enough", "cancel")

    fun isStop(said: String): Boolean = said.lowercase().filter { it.isLetter() || it == ' ' }.trim().replace(Regex("\\s+"), " ") in STOP

    fun briefText(items: List<BriefItem>): String {
        val spoken = items.filter { it.headline.isNotBlank() || it.lines > 0 }
            .map { if (it.headline.isNotBlank()) "${it.name}: ${it.headline.trimEnd('.')}." else "${it.name}: ${it.lines} updates." }
        return if (spoken.isEmpty()) "Brief: nothing new since you last looked." else "Brief. " + spoken.joinToString(" ")
    }

    /** The oldest decision still waiting, by when it was asked. */
    fun oldestWaiting(all: List<Decision>): Decision? = all.filter { it.status == "waiting" }.minByOrNull { it.askedAt }

    /** What is read, in order: the Brief, then the oldest waiting decision in the notification's own style (a gated one ends with the thumb line). */
    fun script(items: List<BriefItem>, decision: Decision?, projectName: String): List<String> =
        listOfNotNull(briefText(items), decision?.let { "Oldest decision, $projectName. " + DecisionNotifier.spoken(it) })

    /** The utterances still to read. `stop()` ends it: nothing more comes out. */
    class Reading(parts: List<String>) {
        private val queue = ArrayDeque(parts)
        var stopped = false
            private set

        fun next(): String? = if (stopped) null else queue.removeFirstOrNull()

        fun stop() {
            stopped = true
            queue.clear()
        }
    }
}
