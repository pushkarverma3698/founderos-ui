package app.founderos.car

/** What native speech tells the page. Pure, so the escaping that keeps a transcript from becoming code is unit-tested. */
object VoiceEvent {
    /** A JSON string literal, which is also a valid JS string literal (U+2028/2029 and `<` are escaped too). */
    fun quote(s: String): String = buildString {
        append('"')
        for (c in s) when {
            c == '"' -> append("\\\"")
            c == '\\' -> append("\\\\")
            c == '\n' -> append("\\n")
            c == '\r' -> append("\\r")
            c == '\t' -> append("\\t")
            c < ' ' || c == '\u2028' || c == '\u2029' || c == '<' || c == '>' || c == '&' || c == '\'' ->
                append("\\u").append(c.code.toString(16).padStart(4, '0'))
            else -> append(c)
        }
        append('"')
    }

    /** The event as JSON, with the id of the page call it answers. type: result | error | end | spoken. */
    fun json(id: String, type: String, text: String? = null, error: String? = null): String = buildString {
        append("{\"id\":").append(quote(id)).append(",\"type\":").append(quote(type))
        if (text != null) append(",\"text\":").append(quote(text))
        if (error != null) append(",\"error\":").append(quote(error))
        append('}')
    }

    /** The one script run in the page: the JSON travels as a single quoted string, never spliced in as code. */
    fun script(id: String, type: String, text: String? = null, error: String? = null): String =
        "window.__founderosVoiceEvent&&window.__founderosVoiceEvent(" + quote(json(id, type, text, error)) + ")"

    /** SpeechRecognizer error code to the names the page already understands. */
    fun errorName(code: Int): String = when (code) {
        1, 2 -> "network"
        3 -> "audio-capture"
        4 -> "service-not-allowed"
        5 -> "aborted"
        6, 7 -> "no-speech"
        8 -> "busy"
        9 -> "not-allowed"
        12, 13 -> "language-not-supported"
        else -> "error"
    }
}
