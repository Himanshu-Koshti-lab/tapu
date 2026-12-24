package app.tapu;

import android.app.Activity;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;

/** A full-screen page showing the game, served by the small server inside this app. */
public final class MainActivity extends Activity {
    private static Relay live; // Android may open a new screen before it closes the old one
    private Relay relay;
    private WebView web;
    private WifiManager.WifiLock wifi;
    private Gyro gyro;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        try {
            if (live != null) live.stop();
            live = relay = new Relay(getAssets());
            relay.start();
        } catch (Exception e) {
            TextView t = new TextView(this);
            t.setText("Tapu could not start its game server: " + e.getMessage());
            t.setTextColor(Color.WHITE); t.setPadding(80, 80, 80, 80);
            setContentView(t);
            return;
        }
        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wm != null) {
            int mode = Build.VERSION.SDK_INT >= 29 ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
            wifi = wm.createWifiLock(mode, "tapu:game");
            wifi.setReferenceCounted(false);
        }
        gyro = new Gyro(this);
        open();
    }

    private void open() {
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(0xFF12303A);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        final String home = "http://127.0.0.1:" + relay.port + "/";
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !r.getUrl().toString().startsWith(home); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { v.destroy(); open(); return true; }
        });
        web.addJavascriptInterface(gyro, "TapuGyro");
        setContentView(web);
        web.loadUrl(home + "#app=" + relay.key);
        web.requestFocus();
        fullScreen();
    }

    private void fullScreen() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) { c.hide(WindowInsets.Type.systemBars()); c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override public void onWindowFocusChanged(boolean has) { super.onWindowFocusChanged(has); if (has && web != null) fullScreen(); }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); if (gyro != null) gyro.show(true); if (wifi != null) wifi.acquire(); }
    @Override protected void onPause() { if (wifi != null && wifi.isHeld()) wifi.release(); if (gyro != null) gyro.show(false); if (web != null) web.onPause(); super.onPause(); }
    @Override protected void onDestroy() { if (web != null) web.destroy(); if (relay != null) relay.stop(); super.onDestroy(); }

    /** Back closes what is open in the game first, and leaves the app only from the first screen. */
    @Override public void onBackPressed() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("!!(window.tapuBack && window.tapuBack())", used -> { if (!"true".equals(used)) finish(); });
    }
}
