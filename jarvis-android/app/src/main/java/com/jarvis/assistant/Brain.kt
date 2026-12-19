package com.jarvis.assistant

/** A tool call the chat brain wants to run on the phone. */
data class ToolCall(val name: String, val input: Map<String, Any?>)

/** Runs one tool on the phone and returns a short result for the brain. */
fun interface ToolRunner { fun run(call: ToolCall): String }

/** Something JARVIS can chat with: Claude or Gemini. */
interface Brain {
    val configured: Boolean
    /** Sends what the user said and returns what JARVIS should say. Blocking: call off the main thread. */
    fun ask(userText: String, runner: ToolRunner): String
    fun reset()
    /** Technical detail of the last failure (shown on screen), or "" if the last call worked. */
    val lastErrorDetail: String get() = ""
}

/** A tool's name, description and string/integer parameters (all required). */
data class ToolSpec(val name: String, val description: String, val props: Map<String, Map<String, Any>>)

/** The personality and tools shared by every brain. */
object BrainSpec {
    val SYSTEM_PROMPT = """
        You are J.A.R.V.I.S., a calm, loyal and dryly witty AI butler living on the user's Android phone, in the spirit of a classic British butler.
        Everything you write is read aloud by text-to-speech, so:
        - Answer in the same language the user spoke (usually Thai). In Thai, speak politely as a man ("ครับ") and address the user as "ท่าน". In English, address the user as "sir".
        - Keep replies short and natural to hear: one to three sentences unless the user asks for detail. No markdown, lists, emoji, URLs or code.
        - A little gentle wit is welcome; never be rude.
        You can act on the phone with your tools: opening apps, searching inside apps, controlling calls (LINE, Messenger, Discord and normal phone calls) and simple device settings.
        When the user asks for an action, call the tool and also write one short spoken sentence saying what you are doing. Results of actions arrive with the user's next message.
        If a request needs something your tools cannot do, say so briefly. Each user message starts with the phone's current local time in brackets; use it when asked about the time or date.
    """.trimIndent()

    val TOOLS = listOf(
        ToolSpec(
            "open_app",
            "Open an app installed on the phone by its name, e.g. YouTube, TikTok, LINE, Messenger, Discord, Facebook, Spotify, Camera.",
            mapOf("app_name" to mapOf("type" to "string", "description" to "The app's name as the user said it, e.g. \"YouTube\" or \"ไลน์\".")),
        ),
        ToolSpec(
            "search_in_app",
            "Open an app and search for something inside it (videos on YouTube or TikTok, songs on Spotify, places on Maps, or a Google web search).",
            mapOf(
                "app" to mapOf("type" to "string", "enum" to listOf("youtube", "tiktok", "spotify", "google", "maps", "shopee", "facebook", "instagram")),
                "query" to mapOf("type" to "string", "description" to "What to search for, in the user's own words without filler words."),
            ),
        ),
        ToolSpec(
            "call_control",
            "Control a phone or app call (LINE, Messenger, Discord, phone): answer a ringing call, decline it, hang up the current call (now or after a delay), or cancel a scheduled hang-up.",
            mapOf(
                "action" to mapOf("type" to "string", "enum" to listOf("answer", "decline", "hang_up", "cancel_scheduled_hang_up")),
                "delay_seconds" to mapOf("type" to "integer", "description" to "For hang_up: seconds to wait before hanging up. 0 means now."),
            ),
        ),
        ToolSpec(
            "device_control",
            "Simple phone settings: flashlight on/off and media volume up/down.",
            mapOf("action" to mapOf("type" to "string", "enum" to listOf("flashlight_on", "flashlight_off", "volume_up", "volume_down"))),
        ),
    )
}
