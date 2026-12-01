package com.chartbuddy

import com.anthropic.client.AnthropicClient
import com.anthropic.client.okhttp.AnthropicOkHttpClient
import com.anthropic.errors.AnthropicServiceException
import com.anthropic.models.messages.Base64ImageSource
import com.anthropic.models.messages.ContentBlockParam
import com.anthropic.models.messages.ImageBlockParam
import com.anthropic.models.messages.MessageCreateParams
import com.anthropic.models.messages.OutputConfig
import com.anthropic.models.messages.StopReason
import com.anthropic.models.messages.TextBlockParam
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.util.Base64

/** ผลวิเคราะห์หนึ่งครั้ง */
data class Verdict(
    val signal: String,          // BUY / SELL / HOLD
    val confidence: Int,
    val asset: String,
    val timeframe: String,
    val entry: String,
    val stop: String,
    val target: String,
    val seen: String,
    val change: String,
    val reasons: List<String>,
    val risks: List<String>,
) {
    val thai: String get() = when (signal) { "BUY" -> "ซื้อ"; "SELL" -> "ขาย"; else -> "รอ" }
}

class AnalyzeException(message: String) : Exception(message)

/** เรียก Claude ด้วยภาพหน้าจอ 1 ภาพ ใช้ได้ทั้งบน Android และ JVM ปกติ */
class ClaudeAnalyzer(apiKey: String, private val model: String = "claude-opus-5-5") {
    private val client: AnthropicClient = AnthropicOkHttpClient.builder().apiKey(apiKey).build()
    private val mapper = ObjectMapper()

    fun analyze(
        jpeg: ByteArray,
        ticker: String,
        style: String,
        position: String,
        note: String,
        previous: Verdict?,
    ): Verdict {
        val prev = previous?.let { "${it.signal} (มั่นใจ ${it.confidence}%) — ${it.seen}" } ?: "ยังไม่มี"
        val prompt = """
คุณคือผู้ช่วยวิเคราะห์ทางเทคนิคสำหรับนักเทรด ภาพที่แนบคือหน้าจอมือถือของผู้ใช้ตอนนี้ (แอปเทรด กราฟ ราคา อินดิเคเตอร์ ออเดอร์บุ๊ก)
ข้อมูลจากผู้ใช้:
- สินทรัพย์: ${ticker.ifBlank { "ให้อ่านจากภาพ" }}
- สไตล์: $style
- สถานะ: $position
- หมายเหตุ: ${note.ifBlank { "-" }}
- คำแนะนำครั้งก่อน: $prev

อ่านเฉพาะสิ่งที่เห็นในภาพ ห้ามเดาตัวเลขที่ไม่ปรากฏ ถ้าภาพไม่ใช่กราฟหรืออ่านไม่ออก ให้ signal เป็น HOLD และ confidence ต่ำพร้อมบอกเหตุผล
ตัดสินหนึ่งอย่าง: BUY (ซื้อ/เพิ่ม), SELL (ขาย/ลด/ชอร์ต), HOLD (รอ/ถือต่อ) โดยคำนึงถึงสถานะของผู้ใช้
ตอบเป็น JSON อย่างเดียว ไม่มีข้อความอื่น ข้อความภาษาไทย:
{"asset":"","timeframe":"","signal":"BUY|SELL|HOLD","confidence":0,"entry":"","stop":"","target":"","seen":"1-2 ประโยค","change":"เปลี่ยนจากครั้งก่อนอย่างไร (ว่างถ้าไม่มีครั้งก่อน)","reasons":["3-5 ข้อสั้น ๆ"],"risks":["2-3 ข้อ"]}
""".trimIndent()

        val image = ImageBlockParam.builder()
            .source(
                Base64ImageSource.builder()
                    .mediaType(Base64ImageSource.MediaType.IMAGE_JPEG)
                    .data(Base64.getEncoder().encodeToString(jpeg))
                    .build()
            )
            .build()

        val params = MessageCreateParams.builder()
            .model(model)
            .maxTokens(16000L)
            .outputConfig(OutputConfig.builder().effort(OutputConfig.Effort.MEDIUM).build())
            .addUserMessageOfContentBlockParams(
                listOf(
                    ContentBlockParam.ofImage(image),
                    ContentBlockParam.ofText(TextBlockParam.builder().text(prompt).build()),
                )
            )
            .build()

        val response = try {
            client.messages().create(params)
        } catch (e: AnthropicServiceException) {
            throw AnalyzeException(
                when (e.statusCode()) {
                    401 -> "API key ไม่ถูกต้อง"
                    429 -> "เรียกถี่เกินไป หรือเครดิตหมด รอสักครู่"
                    529 -> "Claude ทำงานหนักอยู่ ลองใหม่อีกครั้ง"
                    else -> "เกิดข้อผิดพลาด (${e.statusCode()})"
                }
            )
        }

        if (response.stopReason().orElse(null) == StopReason.REFUSAL) {
            throw AnalyzeException("Claude ไม่สามารถวิเคราะห์ภาพนี้ได้")
        }

        val text = response.content().mapNotNull { b -> b.text().orElse(null)?.text() }.joinToString("")
        return parse(text)
    }

    private fun parse(text: String): Verdict {
        val start = text.indexOf('{')
        val end = text.lastIndexOf('}')
        if (start < 0 || end <= start) throw AnalyzeException("คำตอบอ่านไม่ได้ ลองอีกครั้ง")
        val n: JsonNode = try { mapper.readTree(text.substring(start, end + 1)) } catch (e: Exception) {
            throw AnalyzeException("คำตอบอ่านไม่ได้ ลองอีกครั้ง")
        }
        fun s(k: String) = n.path(k).asText("").trim()
        fun list(k: String) = n.path(k).mapNotNull { it.asText(null)?.trim() }.filter { it.isNotEmpty() }
        val sig = s("signal").uppercase().let { if (it in setOf("BUY", "SELL", "HOLD")) it else "HOLD" }
        return Verdict(
            signal = sig,
            confidence = n.path("confidence").asInt(0).coerceIn(0, 100),
            asset = s("asset"), timeframe = s("timeframe"),
            entry = s("entry"), stop = s("stop"), target = s("target"),
            seen = s("seen"), change = s("change"),
            reasons = list("reasons"), risks = list("risks"),
        )
    }
}
