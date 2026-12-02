package app.founderos.car

import org.junit.Assert.assertEquals
import org.junit.Test

/** The same phrases as packages/contract/src/intents.test.ts. */
class IntentsTest {
    private fun all(expected: Intent, vararg said: String) = said.forEach { assertEquals(it, expected, Intents.parse(it)) }

    @Test fun takeDefault() = all(
        Intent.Default,
        "take the default", "take default", "default", "Default.", "yes do it", "Yes, do it!", "yes", "yeah", "yep",
        "um take the default please", "uh yes do it", "okay take the default", "ok yes", "please take the default",
        "go with the default", "use the default", "do it", "go ahead", "yes please", "TAKE THE DEFAULT",
    )

    @Test fun later() = all(
        Intent.Later,
        "later", "skip", "next", "Later.", "not now", "snooze", "ask me later", "um later", "uh skip it", "okay next",
        "skip this one", "next one please", "remind me later",
    )

    @Test fun undo() = all(Intent.Undo, "undo", "undo that", "um undo", "cancel that", "take it back", "undo it please")

    @Test fun repeat() = all(
        Intent.Repeat,
        "read it again", "repeat", "say that again", "read that again", "uh read it again please", "say it again", "again", "repeat that",
    )

    @Test fun answer() {
        listOf(
            "answer go with the cheaper one" to "go with the cheaper one",
            "Answer: use Postgres." to "use Postgres",
            "um answer ship it on Friday" to "ship it on Friday",
            "my answer is keep the old name" to "keep the old name",
            "answer yes but only for staging" to "yes but only for staging",
            "reply tell them tomorrow" to "tell them tomorrow",
        ).forEach { (said, text) -> assertEquals(said, Intent.Answer(text), Intents.parse(said)) }
    }

    @Test fun none() = all(
        Intent.None,
        "", "   ", "um", "uh huh", "hello there", "what is the weather", "no default", "next week we should talk", "answer", "answer please",
        "maybe", "yes but", "I do not know", "later today I will decide",
    )

    @Test fun spokenReplyIsAnAnswerUnlessItIsAPhrase() {
        assertEquals(Reply.Action.Default, Reply.actionFor("take the default"))
        assertEquals(Reply.Action.Answer("Hosted"), Reply.actionFor("Hosted"))
        assertEquals(Reply.Action.Answer("use Postgres"), Reply.actionFor("answer use Postgres"))
        assertEquals(Reply.Action.Later, Reply.actionFor("later"))
    }
}
