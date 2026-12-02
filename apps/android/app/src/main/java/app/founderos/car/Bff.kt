package app.founderos.car

import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONArray
import org.json.JSONObject

data class Decision(val id: String, val projectId: String, val title: String, val question: String, val default: String, val status: String, val reason: String = "other", val askedAt: String = "") {
    /** Money, send, secret and the like: the car may read it but never act on it. */
    val gated: Boolean get() = reason != "other"
}

/** Result of one write. `error` is the BFF's own message (for example "decision is pending") or a network failure. */
data class Outcome(val ok: Boolean, val status: Int, val error: String? = null)

/** Thin client for the BFF's HTTP API. Blocking: call it off the main thread. */
class Bff(private val baseUrl: String) {
    fun decisions(): List<Decision> {
        val arr: JSONArray = JSONObject(get("/api/decisions")).getJSONArray("decisions")
        return (0 until arr.length()).map { i ->
            val d = arr.getJSONObject(i)
            Decision(d.getString("id"), d.getString("projectId"), d.getString("title"), d.getString("question"), d.getString("default"), d.getString("status"), d.optString("reason", "other"), d.optString("askedAt", ""))
        }
    }

    /** GET /api/brief: one item per project, with the headline the BFF built (no model). */
    fun brief(): List<BriefItem> {
        val arr = JSONObject(get("/api/brief")).getJSONArray("projects")
        return (0 until arr.length()).map { i ->
            val p = arr.getJSONObject(i)
            BriefItem(p.getString("name"), p.optString("headline", ""), p.optJSONArray("lines")?.length() ?: 0)
        }
    }

    /** GET /api/trips/:id/summary: the one sentence the BFF built for that drive. */
    fun summary(tripId: String): String = JSONObject(get("/api/trips/$tripId/summary")).getString("text")

    /** Project id to display name. An empty map is fine: the id is shown instead. */
    fun projectNames(): Map<String, String> = try {
        val arr = JSONObject(get("/api/projects")).getJSONArray("projects")
        (0 until arr.length()).associate { i -> arr.getJSONObject(i).let { it.getString("id") to it.getString("name") } }
    } catch (e: java.io.IOException) {
        emptyMap()
    } catch (e: org.json.JSONException) {
        emptyMap()
    }

    /** A spoken reply goes through POST /api/commands on the car channel: the BFF answers 403 for a gated decision. */
    fun answer(id: String, text: String): Outcome = command("answer", id, text)

    /** "Take the default" is the take-default command. */
    fun takeDefault(id: String): Outcome = command("take-default", id, null)

    fun later(id: String): Outcome = command("later", id, null)

    private fun command(commandId: String, decisionId: String, text: String?): Outcome {
        val args = JSONObject().put("decisionId", decisionId)
        if (text != null) args.put("text", text)
        return post("/api/commands", JSONObject().put("id", commandId).put("args", args).put("channel", "car").toString())
    }

    /** Reports one drive. The BFF keeps it by id, so sending the open drive and later the finished one fills it in. */
    fun trip(d: Drive): Outcome = post("/api/trips", toJson(d.fields()).toString())

    private fun toJson(m: Map<String, Any>): JSONObject = JSONObject().also { o -> m.forEach { (k, v) -> o.put(k, if (v is Map<*, *>) JSONObject(v.mapKeys { it.key.toString() }) else v) } }

    fun undo(id: String): Outcome = post("/api/decisions/$id/undo", null)

    private fun get(path: String): String {
        val c = open(path, "GET")
        try {
            if (c.responseCode !in 200..299) throw java.io.IOException("HTTP ${c.responseCode}")
            return c.inputStream.bufferedReader().use { it.readText() }
        } finally {
            c.disconnect()
        }
    }

    private fun post(path: String, json: String?): Outcome {
        val c = open(path, "POST")
        return try {
            // The BFF answers 415 to any write that is not application/json, so a bodiless POST (undo) still sends "{}".
            c.doOutput = true
            c.setRequestProperty("Content-Type", "application/json")
            c.outputStream.use { it.write(bodyOf(json).toByteArray()) }
            val code = c.responseCode
            if (code in 200..299) {
                Outcome(true, code)
            } else {
                val body = c.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
                val msg = try { JSONObject(body).optString("error", "HTTP $code") } catch (e: org.json.JSONException) { "HTTP $code" }
                Outcome(false, code, msg)
            }
        } catch (e: java.io.IOException) {
            Outcome(false, 0, e.message ?: "network error")
        } finally {
            c.disconnect()
        }
    }

    private fun open(path: String, method: String): HttpURLConnection =
        (URL(baseUrl + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 8000
            readTimeout = 8000
        }

    companion object {
        /** What a POST sends: the given JSON, or an empty object so the request is still application/json. */
        fun bodyOf(json: String?): String = json ?: "{}"
    }
}
