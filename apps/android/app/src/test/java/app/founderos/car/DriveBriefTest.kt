package app.founderos.car

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Fake connect events and fake times; invented project names. */
class DriveBriefTest {
    private val h = 60 * 60 * 1000L

    @Test fun firstConnectStarts() = assertTrue(DriveBrief.shouldStart(true, true, null, 5 * h))

    @Test fun reconnectWithinTwoHoursStaysQuiet() {
        assertFalse(DriveBrief.shouldStart(true, true, 10 * h, 10 * h + 1))
        assertFalse(DriveBrief.shouldStart(true, true, 10 * h, 12 * h - 1))
    }

    @Test fun twoHoursLaterIsANewDrive() = assertTrue(DriveBrief.shouldStart(true, true, 10 * h, 12 * h))

    @Test fun clockMovedBackStarts() = assertTrue(DriveBrief.shouldStart(true, true, 10 * h, 9 * h))

    @Test fun settingOffNeverStarts() = assertFalse(DriveBrief.shouldStart(false, true, null, h))

    @Test fun disconnectNeverStarts() = assertFalse(DriveBrief.shouldStart(true, false, null, h))

    @Test fun fakeDriveSequence() {
        var last: Long? = null
        val started = mutableListOf<Long>()
        // connect, flaky reconnect 5 min later, disconnect, connect 3 h after the first
        for ((t, connected) in listOf(0L to true, 5 * 60_000L to true, h to false, 3 * h to true)) {
            if (DriveBrief.shouldStart(true, connected, last, t)) { last = t; started += t }
        }
        assertEquals(listOf(0L, 3 * h), started)
    }

    @Test fun stopPhrases() {
        for (s in listOf("stop", "Stop.", "  STOP it ", "be quiet", "that's enough")) assertTrue(s, DriveBrief.isStop(s))
        for (s in listOf("stopwatch", "don't stop the build", "take the default", "")) assertFalse(s, DriveBrief.isStop(s))
    }

    @Test fun stopEndsTheReading() {
        val r = DriveBrief.Reading(listOf("one", "two"))
        assertEquals("one", r.next())
        r.stop()
        assertNull(r.next())
        assertTrue(r.stopped)
    }

    @Test fun readingRunsInOrderThenEnds() {
        val r = DriveBrief.Reading(listOf("a", "b"))
        assertEquals(listOf("a", "b", null), listOf(r.next(), r.next(), r.next()))
    }

    private fun d(id: String, at: String, status: String = "waiting", reason: String = "other") =
        Decision(id, "p1", "Title $id", "Q $id?", "yes", status, reason, at)

    @Test fun oldestWaitingSkipsOtherStatuses() {
        val all = listOf(d("new", "2026-12-02T10:00:00Z"), d("old", "2026-12-01T10:00:00Z"), d("done", "2026-11-01T10:00:00Z", "done"))
        assertEquals("old", DriveBrief.oldestWaiting(all)?.id)
        assertNull(DriveBrief.oldestWaiting(emptyList()))
    }

    @Test fun briefTextUsesHeadlinesAndSaysWhenQuiet() {
        val t = DriveBrief.briefText(listOf(BriefItem("Alpha", "2 PRs merged.", 2), BriefItem("Beta", "", 0), BriefItem("Gamma", "", 3)))
        assertEquals("Brief. Alpha: 2 PRs merged. Gamma: 3 updates.", t)
        assertEquals("Brief: nothing new since you last looked.", DriveBrief.briefText(listOf(BriefItem("Beta", "", 0))))
    }

    @Test fun scriptReadsBriefThenDecisionAndGatedEndsWithThumb() {
        val open = DriveBrief.script(listOf(BriefItem("Alpha", "ok", 1)), d("a", "x"), "Alpha")
        assertEquals(2, open.size)
        assertTrue(open[1].endsWith("Say take the default, or say your answer."))
        val gated = DriveBrief.script(emptyList(), d("g", "x", reason = "money"), "Alpha")
        assertTrue(gated[1].endsWith(DecisionNotifier.THUMB))
        assertFalse(gated[1].contains("say your answer"))
        assertEquals(1, DriveBrief.script(emptyList(), null, "").size)
    }
}
