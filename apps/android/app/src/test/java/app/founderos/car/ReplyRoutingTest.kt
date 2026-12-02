package app.founderos.car

import java.util.concurrent.CopyOnWriteArrayList
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** A fake BFF records which endpoint each spoken reply hits. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ReplyRoutingTest {
    private lateinit var server: java.net.ServerSocket
    private val calls = CopyOnWriteArrayList<String>()
    @Volatile private var status = 200

    @Before fun start() {
        server = java.net.ServerSocket(0, 5, java.net.InetAddress.getByName("127.0.0.1"))
        Thread {
            while (!server.isClosed) {
                try { server.accept().use { handle(it) } } catch (e: java.io.IOException) { /* closed on stop */ }
            }
        }.start()
    }

    private fun handle(sock: java.net.Socket) {
        val input = sock.getInputStream().buffered()
        fun line(): String { val sb = StringBuilder(); while (true) { val ch = input.read(); if (ch < 0 || ch == '\n'.code) break; if (ch != '\r'.code) sb.append(ch.toChar()) }; return sb.toString() }
        val request = line().split(" ")
        var length = 0
        while (true) { val h = line(); if (h.isEmpty()) break; if (h.startsWith("content-length:", ignoreCase = true)) length = h.substringAfter(":").trim().toInt() }
        val body = String(ByteArray(length).also { var n = 0; while (n < length) n += input.read(it, n, length - n) })
        calls.add("${request[0]} ${request[1]} $body".trim())
        val json = if (status == 200) """{"id":"d-1","state":"held"}""" else if (status == 403) """{"error":"take-default on a money, send or secret decision: buttons only, not car"}""" else """{"error":"decision is pending"}"""
        val reason = when (status) { 200 -> "OK"; 403 -> "Forbidden"; else -> "Conflict" }
        sock.getOutputStream().write("HTTP/1.1 $status $reason\r\nContent-Type: application/json\r\nContent-Length: ${json.length}\r\nConnection: close\r\n\r\n$json".toByteArray())
    }

    @After fun stop() = server.close()

    private fun bff() = Bff("http://127.0.0.1:${server.localPort}")

    @Test fun takeTheDefaultPostsToDefault() {
        Reply.run(bff(), "d-1", "take the default")
        assertEquals(listOf("""POST /api/commands {"id":"take-default","args":{"decisionId":"d-1"},"channel":"car"}"""), calls)
    }

    @Test fun aSpokenAnswerPostsTheTextToAnswer() {
        Reply.run(bff(), "d-1", "Hosted")
        assertEquals(listOf("""POST /api/commands {"id":"answer","args":{"decisionId":"d-1","text":"Hosted"},"channel":"car"}"""), calls)
    }

    @Test fun anExplicitAnswerPrefixIsStripped() {
        Reply.run(bff(), "d-1", "answer use Postgres")
        assertEquals(listOf("""POST /api/commands {"id":"answer","args":{"decisionId":"d-1","text":"use Postgres"},"channel":"car"}"""), calls)
    }

    @Test fun repeatSendsNothing() {
        val (action, outcome) = Reply.run(bff(), "d-1", "read it again")
        assertEquals(Reply.Action.Repeat, action)
        assertEquals(null, outcome)
        assertTrue(calls.isEmpty())
    }

    @Test fun laterGoesThroughCommandsOnTheCarChannel() {
        Reply.run(bff(), "d-1", "later")
        assertEquals(listOf("""POST /api/commands {"id":"later","args":{"decisionId":"d-1"},"channel":"car"}"""), calls)
    }

    @Test fun undoStaysOnTheDecisionRoute() {
        Reply.run(bff(), "d-1", "undo")
        assertEquals(listOf("POST /api/decisions/d-1/undo {}"), calls)
    }

    @Test fun aGatedRefusalReadsBackTheThumbLine() {
        status = 403
        val (action, outcome) = Reply.run(bff(), "d-1", "take the default")
        assertEquals("That one needs your thumb. Use the buttons.", Reply.confirmation(action, outcome))
    }

    @Test fun aRefusalIsReadBack() {
        status = 409
        val (action, outcome) = Reply.run(bff(), "d-1", "take the default")
        assertEquals(false, outcome!!.ok)
        assertEquals("Already handled: decision is pending.", Reply.confirmation(action, outcome))
    }
}
