package app.founderos.car

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.webkit.JavascriptInterface
import android.webkit.WebView
import java.util.Locale

/**
 * `window.FounderOSVoice` in the page: native speech in (SpeechRecognizer) and out (TextToSpeech) for a WebView that has neither.
 * Page calls arrive on a WebView thread and are moved to the main thread; answers go back through evaluateJavascript on the main
 * thread, as one JSON-quoted string (see VoiceEvent). The mic permission is asked once, at the first listen.
 */
class VoiceBridge(private val activity: Activity, private val web: WebView) {
    private var recognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private val pendingSpeech = ArrayDeque<Pair<String, Pair<String, String>>>()
    private val queued = LinkedHashSet<String>()
    private var waitingPermission: Pair<String, String>? = null
    private var activeListen: String? = null

    /** Main thread only (reads web.url). The bridge serves the app's own pages, never an outside page the WebView navigated to. */
    private fun trusted(): Boolean = VoiceEvent.sameOrigin(web.url, Settings.bffUrl(activity))

    private fun emit(id: String, type: String, text: String? = null, error: String? = null) {
        activity.runOnUiThread { if (trusted()) web.evaluateJavascript(VoiceEvent.script(id, type, text, error), null) }
    }

    @JavascriptInterface
    fun startListening(id: String, lang: String) = activity.runOnUiThread {
        if (!trusted()) return@runOnUiThread
        endStale(id)
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            beginListen(id, lang)
        } else {
            waitingPermission = id to lang
            activity.requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_MIC)
        }
    }

    /** Called by MainActivity with the answer to the one RECORD_AUDIO prompt. */
    fun onMicResult(granted: Boolean) {
        val (id, lang) = waitingPermission ?: return
        waitingPermission = null
        if (granted) beginListen(id, lang) else { emit(id, "error", error = "not-allowed"); emit(id, "end") }
    }

    /** A new listen replaces the old one: the page is waiting on the old id, so it gets its end before the new one starts. */
    private fun endStale(newId: String) {
        val old = activeListen
        if (old != null && old != newId) { activeListen = null; emit(old, "error", error = "aborted"); emit(old, "end") }
        val waiting = waitingPermission
        if (waiting != null && waiting.first != newId) { waitingPermission = null; emit(waiting.first, "error", error = "aborted"); emit(waiting.first, "end") }
    }

    private fun beginListen(id: String, lang: String) {
        if (!SpeechRecognizer.isRecognitionAvailable(activity)) { emit(id, "error", error = "service-not-allowed"); emit(id, "end"); return }
        recognizer?.destroy()
        activeListen = id
        val rec = SpeechRecognizer.createSpeechRecognizer(activity)
        recognizer = rec
        rec.setRecognitionListener(object : RecognitionListener {
            override fun onResults(results: Bundle?) {
                val best = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                if (!best.isNullOrBlank()) emit(id, "result", text = best)
                finish(id)
            }
            override fun onError(error: Int) { emit(id, "error", error = VoiceEvent.errorName(error)); finish(id) }
            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onPartialResults(partialResults: Bundle?) {}
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        rec.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
        })
    }

    private fun finish(id: String) {
        if (activeListen == id) activeListen = null
        emit(id, "end")
    }

    @JavascriptInterface
    fun stopListening() = activity.runOnUiThread { if (trusted()) recognizer?.stopListening() }

    @JavascriptInterface
    fun cancelListening() = activity.runOnUiThread {
        if (!trusted()) return@runOnUiThread
        recognizer?.cancel()
        // A cancel also cancels a listen still waiting on the permission prompt, so a late grant starts nothing.
        val waiting = waitingPermission
        waitingPermission = null
        val id = activeListen
        activeListen = null
        for (i in listOfNotNull(waiting?.first, id)) { emit(i, "error", error = "aborted"); emit(i, "end") }
    }

    @JavascriptInterface
    fun speak(id: String, text: String, lang: String) {
        activity.runOnUiThread { if (trusted()) speakOnMain(id, text, lang) }
    }

    private fun speakOnMain(id: String, text: String, lang: String) {
        val engine = tts
        if (engine == null) {
            pendingSpeech.addLast(id to (text to lang))
            queued.add(id)
            tts = TextToSpeech(activity) { status ->
                ttsReady = status == TextToSpeech.SUCCESS
                if (ttsReady) {
                    tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                        override fun onStart(utteranceId: String?) {}
                        override fun onDone(utteranceId: String?) { utteranceId?.let { activity.runOnUiThread { queued.remove(it); emit(it, "spoken") } } }
                        @Deprecated("Deprecated in Java")
                        override fun onError(utteranceId: String?) { utteranceId?.let { activity.runOnUiThread { queued.remove(it); emit(it, "error", error = "tts") } } }
                    })
                    while (pendingSpeech.isNotEmpty()) pendingSpeech.removeFirst().let { (i, tl) -> say(i, tl.first, tl.second) }
                } else {
                    while (pendingSpeech.isNotEmpty()) emit(pendingSpeech.removeFirst().first, "error", error = "tts")
                    queued.clear()
                    tts = null
                }
            }
        } else if (!ttsReady) {
            pendingSpeech.addLast(id to (text to lang))
            queued.add(id)
        } else say(id, text, lang)
    }

    private fun say(id: String, text: String, lang: String) {
        queued.add(id)
        tts?.language = Locale.forLanguageTag(lang)
        tts?.speak(text, TextToSpeech.QUEUE_ADD, null, id)
    }

    @JavascriptInterface
    fun stopSpeaking() = activity.runOnUiThread {
        if (!trusted()) return@runOnUiThread
        tts?.stop()
        pendingSpeech.clear()
        // The page is waiting on each queued line: tell it they are over so nothing hangs.
        queued.toList().forEach { emit(it, "spoken") }
        queued.clear()
    }

    fun destroy() {
        recognizer?.destroy()
        tts?.shutdown()
    }

    companion object {
        const val REQ_MIC = 4
    }
}
