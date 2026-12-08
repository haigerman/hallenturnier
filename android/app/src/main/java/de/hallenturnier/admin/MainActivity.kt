package de.hallenturnier.admin

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.WindowInsets
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout

class MainActivity : Activity() {

    private lateinit var webView: WebView
    private lateinit var bridge: Bridge

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this)
        val rahmen = FrameLayout(this)
        rahmen.setBackgroundColor(getColor(R.color.akzent))
        rahmen.addView(webView)
        setContentView(rahmen)

        // Ab Android 15 zeichnet die App bis unter die Systemleisten – Platz freihalten.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            rahmen.setOnApplyWindowInsetsListener { v, insets ->
                val r = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime())
                v.setPadding(r.left, r.top, r.right, r.bottom)
                insets
            }
        }

        with(webView.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            setGeolocationEnabled(false)
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = false
        }

        // Nur die mitgelieferte Oberfläche läuft in der App; alles andere öffnet der Browser.
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                if (url.scheme == "file" && url.path?.startsWith("/android_asset/") == true) return false
                if (url.scheme == "https") {
                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, url)) }
                }
                return true
            }
        }

        // Für Bestätigungsdialoge (z. B. „Ergebnis wirklich löschen?“)
        webView.webChromeClient = WebChromeClient()

        bridge = Bridge(this, webView)
        webView.addJavascriptInterface(bridge, "Android")
        webView.loadUrl("file:///android_asset/index.html")
    }

    override fun onResume() {
        super.onResume()
        webView.evaluateJavascript("window.beiRueckkehr && window.beiRueckkehr()", null)
    }

    @Deprecated("Für ältere Android-Versionen weiterhin nötig")
    override fun onBackPressed() {
        webView.evaluateJavascript("window.zurueck ? window.zurueck() : false") { ergebnis ->
            if (ergebnis != "true") {
                @Suppress("DEPRECATION")
                super.onBackPressed()
            }
        }
    }

    override fun onDestroy() {
        bridge.beenden()
        webView.destroy()
        super.onDestroy()
    }
}
