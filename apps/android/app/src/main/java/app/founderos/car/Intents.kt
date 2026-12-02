package app.founderos.car

/** What he meant by a spoken phrase. Port of packages/contract/src/intents.ts: keep the two in step (same phrases, same tests). */
sealed interface Intent {
    data object Default : Intent
    data object Later : Intent
    data object Undo : Intent
    data object Repeat : Intent
    data class Answer(val text: String) : Intent
    data object None : Intent
}

object Intents {
    private val LEAD = Regex("^(?:(?:um+|uh+|er+m?|hmm+|ok(?:ay)?|so|well|hey|please|just)[\\s,.!?]+)+", RegexOption.IGNORE_CASE)
    private val TAIL = Regex("(?:[\\s,.!?]+(?:please|thanks|thank you))+[\\s.!?]*$", RegexOption.IGNORE_CASE)
    private val ANSWER = Regex("^(?:my answer is|answer|reply|respond)\\b[\\s:,-]*(.+)$", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))
    private val TRAILING = Regex("[\\s,.!?]+$")

    private val LOOKUP: Map<String, Intent> = buildMap {
        fun add(intent: Intent, vararg phrases: String) = phrases.forEach { put(it, intent) }
        add(
            Intent.Default,
            "take the default", "take default", "default", "use the default", "use default", "go with the default", "go with default",
            "yes do it", "yes", "yeah", "yep", "yup", "sure", "do it", "go ahead", "yes go ahead",
        )
        add(
            Intent.Later,
            "later", "skip", "skip it", "skip this", "skip this one", "skip that", "next", "next one", "not now", "snooze",
            "ask me later", "remind me later", "pass",
        )
        add(Intent.Undo, "undo", "undo that", "undo it", "cancel that", "take it back", "go back")
        add(
            Intent.Repeat,
            "read it again", "read that again", "read it to me again", "repeat", "repeat that", "repeat it",
            "say that again", "say it again", "say again", "again",
        )
    }

    /** Lower-case, no punctuation, no filler words at either end. */
    private fun clean(said: String): String {
        var s = said.trim().replace(LEAD, "").replace(TAIL, "")
        s = s.lowercase().replace(Regex("[^a-z0-9'\\s]"), " ").replace(Regex("\\s+"), " ").trim()
        return s.replace(LEAD, "").trim()
    }

    fun parse(said: String): Intent {
        val answer = ANSWER.find(said.trim().replace(LEAD, ""))
        if (answer != null) {
            val text = answer.groupValues[1].replace(TRAILING, "").trim()
            return if (text.isNotEmpty() && !text.equals("please", ignoreCase = true)) Intent.Answer(text) else Intent.None
        }
        return LOOKUP[clean(said)] ?: Intent.None
    }
}
