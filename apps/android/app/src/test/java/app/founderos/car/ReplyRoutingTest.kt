package app.founderos.car

import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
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
    private lateinit var server: HttpServer
    private val calls = CopyOnWriteArrayList<String>()
    private var status = 200

    @Before fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/") { ex ->
            calls.add("${ex.requestMethod} ${ex.requestURI.path} ${ex.requestBody.readBytes().decodeToString()}".trim())
            val body = if (status == 200) """{"id":"d-1","state":"held"}""" else """{"error":"decision is pending"}"""
            ex.sendResponseHeaders(status, body.length.toLong())
            ex.responseBody.use { it.write(body.toByteArray()) }
        }
        server.start()
    }

    @After fun stop() = server.stop(0)

    private fun bff() = Bff("http://127.0.0.1:${server.address.port}")

    @Test fun takeTheDefaultPostsToDefault() {
        Reply.run(bff(), "d-1", "take the default")
        assertEquals(listOf("POST /api/decisions/d-1/default"), calls)
    }

    @Test fun aSpokenAnswerPostsTheTextToAnswer() {
        Reply.run(bff(), "d-1", "Hosted")
        assertEquals(listOf("""POST /api/decisions/d-1/answer {"text":"Hosted"}"""), calls)
    }

    @Test fun anExplicitAnswerPrefixIsStripped() {
        Reply.run(bff(), "d-1", "answer use Postgres")
        assertEquals(listOf("""POST /api/decisions/d-1/answer {"text":"use Postgres"}"""), calls)
    }

    @Test fun repeatSendsNothing() {
        val (action, outcome) = Reply.run(bff(), "d-1", "read it again")
        assertEquals(Reply.Action.Repeat, action)
        assertEquals(null, outcome)
        assertTrue(calls.isEmpty())
    }

    @Test fun aRefusalIsReadBack() {
        status = 409
        val (action, outcome) = Reply.run(bff(), "d-1", "take the default")
        assertEquals(false, outcome!!.ok)
        assertEquals("Already handled: decision is pending.", Reply.confirmation(action, outcome))
    }
}
