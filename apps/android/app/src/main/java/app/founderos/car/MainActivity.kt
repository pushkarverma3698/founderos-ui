package app.founderos.car

import android.Manifest
import android.app.Activity
import android.os.Build
import android.os.Bundle
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout

/** Wraps the web app served by the BFF, and starts the decision service. */
class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        if (Settings.isConfigured(this)) showWeb() else showSettings()
    }

    private fun showSettings() {
        val box = EditText(this).apply { hint = getString(R.string.settings_hint); setSingleLine() }
        val save = Button(this).apply {
            text = getString(R.string.settings_save)
            setOnClickListener {
                Settings.setBffUrl(this@MainActivity, box.text.toString())
                if (Settings.isConfigured(this@MainActivity)) showWeb()
            }
        }
        setContentView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 96, 48, 48)
            addView(box, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
            addView(save, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        })
    }

    private fun showWeb() {
        DecisionService.start(this)
        val web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.webViewClient = WebViewClient()
        setContentView(web, android.view.ViewGroup.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        web.loadUrl(Settings.bffUrl(this))
    }
}
