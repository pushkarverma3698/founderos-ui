package app.founderos.car

import android.app.Application
import android.content.pm.PackageManager
import androidx.core.app.NotificationCompat
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class DecisionNotifierTest {
    private val app: Application = ApplicationProvider.getApplicationContext()
    private val decision = Decision("d-1", "p-1", "Pick a host", "Hosted or self-run?", "Hosted", "waiting")

    private fun build() = DecisionNotifier.build(app, "p-1", "Demo Project", "d-1", listOf(DecisionNotifier.Line(DecisionNotifier.spoken(decision), 1L)))

    @Test fun isAMessagingConversationWithTheProjectAsTitle() {
        val n = build()
        assertEquals(NotificationCompat.CATEGORY_MESSAGE, n.category)
        val style = NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n)!!
        assertEquals("Demo Project", style.conversationTitle)
        assertTrue(style.messages.single().text.toString().contains("Default: Hosted"))
    }

    @Test fun hasAReplyActionWithRemoteInputAndNoUi() {
        val a = NotificationCompat.getAction(build(), 0)!!
        assertEquals(NotificationCompat.Action.SEMANTIC_ACTION_REPLY, a.semanticAction)
        assertFalse(a.showsUserInterface)
        assertEquals(DecisionNotifier.KEY_REPLY, a.remoteInputs!!.single().resultKey)
    }

    private val gatedDecision = decision.copy(id = "d-2", reason = "money")
    private fun buildGated() = DecisionNotifier.build(app, "p-1", "Demo Project", "d-2", listOf(DecisionNotifier.Line(DecisionNotifier.spoken(gatedDecision), 1L)), gatedDecision.gated)

    @Test fun aGatedDecisionHasNoReplyActionButKeepsMarkAsRead() {
        val n = buildGated()
        val semantics = (0 until NotificationCompat.getActionCount(n)).map { NotificationCompat.getAction(n, it)!!.semanticAction }
        assertFalse(semantics.contains(NotificationCompat.Action.SEMANTIC_ACTION_REPLY))
        assertEquals(listOf(NotificationCompat.Action.SEMANTIC_ACTION_MARK_AS_READ), semantics)
    }

    @Test fun aGatedMessageEndsWithTheThumbLine() {
        assertTrue(DecisionNotifier.spoken(gatedDecision).endsWith("Needs your thumb: open FounderOS on the phone."))
        assertFalse(DecisionNotifier.spoken(decision).contains("thumb"))
    }

    @Test fun hasAMarkAsReadActionWithNoUi() {
        val a = NotificationCompat.getAction(build(), 1)!!
        assertEquals(NotificationCompat.Action.SEMANTIC_ACTION_MARK_AS_READ, a.semanticAction)
        assertFalse(a.showsUserInterface)
        assertTrue(a.remoteInputs.isNullOrEmpty())
    }

    @Test fun oneConversationPerProject() {
        assertEquals(DecisionNotifier.notificationId("p-1"), DecisionNotifier.notificationId("p-1"))
        assertNotEquals(DecisionNotifier.notificationId("p-1"), DecisionNotifier.notificationId("p-2"))
    }

    @Test fun carMetadataIsDeclaredAndAsksForNotifications() {
        val info = app.packageManager.getApplicationInfo(app.packageName, PackageManager.GET_META_DATA)
        val res = info.metaData.getInt("com.google.android.gms.car.application")
        assertTrue("manifest meta-data must point at automotive_app_desc", res != 0)
        assertEquals(R.xml.automotive_app_desc, res)
        val xml = app.resources.getXml(res)
        var uses: String? = null
        while (xml.next() != org.xmlpull.v1.XmlPullParser.END_DOCUMENT) {
            if (xml.eventType == org.xmlpull.v1.XmlPullParser.START_TAG && xml.name == "uses") uses = xml.getAttributeValue(null, "name")
        }
        assertEquals("notification", uses)
    }

    @Test fun placeholderUrlIsNotConfigured() {
        assertFalse(Settings.isConfigured(app))
        assertTrue(BuildConfig.DEFAULT_BFF_URL.endsWith(".invalid"))
    }

    @Test fun confirmationTellsWhatHappened() {
        assertEquals("That one needs your thumb. Use the buttons.", Reply.confirmation(Reply.Action.Default, Outcome(false, 403, "buttons only")))
        assertEquals("Took the default. Say undo within 10 seconds.", Reply.confirmation(Reply.Action.Default, Outcome(true, 200)))
        assertTrue(Reply.confirmation(Reply.Action.Answer("x"), Outcome(false, 409, "decision is pending")).startsWith("Already handled"))
    }
}
