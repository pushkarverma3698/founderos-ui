package app.founderos.car

/** What one spoken reply does to the BFF, and the line read back. Pure, so it is unit-tested without a network. */
object Reply {
    sealed interface Action {
        data class Answer(val text: String) : Action
        data object Default : Action
        data object Later : Action
        data object Undo : Action
        data object Repeat : Action
    }

    /** A spoken reply is an answer unless it is one of the T-11 phrases ("take the default", "later", "undo", "read it again"). */
    fun actionFor(said: String): Action = when (val intent = Intents.parse(said)) {
        Intent.Default -> Action.Default
        Intent.Later -> Action.Later
        Intent.Undo -> Action.Undo
        Intent.Repeat -> Action.Repeat
        is Intent.Answer -> Action.Answer(intent.text)
        Intent.None -> Action.Answer(said.trim())
    }

    fun run(bff: Bff, decisionId: String, said: String): Pair<Action, Outcome?> {
        if (said.isBlank()) return Action.Repeat to null
        val action = actionFor(said)
        val outcome = when (action) {
            is Action.Answer -> bff.answer(decisionId, action.text)
            Action.Default -> bff.takeDefault(decisionId)
            Action.Later -> bff.later(decisionId)
            Action.Undo -> bff.undo(decisionId)
            Action.Repeat -> null
        }
        return action to outcome
    }

    fun confirmation(action: Action, outcome: Outcome?): String = when {
        action == Action.Repeat -> "Reading it again."
        outcome == null -> "Nothing sent."
        !outcome.ok && outcome.status == 403 -> "That one needs your thumb. Use the buttons."
        !outcome.ok && outcome.status == 409 -> "Already handled: ${outcome.error}."
        !outcome.ok -> "Not sent: ${outcome.error}. Reply again."
        action == Action.Default -> "Took the default. Say undo within 10 seconds."
        action == Action.Later -> "Later. Skipped for now."
        action == Action.Undo -> "Undone."
        else -> "Sent. Say undo within 10 seconds."
    }
}
