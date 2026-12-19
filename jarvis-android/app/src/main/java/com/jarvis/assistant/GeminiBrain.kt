package com.jarvis.assistant

import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * JARVIS's free chat brain: Google's Gemini API with a free key from
 * aistudio.google.com/apikey. Uses the same personality and phone tools as the
 * Claude brain (Gemini "function calling").
 *
 * The free models change over time, so on first use it asks the API which
 * "flash" models this key can use, newest first, and moves on to the next one
 * when a model is unavailable or its free daily quota is used up.
 */
class GeminiBrain(private val prefs: Prefs) : Brain {

    /** API root (overridable for tests). */
    var base = BASE

    private val history = mutableListOf<JSONObject>()
    private val pendingParts = mutableListOf<JSONObject>()
    private var lastUsed = 0L
    private var models: MutableList<String>? = null
    private var modelsKey = ""

    override val configured: Boolean get() = prefs.geminiKey.isNotBlank()

    @Volatile override var lastErrorDetail = ""
        private set

    @Synchronized
    override fun reset() { history.clear(); pendingParts.clear() }

    private class HttpError(val code: Int, val body: String) : IOException("HTTP $code")

    private fun http(method: String, url: String, body: String?): String {
        val c = URL(url).openConnection() as HttpURLConnection
        c.requestMethod = method
        c.connectTimeout = 15000
        c.readTimeout = 60000
        c.setRequestProperty("x-goog-api-key", prefs.geminiKey)
        if (body != null) {
            c.doOutput = true
            c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            c.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
        }
        val code = c.responseCode
        val text = (if (code in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
        c.disconnect()
        if (code !in 200..299) throw HttpError(code, text)
        return text
    }

    /** Free "flash" chat models this key can use, best first. */
    private fun candidateModels(): MutableList<String> {
        val key = prefs.geminiKey
        models?.let { if (key == modelsKey && it.isNotEmpty()) return it }
        val found = try {
            val json = JSONObject(http("GET", "$base/models?pageSize=200", null))
            val arr = json.optJSONArray("models") ?: JSONArray()
            (0 until arr.length()).map { arr.getJSONObject(it) }
                .filter { m ->
                    val methods = m.optJSONArray("supportedGenerationMethods")?.toString() ?: ""
                    val n = m.optString("name")
                    methods.contains("generateContent") && n.contains("gemini") && n.contains("flash") &&
                        EXCLUDE.none { n.contains(it) }
                }
                .map { it.optString("name").removePrefix("models/") }
                .sortedWith(compareBy<String>({ it.contains("preview") || it.contains("exp") }, { it.contains("lite") }, { -version(it) }, { it.length }))
                .take(5)
        } catch (e: Exception) {
            Log.w(TAG, "model list failed", e)
            emptyList()
        }
        val list = (found.ifEmpty { FALLBACK_MODELS }).toMutableList()
        Log.i(TAG, "gemini models: $list")
        models = list; modelsKey = key
        return list
    }

    private fun version(name: String): Double =
        Regex("gemini-(\\d+(?:\\.\\d+)?)").find(name)?.groupValues?.get(1)?.toDoubleOrNull() ?: 0.0

    private fun requestBody(): String {
        val tools = JSONArray().put(JSONObject().put("functionDeclarations", JSONArray().apply {
            BrainSpec.TOOLS.forEach { t ->
                val props = JSONObject()
                t.props.forEach { (k, v) ->
                    val p = JSONObject()
                    v.forEach { (pk, pv) ->
                        when {
                            pk == "type" -> p.put("type", pv.toString().uppercase())
                            pv is List<*> -> p.put(pk, JSONArray(pv))
                            else -> p.put(pk, pv)
                        }
                    }
                    props.put(k, p)
                }
                put(JSONObject()
                    .put("name", t.name)
                    .put("description", t.description)
                    .put("parameters", JSONObject().put("type", "OBJECT").put("properties", props).put("required", JSONArray(t.props.keys.toList()))))
            }
        }))
        return JSONObject()
            .put("systemInstruction", JSONObject().put("parts", JSONArray().put(JSONObject().put("text", BrainSpec.SYSTEM_PROMPT))))
            .put("contents", JSONArray(history))
            .put("tools", tools)
            .put("generationConfig", JSONObject().put("maxOutputTokens", 2048).put("temperature", 0.8))
            .toString()
    }

    @Synchronized
    override fun ask(userText: String, runner: ToolRunner): String {
        val now = System.currentTimeMillis()
        if (now - lastUsed > 5 * 60_000 || history.size > 40) reset()
        lastUsed = now
        val time = SimpleDateFormat("EEEE d MMMM yyyy HH:mm", Locale("th", "TH")).format(Date(now))
        val parts = JSONArray()
        pendingParts.forEach { parts.put(it) }
        pendingParts.clear()
        parts.put(JSONObject().put("text", "[เวลาบนเครื่อง: $time]\n$userText"))
        history.add(JSONObject().put("role", "user").put("parts", parts))

        val body = requestBody()
        val list = try { candidateModels() } catch (e: Exception) { FALLBACK_MODELS.toMutableList() }
        var lastError: Exception? = null
        lastErrorDetail = ""
        var retried = false
        val queue = ArrayDeque(list.toList())
        while (queue.isNotEmpty()) {
            val model = queue.first()
            try {
                val res = JSONObject(http("POST", "$base/models/$model:generateContent", body))
                return handleResponse(res, runner)
            } catch (e: HttpError) {
                queue.removeFirst()
                lastError = e
                Log.w(TAG, "gemini $model -> ${e.code}: ${e.body.take(300)}")
                when {
                    e.code == 404 -> list.remove(model)          // model gone: try the next one
                    e.code == 429 || e.code >= 500 -> {}         // quota used up / busy: try the next one
                    else -> break                                // bad key, bad request: stop
                }
            } catch (e: IOException) {
                // Connection dropped / slow network: try once more, then give up.
                lastError = e
                Log.w(TAG, "gemini $model network error", e)
                if (retried) break
                retried = true
                Thread.sleep(1000)
            } catch (e: Exception) {
                lastError = e
                Log.e(TAG, "gemini $model failed", e)
                break
            }
        }
        reset()
        val e = lastError
        lastErrorDetail = when (e) {
            null -> "no model"
            is HttpError -> "HTTP ${e.code}: " + (Regex("\"message\":\\s*\"([^\"]+)").find(e.body)?.groupValues?.get(1) ?: e.body.take(120))
            else -> "${e.javaClass.simpleName}: ${e.message ?: ""}".take(160)
        }
        return when {
            e is HttpError && (e.code == 400 && e.body.contains("API_KEY") || e.code == 401 || e.code == 403) ->
                th("Gemini key ไม่ถูกต้องครับ กรุณาตรวจสอบในหน้าตั้งค่า", "The Gemini key isn't valid, sir.")
            e is HttpError && e.code == 429 ->
                th("วันนี้ใช้โควตาฟรีของ Gemini หมดแล้วครับ ลองใหม่พรุ่งนี้นะครับ", "We've used up today's free Gemini quota, sir.")
            e is HttpError -> th("ขออภัยครับ ระบบของ Gemini ขัดข้อง ${e.code}", "Sorry sir, Gemini returned an error.")
            e is java.net.SocketTimeoutException -> th("Gemini ตอบช้าเกินไปครับ ลองถามใหม่อีกครั้งนะครับ", "Gemini took too long, sir.")
            e is javax.net.ssl.SSLException -> th("เชื่อมต่อแบบปลอดภัยไม่ได้ครับ ลองเช็กวันเวลาของเครื่องนะครับ", "The secure connection failed, sir.")
            e is java.net.UnknownHostException || e is java.net.ConnectException || e is java.net.NoRouteToHostException ->
                th("ผมเชื่อมต่ออินเทอร์เน็ตไม่ได้ครับท่าน ถ้าเน็ตปกติ ให้อนุญาตให้ JARVIS ใช้เน็ตและไม่จำกัดแบตเตอรี่นะครับ", "I can't reach the internet, sir.")
            e is IOException -> th("การเชื่อมต่อกับ Gemini หลุดครับ ลองใหม่อีกครั้งนะครับ", "The connection to Gemini dropped, sir.")
            else -> th("ขออภัยครับ เกิดข้อผิดพลาดในตัวผมเอง (${e?.javaClass?.simpleName})", "Sorry sir, something went wrong inside me.")
        }
    }

    /** Quick check from the settings screen: can this key reach Gemini? Blocking. */
    fun test(): String {
        if (!configured) return "ยังไม่ได้ใส่ Gemini key"
        models = null
        val body = JSONObject().put("contents", JSONArray().put(JSONObject().put("role", "user")
            .put("parts", JSONArray().put(JSONObject().put("text", "Reply with just: OK"))))).toString()
        val failures = StringBuilder()
        for (model in candidateModels().toList()) {
            try {
                val res = JSONObject(http("POST", "$base/models/$model:generateContent", body))
                val text = res.optJSONArray("candidates")?.optJSONObject(0)?.optJSONObject("content")?.optJSONArray("parts")
                    ?.let { p -> (0 until p.length()).joinToString("") { p.getJSONObject(it).optString("text") } }?.trim()
                return "✓ ใช้งานได้\nรุ่นที่ใช้: $model\nคำตอบ: $text" + if (failures.isNotEmpty()) "\n\n(รุ่นอื่นที่ใช้ไม่ได้: $failures)" else ""
            } catch (e: HttpError) {
                val msg = Regex("\"message\":\\s*\"([^\"]+)").find(e.body)?.groupValues?.get(1) ?: e.body.take(200)
                if (e.code != 404 && e.code != 429 && e.code < 500) return "✗ Gemini ตอบกลับ HTTP ${e.code}\n$msg"
                failures.append("$model: HTTP ${e.code} ")
            } catch (e: Exception) {
                return "✗ ${e.javaClass.simpleName}: ${e.message}"
            }
        }
        return "✗ ใช้ไม่ได้ทุกรุ่น: $failures"
    }

    private fun handleResponse(res: JSONObject, runner: ToolRunner): String {
        val cand = res.optJSONArray("candidates")?.optJSONObject(0)
        val content = cand?.optJSONObject("content")
        if (cand == null || content == null) {
            reset()
            return th("ขออภัยครับท่าน เรื่องนี้ผมตอบไม่ได้ครับ", "I'm afraid I can't answer that, sir.")
        }
        if (!content.has("role")) content.put("role", "model")
        history.add(content) // kept unchanged (it may carry thought signatures the API wants back)

        val speech = StringBuilder()
        var usedTool = false
        val parts = content.optJSONArray("parts") ?: JSONArray()
        for (i in 0 until parts.length()) {
            val p = parts.getJSONObject(i)
            if (p.optBoolean("thought", false)) continue
            p.optString("text").takeIf { it.isNotBlank() }?.let { speech.append(it).append(' ') }
            val fc = p.optJSONObject("functionCall") ?: continue
            usedTool = true
            val args = fc.optJSONObject("args") ?: JSONObject()
            val input = args.keys().asSequence().associateWith { args.opt(it) }
            val result = try { runner.run(ToolCall(fc.optString("name"), input)) } catch (e: Exception) { "error: ${e.message}" }
            val fr = JSONObject().put("name", fc.optString("name")).put("response", JSONObject().put("result", result))
            if (fc.has("id")) fr.put("id", fc.optString("id"))
            pendingParts.add(JSONObject().put("functionResponse", fr))
        }
        val text = speech.toString().replace(Regex("[*#_`]"), "").trim()
        return when {
            text.isNotEmpty() -> text
            usedTool -> th("เรียบร้อยครับท่าน", "Done, sir.")
            else -> th("ครับท่าน", "Yes, sir.")
        }
    }

    private fun th(thai: String, english: String) = if (prefs.isThai) thai else english

    companion object {
        private const val TAG = "JarvisGemini"
        private const val BASE = "https://generativelanguage.googleapis.com/v1beta"
        private val FALLBACK_MODELS = listOf("gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash")
        private val EXCLUDE = listOf("image", "tts", "audio", "live", "embed", "native", "learnlm", "thinking", "8b", "computer")
    }
}
