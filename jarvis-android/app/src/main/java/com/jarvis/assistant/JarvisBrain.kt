package com.jarvis.assistant

import android.util.Log
import com.anthropic.client.AnthropicClient
import com.anthropic.client.okhttp.AnthropicOkHttpClient
import com.anthropic.core.JsonValue
import com.anthropic.errors.AnthropicIoException
import com.anthropic.errors.AnthropicServiceException
import com.anthropic.errors.OverloadedException
import com.anthropic.errors.PermissionDeniedException
import com.anthropic.errors.RateLimitException
import com.anthropic.errors.UnauthorizedException
import com.anthropic.models.beta.AnthropicBeta
import com.anthropic.models.beta.messages.BetaContentBlockParam
import com.anthropic.models.beta.messages.BetaMessageParam
import com.anthropic.models.beta.messages.BetaOutputConfig
import com.anthropic.models.beta.messages.BetaStopReason
import com.anthropic.models.beta.messages.BetaTool
import com.anthropic.models.beta.messages.BetaToolResultBlockParam
import com.anthropic.models.beta.messages.MessageCreateParams
import java.text.SimpleDateFormat
import java.time.Duration
import java.util.Date
import java.util.Locale

/**
 * JARVIS's conversational brain, powered by Claude. Used for small talk and for
 * commands the offline [CommandRouter] doesn't understand. Claude can act on the
 * phone through the tools below; each tool runs on the device.
 */
class JarvisBrain(private val prefs: Prefs) : Brain {

    @Volatile override var lastErrorDetail = ""
        private set

    private var client: AnthropicClient? = null
    private var clientKey = ""
    private val history = mutableListOf<BetaMessageParam>()
    private val pendingResults = mutableListOf<BetaContentBlockParam>()
    private var lastUsed = 0L

    override val configured: Boolean get() = prefs.apiKey.isNotBlank()

    private fun client(): AnthropicClient {
        val key = prefs.apiKey
        if (client == null || key != clientKey) {
            client = AnthropicOkHttpClient.builder()
                .apiKey(key)
                .timeout(Duration.ofSeconds(30))
                .maxRetries(1)
                .build()
            clientKey = key
        }
        return client!!
    }

    @Synchronized
    override fun reset() { history.clear(); pendingResults.clear() }

    /**
     * Sends what the user said and returns what JARVIS should say back.
     * Blocking: call from a background thread.
     */
    @Synchronized
    override fun ask(userText: String, runner: ToolRunner): String {
        // A new conversation after 5 quiet minutes, or when it gets long.
        lastErrorDetail = ""
        val now = System.currentTimeMillis()
        if (now - lastUsed > 5 * 60_000 || history.size > 40) reset()
        lastUsed = now

        val time = SimpleDateFormat("EEEE d MMMM yyyy HH:mm", Locale("th", "TH")).format(Date(now))
        val blocks = pendingResults.toMutableList()
        pendingResults.clear()
        blocks.add(BetaContentBlockParam.ofText("[เวลาบนเครื่อง: $time]\n$userText"))
        history.add(BetaMessageParam.ofUserOfContentBlockParams(blocks))

        return try {
            val params = MessageCreateParams.builder()
                .model(MODEL)
                .maxTokens(4096L)
                .system(BrainSpec.SYSTEM_PROMPT)
                .outputConfig(BetaOutputConfig.builder().effort(BetaOutputConfig.Effort.LOW).build())
                // If the model declines, the API retries the request on a fallback model.
                .addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01)
                .fallbacksDefault()
                .apply { BrainSpec.TOOLS.forEach { addTool(tool(it)) } }
                .messages(history.toList())
                .build()

            val response = client().beta().messages().create(params)

            if (response.stopReason().orElse(null) == BetaStopReason.REFUSAL) {
                reset()
                return if (prefs.isThai) "ขออภัยครับท่าน เรื่องนี้ผมช่วยไม่ได้ครับ" else "I'm afraid I can't help with that, sir."
            }

            history.add(response.toParam())

            val speech = StringBuilder()
            var usedTool = false
            for (block in response.content()) {
                block.text().ifPresent { speech.append(it.text()).append(' ') }
                block.toolUse().ifPresent { tu ->
                    usedTool = true
                    @Suppress("UNCHECKED_CAST")
                    val input = (tu.input(Map::class.java) as? Map<String, Any?>) ?: emptyMap()
                    val result = try { runner.run(ToolCall(tu.name(), input)) } catch (e: Exception) { "error: ${e.message}" }
                    // Results go back to Claude with the next thing the user says.
                    pendingResults.add(
                        BetaContentBlockParam.ofToolResult(
                            BetaToolResultBlockParam.builder().toolUseId(tu.id()).content(result).build()
                        )
                    )
                }
            }
            val text = speech.toString().trim()
            when {
                text.isNotEmpty() -> text
                usedTool -> if (prefs.isThai) "เรียบร้อยครับท่าน" else "Done, sir."
                else -> if (prefs.isThai) "ครับท่าน" else "Yes, sir."
            }
        } catch (e: UnauthorizedException) {
            reset(); "API key ของ Claude ไม่ถูกต้องครับ กรุณาตรวจสอบในหน้าตั้งค่า"
        } catch (e: PermissionDeniedException) {
            reset(); "API key นี้ไม่มีสิทธิ์ใช้งานโมเดลครับ"
        } catch (e: RateLimitException) {
            reset(); "ตอนนี้มีการใช้งานถี่เกินไปครับ รอสักครู่แล้วลองใหม่นะครับ"
        } catch (e: OverloadedException) {
            reset(); "ระบบของ Claude ไม่ว่างอยู่ครับ ลองใหม่อีกครั้งนะครับ"
        } catch (e: AnthropicServiceException) {
            Log.e(TAG, "API error", e); reset(); "ขออภัยครับ ระบบขัดข้อง ${e.statusCode()}"
        } catch (e: AnthropicIoException) {
            lastErrorDetail = "${e.javaClass.simpleName}: ${e.message}".take(160)
            reset(); "ผมเชื่อมต่ออินเทอร์เน็ตไม่ได้ครับท่าน"
        } catch (e: Exception) {
            Log.e(TAG, "brain error", e); reset(); "ขออภัยครับ เกิดข้อผิดพลาดบางอย่าง"
        }
    }

    companion object {
        private const val TAG = "JarvisBrain"
        private const val MODEL = "claude-opus-5-5"

        private fun tool(spec: ToolSpec): BetaTool =
            BetaTool.builder()
                .name(spec.name)
                .description(spec.description)
                .strict(true)
                .inputSchema(
                    BetaTool.InputSchema.builder()
                        .properties(JsonValue.from(spec.props))
                        .required(spec.props.keys.toList())
                        .putAdditionalProperty("additionalProperties", JsonValue.from(false))
                        .build()
                )
                .build()
    }
}
