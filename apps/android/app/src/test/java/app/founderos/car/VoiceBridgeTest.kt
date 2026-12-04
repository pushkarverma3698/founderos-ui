package app.founderos.car

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.ResolveInfo
import android.content.pm.ServiceInfo
import android.speech.RecognitionService
import android.webkit.ValueCallback
import android.webkit.WebView
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** T-64: the mic permission race, the dangling listen id, TTS callbacks off the main thread, and the trust gate on the stop calls. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class VoiceBridgeTest {
    private class FakeWeb(c: Context) : WebView(c) {
        var page: String? = "https://bff.test/app"
        val scripts = mutableListOf<String>()
        override fun getUrl(): String? = page
        override fun evaluateJavascript(script: String, resultCallback: ValueCallback<String>?) { scripts.add(script) }
    }

    private lateinit var activity: Activity
    private lateinit var web: FakeWeb
    private lateinit var bridge: VoiceBridge

    @Before fun setUp() {
        Settings.setBffUrl(ApplicationProvider.getApplicationContext(), "https://bff.test")
        activity = Robolectric.buildActivity(Activity::class.java).setup().get()
        web = FakeWeb(activity)
        bridge = VoiceBridge(activity, web)
    }

    /** SpeechRecognizer.isRecognitionAvailable is true when some app answers the RecognitionService intent. */
    private fun recognitionAvailable(on: Boolean) {
        if (!on) return
        val info = ResolveInfo().apply { serviceInfo = ServiceInfo().apply { packageName = "x.stt"; name = "x.stt.Service" } }
        shadowOf(activity.packageManager).addResolveInfoForIntent(Intent(RecognitionService.SERVICE_INTERFACE), info)
    }

    private fun ev(id: String, type: String, error: String? = null) = VoiceEvent.script(id, type, null, error)

    private fun field(name: String): Any? =
        VoiceBridge::class.java.getDeclaredField(name).apply { isAccessible = true }.get(bridge)

    @Test fun aGrantAfterCancelStartsNothing() {
        recognitionAvailable(false)
        bridge.startListening("a", "en-US")
        bridge.cancelListening()
        bridge.onMicResult(true)
        // The page is told once that "a" is over; the late grant does not run a listen for it (that would add service-not-allowed).
        assertEquals(listOf(ev("a", "error", "aborted"), ev("a", "end")), web.scripts)
    }

    @Test fun theOldListenIdEndsBeforeANewOneStarts() {
        recognitionAvailable(true)
        shadowOf(activity.application).grantPermissions(Manifest.permission.RECORD_AUDIO)
        bridge.startListening("a", "en-US")
        bridge.startListening("b", "en-US")
        assertTrue(web.scripts.contains(ev("a", "end")))
    }

    @Test fun ttsCallbacksDoNotTouchTheQueueOffTheMainThread() {
        bridge.speak("s", "hello", "en-US")
        shadowOf(android.os.Looper.getMainLooper()).idle()
        val tts = field("tts") as android.speech.tts.TextToSpeech
        // The engine never binds under Robolectric, so run the init callback the way Android would: on success, on the main thread.
        val init = android.speech.tts.TextToSpeech::class.java.getDeclaredField("mInitListener")
            .apply { isAccessible = true }.get(tts) as android.speech.tts.TextToSpeech.OnInitListener
        init.onInit(android.speech.tts.TextToSpeech.SUCCESS)
        val listener = android.speech.tts.TextToSpeech::class.java.getDeclaredField("mUtteranceProgressListener")
            .apply { isAccessible = true }.get(tts) as android.speech.tts.UtteranceProgressListener
        @Suppress("UNCHECKED_CAST") val queued = field("queued") as MutableSet<String>
        assertTrue(queued.contains("s"))
        val t = Thread { listener.onDone("s") }
        t.start(); t.join()
        assertTrue("queue was changed off the main thread", queued.contains("s"))
        shadowOf(android.os.Looper.getMainLooper()).idle()
        assertFalse(queued.contains("s"))
        assertTrue(web.scripts.contains(ev("s", "spoken")))
    }

    @Test fun stopCallsDoNothingOnAnUntrustedPage() {
        recognitionAvailable(true)
        shadowOf(activity.application).grantPermissions(Manifest.permission.RECORD_AUDIO)
        bridge.startListening("a", "en-US")
        bridge.speak("s", "hello", "en-US")
        web.page = "https://evil.test/"
        bridge.cancelListening()
        bridge.stopListening()
        bridge.stopSpeaking()
        assertEquals("a", field("activeListen"))
        @Suppress("UNCHECKED_CAST") val queued = field("queued") as MutableSet<String>
        assertTrue(queued.contains("s"))
    }
}
