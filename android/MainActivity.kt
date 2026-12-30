package com.synkk4.humm

import android.graphics.Color
import android.os.Bundle
import android.view.View
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        val dark = SystemBarStyle.dark(Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = dark, navigationBarStyle = dark)
        super.onCreate(savedInstanceState)

        // Size the WebView itself so CSS viewport units and the keyboard agree.
        val content = findViewById<View>(android.R.id.content)
        content.setBackgroundColor(Color.rgb(12, 9, 18))
        ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
            val safe = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime()
            )
            view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
            WindowInsetsCompat.CONSUMED
        }
        ViewCompat.requestApplyInsets(content)
        val network = "android.permission.ACCESS_LOCAL_NETWORK"
        if (android.os.Build.VERSION.SDK_INT >= 37 &&
            checkSelfPermission(network) != android.content.pm.PackageManager.PERMISSION_GRANTED &&
            savedInstanceState == null) {
            requestPermissions(arrayOf(network), 1)
        }
    }

    override fun onWebViewCreate(webView: android.webkit.WebView) {
        super.onWebViewCreate(webView)
        webView.settings.mediaPlaybackRequiresUserGesture = false
        if (!androidx.webkit.WebViewFeature.isFeatureSupported(androidx.webkit.WebViewFeature.WEB_MESSAGE_LISTENER)) return
        androidx.webkit.WebViewCompat.addWebMessageListener(webView, "hummNative",
            setOf("http://tauri.localhost", "https://tauri.localhost")) { _, message, _, main, reply ->
            if (main) runCatching {
                val data = org.json.JSONObject(message.data ?: "{}")
                when (data.optString("type")) {
                    "find" -> discover(reply)
                    "effect" -> playEffect(data)
                }
            }
        }
    }

    private var audioStarted = false
    private fun playEffect(data: org.json.JSONObject) {
        val strength = data.optDouble("strength", 0.0).coerceIn(0.0, 1.0)
        if (strength > 0) {
            val vibrator = getSystemService(android.os.Vibrator::class.java)
            if (vibrator?.hasVibrator() == true) {
                vibrator.vibrate(android.os.VibrationEffect.createOneShot((8 + 20 * strength).toLong(), (1 + 254 * strength).toInt()))
            }
        }
        val volume = data.optDouble("volume", 0.0).coerceIn(0.0, 1.0).toFloat()
        if (volume == 0f) return
        val bytes = android.util.Base64.decode(data.getString("wave"), android.util.Base64.DEFAULT)
        if (bytes.size !in 45..64000) return
        val track = android.media.AudioTrack.Builder()
            .setAudioAttributes(android.media.AudioAttributes.Builder()
                .setUsage(android.media.AudioAttributes.USAGE_MEDIA)
                .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
            .setAudioFormat(android.media.AudioFormat.Builder().setSampleRate(22050)
                .setChannelMask(android.media.AudioFormat.CHANNEL_OUT_MONO)
                .setEncoding(android.media.AudioFormat.ENCODING_PCM_16BIT).build())
            .setBufferSizeInBytes(bytes.size - 44).setTransferMode(android.media.AudioTrack.MODE_STATIC).build()
        android.os.Handler(mainLooper).postDelayed({ track.release() }, 650)
        track.write(bytes, 44, bytes.size - 44)
        track.setVolume(volume)
        track.play()
        if (track.playState == android.media.AudioTrack.PLAYSTATE_PLAYING && !audioStarted) {
            audioStarted = true
            android.util.Log.i("HummAudio", "native player started")
        }
    }

    @Suppress("DEPRECATION")
    private fun discover(reply: androidx.webkit.JavaScriptReplyProxy) {
        val manager = getSystemService(android.net.nsd.NsdManager::class.java) ?: return
        val hosts = java.util.concurrent.ConcurrentHashMap<String,String>()
        val queue = java.util.concurrent.ConcurrentLinkedQueue<android.net.nsd.NsdServiceInfo>()
        val busy = java.util.concurrent.atomic.AtomicBoolean()
        fun resolveNext() {
            if (!busy.compareAndSet(false,true)) return
            val service = queue.poll()
            if (service == null) { busy.set(false); return }
            manager.resolveService(service, object: android.net.nsd.NsdManager.ResolveListener {
                override fun onResolveFailed(info:android.net.nsd.NsdServiceInfo, code:Int){ busy.set(false); resolveNext() }
                override fun onServiceResolved(info:android.net.nsd.NsdServiceInfo) {
                    val ip = info.host
                    if (info.port == 48627 && ip is java.net.Inet4Address) ip.hostAddress?.let { hosts[it] = info.serviceName }
                    busy.set(false)
                    resolveNext()
                }
            })
        }
        val listener = object: android.net.nsd.NsdManager.DiscoveryListener {
            override fun onDiscoveryStarted(type:String) {}
            override fun onDiscoveryStopped(type:String) {}
            override fun onServiceLost(info:android.net.nsd.NsdServiceInfo) {}
            override fun onStartDiscoveryFailed(type:String,code:Int) {}
            override fun onStopDiscoveryFailed(type:String,code:Int) {}
            override fun onServiceFound(info:android.net.nsd.NsdServiceInfo) {
                queue.add(info)
                resolveNext()
            }
        }
        manager.discoverServices("_humm._tcp.", android.net.nsd.NsdManager.PROTOCOL_DNS_SD, listener)
        android.os.Handler(mainLooper).postDelayed({
            runCatching { manager.stopServiceDiscovery(listener) }
            val list = org.json.JSONArray()
            hosts.forEach { (ip, name) -> list.put(org.json.JSONArray(listOf(name,ip))) }
            runCatching { reply.postMessage(list.toString()) }
        }, 3000)
    }
}
