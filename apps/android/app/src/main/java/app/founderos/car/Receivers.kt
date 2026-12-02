package app.founderos.car

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.RemoteInput
import kotlin.concurrent.thread

/** Spoken or typed reply from Android Auto. No UI is shown. */
class ReplyReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val projectId = intent.getStringExtra(DecisionNotifier.EXTRA_PROJECT) ?: return
        val decisionId = intent.getStringExtra(DecisionNotifier.EXTRA_DECISION) ?: return
        val said = RemoteInput.getResultsFromIntent(intent)?.getCharSequence(DecisionNotifier.KEY_REPLY)?.toString().orEmpty()
        val app = context.applicationContext
        if (DriveBrief.isStop(said) && DriveBriefSpeaker.isSpeaking()) return DriveBriefSpeaker.stop(app)
        val pending = goAsync()
        thread(name = "reply") {
            try {
                val bff = Bff(Settings.bffUrl(app))
                val (action, outcome) = Reply.run(bff, decisionId, said)
                val name = DecisionService.nameFor(projectId)
                val gated = DecisionService.lastDecision(decisionId)?.gated ?: false
                val now = System.currentTimeMillis()
                if (said.isNotBlank()) DecisionNotifier.post(app, projectId, name, decisionId, DecisionNotifier.Line(said, now, fromMe = true), gated)
                if (action == Reply.Action.Repeat) {
                    DecisionService.lastDecision(decisionId)?.let { DecisionNotifier.post(app, projectId, name, decisionId, DecisionNotifier.Line(DecisionNotifier.spoken(it), now), gated) }
                } else {
                    DecisionNotifier.post(app, projectId, name, decisionId, DecisionNotifier.Line(Reply.confirmation(action, outcome), now + 1), gated)
                }
            } finally {
                pending.finish()
            }
        }
    }
}

class MarkReadReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val projectId = intent.getStringExtra(DecisionNotifier.EXTRA_PROJECT) ?: return
        DecisionNotifier.cancel(context, projectId)
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED && Settings.isConfigured(context)) DecisionService.start(context)
    }
}
