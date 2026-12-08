package de.hallenturnier.admin

import org.json.JSONObject
import java.io.IOException
import java.net.URL
import java.util.Base64
import javax.net.ssl.HttpsURLConnection

class GitHubFehler(val status: Int, nachricht: String) : IOException(nachricht)

/**
 * Minimaler Zugriff auf genau ein Repository über die GitHub-API.
 * Bewusst eingeschränkt: lesen nur die beiden Turnier-Dateien,
 * schreiben nur die Ergebnis-Datei.
 */
object GitHubApi {
    const val REPO = "haigerman/hallenturnier"
    const val HOMEPAGE = "https://haigerman.github.io/hallenturnier/"

    private const val ERGEBNISSE = "docs/data/ergebnisse.json"
    private val LESBAR = setOf("docs/data/turnier.json", ERGEBNISSE)

    /** Liefert JSON { "text": Dateiinhalt, "sha": Version } */
    fun lesen(token: String, pfad: String): String {
        require(pfad in LESBAR) { "Pfad nicht erlaubt: $pfad" }
        val antwort = JSONObject(anfrage(token, "GET", pfad, null))
        val inhalt = Base64.getMimeDecoder().decode(antwort.getString("content"))
        return JSONObject()
            .put("text", String(inhalt, Charsets.UTF_8))
            .put("sha", antwort.getString("sha"))
            .toString()
    }

    /** Schreibt die Ergebnis-Datei; sha muss die zuletzt gelesene Version sein. */
    fun schreiben(token: String, pfad: String, text: String, sha: String, nachricht: String): String {
        require(pfad == ERGEBNISSE) { "Pfad nicht erlaubt: $pfad" }
        val body = JSONObject()
            .put("message", nachricht)
            .put("content", Base64.getEncoder().encodeToString(text.toByteArray(Charsets.UTF_8)))
            .put("sha", sha)
            .toString()
        val antwort = JSONObject(anfrage(token, "PUT", pfad, body))
        return JSONObject()
            .put("sha", antwort.getJSONObject("content").getString("sha"))
            .toString()
    }

    private fun anfrage(token: String, methode: String, pfad: String, body: String?): String {
        val url = URL("https://api.github.com/repos/$REPO/contents/$pfad")
        val verbindung = url.openConnection() as HttpsURLConnection
        try {
            verbindung.requestMethod = methode
            verbindung.connectTimeout = 15_000
            verbindung.readTimeout = 20_000
            verbindung.useCaches = false
            verbindung.setRequestProperty("Accept", "application/vnd.github+json")
            verbindung.setRequestProperty("Authorization", "Bearer $token")
            verbindung.setRequestProperty("X-GitHub-Api-Version", "2022-11-28")
            verbindung.setRequestProperty("Cache-Control", "no-cache")
            verbindung.setRequestProperty("User-Agent", "Turnier-Admin-App")
            if (body != null) {
                verbindung.doOutput = true
                verbindung.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                verbindung.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }

            val status = verbindung.responseCode
            val strom = if (status in 200..299) verbindung.inputStream else verbindung.errorStream
            val text = strom?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            if (status !in 200..299) {
                val nachricht = runCatching { JSONObject(text).optString("message") }.getOrNull()
                throw GitHubFehler(status, if (nachricht.isNullOrBlank()) "HTTP $status" else nachricht)
            }
            return text
        } finally {
            verbindung.disconnect()
        }
    }
}
