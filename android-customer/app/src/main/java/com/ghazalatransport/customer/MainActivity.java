package com.ghazalatransport.customer;

import android.app.Activity;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final String APP_URL = BuildConfig.LOCAL_ACCEPTANCE
        ? "http://" + BuildConfig.LOCAL_TEST_HOST + ":8005/customer-app/?source=android-v3&screen=login"
        : "https://ghazala-transport-staging.onrender.com/customer-app/?source=android-v3&screen=login";
    private WebView webView;
    private ProgressBar progress;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        FrameLayout root = new FrameLayout(this);
        webView = new WebView(this);
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);

        root.addView(webView, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ));
        root.addView(progress, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, 8
        ));
        setContentView(root);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " GhazalaCustomer/1.0");

        webView.setWebChromeClient(new android.webkit.WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int p) {
                progress.setProgress(p);
                progress.setVisibility(p >= 100 ? View.GONE : View.VISIBLE);
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!BuildConfig.LOCAL_ACCEPTANCE) return false;
                android.net.Uri uri = request.getUrl();
                return !"http".equalsIgnoreCase(uri.getScheme())
                    || !BuildConfig.LOCAL_TEST_HOST.equals(uri.getHost())
                    || uri.getPort() != 8005 || uri.getUserInfo() != null;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                progress.setVisibility(View.VISIBLE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                progress.setVisibility(View.GONE);
                if (!BuildConfig.LOCAL_ACCEPTANCE && url != null && url.contains("/customer-app")) {
                    view.clearHistory();
                    view.postDelayed(() -> view.evaluateJavascript(
                        "if(window.openCustomerLogin){window.openCustomerLogin();}",
                        null
                    ), 350);
                }
            }

            @Override
            public void onReceivedError(
                WebView view, WebResourceRequest request, WebResourceError error
            ) {
                if (request.isForMainFrame()) {
                    Toast.makeText(
                        MainActivity.this,
                        "Internet connection check karein aur dobara try karein.",
                        Toast.LENGTH_LONG
                    ).show();
                }
            }
        });

        webView.loadUrl(APP_URL);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }
}
