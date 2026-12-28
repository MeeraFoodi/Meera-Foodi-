package xyz.meerafoodi.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Meera Foodi Android shell.
 *
 * A single-activity WebView that loads the bundled offline web app from assets/web
 * through the virtual https origin {@code https://appassets.androidplatform.net/}.
 * Every request to that host is answered from the APK's assets. Network access
 * (INTERNET permission, https only) is used for the auth gateway
 * (https://api.meerafoodi.xyz) and nothing else; top-level navigations to other
 * sites open in the user's browser instead of inside the app.
 *
 * Google sign-in returns through the custom scheme {@code meerafoodi://oauth?ticket=...}
 * which is forwarded to the web app as {@code window.__meeraOAuth({ticket, state, error})}.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + HOST + "/index.html";
    private static final String COLOR_LIGHT_STATUS = "#083D2E";
    private static final String COLOR_LIGHT_NAV = "#FFFFFF";
    private static final String COLOR_LIGHT_BG = "#FFF9F4";
    private static final String COLOR_DARK = "#08110E";

    private static final int FILE_CHOOSER_REQUEST = 1001;

    private WebView webView;
    private long lastBackAt = 0L;
    private boolean pageLoaded = false;
    private String pendingOAuth = null;
    private ValueCallback<Uri[]> filePathCallback = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        setTheme(R.style.Theme_Meera);
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor(COLOR_LIGHT_BG));
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        webView.addJavascriptInterface(new Bridge(), "MeeraNative");
        webView.setWebViewClient(new Client());
        webView.setWebChromeClient(new Chrome());
        setContentView(webView);

        applyTheme(false);

        if (savedInstanceState != null) {
            String url = savedInstanceState.getString("meera_url", START_URL);
            if (url == null || !url.startsWith("https://" + HOST + "/")) url = START_URL;
            webView.loadUrl(url);
        } else {
            webView.loadUrl(START_URL);
        }
        captureOAuthIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureOAuthIntent(intent);
    }

    /** Reads meerafoodi://oauth?ticket=...&state=...&error=... from an intent. */
    private void captureOAuthIntent(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (data == null) return;
        if (!"meerafoodi".equalsIgnoreCase(data.getScheme()) || !"oauth".equalsIgnoreCase(data.getHost())) return;
        try {
            org.json.JSONObject o = new org.json.JSONObject();
            String ticket = data.getQueryParameter("ticket");
            String state = data.getQueryParameter("state");
            String error = data.getQueryParameter("error");
            if (ticket != null) o.put("ticket", ticket);
            if (state != null) o.put("state", state);
            if (error != null) o.put("error", error);
            pendingOAuth = o.toString();
            deliverOAuth();
        } catch (Throwable ignored) {
            // malformed oauth redirect: ignore rather than crash
        }
    }

    private void deliverOAuth() {
        if (pendingOAuth == null || webView == null || !pageLoaded) return;
        final String payload = pendingOAuth;
        pendingOAuth = null;
        webView.post(new Runnable() {
            @Override
            public void run() {
                if (webView == null) return;
                webView.evaluateJavascript(
                        "(function(){try{if(typeof window.__meeraOAuth==='function'){window.__meeraOAuth(" + payload + ");}}catch(e){}})()",
                        null);
            }
        });
    }

    /** File chooser for <input type="file"> (partner document / shop / product photo uploads). */
    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (filePathCallback == null) return;
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    results = new Uri[clip.getItemCount()];
                    for (int i = 0; i < clip.getItemCount(); i++) results[i] = clip.getItemAt(i).getUri();
                } else if (data.getData() != null) {
                    results = new Uri[] { data.getData() };
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null && webView.getUrl() != null) {
            outState.putString("meera_url", webView.getUrl());
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("MeeraNative");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(function(){try{return String(window.__meeraBack?window.__meeraBack():'exit');}catch(e){return 'exit';}})()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        boolean wantsExit = value != null && value.contains("exit");
                        if (!wantsExit) {
                            lastBackAt = 0L;
                            return;
                        }
                        long now = System.currentTimeMillis();
                        if (now - lastBackAt < 2200L) {
                            lastBackAt = 0L;
                            finish();
                        } else {
                            lastBackAt = now;
                            Toast.makeText(MainActivity.this, R.string.back_again, Toast.LENGTH_SHORT).show();
                        }
                    }
                });
    }

    private void applyTheme(boolean dark) {
        Window w = getWindow();
        w.setStatusBarColor(Color.parseColor(dark ? COLOR_DARK : COLOR_LIGHT_STATUS));
        w.setNavigationBarColor(Color.parseColor(dark ? COLOR_DARK : COLOR_LIGHT_NAV));
        if (Build.VERSION.SDK_INT >= 30) {
            android.view.WindowInsetsController c = w.getInsetsController();
            if (c != null) {
                int mask = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                c.setSystemBarsAppearance(dark ? 0 : mask, mask);
            }
        } else {
            View d = w.getDecorView();
            int flags = d.getSystemUiVisibility();
            if (Build.VERSION.SDK_INT >= 23) {
                if (dark) flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                else flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            }
            if (Build.VERSION.SDK_INT >= 26) {
                if (dark) flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                else flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            d.setSystemUiVisibility(flags);
        }
        if (webView != null) webView.setBackgroundColor(Color.parseColor(dark ? COLOR_DARK : COLOR_LIGHT_BG));
    }

    private void openExternalUrl(String raw) {
        if (raw == null) return;
        final String url = raw.trim();
        String low = url.toLowerCase(Locale.ROOT);
        if (!(low.startsWith("http://") || low.startsWith("https://") || low.startsWith("tel:")
                || low.startsWith("mailto:") || low.startsWith("sms:"))) {
            return;
        }
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.no_app, Toast.LENGTH_SHORT).show();
        } catch (Throwable t) {
            // never crash the shell because of an external link
        }
    }

    private final class Bridge {
        @JavascriptInterface
        public void vibrate(int ms) {
            try {
                Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (v == null || !v.hasVibrator()) return;
                int d = Math.max(1, Math.min(60, ms));
                if (Build.VERSION.SDK_INT >= 26) {
                    v.vibrate(VibrationEffect.createOneShot(d, VibrationEffect.DEFAULT_AMPLITUDE));
                } else {
                    v.vibrate(d);
                }
            } catch (Throwable t) {
                // ignore devices without a vibrator
            }
        }

        @JavascriptInterface
        public void setTheme(final String theme) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    applyTheme("dark".equals(theme));
                }
            });
        }

        @JavascriptInterface
        public void share(final String text) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent i = new Intent(Intent.ACTION_SEND);
                        i.setType("text/plain");
                        i.putExtra(Intent.EXTRA_TEXT, text == null ? "" : text);
                        startActivity(Intent.createChooser(i, getString(R.string.share_title)));
                    } catch (Throwable t) {
                        // ignore share failures
                    }
                }
            });
        }

        @JavascriptInterface
        public void copy(final String text) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                        if (cm != null) {
                            cm.setPrimaryClip(ClipData.newPlainText("Meera Foodi", text == null ? "" : text));
                        }
                    } catch (Throwable t) {
                        // ignore clipboard failures
                    }
                }
            });
        }

        @JavascriptInterface
        public void openExternal(final String url) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    openExternalUrl(url);
                }
            });
        }

        @JavascriptInterface
        public void finishApp() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    finish();
                }
            });
        }

        @JavascriptInterface
        public String getVersion() {
            return "1.4.0";
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(null);
                filePathCallback = null;
            }
            filePathCallback = callback;
            Intent intent;
            try {
                intent = params != null ? params.createIntent() : new Intent(Intent.ACTION_GET_CONTENT);
            } catch (Throwable t) {
                intent = new Intent(Intent.ACTION_GET_CONTENT);
            }
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("image/*");
            try {
                startActivityForResult(Intent.createChooser(intent, "Choose photo"), FILE_CHOOSER_REQUEST);
                return true;
            } catch (ActivityNotFoundException e) {
                filePathCallback = null;
                return false;
            } catch (Throwable t) {
                filePathCallback = null;
                return false;
            }
        }
    }

    private final class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request == null ? null : request.getUrl();
            if (uri != null && HOST.equals(uri.getHost())) {
                return serve(uri.getPath());
            }
            // Bundled app assets are answered locally above. Everything else (e.g. the
            // https auth gateway) goes through the normal network stack; cleartext is off.
            return null;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            pageLoaded = true;
            deliverOAuth();
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request == null ? null : request.getUrl();
            if (uri != null && HOST.equals(uri.getHost())) return false;
            openExternalUrl(uri == null ? null : uri.toString());
            return true;
        }
    }

    private WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<String, String>(),
                new ByteArrayInputStream(new byte[0]));
    }

    private WebResourceResponse serve(String path) {
        if (path == null || path.isEmpty() || "/".equals(path)) path = "/index.html";
        String rel = path.startsWith("/") ? path.substring(1) : path;
        try {
            rel = Uri.decode(rel);
        } catch (Throwable ignored) {
            // keep the raw path
        }
        if (rel == null || rel.isEmpty() || rel.contains("..") || rel.contains("\\") || rel.startsWith("/")) {
            return notFound();
        }
        if (rel.endsWith("/")) rel = rel + "index.html";
        InputStream in = null;
        try {
            in = getAssets().open("web/" + rel);
            String mime = mimeOf(rel);
            boolean text = mime.startsWith("text/") || mime.equals("application/javascript")
                    || mime.equals("application/json") || mime.equals("image/svg+xml");
            Map<String, String> headers = new HashMap<String, String>();
            headers.put("Cache-Control", "no-store");
            headers.put("X-Content-Type-Options", "nosniff");
            if (text || mime.startsWith("font/")) headers.put("Access-Control-Allow-Origin", "*");
            return new WebResourceResponse(mime, text ? "utf-8" : null, 200, "OK", headers, in);
        } catch (IOException e) {
            if (in != null) {
                try { in.close(); } catch (IOException ignored) {}
            }
            return notFound();
        }
    }

    private static String mimeOf(String rel) {
        String p = rel.toLowerCase(Locale.ROOT);
        if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "application/javascript";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".ico")) return "image/x-icon";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".woff")) return "font/woff";
        if (p.endsWith(".ttf")) return "font/ttf";
        if (p.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }
}
