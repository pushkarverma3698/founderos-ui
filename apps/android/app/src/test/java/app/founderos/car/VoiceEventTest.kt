package app.founderos.car

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class VoiceEventTest {
    @Test fun quotesQuotesAndBackslashes() {
        assertEquals("\"a\\\"b\\\\c\"", VoiceEvent.quote("a\"b\\c"))
    }

    @Test fun aTranscriptCannotBreakOutOfTheScript() {
        val hostile = "');alert(1);//\n</script>\u2028"
        val js = VoiceEvent.script("v1", "result", text = hostile)
        assertTrue(js.startsWith("window.__founderosVoiceEvent&&window.__founderosVoiceEvent(\""))
        assertTrue(js.endsWith("\")"))
        assertFalse(js.contains("\n"))
        assertFalse(js.contains("\u2028"))
        assertFalse(js.contains("</script>"))
        // Inside the outer literal every quote is escaped, so the call has exactly one argument.
        val inner = js.removePrefix("window.__founderosVoiceEvent&&window.__founderosVoiceEvent(").removeSuffix(")")
        assertTrue(inner.startsWith("\"") && inner.endsWith("\""))
        assertFalse(Regex("(?<!\\\\)\"").containsMatchIn(inner.substring(1, inner.length - 1)))
    }

    @Test fun jsonCarriesIdTypeAndPayload() {
        assertEquals("{\"id\":\"v2\",\"type\":\"error\",\"error\":\"no-speech\"}", VoiceEvent.json("v2", "error", error = "no-speech"))
        assertEquals("{\"id\":\"v2\",\"type\":\"end\"}", VoiceEvent.json("v2", "end"))
    }

    @Test fun mapsRecognizerErrors() {
        assertEquals("no-speech", VoiceEvent.errorName(7))
        assertEquals("not-allowed", VoiceEvent.errorName(9))
        assertEquals("network", VoiceEvent.errorName(2))
        assertEquals("language-not-supported", VoiceEvent.errorName(12))
        assertEquals("error", VoiceEvent.errorName(99))
    }

    @Test fun onlyTheAppsOwnPagesGetTheMic() {
        val bff = "http://founderos.example.ts.net:8790"
        assertTrue(VoiceEvent.sameOrigin("http://founderos.example.ts.net:8790/ask?x=1", bff))
        assertTrue(VoiceEvent.sameOrigin("https://app.example.org/", "https://app.example.org"))
        assertFalse(VoiceEvent.sameOrigin("https://github.com/x/y/pull/1", bff))
        assertFalse(VoiceEvent.sameOrigin("http://founderos.example.ts.net:9999/", bff))
        assertFalse(VoiceEvent.sameOrigin("https://founderos.example.ts.net:8790/", bff))
        assertFalse(VoiceEvent.sameOrigin("http://founderos.example.ts.net.evil.org:8790/", bff))
        assertFalse(VoiceEvent.sameOrigin(null, bff))
        assertFalse(VoiceEvent.sameOrigin("not a url", bff))
    }
}
