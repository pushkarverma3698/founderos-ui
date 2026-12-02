package app.founderos.car

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/** Polls the BFF and posts one messaging notification per new waiting decision. */
class DecisionService : Service() {
    @Volatile private var running = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(SERVICE_CHANNEL, getString(R.string.channel_service), NotificationManager.IMPORTANCE_MIN))
        DecisionNotifier.ensureChannel(this)
        val n = NotificationCompat.Builder(this, SERVICE_CHANNEL).setSmallIcon(R.drawable.ic_stat).setContentTitle(getString(R.string.service_running)).setOngoing(true).build()
        ServiceCompat.startForeground(this, 1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        if (intent?.action == DriveBriefSpeaker.ACTION_BRIEF) DriveBriefSpeaker.start(applicationContext)
        if (intent?.action == DriveBriefSpeaker.ACTION_SUMMARY) intent.getStringExtra(DriveBriefSpeaker.EXTRA_DRIVE)?.let { DriveBriefSpeaker.startSummary(applicationContext, it) }
        if (!running) {
            running = true
            Thread({ loop() }, "decision-poll").start()
        }
        return START_STICKY
    }

    override fun onDestroy() {
        running = false
    }

    private fun loop() {
        while (running) {
            try {
                pollOnce(this, Bff(Settings.bffUrl(this)))
            } catch (e: java.io.IOException) {
                // allow-failopen: the BFF is unreachable (phone off the tailnet); the next poll retries
            } catch (e: org.json.JSONException) {
                // allow-failopen: a malformed reply is skipped; the next poll retries
            }
            Thread.sleep(POLL_MS)
        }
    }

    companion object {
        private const val SERVICE_CHANNEL = "service"
        private const val POLL_MS = 20_000L
        private val names = java.util.concurrent.ConcurrentHashMap<String, String>()
        private val decisions = java.util.concurrent.ConcurrentHashMap<String, Decision>()

        fun nameFor(projectId: String): String = names[projectId] ?: projectId
        fun lastDecision(id: String): Decision? = decisions[id]

        fun start(c: Context, action: String? = null, driveId: String? = null) =
            ContextCompat.startForegroundService(c, Intent(c, DecisionService::class.java).setAction(action).apply { driveId?.let { putExtra(DriveBriefSpeaker.EXTRA_DRIVE, it) } })

        fun loadNames(bff: Bff) = names.putAll(bff.projectNames())

        /** Registers a decision and posts its car notification, so a spoken one can be answered there (channel car). */
        fun present(c: Context, d: Decision) {
            decisions[d.id] = d
            DecisionNotifier.post(c, d.projectId, nameFor(d.projectId), d.id, DecisionNotifier.Line(DecisionNotifier.spoken(d), System.currentTimeMillis()), d.gated)
            Settings.markSeen(c, d.id)
        }

        /** Posts a notification for each waiting decision not shown before. Returns how many were posted. */
        fun pollOnce(c: Context, bff: Bff): Int {
            loadNames(bff)
            var posted = 0
            for (d in bff.decisions().filter { it.status == "waiting" && it.id !in Settings.seen(c) }) {
                present(c, d)
                posted++
            }
            return posted
        }
    }
}
