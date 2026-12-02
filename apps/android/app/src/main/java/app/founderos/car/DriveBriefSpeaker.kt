package app.founderos.car

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import kotlin.concurrent.thread

/** Wires the pure rules to the phone: the gate on a car connect, the BFF reads, Android TextToSpeech with audio focus. */
object DriveBriefSpeaker {
    const val ACTION_BRIEF = "app.founderos.car.BRIEF"
    const val ACTION_SUMMARY = "app.founderos.car.SUMMARY"
    const val EXTRA_DRIVE = "drive_id"

    @Volatile private var reading: DriveBrief.Reading? = null
    @Volatile private var tts: TextToSpeech? = null
    private var focus: AudioFocusRequest? = null

    /** Called by DriveReceiver on every car event. Records the time before speaking so a second connect cannot start a second Brief. */
    fun onCarEvent(app: Context, connected: Boolean) {
        val now = System.currentTimeMillis()
        if (!Settings.isConfigured(app) || !DriveBrief.shouldStart(Settings.briefEnabled(app), connected, Settings.lastBrief(app), now)) return
        Settings.setLastBrief(app, now)
        DecisionService.start(app, ACTION_BRIEF)
    }

    /**
     * The picked car disconnected. Says what was decided on the drive, once: only a disconnect that closed an open drive counts, and the
     * drive id is recorded before anything speaks, so a second disconnect event (or a retry) finds it taken.
     */
    fun onDriveEnd(app: Context, driveId: String, closedOpenDrive: Boolean) {
        if (!Settings.isConfigured(app) || !DriveSummary.shouldSpeak(closedOpenDrive, driveId, Settings.lastSummary(app))) return
        Settings.setLastSummary(app, driveId)
        DecisionService.start(app, ACTION_SUMMARY, driveId)
    }

    /** Runs in the foreground service: fetch the sentence for this drive and say it. A BFF that cannot be reached means silence, not a guess. */
    fun startSummary(app: Context, driveId: String) {
        thread(name = "drive-summary") {
            try {
                speak(app, listOf(Bff(Settings.bffUrl(app)).summary(driveId)))
            } catch (e: java.io.IOException) {
                // allow-failopen: the BFF is unreachable or has no such drive; the drive ends in silence
            } catch (e: org.json.JSONException) {
                // allow-failopen: a malformed reply is skipped; the drive ends in silence
            }
        }
    }

    fun isSpeaking(): Boolean = reading?.stopped == false

    /** "Stop" from the notification button or a spoken reply: silence now, read nothing more. */
    fun stop(app: Context) {
        reading?.stop()
        tts?.stop()
        release(app)
    }

    /** Runs in the foreground service. Fetches off the main thread, then speaks. */
    fun start(app: Context) {
        thread(name = "drive-brief") {
            try {
                val bff = Bff(Settings.bffUrl(app))
                val items = bff.brief()
                DecisionService.loadNames(bff)
                val decision = DriveBrief.oldestWaiting(bff.decisions())
                decision?.let { DecisionService.present(app, it) }
                speak(app, DriveBrief.script(items, decision, decision?.let { DecisionService.nameFor(it.projectId) }.orEmpty()))
            } catch (e: java.io.IOException) {
                // allow-failopen: the BFF is unreachable (phone off the tailnet); no Brief this drive, the decision poll still runs
            } catch (e: org.json.JSONException) {
                // allow-failopen: a malformed reply is skipped; no Brief this drive
            }
        }
    }

    private fun speak(app: Context, parts: List<String>) {
        val r = DriveBrief.Reading(parts)
        reading = r
        var engine: TextToSpeech? = null
        engine = TextToSpeech(app) { status ->
            val e = engine
            if (status != TextToSpeech.SUCCESS || e == null || !requestFocus(app)) {
                reading = null
                e?.shutdown()
                return@TextToSpeech
            }
            e.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) {}
                override fun onError(utteranceId: String?) = finish(app, e, r)
                override fun onDone(utteranceId: String?) = say(app, e, r)
            })
            say(app, e, r)
        }
        tts = engine
    }

    private fun say(app: Context, e: TextToSpeech, r: DriveBrief.Reading) {
        val text = r.next()
        if (text == null) finish(app, e, r) else e.speak(text, TextToSpeech.QUEUE_FLUSH, null, "brief")
    }

    private fun finish(app: Context, e: TextToSpeech, r: DriveBrief.Reading) {
        r.stop()
        e.shutdown()
        if (tts === e) tts = null
        release(app)
    }

    private fun requestFocus(app: Context): Boolean {
        val am = app.getSystemService(AudioManager::class.java)
        val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .build()
        focus = req
        return am.requestAudioFocus(req) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    }

    private fun release(app: Context) {
        focus?.let { app.getSystemService(AudioManager::class.java).abandonAudioFocusRequest(it) }
        focus = null
    }
}
