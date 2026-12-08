package de.hallenturnier.admin

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * Verbindung zwischen der Oberfläche (assets/, JavaScript) und Android.
 * Der Token verlässt diese Klasse nie – die Oberfläche kann ihn
 * nur setzen oder löschen, aber nicht auslesen.
 */
class Bridge(private val activity: Activity, private val webView: WebView) {

    private val ausfuehrer = Executors.newSingleThreadExecutor()
    private val tokens = TokenStore(activity)
    private val daten = activity.getSharedPreferences("daten", Context.MODE_PRIVATE)

    @JavascriptInterface
    fun hatToken(): Boolean = tokens.laden() != null

    @JavascriptInterface
    fun tokenSpeichern(token: String) = tokens.speichern(token.trim())

    @JavascriptInterface
    fun tokenLoeschen() = tokens.loeschen()

    /** Kleiner lokaler Speicher (Zwischenstand, noch nicht übertragene Ergebnisse). */
    @JavascriptInterface
    fun holen(schluessel: String): String? = daten.getString(schluessel, null)

    @JavascriptInterface
    fun ablegen(schluessel: String, wert: String?) {
        daten.edit().apply { if (wert == null) remove(schluessel) else putString(schluessel, wert) }.apply()
    }

    @JavascriptInterface
    fun version(): String =
        runCatching { activity.packageManager.getPackageInfo(activity.packageName, 0).versionName }
            .getOrNull() ?: "?"

    @JavascriptInterface
    fun homepage(): String = GitHubApi.HOMEPAGE

    @JavascriptInterface
    fun oeffnen(url: String) {
        if (!url.startsWith("https://")) return
        activity.runOnUiThread {
            runCatching { activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
        }
    }

    @JavascriptInterface
    fun lesen(id: String, pfad: String) = imHintergrund(id) {
        GitHubApi.lesen(token(), pfad)
    }

    @JavascriptInterface
    fun schreiben(id: String, pfad: String, text: String, sha: String, nachricht: String) =
        imHintergrund(id) {
            GitHubApi.schreiben(token(), pfad, text, sha, nachricht)
        }

    fun beenden() = ausfuehrer.shutdownNow()

    private fun token(): String =
        tokens.laden() ?: throw GitHubFehler(401, "Kein Token gespeichert")

    private fun imHintergrund(id: String, aufgabe: () -> String) {
        ausfuehrer.execute {
            val (ok, inhalt) = try {
                true to aufgabe()
            } catch (e: GitHubFehler) {
                false to JSONObject().put("status", e.status).put("message", e.message ?: "").toString()
            } catch (e: Exception) {
                false to JSONObject().put("status", 0)
                    .put("message", e.message ?: e.javaClass.simpleName).toString()
            }
            val js = "window.__antwort(${JSONObject.quote(id)}, $ok, ${JSONObject.quote(inhalt)})"
            webView.post { webView.evaluateJavascript(js, null) }
        }
    }
}
