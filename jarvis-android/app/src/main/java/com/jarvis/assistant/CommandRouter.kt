package com.jarvis.assistant

/** Apps JARVIS knows by name (Thai and English aliases). */
enum class KnownApp(val label: String, val packages: List<String>, val aliases: List<String>) {
    YOUTUBE("YouTube", listOf("com.google.android.youtube"),
        listOf("youtube", "you tube", "ยูทูป", "ยูทูบ", "ยูทู้ป", "ยูทู๊ป", "ยูทิวบ์", "ยูทูปส์")),
    TIKTOK("TikTok", listOf("com.ss.android.ugc.trill", "com.zhiliaoapp.musically"),
        listOf("tiktok", "tik tok", "tic tok", "ติ๊กต๊อก", "ติ๊กต็อก", "ติกตอก", "ติ้กต้อก", "ติ๊กตอก", "ติ๊กต๋อก", "ติ้กต็อก", "ทิกทอก", "ติ๊กต้อก")),
    GOOGLE("Google", listOf("com.google.android.googlequicksearchbox"),
        listOf("google", "กูเกิล", "กูเกิ้ล", "กูเกิล")),
    SPOTIFY("Spotify", listOf("com.spotify.music"), listOf("spotify", "สปอติฟาย", "สปอทิฟาย")),
    LINE("LINE", listOf("jp.naver.line.android"), listOf("line", "ไลน์")),
    MESSENGER("Messenger", listOf("com.facebook.orca"), listOf("messenger", "เมสเซนเจอร์", "แมสเซนเจอร์", "เมสเซ็นเจอร์")),
    DISCORD("Discord", listOf("com.discord"), listOf("discord", "ดิสคอร์ด", "ดิสคอด", "ดิสคอร์ท")),
    FACEBOOK("Facebook", listOf("com.facebook.katana", "com.facebook.lite"), listOf("facebook", "เฟสบุ๊ค", "เฟซบุ๊ก", "เฟสบุ๊ก", "เฟส")),
    INSTAGRAM("Instagram", listOf("com.instagram.android"), listOf("instagram", "อินสตาแกรม", "ไอจี", "ig")),
    CHROME("Chrome", listOf("com.android.chrome"), listOf("chrome", "โครม")),
    MAPS("Google Maps", listOf("com.google.android.apps.maps"), listOf("google maps", "maps", "แผนที่", "กูเกิลแมพ", "แมพ")),
    NETFLIX("Netflix", listOf("com.netflix.mediaclient"), listOf("netflix", "เน็ตฟลิกซ์", "เน็ตฟิก")),
    SHOPEE("Shopee", listOf("com.shopee.th"), listOf("shopee", "ช้อปปี้", "ชอปปี้")),
    X("X", listOf("com.twitter.android"), listOf("twitter", "ทวิตเตอร์")),
    CAMERA("กล้อง", emptyList(), listOf("camera", "กล้อง")),
    SETTINGS("Settings", listOf("com.android.settings"), listOf("settings", "ตั้งค่า"));

    companion object {
        fun find(text: String): KnownApp? {
            val t = text.lowercase()
            // Longest alias first so "google maps" wins over "google".
            return entries.flatMap { app -> app.aliases.map { it to app } }
                .sortedByDescending { it.first.length }
                .firstOrNull { (alias, _) -> if (alias.all { it.code < 128 }) Regex("\\b${Regex.escape(alias)}\\b").containsMatchIn(t) else t.contains(alias) }
                ?.second
        }
    }
}

sealed class Command {
    data object AnswerCall : Command()
    data object DeclineCall : Command()
    /** Hang up now ([delaySeconds] = 0) or later. */
    data class EndCall(val delaySeconds: Int) : Command()
    data object CancelScheduledEnd : Command()
    data class Search(val app: KnownApp, val query: String) : Command()
    data class OpenKnownApp(val app: KnownApp) : Command()
    data class OpenAppByName(val name: String) : Command()
    data class WebSearch(val query: String) : Command()
    data class Flashlight(val on: Boolean) : Command()
    data class Volume(val up: Boolean) : Command()
    data object TellTime : Command()
    data object TellDate : Command()
    data object Cancel : Command()
    /** Only the wake word was heard ("Hey Jarvis" / "Jarvis"). */
    data object WakeOnly : Command()
    /** Anything else: small talk or a request for Claude. */
    data class Chat(val text: String) : Command()
}

/**
 * Fast, offline understanding of common commands in Thai and English, e.g.
 * "เข้ายูทูปค้นหาคลิป drdonut ให้หน่อยดิ", "open tiktok and search cats",
 * "รับสาย", "วางสายในอีก 5 นาที". Anything it doesn't recognise becomes [Command.Chat].
 */
object CommandRouter {

    /** "hey jarvis", "jarvis", "เฮ้ จาร์วิส", ... at the start of what was heard (repeated). */
    private val WAKE_PREFIX = Regex("^(((hey|hi|ok|okay|เฮ้|เฮ|เฮย|เฮ้ย)?[\\s,]*(jarvis|jervis|javis|จาร์วิส|จาวิส|จาร์วิซ|จาวิซ|จาร์วิท)|(วิส|วิซ|vis)(?=[\\s,!.?]|$))[\\s,!.?]*)+")

    private val ANSWER = listOf("รับสาย", "รับโทรศัพท์", "รับคอล", "กดรับ", "answer", "pick up", "accept the call", "accept call")
    private val DECLINE = listOf("ไม่รับสาย", "ไม่รับ", "ปฏิเสธสาย", "ปฏิเสธ", "decline", "reject")
    private val END = listOf("วางสาย", "ตัดสาย", "ออกจากคอล", "ออกจากสาย", "จบคอล", "จบการโทร", "หยุดคอล", "เลิกคุย", "ออกจากห้อง",
        "hang up", "end call", "end the call", "leave call", "leave the call", "disconnect")
    private val CANCEL_TIMER = listOf("ยกเลิกการวางสาย", "ไม่ต้องวางสาย", "ยกเลิกวางสาย", "cancel hang up", "cancel the hang up", "don't hang up")
    private val SEARCH = listOf("ค้นหา", "เสิร์ช", "เซิร์ช", "หาคลิป", "หาเพลง", "หาวิดีโอ", "search for", "search", "look up", "find")
    private val PLAY = listOf("เปิดคลิป", "เปิดเพลง", "เปิดวิดีโอ", "เล่นเพลง", "เล่นคลิป", "play")
    private val OPEN = listOf("เปิดแอป", "เปิดแอพ", "เปิด", "เข้าแอป", "เข้าแอพ", "เข้า", "ไปที่", "open", "launch", "start", "go to")
    private val CANCEL = listOf("ยกเลิก", "ไม่มีอะไร", "พอแล้ว", "ไม่เป็นไร", "nothing", "never mind", "nevermind", "cancel")

    /** Words that wrap a search query and should be dropped from it. */
    private val FILLERS = listOf(
        "ให้หน่อยได้ไหม", "ให้หน่อยได้มั้ย", "ให้หน่อยนะ", "ให้หน่อยดิ", "ให้หน่อยสิ", "ให้หน่อย", "หน่อยดิ", "หน่อยสิ", "หน่อยนะ", "หน่อย",
        "ให้ที", "ได้ไหม", "ได้มั้ย", "ด้วยนะ", "ด้วย", "ครับผม", "ครับ", "ค่ะ", "คะ", "นะ", "จ้า", "ดิ", "สิ", "ที",
        "please", "for me", "thanks", "thank you",
    )
    private val QUERY_PREFIXES = listOf("คลิปของ", "คลิป", "คริปของ", "คริป", "วิดีโอของ", "วิดีโอ", "วีดีโอ", "เรื่อง", "คำว่า", "ช่อง", "ของ",
        "videos of", "videos", "video of", "video", "clips of", "clip", "for", "the channel", "channel")
    private val APP_WORDS = listOf("ใน", "บน", "ทาง", "แอป", "แอพ", "แล้ว", "และ", "in", "on", "app", "and then", "and", "then")

    private val THAI_NUMBERS = mapOf(
        "หนึ่ง" to 1, "สอง" to 2, "สาม" to 3, "สี่" to 4, "ห้า" to 5, "หก" to 6, "เจ็ด" to 7, "แปด" to 8, "เก้า" to 9, "สิบ" to 10,
        "ยี่สิบ" to 20, "สามสิบ" to 30, "ครึ่งชั่วโมง" to 30,
        "one" to 1, "two" to 2, "three" to 3, "four" to 4, "five" to 5, "ten" to 10, "fifteen" to 15, "twenty" to 20, "thirty" to 30,
    )

    fun parse(raw: String): Command {
        val text = raw.trim()
        val lower = text.lowercase()
        val t = lower.replace(WAKE_PREFIX, "").trim()
        if (t.isEmpty()) return if (lower.isNotEmpty() && lower != t) Command.WakeOnly else Command.Cancel

        // --- calls ---
        if (CANCEL_TIMER.any { t.contains(it) }) return Command.CancelScheduledEnd
        if (END.any { t.contains(it) }) return Command.EndCall(parseDelaySeconds(t))
        if (DECLINE.any { t.contains(it) } && (t.contains("สาย") || t.contains("call") || t.length <= 12)) return Command.DeclineCall
        if (ANSWER.any { t.contains(it) }) return Command.AnswerCall

        // --- device ---
        if (t.contains("ไฟฉาย") || t.contains("flashlight") || t.contains("torch")) {
            val off = (t.contains("ปิด") && !t.contains("เปิด")) || Regex("\\boff\\b").containsMatchIn(t)
            return Command.Flashlight(!off)
        }
        if (listOf("เพิ่มเสียง", "เสียงดังขึ้น", "เร่งเสียง", "volume up", "louder").any { t.contains(it) }) return Command.Volume(true)
        if (listOf("ลดเสียง", "เบาเสียง", "เสียงเบาลง", "volume down", "quieter").any { t.contains(it) }) return Command.Volume(false)
        if (listOf("กี่โมง", "ตอนนี้เวลา", "what time", "the time").any { t.contains(it) }) return Command.TellTime
        if (listOf("วันที่เท่าไหร่", "วันนี้วันอะไร", "วันนี้วันที่", "what day", "what's the date", "today's date").any { t.contains(it) }) return Command.TellDate
        if (CANCEL.any { t == it || t == "$it ครับ" || t == "${it}ครับ" }) return Command.Cancel

        // --- apps & search ---
        val app = KnownApp.find(t)
        val searchKw = SEARCH.firstOrNull { t.contains(it) }
        val playKw = PLAY.firstOrNull { t.contains(it) }
        if (app != null) {
            val kw = searchKw ?: playKw
            if (kw != null && app in SEARCHABLE) {
                val q = cleanQuery(t.substring(t.indexOf(kw) + kw.length), app)
                if (q.isNotEmpty()) return Command.Search(app, q)
            }
            if (OPEN.any { t.contains(it) } || kw != null || t.length <= 25) return Command.OpenKnownApp(app)
        }
        if (playKw != null) {
            val q = cleanQuery(t.substring(t.indexOf(playKw) + playKw.length), null)
            if (q.isNotEmpty()) return Command.Search(KnownApp.YOUTUBE, q)
        }
        if (searchKw != null && t.indexOf(searchKw) <= 6) {
            val q = cleanQuery(t.substring(t.indexOf(searchKw) + searchKw.length), null)
            if (q.isNotEmpty()) return Command.WebSearch(q)
        }
        val openKw = listOf("เปิดแอป", "เปิดแอพ", "เข้าแอป", "เข้าแอพ", "open", "launch").firstOrNull { t.startsWith(it) }
        if (openKw != null) {
            val name = cleanQuery(t.removePrefix(openKw), null)
            if (name.isNotEmpty() && name.length <= 30) return Command.OpenAppByName(name)
        }
        if (t.startsWith("เปิด") && t.length <= 20 && !t.contains("ไฟ")) {
            val name = cleanQuery(t.removePrefix("เปิด"), null)
            if (name.isNotEmpty()) return Command.OpenAppByName(name)
        }
        return Command.Chat(text)
    }

    private val SEARCHABLE = setOf(KnownApp.YOUTUBE, KnownApp.TIKTOK, KnownApp.GOOGLE, KnownApp.SPOTIFY, KnownApp.CHROME, KnownApp.MAPS,
        KnownApp.SHOPEE, KnownApp.NETFLIX, KnownApp.INSTAGRAM, KnownApp.FACEBOOK, KnownApp.X)

    /** Prefixes that may be glued to the query without a space in Thai speech output. */
    private val GLUED_PREFIXES = setOf("คลิปของ", "คลิป", "คริปของ", "คริป", "วิดีโอของ", "วิดีโอ", "วีดีโอ", "คำว่า", "เรื่อง")

    fun cleanQuery(s: String, app: KnownApp?): String {
        var q = " ${s.trim()} "
        // remove the app's own name ("...drdonut ในยูทูป")
        for (a in (app?.aliases ?: emptyList()).sortedByDescending { it.length }) q = q.replace(a, " ")
        repeat(3) {
            q = q.replace(Regex("\\s+"), " ").trim()
            for (f in FILLERS) {
                val glued = f.first().code > 127 && (f.length >= 4 || f == "ค่ะ")
                if (q.endsWith(" $f") || q == f || (glued && q.endsWith(f))) q = q.removeSuffix(f).trim()
            }
            for (p in QUERY_PREFIXES) {
                if (q.startsWith("$p ") || (p in GLUED_PREFIXES && q.startsWith(p))) q = q.removePrefix(p).trim()
            }
            for (w in APP_WORDS) {
                if (q.endsWith(" $w") || (w.first().code > 127 && q.endsWith(w))) q = q.removeSuffix(w).trim()
                if (q.startsWith("$w ")) q = q.removePrefix(w).trim()
            }
        }
        return q.replace(Regex("\\s+"), " ").trim(' ', ',', '.', '"', '\'')
    }

    /** "วางสายในอีก 5 นาที" -> 300; "hang up in 30 seconds" -> 30; no time -> 0. */
    fun parseDelaySeconds(t: String): Int {
        val m = Regex("(\\d+)\\s*(นาที|minute|minutes|min|mins|วินาที|second|seconds|sec|secs|ชั่วโมง|hour|hours)").find(t)
        if (m != null) return m.groupValues[1].toInt() * unit(m.groupValues[2])
        for ((word, n) in THAI_NUMBERS.entries.sortedByDescending { it.key.length }) {
            if (word == "ครึ่งชั่วโมง" && t.contains(word)) return 30 * 60
            val m2 = Regex("${Regex.escape(word)}\\s*(นาที|minute|minutes|min|วินาที|second|seconds|ชั่วโมง|hour|hours)").find(t)
            if (m2 != null) return n * unit(m2.groupValues[1])
        }
        return 0
    }

    private fun unit(u: String) = when {
        u.startsWith("วินาที") || u.startsWith("sec") -> 1
        u.startsWith("ชั่วโมง") || u.startsWith("hour") -> 3600
        else -> 60
    }
}
