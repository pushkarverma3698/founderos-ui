package app.founderos.car

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.core.app.RemoteInput

/** Builds and posts the Android Auto messaging notifications: one conversation per project. */
object DecisionNotifier {
    const val CHANNEL = "decisions"
    const val EXTRA_DECISION = "decision_id"
    const val EXTRA_PROJECT = "project_id"
    const val KEY_REPLY = "reply"
    private const val GROUP_PREFIX = "project:"

    /** One line of a conversation. `fromMe` lines are shown as his own replies. */
    data class Line(val text: String, val at: Long, val fromMe: Boolean = false)

    private val history = HashMap<String, MutableList<Line>>()

    fun notificationId(projectId: String): Int = (GROUP_PREFIX + projectId).hashCode()

    fun ensureChannel(c: Context) {
        val nm = c.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, c.getString(R.string.channel_decisions), NotificationManager.IMPORTANCE_HIGH))
    }

    const val THUMB = "Needs your thumb: open FounderOS on the phone."

    /** A gated decision (money, send, secret, ...) is read out but never answered from the car. */
    fun spoken(d: Decision): String =
        "${d.title}. ${d.question} Default: ${d.default}. " + if (d.gated) THUMB else "Say take the default, or say your answer."

    fun build(c: Context, projectId: String, projectName: String, decisionId: String, lines: List<Line>, gated: Boolean = false): Notification {
        val me = Person.Builder().setName("You").build()
        val project = Person.Builder().setName(projectName).setKey(projectId).build()
        val style = NotificationCompat.MessagingStyle(me).setConversationTitle(projectName).setGroupConversation(false)
        for (l in lines) style.addMessage(l.text, l.at, if (l.fromMe) me else project)

        // A gated decision gets no reply action, so the car offers no way to answer it.
        val reply = if (gated) null else NotificationCompat.Action.Builder(R.drawable.ic_stat, c.getString(R.string.reply_label), intentFor(c, ReplyReceiver::class.java, projectId, decisionId, mutable = true))
            .addRemoteInput(RemoteInput.Builder(KEY_REPLY).setLabel(c.getString(R.string.reply_label)).build())
            .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
            .setShowsUserInterface(false)
            .setAllowGeneratedReplies(false)
            .build()
        val markRead = NotificationCompat.Action.Builder(R.drawable.ic_stat, c.getString(R.string.mark_read_label), intentFor(c, MarkReadReceiver::class.java, projectId, decisionId, mutable = false))
            .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_MARK_AS_READ)
            .setShowsUserInterface(false)
            .build()

        val builder = NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setStyle(style)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setOnlyAlertOnce(false)
            .setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))
        if (reply != null) builder.addAction(reply)
        builder.addAction(markRead)
        return builder.build()
    }

    /** Appends a line to the project's conversation and (re)posts it. */
    fun post(c: Context, projectId: String, projectName: String, decisionId: String, line: Line, gated: Boolean = false) {
        val lines = synchronized(history) { history.getOrPut(projectId) { mutableListOf() }.also { it.add(line); while (it.size > 6) it.removeAt(0) }.toList() }
        c.getSystemService(NotificationManager::class.java).notify(notificationId(projectId), build(c, projectId, projectName, decisionId, lines, gated))
    }

    fun cancel(c: Context, projectId: String) {
        c.getSystemService(NotificationManager::class.java).cancel(notificationId(projectId))
        synchronized(history) { history.remove(projectId) }
    }

    private fun intentFor(c: Context, receiver: Class<*>, projectId: String, decisionId: String, mutable: Boolean): PendingIntent {
        val i = Intent(c, receiver).putExtra(EXTRA_PROJECT, projectId).putExtra(EXTRA_DECISION, decisionId)
        // A RemoteInput reply needs a mutable PendingIntent so the system can attach the spoken text.
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or if (mutable) PendingIntent.FLAG_MUTABLE else PendingIntent.FLAG_IMMUTABLE
        return PendingIntent.getBroadcast(c, notificationId(projectId), i, flags)
    }
}
