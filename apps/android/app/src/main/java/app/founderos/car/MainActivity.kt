package app.founderos.car

import android.Manifest
import android.app.Activity
import android.os.Build
import android.os.Bundle
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.app.AlertDialog
import android.bluetooth.BluetoothManager
import android.content.Intent
import android.content.pm.PackageManager
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.CheckBox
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
        // A geo: link (the park spot) opens the phone's own map app; the page itself stays in the WebView.
        voice?.destroy()
        voice = VoiceBridge(this, web).also { web.addJavascriptInterface(it, "FounderOSVoice") }
        web.webChromeClient = WebChromeClient()
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: android.webkit.WebResourceRequest): Boolean {
                if (request.url.scheme != "geo") return false
                try { startActivity(Intent(Intent.ACTION_VIEW, request.url)) } catch (e: android.content.ActivityNotFoundException) { /* no map app installed: nothing to open */ }
                return true
            }
        }
        carButton = Button(this).apply { setOnClickListener { pickCar() } }
        refreshCarButton()
        val briefBox = CheckBox(this).apply {
            text = getString(R.string.brief_on_connect)
            isChecked = Settings.briefEnabled(this@MainActivity)
            setOnCheckedChangeListener { _, on -> Settings.setBriefEnabled(this@MainActivity, on) }
        }
        setContentView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(carButton, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
            addView(briefBox, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
            addView(web, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
        })
        web.loadUrl(Settings.bffUrl(this))
    }

    private lateinit var carButton: Button
    private var voice: VoiceBridge? = null

    override fun onDestroy() {
        voice?.destroy()
        super.onDestroy()
    }

    private fun refreshCarButton() {
        val name = Settings.carName(this)
        carButton.text = if (name == null) getString(R.string.car_none) else getString(R.string.car_picked, name)
    }

    /** Location is asked for here, the one place it is needed. A denial is fine: drives are then logged with times only. */
    private fun pickCar() {
        val wanted = buildList {
            if (Build.VERSION.SDK_INT >= 31) add(Manifest.permission.BLUETOOTH_CONNECT)
            add(Manifest.permission.ACCESS_FINE_LOCATION)
        }.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (wanted.isEmpty()) showDevices() else requestPermissions(wanted.toTypedArray(), REQ_DRIVE)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == VoiceBridge.REQ_MIC) {
            voice?.onMicResult(grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED)
            return
        }
        if (requestCode != REQ_DRIVE && requestCode != REQ_BACKGROUND) return
        // Android 11+ wants "all the time" location as its own request, after the while-in-use one.
        val fine = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (requestCode == REQ_DRIVE && fine && Build.VERSION.SDK_INT >= 30 && checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.ACCESS_BACKGROUND_LOCATION), REQ_BACKGROUND)
        } else {
            showDevices()
        }
    }

    private fun showDevices() {
        val bonded = try {
            (getSystemService(BLUETOOTH_SERVICE) as BluetoothManager).adapter?.bondedDevices?.toList().orEmpty()
        } catch (e: SecurityException) {
            emptyList() // Bluetooth permission denied: no list to pick from
        }
        if (bonded.isEmpty()) {
            AlertDialog.Builder(this).setMessage(R.string.car_no_devices).setPositiveButton(android.R.string.ok, null).show()
            return
        }
        val names = bonded.map { it.name ?: it.address }.toTypedArray()
        AlertDialog.Builder(this).setTitle(R.string.car_pick_title).setItems(names) { _, i ->
            Settings.setCar(this, bonded[i].address, names[i])
            refreshCarButton()
        }.show()
    }

    private companion object {
        const val REQ_DRIVE = 2
        const val REQ_BACKGROUND = 3
    }
}
