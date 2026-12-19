package com.jarvis.assistant

import android.content.Context
import android.content.SharedPreferences

/** All user settings in one place. */
class Prefs(context: Context) {
    private val sp: SharedPreferences =
        context.applicationContext.getSharedPreferences("jarvis", Context.MODE_PRIVATE)

    var apiKey: String
        get() = sp.getString("api_key", "") ?: ""
        set(v) = sp.edit().putString("api_key", v.trim()).apply()

    /** Free key from aistudio.google.com/apikey. */
    var geminiKey: String
        get() = sp.getString("gemini_key", "") ?: ""
        set(v) = sp.edit().putString("gemini_key", v.trim()).apply()

    /** "gemini" (free) or "claude". */
    var brain: String
        get() = sp.getString("brain", "gemini") ?: "gemini"
        set(v) = sp.edit().putString("brain", v).apply()

    /** "th" or "en": the language JARVIS listens in. */
    var language: String
        get() = sp.getString("language", "th") ?: "th"
        set(v) = sp.edit().putString("language", v).apply()

    var voiceTh: String
        get() = sp.getString("voice_th", "") ?: ""
        set(v) = sp.edit().putString("voice_th", v).apply()

    var voiceEn: String
        get() = sp.getString("voice_en", "") ?: ""
        set(v) = sp.edit().putString("voice_en", v).apply()

    /** Stored as percent (50..150). */
    var pitch: Int
        get() = sp.getInt("pitch", 85)
        set(v) = sp.edit().putInt("pitch", v).apply()

    var rate: Int
        get() = sp.getInt("rate", 105)
        set(v) = sp.edit().putInt("rate", v).apply()

    /** Wake word sensitivity 1..9; threshold = 1 - sensitivity/10. */
    var sensitivity: Int
        get() = sp.getInt("sensitivity", 5)
        set(v) = sp.edit().putInt("sensitivity", v).apply()

    val wakeThreshold: Float get() = (1f - sensitivity / 10f).coerceIn(0.1f, 0.9f)

    var autoAnswer: Boolean
        get() = sp.getBoolean("auto_answer", false)
        set(v) = sp.edit().putBoolean("auto_answer", v).apply()

    var announceCalls: Boolean
        get() = sp.getBoolean("announce_calls", true)
        set(v) = sp.edit().putBoolean("announce_calls", v).apply()

    var followUp: Boolean
        get() = sp.getBoolean("follow_up", true)
        set(v) = sp.edit().putBoolean("follow_up", v).apply()

    /** Also wake on plain "Jarvis" (not only "Hey Jarvis"). */
    var plainJarvis: Boolean
        get() = sp.getBoolean("plain_jarvis", true)
        set(v) = sp.edit().putBoolean("plain_jarvis", v).apply()

    var enabled: Boolean
        get() = sp.getBoolean("enabled", false)
        set(v) = sp.edit().putBoolean("enabled", v).apply()

    val isThai: Boolean get() = language == "th"
}
