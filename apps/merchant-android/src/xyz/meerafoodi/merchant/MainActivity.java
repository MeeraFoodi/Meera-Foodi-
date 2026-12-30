package xyz.meerafoodi.merchant;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.ProgressDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;

/**
 * Meera Foodi Merchant Android app shell.
 *
 * A single-activity WebView that loads the live merchant portal
 * (https://meerafoodi.xyz/merchant/) below a brand header. Phone OTP login
 * happens inside the portal; Google sign-in opens the Worker OAuth flow in a
 * Custom Tab and returns through {@code meerafoodimerchant://oauth?ticket=...},
 * which this activity forwards to the portal as {@code ?google_ticket=...}.
 *
 * The app checks {@code https://api.meerafoodi.xyz/v1/app/latest/merchant} on
 * launch (and when the page calls the JS bridge) and downloads + verifies a
 * newer APK itself, handing it to Android's package installer via ApkProvider.
 */
public class MainActivity extends Activity {
    private static final String VERSION_NAME = "1.0.0";
    private static final String SITE_URL = "https://meerafoodi.xyz/merchant/";
    private static final String UPDATE_URL = "https://api.meerafoodi.xyz/v1/app/latest/merchant";
    private static final String OAUTH_PREFIX = "https://api.meerafoodi.xyz/v1/auth/google/start";
    private static final String COLOR_BRAND = "#C8440B";
    private static final String COLOR_CREAM = "#FEF6E5";

    private static final int FILE_CHOOSER_REQUEST = 1001;

    private WebView webView;
    private long lastBackAt = 0L;
    private boolean pageLoaded = false;
    private boolean updateChecked = false;
    private boolean updateDialogShowing = false;
    private volatile boolean downloading = false;
    private File pendingInstallFile = null;
    private String pendingDeepLinkUrl = null;
    private ValueCallback<Uri[]> filePathCallback = null;

    private static int dp(Context ctx, int value) {
        return Math.round(value * ctx.getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        setTheme(R.style.Theme_MeeraMerchant);
        super.onCreate(savedInstanceState);
        applyBars();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor(COLOR_CREAM));
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setUserAgentString(s.getUserAgentString() + " MeeraFoodiMerchant/" + VERSION_NAME);

        try {
            CookieManager cm = CookieManager.getInstance();
            cm.setAcceptCookie(true);
        } catch (Throwable ignored) {
            // cookie manager unavailable
        }

        webView.addJavascriptInterface(new Bridge(), "AndroidMerchant");
        webView.setWebViewClient(new Client());
        webView.setWebChromeClient(new Chrome());

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor(COLOR_CREAM));
        root.addView(buildBrandBar());
        LinearLayout.LayoutParams wlp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f);
        root.addView(webView, wlp);
        setContentView(root);

        String start = SITE_URL;
        if (savedInstanceState != null) {
            String saved = savedInstanceState.getString("merchant_url", SITE_URL);
            if (saved != null && saved.startsWith("https://meerafoodi.xyz/")) start = saved;
        }
        webView.loadUrl(start);
        captureOAuthIntent(getIntent());
    }

    private View buildBrandBar() {
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(Color.parseColor(COLOR_BRAND));
        int padH = dp(this, 14);
        int padV = dp(this, 8);
        bar.setPadding(padH, padV, padH, padV);

        int logoSize = dp(this, 34);
        ImageView logo = new ImageView(this);
        logo.setLayoutParams(new LinearLayout.LayoutParams(logoSize, logoSize));
        GradientDrawable plate = new GradientDrawable();
        plate.setColor(Color.WHITE);
        plate.setCornerRadius(dp(this, 10));
        logo.setBackground(plate);
        int lp = dp(this, 3);
        logo.setPadding(lp, lp, lp, lp);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        logo.setImageResource(R.mipmap.ic_launcher);
        bar.addView(logo);

        LinearLayout titles = new LinearLayout(this);
        titles.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams tlp = new LinearLayout.LayoutParams(
                0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        tlp.leftMargin = dp(this, 10);
        titles.setLayoutParams(tlp);

        TextView title = new TextView(this);
        title.setText(R.string.brand_title);
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setIncludeFontPadding(false);
        title.setLineSpacing(0f, 1.05f);
        titles.addView(title);

        TextView sub = new TextView(this);
        sub.setText(R.string.brand_sub);
        sub.setTextColor(Color.parseColor("#FFE4D1"));
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f);
        sub.setIncludeFontPadding(false);
        sub.setPadding(0, dp(this, 2), 0, 0);
        titles.addView(sub);
        bar.addView(titles);

        TextView refresh = new TextView(this);
        refresh.setText(R.string.refresh);
        refresh.setTextColor(Color.WHITE);
        refresh.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        refresh.setTypeface(Typeface.DEFAULT_BOLD);
        refresh.setGravity(Gravity.CENTER);
        refresh.setPadding(dp(this, 12), dp(this, 7), dp(this, 12), dp(this, 7));
        GradientDrawable pill = new GradientDrawable();
        pill.setColor(Color.parseColor("#2EFFFFFF"));
        pill.setCornerRadius(dp(this, 18));
        refresh.setBackground(pill);
        refresh.setContentDescription(getString(R.string.refresh));
        refresh.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (webView != null) webView.reload();
            }
        });
        bar.addView(refresh);
        return bar;
    }

    private void applyBars() {
        Window w = getWindow();
        w.setStatusBarColor(Color.parseColor(COLOR_BRAND));
        w.setNavigationBarColor(Color.WHITE);
        if (Build.VERSION.SDK_INT >= 30) {
            android.view.WindowInsetsController c = w.getInsetsController();
            if (c != null) {
                int mask = android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                c.setSystemBarsAppearance(mask, mask);
            }
        } else if (Build.VERSION.SDK_INT >= 26) {
            View d = w.getDecorView();
            int flags = d.getSystemUiVisibility() | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            d.setSystemUiVisibility(flags);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureOAuthIntent(intent);
    }

    /** Reads meerafoodimerchant://oauth?ticket=...&state=...&error=... from an intent. */
    private void captureOAuthIntent(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (data == null) return;
        if (!"meerafoodimerchant".equalsIgnoreCase(data.getScheme())
                || !"oauth".equalsIgnoreCase(data.getHost())) {
            return;
        }
        String ticket = data.getQueryParameter("ticket");
        String error = data.getQueryParameter("error");
        String target;
        if (ticket != null && ticket.matches("[A-Za-z0-9]{16,64}")) {
            target = SITE_URL + "?google_ticket=" + Uri.encode(ticket);
        } else {
            target = SITE_URL + "?google_error=" + Uri.encode(error == null ? "access_denied" : error);
        }
        try {
            intent.setData(null);
        } catch (Throwable ignored) {
            // some launchers reuse the intent; harmless
        }
        pendingDeepLinkUrl = target;
        if (pageLoaded && webView != null) {
            final String url = target;
            pendingDeepLinkUrl = null;
            webView.post(new Runnable() {
                @Override
                public void run() {
                    if (webView != null) webView.loadUrl(url);
                }
            });
        }
    }

    private void openCustomTab(final String raw) {
        if (raw == null) return;
        final String url = raw.trim();
        if (!url.startsWith(OAUTH_PREFIX)) return;
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        i.addCategory(Intent.CATEGORY_BROWSABLE);
        i.putExtra("com.android.browser.application_id", getPackageName());
        try {
            i.setPackage("com.android.chrome");
            startActivity(i);
            return;
        } catch (ActivityNotFoundException e) {
            i.setPackage(null);
        } catch (Throwable t) {
            i.setPackage(null);
        }
        try {
            startActivity(i);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.no_browser, Toast.LENGTH_SHORT).show();
        } catch (Throwable t) {
            Toast.makeText(this, R.string.no_browser, Toast.LENGTH_SHORT).show();
        }
    }

    private void openExternalUrl(String raw) {
        if (raw == null) return;
        final String url = raw.trim();
        String low = url.toLowerCase(Locale.ROOT);
        if (!(low.startsWith("http://") || low.startsWith("https://") || low.startsWith("tel:")
                || low.startsWith("mailto:") || low.startsWith("sms:") || low.startsWith("whatsapp:"))) {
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

    private void showOfflinePage() {
        if (webView == null) return;
        String html = "<!doctype html><html lang=\"bn\"><head><meta charset=\"utf-8\">"
                + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
                + "<style>body{margin:0;background:#FEF6E5;font-family:system-ui,sans-serif;color:#0E1626;"
                + "display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}"
                + "main{max-width:360px;background:#fff;border:1px solid #F3E3C8;border-radius:20px;"
                + "padding:26px;text-align:center}h1{font-size:19px;margin:0 0 8px}"
                + "p{color:#6B5E4E;line-height:1.6;margin:0 0 16px}"
                + "button{background:#C8440B;color:#fff;border:0;border-radius:12px;padding:12px 22px;"
                + "font-weight:700;font-size:15px}</style></head><body><main>"
                + "<h1>ইন্টারনেট সংযোগ পাওয়া যায়নি</h1>"
                + "<p>মীরা ফুডি মার্চেন্ট পোর্টাল খুলতে ইন্টারনেট সংযোগ দিন, তারপর আবার চেষ্টা করুন।</p>"
                + "<button onclick=\"location.href='" + SITE_URL + "'\">আবার চেষ্টা করুন</button>"
                + "</main></body></html>";
        webView.loadDataWithBaseURL(SITE_URL, html, "text/html", "utf-8", null);
    }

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
            outState.putString("merchant_url", webView.getUrl());
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
        if (pendingInstallFile != null) {
            if (Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls()) {
                installPendingApk();
            }
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("AndroidMerchant");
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
        if (webView.canGoBack()) {
            webView.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackAt < 2200L) {
            lastBackAt = 0L;
            finish();
        } else {
            lastBackAt = now;
            Toast.makeText(this, R.string.back_again, Toast.LENGTH_SHORT).show();
        }
    }

    /* ------------------------------ updater ------------------------------ */

    private static int parseFirstInt(String s) {
        StringBuilder d = new StringBuilder();
        if (s != null) {
            for (int i = 0; i < s.length(); i++) {
                char c = s.charAt(i);
                if (c >= '0' && c <= '9') d.append(c);
                else break;
            }
        }
        try {
            return d.length() == 0 ? 0 : Integer.parseInt(d.toString());
        } catch (Exception e) {
            return 0;
        }
    }

    private static int compareVersions(String a, String b) {
        String[] pa = String.valueOf(a == null ? "" : a).split("\\.");
        String[] pb = String.valueOf(b == null ? "" : b).split("\\.");
        int n = Math.max(pa.length, pb.length);
        for (int i = 0; i < n; i++) {
            int x = i < pa.length ? parseFirstInt(pa[i]) : 0;
            int y = i < pb.length ? parseFirstInt(pb[i]) : 0;
            if (x != y) return x > y ? 1 : -1;
        }
        return 0;
    }

    private static String readAll(InputStream in) throws IOException {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int total = 0;
        int r;
        while ((r = in.read(buf)) > 0) {
            total += r;
            if (total > 512 * 1024) break;
            bos.write(buf, 0, r);
        }
        return new String(bos.toByteArray(), "UTF-8");
    }

    private static String hex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format(Locale.ROOT, "%02x", b & 0xff));
        }
        return sb.toString();
    }

    private void runUpdateCheck(final boolean manual) {
        if (downloading) return;
        if (manual) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Toast.makeText(MainActivity.this, "আপডেট চেক করা হচ্ছে…", Toast.LENGTH_SHORT).show();
                }
            });
        }
        new Thread(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection c = null;
                InputStream in = null;
                try {
                    c = (HttpURLConnection) new URL(UPDATE_URL).openConnection();
                    c.setConnectTimeout(8000);
                    c.setReadTimeout(10000);
                    c.setRequestProperty("Accept", "application/json");
                    c.setRequestProperty("User-Agent", "MeeraFoodiMerchant/" + VERSION_NAME);
                    int code = c.getResponseCode();
                    if (code != 200) {
                        if (manual) toastOnUi("এখনো কোনো নতুন সংস্করণ পাওয়া যায়নি");
                        return;
                    }
                    in = c.getInputStream();
                    JSONObject j = new JSONObject(readAll(in));
                    if (!j.optBoolean("ok", true)) {
                        if (manual) toastOnUi("এখনো কোনো নতুন সংস্করণ পাওয়া যায়নি");
                        return;
                    }
                    final String version = j.optString("version", "");
                    final String apkUrl = j.optString("apkUrl", "");
                    final String sha = j.optString("sha256", "");
                    final String notes = j.optString("notes", "");
                    if (!apkUrl.startsWith("https://github.com/")) return;
                    if (version.length() > 0 && compareVersions(version, VERSION_NAME) > 0) {
                        runOnUiThread(new Runnable() {
                            @Override
                            public void run() {
                                showUpdateDialog(version, apkUrl, sha, notes);
                            }
                        });
                    } else if (manual) {
                        toastOnUi("আপনি সর্বশেষ সংস্করণ v" + VERSION_NAME + " ব্যবহার করছেন");
                    }
                } catch (Exception e) {
                    if (manual) toastOnUi("আপডেট চেক করা যায়নি, ইন্টারনেট দেখে আবার চেষ্টা করুন");
                } finally {
                    try {
                        if (in != null) in.close();
                    } catch (Exception ignored) {}
                    if (c != null) c.disconnect();
                }
            }
        }).start();
    }

    private void toastOnUi(final String msg) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void showUpdateDialog(final String version, final String apkUrl, final String sha, final String notes) {
        if (isFinishing() || updateDialogShowing) return;
        updateDialogShowing = true;
        String cleanNotes = notes == null ? "" : notes.trim();
        if (cleanNotes.length() > 420) cleanNotes = cleanNotes.substring(0, 420) + "…";
        String msg = "নতুন সংস্করণ v" + version + " পাওয়া গেছে (আপনার আছে v" + VERSION_NAME + ")।\n\n"
                + (cleanNotes.length() > 0 ? cleanNotes + "\n\n" : "")
                + "এখনই ডাউনলোড ও ইনস্টল করবেন?";
        AlertDialog.Builder b = new AlertDialog.Builder(this);
        b.setTitle("Meera Foodi Merchant আপডেট");
        b.setMessage(msg);
        b.setPositiveButton("আপডেট করুন", new DialogInterface.OnClickListener() {
            @Override
            public void onClick(DialogInterface d, int w) {
                updateDialogShowing = false;
                startDownload(apkUrl, sha, "MeeraFoodiMerchant-v" + version + ".apk");
            }
        });
        b.setNegativeButton("পরে", new DialogInterface.OnClickListener() {
            @Override
            public void onClick(DialogInterface d, int w) {
                updateDialogShowing = false;
            }
        });
        b.setOnCancelListener(new DialogInterface.OnCancelListener() {
            @Override
            public void onCancel(DialogInterface d) {
                updateDialogShowing = false;
            }
        });
        try {
            b.show();
        } catch (Throwable t) {
            updateDialogShowing = false;
        }
    }

    private void startDownload(final String url, final String expectedSha, final String fileName) {
        if (downloading) return;
        downloading = true;
        final ProgressDialog pd = new ProgressDialog(this);
        pd.setTitle("ডাউনলোড হচ্ছে");
        pd.setMessage(fileName);
        pd.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
        pd.setMax(100);
        pd.setCancelable(false);
        try {
            pd.show();
        } catch (Throwable ignored) {}
        new Thread(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection c = null;
                InputStream in = null;
                FileOutputStream fos = null;
                File tmp = null;
                try {
                    File dir = new File(getCacheDir(), "updates");
                    if (!dir.exists() && !dir.mkdirs()) throw new IOException("storage");
                    String safeName = fileName.replaceAll("[^A-Za-z0-9._-]", "_");
                    tmp = new File(dir, safeName + ".part");
                    File out = new File(dir, safeName);
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setInstanceFollowRedirects(true);
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(20000);
                    c.setRequestProperty("User-Agent", "MeeraFoodiMerchant/" + VERSION_NAME);
                    int code = c.getResponseCode();
                    if (code != 200) throw new IOException("HTTP " + code);
                    int total = c.getContentLength();
                    MessageDigest md = MessageDigest.getInstance("SHA-256");
                    in = c.getInputStream();
                    fos = new FileOutputStream(tmp);
                    byte[] buf = new byte[16384];
                    long done = 0;
                    int lastPct = -1;
                    int r;
                    while ((r = in.read(buf)) > 0) {
                        fos.write(buf, 0, r);
                        md.update(buf, 0, r);
                        done += r;
                        if (total > 0) {
                            final int pct = (int) Math.min(100, done * 100 / total);
                            if (pct != lastPct) {
                                lastPct = pct;
                                runOnUiThread(new Runnable() {
                                    @Override
                                    public void run() {
                                        try {
                                            pd.setProgress(pct);
                                        } catch (Throwable ignored) {}
                                    }
                                });
                            }
                        }
                    }
                    fos.flush();
                    fos.close();
                    fos = null;
                    String actual = hex(md.digest());
                    if (expectedSha != null && expectedSha.length() == 64
                            && !expectedSha.equalsIgnoreCase(actual)) {
                        throw new IOException("SHA-256 mismatch");
                    }
                    if (out.exists()) out.delete();
                    if (!tmp.renameTo(out)) throw new IOException("save failed");
                    tmp = null;
                    downloading = false;
                    final File ready = out;
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            try {
                                pd.dismiss();
                            } catch (Throwable ignored) {}
                            pendingInstallFile = ready;
                            installPendingApk();
                        }
                    });
                } catch (Exception e) {
                    downloading = false;
                    if (tmp != null && tmp.exists()) tmp.delete();
                    final String em = e.getMessage() == null ? "" : e.getMessage();
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            try {
                                pd.dismiss();
                            } catch (Throwable ignored) {}
                            Toast.makeText(MainActivity.this, "আপডেট ডাউনলোড ব্যর্থ: " + em, Toast.LENGTH_LONG).show();
                        }
                    });
                } finally {
                    try {
                        if (fos != null) fos.close();
                    } catch (Exception ignored) {}
                    try {
                        if (in != null) in.close();
                    } catch (Exception ignored) {}
                    if (c != null) c.disconnect();
                }
            }
        }).start();
    }

    private void installPendingApk() {
        final File f = pendingInstallFile;
        if (f == null || !f.isFile()) {
            pendingInstallFile = null;
            return;
        }
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            Toast.makeText(this, "আপডেট ইনস্টল করতে সেটিংসে এই অ্যাপকে অনুমতি দিন", Toast.LENGTH_LONG).show();
            try {
                Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName()));
                startActivity(settings);
            } catch (Throwable t) {
                // settings screen unavailable on this device
            }
            return;
        }
        try {
            Uri apkUri = ApkProvider.uriFor(f);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(apkUri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            pendingInstallFile = null;
            startActivity(i);
        } catch (Throwable t) {
            Toast.makeText(this, R.string.no_app, Toast.LENGTH_SHORT).show();
        }
    }

    /* ------------------------------- bridge ------------------------------ */

    private final class Bridge {
        @JavascriptInterface
        public void openGoogleAuth(final String url) {
            if (url == null) return;
            final String target = url.trim();
            if (!target.startsWith(OAUTH_PREFIX)) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    openCustomTab(target);
                }
            });
        }

        @JavascriptInterface
        public void checkForUpdate() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    runUpdateCheck(true);
                }
            });
        }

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
            } catch (Throwable ignored) {
                // ignore devices without a vibrator
            }
        }

        @JavascriptInterface
        public String getVersion() {
            return VERSION_NAME;
        }
    }

    /* ------------------------------- chrome ------------------------------ */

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
            if (params != null && params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }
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

    /* ------------------------------ webview ------------------------------ */

    private final class Client extends WebViewClient {
        private boolean handleUri(Uri uri) {
            if (uri == null) return false;
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            if ("meerafoodimerchant".equals(scheme)) return true;
            if ("http".equals(scheme) || "https".equals(scheme)) {
                String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
                String path = uri.getPath() == null ? "" : uri.getPath();
                if ("meerafoodi.xyz".equals(host) || "www.meerafoodi.xyz".equals(host)) {
                    if (path.startsWith("/v1/auth/google/start")) {
                        openCustomTab(uri.toString());
                        return true;
                    }
                    return false;
                }
                if ("api.meerafoodi.xyz".equals(host)) {
                    if (path.startsWith("/v1/auth/google/start")) openCustomTab(uri.toString());
                    return true;
                }
                openExternalUrl(uri.toString());
                return true;
            }
            if ("tel".equals(scheme) || "mailto".equals(scheme) || "sms".equals(scheme)
                    || "whatsapp".equals(scheme)) {
                openExternalUrl(uri.toString());
            }
            return true;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (request == null) return false;
            if (Build.VERSION.SDK_INT >= 24 && !request.isForMainFrame()) return false;
            return handleUri(request.getUrl());
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return handleUri(url == null ? null : Uri.parse(url));
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            pageLoaded = true;
            if (pendingDeepLinkUrl != null && webView != null) {
                final String u = pendingDeepLinkUrl;
                pendingDeepLinkUrl = null;
                webView.loadUrl(u);
                return;
            }
            if (!updateChecked) {
                updateChecked = true;
                runUpdateCheck(false);
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (request == null || !request.isForMainFrame()) return;
            Uri u = request.getUrl();
            if (u != null && "data".equalsIgnoreCase(u.getScheme())) return;
            showOfflinePage();
        }
    }
}
