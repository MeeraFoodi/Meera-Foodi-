package xyz.meerafoodi.merchant;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.ProgressDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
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
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Meera Foodi Merchant Android app shell.
 *
 * A single-activity WebView that loads the live merchant portal
 * (https://meerafoodi.xyz/merchant/) below a brand header. Phone OTP login
 * happens inside the portal; Google sign-in opens the Worker OAuth flow in a
 * Custom Tab and returns through {@code meerafoodimerchant://oauth?ticket=...},
 * which this activity forwards to the portal as {@code ?google_ticket=...}.
 *
 * A bundled offline page (brand fonts + logo served from the virtual
 * {@code https://appassets.androidplatform.net/} origin) is shown when the
 * portal cannot be reached. The app checks
 * {@code https://api.meerafoodi.xyz/v1/app/latest/merchant} on launch (and when
 * the page calls the JS bridge) and downloads + verifies a newer APK itself,
 * handing it to Android's package installer via ApkProvider.
 */
public class MainActivity extends Activity {
    private static final String VERSION_NAME = "1.0.1";
    private static final String SITE_URL = "https://meerafoodi.xyz/merchant/";
    private static final String UPDATE_URL = "https://api.meerafoodi.xyz/v1/app/latest/merchant";
    private static final String OAUTH_PREFIX = "https://api.meerafoodi.xyz/v1/auth/google/start";
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String ASSET_BASE = "https://" + ASSET_HOST + "/";
    private static final String OFFLINE_URL = ASSET_BASE + "offline.html";
    private static final String COLOR_BRAND = "#C8440B";
    private static final String COLOR_BRAND_DARK = "#A93708";
    private static final String COLOR_CREAM = "#FEF6E5";
    private static final String COLOR_DARK = "#0E1626";
    private static final String COLOR_MUTED = "#6B5E4E";
    private static final String COLOR_AMBER = "#F4A300";
    private static final String COLOR_BORDER = "#F3E3C8";

    private static final int FILE_CHOOSER_REQUEST = 1001;

    private WebView webView;
    private FrameLayout webHost;
    private View loadingView;
    private ProgressBar topProgress;
    private View errorView;
    private boolean pageLoaded = false;
    private boolean firstPageShown = false;
    private long lastBackAt = 0L;
    private boolean updateChecked = false;
    private boolean updateDialogShowing = false;
    private volatile boolean downloading = false;
    private File pendingInstallFile = null;
    private String pendingDeepLinkUrl = null;
    private String currentUrl = SITE_URL;
    private ValueCallback<Uri[]> filePathCallback = null;
    private Typeface bodyFont;
    private Typeface titleFont;

    private static int dp(Context ctx, int value) {
        return Math.round(value * ctx.getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        try {
            setTheme(R.style.Theme_MeeraMerchant);
        } catch (Throwable ignored) {
            // keep the manifest theme if the explicit theme cannot be resolved
        }
        super.onCreate(savedInstanceState);
        installCrashLogger();
        try {
            bodyFont = loadFont("fonts/HindSiliguri-Regular.ttf", Typeface.NORMAL);
            titleFont = loadFont("fonts/Poppins-SemiBold.ttf", Typeface.BOLD);
            applyBars();
            buildShell();
            String start = SITE_URL;
            if (savedInstanceState != null) {
                String saved = savedInstanceState.getString("merchant_url", SITE_URL);
                if (saved != null && saved.startsWith("https://meerafoodi.xyz/")) start = saved;
            }
            currentUrl = start;
            mountWebView(start);
            captureOAuthIntent(getIntent());
        } catch (Throwable t) {
            logCrash("onCreate", t);
            showFatalScreen(t);
        }
    }

    /* ---------------------------- crash safety ---------------------------- */

    private void installCrashLogger() {
        try {
            final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
            Thread.setDefaultUncaughtExceptionHandler(new Thread.UncaughtExceptionHandler() {
                @Override
                public void uncaughtException(Thread thread, Throwable error) {
                    logCrash("uncaught:" + thread.getName(), error);
                    if (previous != null) previous.uncaughtException(thread, error);
                }
            });
        } catch (Throwable ignored) {
            // diagnostics only; never let logging break startup
        }
    }

    private void logCrash(String where, Throwable t) {
        try {
            String text = "[" + where + "] " + t.getClass().getName() + ": " + t.getMessage() + "\n";
            StackTraceElement[] st = t.getStackTrace();
            if (st != null) {
                int n = Math.min(st.length, 18);
                for (int i = 0; i < n; i++) text += "  at " + st[i].toString() + "\n";
            }
            Throwable cause = t.getCause();
            if (cause != null && cause != t) {
                text += "Caused by: " + cause.getClass().getName() + ": " + cause.getMessage() + "\n";
            }
            File f = new File(getFilesDir(), "crash-last.txt");
            FileOutputStream fos = new FileOutputStream(f, false);
            try {
                fos.write(text.getBytes("UTF-8"));
            } finally {
                try {
                    fos.close();
                } catch (Exception ignored) {}
            }
        } catch (Throwable ignored) {
            // storage may be unavailable; ignore
        }
    }

    private Typeface loadFont(String assetPath, int fallbackStyle) {
        try {
            return Typeface.createFromAsset(getAssets(), assetPath);
        } catch (Throwable t) {
            return Typeface.create(Typeface.DEFAULT, fallbackStyle);
        }
    }

    private Bitmap loadAssetBitmap(String path, int reqPx) {
        InputStream in = null;
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            in = getAssets().open(path);
            BitmapFactory.decodeStream(in, null, bounds);
            in.close();
            in = null;
            int sample = 1;
            int maxDim = Math.max(bounds.outWidth, bounds.outHeight);
            while (maxDim / sample > reqPx * 2) sample *= 2;
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = sample;
            in = getAssets().open(path);
            Bitmap bmp = BitmapFactory.decodeStream(in, null, opts);
            return bmp;
        } catch (Throwable t) {
            return null;
        } finally {
            try {
                if (in != null) in.close();
            } catch (Exception ignored) {}
        }
    }

    /* ------------------------------- shell ------------------------------- */

    private void applyBars() {
        try {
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
        } catch (Throwable ignored) {
            // status bar styling is cosmetic
        }
    }

    private void buildShell() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor(COLOR_CREAM));
        root.addView(buildBrandBar());

        topProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        topProgress.setMax(100);
        topProgress.setProgress(0);
        topProgress.setIndeterminate(false);
        try {
            topProgress.setProgressTintList(ColorStateList.valueOf(Color.parseColor(COLOR_AMBER)));
            topProgress.setProgressBackgroundTintList(ColorStateList.valueOf(Color.parseColor("#F6DDB8")));
        } catch (Throwable ignored) {}
        LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, dp(this, 3));
        root.addView(topProgress, plp);

        webHost = new FrameLayout(this);
        LinearLayout.LayoutParams hlp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f);
        root.addView(webHost, hlp);

        loadingView = buildLoadingView();
        webHost.addView(loadingView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        setContentView(root);
    }

    private View buildBrandBar() {
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(Color.parseColor(COLOR_BRAND));
        int padH = dp(this, 12);
        int padV = dp(this, 9);
        bar.setPadding(padH, padV, padH, padV);
        try {
            bar.setElevation(dp(this, 4));
        } catch (Throwable ignored) {}

        int logoSize = dp(this, 38);
        ImageView logo = new ImageView(this);
        logo.setLayoutParams(new LinearLayout.LayoutParams(logoSize, logoSize));
        GradientDrawable plate = new GradientDrawable();
        plate.setColor(Color.WHITE);
        plate.setCornerRadius(dp(this, 11));
        logo.setBackground(plate);
        int lp = dp(this, 2);
        logo.setPadding(lp, lp, lp, lp);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        Bitmap logoBmp = loadAssetBitmap("brand/icon-original.png", dp(this, 36));
        if (logoBmp != null) logo.setImageBitmap(logoBmp);
        else logo.setImageResource(R.drawable.ic_fg);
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
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f);
        title.setTypeface(titleFont);
        title.setIncludeFontPadding(false);
        title.setSingleLine(true);
        title.setLineSpacing(0f, 1.05f);
        titles.addView(title);

        TextView sub = new TextView(this);
        sub.setText(R.string.brand_sub);
        sub.setTextColor(Color.parseColor("#FFE4D1"));
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
        sub.setTypeface(bodyFont);
        sub.setIncludeFontPadding(false);
        sub.setPadding(0, dp(this, 2), 0, 0);
        titles.addView(sub);
        bar.addView(titles);

        TextView refresh = new TextView(this);
        refresh.setText(R.string.refresh);
        refresh.setTextColor(Color.WHITE);
        refresh.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        refresh.setTypeface(bodyFont);
        refresh.setGravity(Gravity.CENTER);
        refresh.setPadding(dp(this, 12), dp(this, 7), dp(this, 12), dp(this, 7));
        GradientDrawable pill = new GradientDrawable();
        pill.setColor(Color.parseColor("#33FFFFFF"));
        pill.setStroke(dp(this, 1), Color.parseColor("#55FFFFFF"));
        pill.setCornerRadius(dp(this, 18));
        refresh.setBackground(pill);
        refresh.setContentDescription(getString(R.string.refresh));
        refresh.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                reloadPortal();
            }
        });
        bar.addView(refresh);
        return bar;
    }

    private View buildLoadingView() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor(COLOR_CREAM));
        box.setPadding(dp(this, 28), dp(this, 24), dp(this, 28), dp(this, 24));

        ImageView logo = new ImageView(this);
        int size = dp(this, 112);
        LinearLayout.LayoutParams llp = new LinearLayout.LayoutParams(size, size);
        llp.gravity = Gravity.CENTER_HORIZONTAL;
        logo.setLayoutParams(llp);
        GradientDrawable plate = new GradientDrawable();
        plate.setColor(Color.WHITE);
        plate.setCornerRadius(dp(this, 24));
        plate.setStroke(dp(this, 1), Color.parseColor(COLOR_BORDER));
        logo.setBackground(plate);
        int lp = dp(this, 6);
        logo.setPadding(lp, lp, lp, lp);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        Bitmap bmp = loadAssetBitmap("brand/logo-full.png", size);
        if (bmp != null) logo.setImageBitmap(bmp);
        else logo.setImageResource(R.drawable.ic_fg);
        box.addView(logo);

        TextView title = new TextView(this);
        title.setText(R.string.loading_title);
        title.setTextColor(Color.parseColor(COLOR_DARK));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f);
        title.setTypeface(titleFont);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, dp(this, 16), 0, 0);
        box.addView(title);

        TextView sub = new TextView(this);
        sub.setText(R.string.loading_sub);
        sub.setTextColor(Color.parseColor(COLOR_MUTED));
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f);
        sub.setTypeface(bodyFont);
        sub.setGravity(Gravity.CENTER);
        sub.setPadding(dp(this, 12), dp(this, 6), dp(this, 12), 0);
        box.addView(sub);

        ProgressBar spinner = new ProgressBar(this);
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(dp(this, 30), dp(this, 30));
        slp.gravity = Gravity.CENTER_HORIZONTAL;
        slp.topMargin = dp(this, 16);
        spinner.setLayoutParams(slp);
        try {
            spinner.setIndeterminateTintList(ColorStateList.valueOf(Color.parseColor(COLOR_BRAND)));
        } catch (Throwable ignored) {}
        box.addView(spinner);
        return box;
    }

    private void setLoadingOverlayVisible(boolean visible) {
        try {
            if (loadingView != null) loadingView.setVisibility(visible ? View.VISIBLE : View.GONE);
            if (webHost != null && loadingView != null && visible) webHost.bringChildToFront(loadingView);
        } catch (Throwable ignored) {}
    }

    private void setTopProgress(int pct) {
        try {
            if (topProgress == null) return;
            if (pct >= 100) {
                topProgress.setVisibility(View.GONE);
            } else {
                topProgress.setVisibility(View.VISIBLE);
                topProgress.setProgress(Math.max(0, Math.min(100, pct)));
            }
        } catch (Throwable ignored) {}
    }

    /* ------------------------------ webview ------------------------------ */

    private WebView createWebView() {
        WebView wv = null;
        try {
            wv = new WebView(this);
            wv.setBackgroundColor(Color.parseColor(COLOR_CREAM));
            wv.setVerticalScrollBarEnabled(false);
            wv.setHorizontalScrollBarEnabled(false);
            wv.setOverScrollMode(View.OVER_SCROLL_NEVER);

            WebSettings s = wv.getSettings();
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
            String ua = s.getUserAgentString();
            if (ua == null) ua = "";
            if (!ua.contains("MeeraFoodiMerchant/")) {
                s.setUserAgentString(ua + " MeeraFoodiMerchant/" + VERSION_NAME);
            }

            try {
                CookieManager cm = CookieManager.getInstance();
                cm.setAcceptCookie(true);
            } catch (Throwable ignored) {
                // cookie manager unavailable
            }

            wv.addJavascriptInterface(new Bridge(), "AndroidMerchant");
            wv.setWebViewClient(new Client());
            wv.setWebChromeClient(new Chrome());
            return wv;
        } catch (Throwable t) {
            logCrash("createWebView", t);
            try {
                if (wv != null) wv.destroy();
            } catch (Throwable ignored) {}
            return null;
        }
    }

    private void mountWebView(String url) {
        WebView wv = createWebView();
        if (wv == null) {
            showWebUnavailable();
            return;
        }
        webView = wv;
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
        webHost.addView(webView, 0, lp);
        if (loadingView != null) webHost.bringChildToFront(loadingView);
        setLoadingOverlayVisible(true);
        setTopProgress(8);
        try {
            webView.loadUrl(url);
        } catch (Throwable t) {
            logCrash("loadUrl", t);
            showOfflinePage();
        }
    }

    private void rebuildWebView() {
        try {
            String target = currentUrl != null && currentUrl.startsWith("https://meerafoodi.xyz/")
                    ? currentUrl : SITE_URL;
            pageLoaded = false;
            firstPageShown = false;
            if (webView != null) {
                try {
                    webView.removeJavascriptInterface("AndroidMerchant");
                } catch (Throwable ignored) {}
                try {
                    ViewGroup parent = (ViewGroup) webView.getParent();
                    if (parent != null) parent.removeView(webView);
                } catch (Throwable ignored) {}
                try {
                    webView.destroy();
                } catch (Throwable ignored) {}
                webView = null;
            }
            if (errorView != null && webHost != null) {
                try {
                    webHost.removeView(errorView);
                } catch (Throwable ignored) {}
                errorView = null;
            }
            if (loadingView == null && webHost != null) {
                loadingView = buildLoadingView();
                webHost.addView(loadingView, new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
            }
            setLoadingOverlayVisible(true);
            mountWebView(target);
        } catch (Throwable t) {
            logCrash("rebuildWebView", t);
            showWebUnavailable();
        }
    }

    private String portalUrl() {
        try {
            if (webView != null) {
                String u = webView.getUrl();
                if (u != null && u.startsWith("https://meerafoodi.xyz/")) return u;
            }
        } catch (Throwable ignored) {}
        if (currentUrl != null && currentUrl.startsWith("https://meerafoodi.xyz/")) return currentUrl;
        return SITE_URL;
    }

    private void reloadPortal() {
        try {
            if (webView == null) {
                rebuildWebView();
                return;
            }
            String target = portalUrl();
            setTopProgress(10);
            webView.loadUrl(target);
        } catch (Throwable t) {
            showOfflinePage();
        }
    }

    private void showOfflinePage() {
        try {
            if (webView == null) {
                showWebUnavailable();
                return;
            }
            setTopProgress(100);
            webView.loadUrl(OFFLINE_URL);
        } catch (Throwable t) {
            showWebUnavailable();
        }
    }

    private void showWebUnavailable() {
        setLoadingOverlayVisible(false);
        setTopProgress(100);
        showErrorPanel(
                getString(R.string.webview_error_title),
                getString(R.string.webview_error_body),
                true);
    }

    private void showFatalScreen(Throwable t) {
        try {
            String detail = t == null ? "" : (t.getClass().getSimpleName() + (t.getMessage() == null ? "" : ": " + t.getMessage()));
            setContentView(buildErrorRoot(
                    getString(R.string.fatal_title),
                    getString(R.string.fatal_body),
                    detail,
                    true));
        } catch (Throwable ignored) {
            try {
                TextView tv = new TextView(this);
                tv.setText(getString(R.string.fatal_title) + "\n\n" + getString(R.string.fatal_body));
                tv.setPadding(dp(this, 24), dp(this, 48), dp(this, 24), dp(this, 24));
                setContentView(tv);
            } catch (Throwable ignored2) {}
        }
    }

    private void showErrorPanel(String title, String body, boolean showOpenBrowser) {
        try {
            if (webHost == null) return;
            FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
            View panel = buildErrorRoot(title, body, null, showOpenBrowser);
            if (errorView != null) {
                try {
                    webHost.removeView(errorView);
                } catch (Throwable ignored) {}
            }
            errorView = panel;
            webHost.addView(panel, lp);
            webHost.bringChildToFront(panel);
        } catch (Throwable ignored) {}
    }

    private View buildErrorRoot(String title, String body, String detail, boolean showOpenBrowser) {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor(COLOR_CREAM));
        try {
            root.addView(buildBrandBar());
        } catch (Throwable ignored) {}
        ScrollView scroll = new ScrollView(this);
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f);
        root.addView(scroll, slp);
        LinearLayout wrap = new LinearLayout(this);
        wrap.setOrientation(LinearLayout.VERTICAL);
        wrap.setGravity(Gravity.CENTER_HORIZONTAL);
        wrap.setPadding(dp(this, 20), dp(this, 34), dp(this, 20), dp(this, 24));
        scroll.addView(wrap);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setPadding(dp(this, 20), dp(this, 24), dp(this, 20), dp(this, 22));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.WHITE);
        bg.setCornerRadius(dp(this, 24));
        bg.setStroke(dp(this, 1), Color.parseColor(COLOR_BORDER));
        card.setBackground(bg);
        wrap.addView(card, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        ImageView logo = new ImageView(this);
        int size = dp(this, 96);
        LinearLayout.LayoutParams ilp = new LinearLayout.LayoutParams(size, size);
        ilp.gravity = Gravity.CENTER_HORIZONTAL;
        logo.setLayoutParams(ilp);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        Bitmap bmp = loadAssetBitmap("brand/logo-full.png", size);
        if (bmp != null) logo.setImageBitmap(bmp);
        card.addView(logo);

        TextView tvTitle = new TextView(this);
        tvTitle.setText(title == null ? getString(R.string.fatal_title) : title);
        tvTitle.setTextColor(Color.parseColor(COLOR_DARK));
        tvTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19f);
        tvTitle.setTypeface(titleFont);
        tvTitle.setGravity(Gravity.CENTER);
        tvTitle.setPadding(0, dp(this, 12), 0, 0);
        card.addView(tvTitle);

        TextView tvBody = new TextView(this);
        tvBody.setText(body == null ? "" : body);
        tvBody.setTextColor(Color.parseColor(COLOR_MUTED));
        tvBody.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f);
        tvBody.setTypeface(bodyFont);
        tvBody.setGravity(Gravity.CENTER);
        tvBody.setLineSpacing(dp(this, 2), 1.2f);
        tvBody.setPadding(dp(this, 4), dp(this, 8), dp(this, 4), 0);
        card.addView(tvBody);

        if (detail != null && detail.length() > 0) {
            TextView tvDetail = new TextView(this);
            String cut = detail.length() > 220 ? detail.substring(0, 220) + "…" : detail;
            tvDetail.setText(cut);
            tvDetail.setTextColor(Color.parseColor("#9A8A75"));
            tvDetail.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
            tvDetail.setGravity(Gravity.CENTER);
            tvDetail.setPadding(dp(this, 6), dp(this, 12), dp(this, 6), 0);
            card.addView(tvDetail);
        }

        TextView retry = new TextView(this);
        retry.setText(R.string.try_again);
        retry.setTextColor(Color.WHITE);
        retry.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f);
        retry.setTypeface(bodyFont);
        retry.setGravity(Gravity.CENTER);
        retry.setMinHeight(dp(this, 48));
        retry.setPadding(dp(this, 18), dp(this, 13), dp(this, 18), dp(this, 13));
        GradientDrawable primary = new GradientDrawable();
        primary.setColor(Color.parseColor(COLOR_BRAND));
        primary.setCornerRadius(dp(this, 14));
        retry.setBackground(primary);
        LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        blp.topMargin = dp(this, 18);
        retry.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                try {
                    recreate();
                } catch (Throwable t) {
                    rebuildWebView();
                }
            }
        });
        card.addView(retry, blp);

        if (showOpenBrowser) {
            TextView browser = new TextView(this);
            browser.setText(R.string.open_in_browser);
            browser.setTextColor(Color.parseColor(COLOR_BRAND_DARK));
            browser.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f);
            browser.setTypeface(bodyFont);
            browser.setGravity(Gravity.CENTER);
            browser.setMinHeight(dp(this, 48));
            browser.setPadding(dp(this, 18), dp(this, 13), dp(this, 18), dp(this, 13));
            GradientDrawable ghost = new GradientDrawable();
            ghost.setColor(Color.parseColor("#FFF8EC"));
            ghost.setCornerRadius(dp(this, 14));
            ghost.setStroke(dp(this, 1), Color.parseColor("#F0DCBE"));
            browser.setBackground(ghost);
            LinearLayout.LayoutParams glp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            glp.topMargin = dp(this, 10);
            browser.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    openExternalUrl(SITE_URL);
                }
            });
            card.addView(browser, glp);
        }
        return root;
    }

    /* ------------------------- deep link + bridges ------------------------ */

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureOAuthIntent(intent);
    }

    /** Reads meerafoodimerchant://oauth?ticket=...&state=...&error=... from an intent. */
    private void captureOAuthIntent(Intent intent) {
        try {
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
                        try {
                            if (webView != null) webView.loadUrl(url);
                        } catch (Throwable ignored) {}
                    }
                });
            }
        } catch (Throwable ignored) {
            // malformed deep link must never crash the shell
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
        } catch (Throwable t) {
            Toast.makeText(this, R.string.no_app, Toast.LENGTH_SHORT).show();
        }
    }

    private WebResourceResponse serveAsset(Uri uri) {
        try {
            if (uri == null) return null;
            String path = uri.getPath();
            if (path == null) return null;
            while (path.startsWith("/")) path = path.substring(1);
            String mime;
            String encoding = null;
            if ("offline.html".equals(path)) {
                mime = "text/html";
                encoding = "utf-8";
            } else if (path.matches("fonts/[A-Za-z0-9._-]+\\.ttf")) {
                mime = "font/ttf";
            } else if (path.matches("brand/[A-Za-z0-9._-]+\\.png")) {
                mime = "image/png";
            } else {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                        new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
            }
            InputStream in = getAssets().open(path);
            Map<String, String> headers = new HashMap<String, String>();
            headers.put("Cache-Control", "public, max-age=86400");
            headers.put("Access-Control-Allow-Origin", "*");
            if (Build.VERSION.SDK_INT >= 21) {
                return new WebResourceResponse(mime, encoding, 200, "OK", headers, in);
            }
            return new WebResourceResponse(mime, encoding, in);
        } catch (Throwable t) {
            try {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                        new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
            } catch (Throwable ignored) {
                return null;
            }
        }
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
            try {
                filePathCallback.onReceiveValue(results);
            } catch (Throwable ignored) {}
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        try {
            if (currentUrl != null && currentUrl.startsWith("https://meerafoodi.xyz/")) {
                outState.putString("merchant_url", currentUrl);
            }
        } catch (Throwable ignored) {}
    }

    @Override
    protected void onResume() {
        super.onResume();
        try {
            if (webView != null) webView.onResume();
        } catch (Throwable ignored) {}
        if (pendingInstallFile != null) {
            try {
                if (Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls()) {
                    installPendingApk();
                }
            } catch (Throwable ignored) {}
        }
    }

    @Override
    protected void onPause() {
        try {
            if (webView != null) webView.onPause();
        } catch (Throwable ignored) {}
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        try {
            if (webView != null) {
                try {
                    webView.removeJavascriptInterface("AndroidMerchant");
                } catch (Throwable ignored) {}
                webView.destroy();
                webView = null;
            }
        } catch (Throwable ignored) {}
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        try {
            String current = webView.getUrl();
            boolean onOfflinePage = current != null && current.startsWith(ASSET_BASE);
            if (!onOfflinePage && webView.canGoBack()) {
                webView.goBack();
                return;
            }
        } catch (Throwable ignored) {}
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
        if (manual) toastOnUi("আপডেট চেক করা হচ্ছে…");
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
                } catch (Throwable e) {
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
                try {
                    Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show();
                } catch (Throwable ignored) {}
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
                } catch (Throwable e) {
                    downloading = false;
                    if (tmp != null && tmp.exists()) tmp.delete();
                    final String em = e.getMessage() == null ? "" : e.getMessage();
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            try {
                                pd.dismiss();
                            } catch (Throwable ignored) {}
                            try {
                                Toast.makeText(MainActivity.this, "আপডেট ডাউনলোড ব্যর্থ: " + em, Toast.LENGTH_LONG).show();
                            } catch (Throwable ignored2) {}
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
        try {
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

    public final class Bridge {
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
        public void reload() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    reloadPortal();
                }
            });
        }

        @JavascriptInterface
        public void openExternal(final String url) {
            if (url == null) return;
            final String target = url.trim();
            if (!(target.startsWith("https://meerafoodi.xyz/") || target.startsWith("https://www.meerafoodi.xyz/"))) {
                return;
            }
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    openExternalUrl(target);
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
        public void onProgressChanged(WebView view, int newProgress) {
            setTopProgress(newProgress);
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (filePathCallback != null) {
                try {
                    filePathCallback.onReceiveValue(null);
                } catch (Throwable ignored) {}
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
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
            if ("meerafoodimerchant".equals(scheme)) return true;
            if ("http".equals(scheme) || "https".equals(scheme)) {
                String path = uri.getPath() == null ? "" : uri.getPath();
                if (ASSET_HOST.equals(host)) return false;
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
            try {
                if (request == null) return false;
                if (Build.VERSION.SDK_INT >= 24 && !request.isForMainFrame()) return false;
                return handleUri(request.getUrl());
            } catch (Throwable t) {
                return false;
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            try {
                return handleUri(url == null ? null : Uri.parse(url));
            } catch (Throwable t) {
                return false;
            }
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            try {
                if (request != null) {
                    Uri u = request.getUrl();
                    if (u != null && "https".equalsIgnoreCase(u.getScheme()) && ASSET_HOST.equalsIgnoreCase(u.getHost())) {
                        return serveAsset(u);
                    }
                }
            } catch (Throwable ignored) {}
            return null;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
            if (url != null && !url.startsWith(ASSET_BASE)) currentUrl = url;
        }

        @Override
        public void onPageCommitVisible(WebView view, String url) {
            super.onPageCommitVisible(view, url);
            firstPageShown = true;
            setLoadingOverlayVisible(false);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            pageLoaded = true;
            firstPageShown = true;
            setLoadingOverlayVisible(false);
            setTopProgress(100);
            if (pendingDeepLinkUrl != null && webView != null) {
                final String u = pendingDeepLinkUrl;
                pendingDeepLinkUrl = null;
                try {
                    webView.loadUrl(u);
                } catch (Throwable ignored) {}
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
            try {
                if (request == null || !request.isForMainFrame()) return;
                Uri u = request.getUrl();
                if (u != null) {
                    String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
                    if ("data".equals(scheme) || ASSET_HOST.equalsIgnoreCase(u.getHost())) return;
                }
                showOfflinePage();
            } catch (Throwable ignored) {}
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
            super.onReceivedHttpError(view, request, errorResponse);
            try {
                if (request == null || !request.isForMainFrame()) return;
                if (errorResponse != null && errorResponse.getStatusCode() >= 500) {
                    Uri u = request.getUrl();
                    if (u != null && ASSET_HOST.equalsIgnoreCase(u.getHost())) return;
                    showOfflinePage();
                }
            } catch (Throwable ignored) {}
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // The WebView renderer can be killed by the system under memory
            // pressure; rebuild a fresh WebView instead of letting the app die.
            try {
                if (view == webView) {
                    rebuildWebView();
                    return true;
                }
            } catch (Throwable t) {
                logCrash("onRenderProcessGone", t);
            }
            return true;
        }
    }
}
