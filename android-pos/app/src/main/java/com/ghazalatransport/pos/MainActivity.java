package com.ghazalatransport.pos;

import android.app.Activity;
import android.app.AlertDialog;
import android.print.PrintManager;
import android.content.Context;
import android.content.Intent;
import android.content.ComponentName;
import android.content.ServiceConnection;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.os.Bundle;
import android.os.IBinder;
import android.print.PrintDocumentAdapter;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;
import org.json.JSONObject;
import java.lang.reflect.Method;
import java.io.InputStream;

public class MainActivity extends Activity {
    private static final String PREFS = "ghazala_pos_prefs";
    private static final String PREF_SERVER_URL = "server_url";
    private static final String ONLINE_POS_URL = BuildConfig.LOCAL_ACCEPTANCE
            ? "http://" + BuildConfig.LOCAL_TEST_HOST + ":" + BuildConfig.LOCAL_TEST_PORT + "/pos/"
            : "https://" + BuildConfig.ONLINE_HOST + "/pos/";
    private WebView webView;
    private ProgressBar progress;
    private SharedPreferences prefs;
    private Object sunmiPrinterService;
    private boolean sunmiBound=false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        buildUi();
        bindSunmiPrinter();

        prefs.edit().putString(PREF_SERVER_URL, ONLINE_POS_URL).apply();
        loadServer(ONLINE_POS_URL);
    }

    private void buildUi() {
        FrameLayout root = new FrameLayout(this);
        webView = new WebView(this);
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);

        FrameLayout.LayoutParams webParams = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        );
        FrameLayout.LayoutParams progressParams = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                8
        );

        root.addView(webView, webParams);
        root.addView(progress, progressParams);
        setContentView(root);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
        webView.setInitialScale(0);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " GhazalaPOS/0.1");

        webView.addJavascriptInterface(new PosBridge(this), "GhazalaPOSPrinter");
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                progress.setProgress(newProgress);
                progress.setVisibility(newProgress >= 100 ? View.GONE : View.VISIBLE);
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                android.net.Uri uri = request.getUrl();
                return !isAllowedServer(uri);
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                progress.setVisibility(View.VISIBLE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                progress.setVisibility(View.GONE);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    Toast.makeText(MainActivity.this,
                            "Server connect nahi ho raha. Network/IP check karein.",
                            Toast.LENGTH_LONG).show();
                }
            }
        });

        webView.setLongClickable(false);
        webView.setHapticFeedbackEnabled(false);
    }


    private void bindSunmiPrinter() {
        try {
            Intent intent = new Intent("woyou.aidlservice.jiuiv5.IWoyouService");
            intent.setPackage("woyou.aidlservice.jiuiv5");
            sunmiBound = bindService(intent, sunmiConnection, Context.BIND_AUTO_CREATE);
        } catch (Exception ex) {
            sunmiBound = false;
        }
    }

    private final ServiceConnection sunmiConnection = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder service) {
            try {
                Context pkg = createPackageContext(
                        "woyou.aidlservice.jiuiv5",
                        Context.CONTEXT_INCLUDE_CODE | Context.CONTEXT_IGNORE_SECURITY
                );
                Class<?> stub = pkg.getClassLoader().loadClass(
                        "woyou.aidlservice.jiuiv5.IWoyouService$Stub"
                );
                Method asInterface = stub.getMethod("asInterface", IBinder.class);
                sunmiPrinterService = asInterface.invoke(null, service);
                Toast.makeText(MainActivity.this,
                        "SUNMI thermal printer connected.",
                        Toast.LENGTH_SHORT).show();
            } catch (Exception ex) {
                sunmiPrinterService = null;
                Toast.makeText(MainActivity.this,
                        "SUNMI printer service mila, lekin interface load nahi hui.",
                        Toast.LENGTH_LONG).show();
            }
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {
            sunmiPrinterService = null;
        }
    };

    private Object invokeSunmi(String name, Object... args) throws Exception {
        if (sunmiPrinterService == null) {
            throw new IllegalStateException("SUNMI printer service connected nahi hai.");
        }
        Method match = null;
        Method[] methods = sunmiPrinterService.getClass().getMethods();
        for (Method method : methods) {
            if (method.getName().equals(name) && method.getParameterTypes().length == args.length) {
                match = method;
                break;
            }
        }
        if (match == null) throw new NoSuchMethodException(name);
        match.setAccessible(true);
        return match.invoke(sunmiPrinterService, args);
    }

    private String printerStatus() {
        if (!sunmiBound) return "NOT_BOUND";
        if (sunmiPrinterService == null) return "NOT_READY";
        return "READY";
    }

    private Bitmap loadOfficialLogo() {
        try {
            InputStream in = getAssets().open("ghazala-receipt-logo.png");
            Bitmap original = BitmapFactory.decodeStream(in);
            in.close();
            if (original == null) return null;

            int targetWidth = 96;
            int targetHeight = Math.max(1,
                    Math.round(original.getHeight() * (targetWidth / (float) original.getWidth())));
            return Bitmap.createScaledBitmap(original, targetWidth, targetHeight, true);
        } catch (Exception ignored) {
            return null;
        }
    }

    private void printColumns(String left, String right) throws Exception {
        invokeSunmi("printColumnsString",
                new String[]{left, right},
                new int[]{1, 1},
                new int[]{0, 2},
                null);
    }

    private void printIfPresent(String value, String label) throws Exception {
        String v = value == null ? "" : value.trim();
        if (!v.isEmpty() && !"-".equals(v) && !"—".equals(v)) {
            printColumns(v, label);
        }
    }

    private void printArabicRow(String value, String label) throws Exception {
        String v = value == null ? "" : value.trim();
        if (v.isEmpty() || "-".equals(v) || "—".equals(v)) return;
        invokeSunmi("setFontSize", 20.0f, null);
        printColumns(v, label);
    }

    private void printReadableField(String label, String value) throws Exception {
        String v = value == null ? "" : value.trim();
        if (v.isEmpty() || "-".equals(v) || "—".equals(v)) return;
        invokeSunmi("setAlignment", 0, null);
        invokeSunmi("setFontSize", 17.0f, null);
        invokeSunmi("printText", label + "\n", null);
        invokeSunmi("setFontSize", 23.0f, null);
        invokeSunmi("printText", v + "\n", null);
    }

    private String trimReceiptText(String value, int max) {
        String v = value == null ? "" : value.trim().replaceAll("\\s+", " ");
        if (v.length() <= max) return v;
        return v.substring(0, Math.max(0, max - 1)) + "…";
    }


    private Paint receiptPaintMedium(float size, Paint.Align align) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        p.setColor(Color.BLACK);
        p.setTextSize(size);
        p.setTextAlign(align);
        p.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        p.setFakeBoldText(false);
        p.setStyle(Paint.Style.FILL);
        p.setSubpixelText(true);
        p.setDither(false);
        p.setHinting(Paint.HINTING_ON);
        return p;
    }

    private Paint receiptPaint(float size, boolean bold, Paint.Align align) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        p.setColor(Color.BLACK);
        p.setTextSize(size);
        p.setTextAlign(align);
        p.setTypeface(Typeface.create("sans-serif", bold ? Typeface.BOLD : Typeface.NORMAL));
        p.setFakeBoldText(bold);
        p.setStyle(Paint.Style.FILL);
        p.setSubpixelText(true);
        p.setDither(false);
        p.setHinting(Paint.HINTING_ON);
        return p;
    }

    private Bitmap thermalizeReceiptBitmap(Bitmap source) {
        if (source == null) return null;
        Bitmap out = Bitmap.createBitmap(source.getWidth(), source.getHeight(), Bitmap.Config.ARGB_8888);
        for (int y = 0; y < source.getHeight(); y++) {
            for (int x = 0; x < source.getWidth(); x++) {
                int p = source.getPixel(x, y);
                int a = Color.alpha(p);
                int gray = Math.round(
                        0.299f * Color.red(p) +
                        0.587f * Color.green(p) +
                        0.114f * Color.blue(p));
                // Aggressive threshold makes Arabic strokes solid and readable on thermal paper.
                out.setPixel(x, y, (a > 16 && gray < 132) ? Color.BLACK : Color.WHITE);
            }
        }
        return out;
    }

    private Bitmap thermalizeReceiptBitmapStrong(Bitmap source) {
        if (source == null) return null;
        Bitmap out = Bitmap.createBitmap(source.getWidth(), source.getHeight(), Bitmap.Config.ARGB_8888);
        for (int y = 0; y < source.getHeight(); y++) {
            for (int x = 0; x < source.getWidth(); x++) {
                int p = source.getPixel(x, y);
                int a = Color.alpha(p);
                int gray = Math.round(
                        0.299f * Color.red(p) +
                        0.587f * Color.green(p) +
                        0.114f * Color.blue(p));
                out.setPixel(x, y, (a > 16 && gray < 165) ? Color.BLACK : Color.WHITE);
            }
        }
        return out;
    }

    private void drawReceiptLine(Canvas canvas, float y) {
        Paint line = new Paint(Paint.ANTI_ALIAS_FLAG);
        line.setColor(Color.BLACK);
        line.setStrokeWidth(2f);
        canvas.drawLine(16, y, 368, y, line);
    }

    private void drawReceiptDashedLine(Canvas canvas, float y) {
        Paint line = new Paint(Paint.ANTI_ALIAS_FLAG);
        line.setColor(Color.BLACK);
        line.setStrokeWidth(2f);
        for (float x = 16; x < 368; x += 14) {
            canvas.drawLine(x, y, Math.min(x + 8, 368), y, line);
        }
    }

    private void drawReceiptRow(Canvas canvas, String value, String label, float y) {
        String v = value == null ? "" : value.trim();
        if (v.isEmpty() || "-".equals(v) || "—".equals(v)) return;
        Paint valuePaint = receiptPaint(27f, false, Paint.Align.LEFT);
        Paint labelPaint = receiptPaint(26f, false, Paint.Align.RIGHT);
        canvas.drawText(v, 18, y, valuePaint);
        canvas.drawText(label, 366, y, labelPaint);
    }

    private Bitmap renderReceiptHeaderBitmap(String awb) {
        final int width = 384;
        final int height = 194;
        Bitmap out = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        canvas.drawColor(Color.WHITE);

        Bitmap logo = loadOfficialLogo();
        if (logo != null) {
            int lw = Math.min(78, logo.getWidth());
            int lh = Math.max(1, Math.round(logo.getHeight() * (lw / (float) logo.getWidth())));
            Bitmap scaled = Bitmap.createScaledBitmap(logo, lw, lh, true);
            canvas.drawBitmap(scaled, width - lw - 10, 4, null);
        }

        Paint brand = receiptPaint(28f, true, Paint.Align.CENTER);
        canvas.drawText("غزالا ترانسبورت", width / 2f, 48, brand);

        Paint subLine = receiptPaint(17f, false, Paint.Align.CENTER);
        canvas.drawText("لنقل واستلام الشحنات", width / 2f, 78, subLine);

        drawReceiptLine(canvas, 96);

        Paint track = receiptPaint(21f, false, Paint.Align.CENTER);
        canvas.drawText("رقم الشحنة والتتبع", width / 2f, 130, track);

        Paint awbPaint = receiptPaintMedium(31f, Paint.Align.CENTER);
        canvas.drawText(awb, width / 2f, 177, awbPaint);

        return out;
    }

    private String arabicizeName(String value) {
        String v = value == null ? "" : value.trim();
        if (v.isEmpty()) return v;
        // Keep names already entered in Arabic exactly as they are.
        if (v.matches(".*[\\u0600-\\u06FF].*")) return v;

        String s = v.toLowerCase(java.util.Locale.ROOT);
        String[][] pairs = new String[][]{
                {"sh","ش"},{"kh","خ"},{"gh","غ"},{"ch","تش"},{"th","ث"},{"dh","ذ"},
                {"aa","ا"},{"ee","ي"},{"oo","و"},
                {"a","ا"},{"b","ب"},{"c","ك"},{"d","د"},{"e","ي"},{"f","ف"},{"g","ج"},
                {"h","ه"},{"i","ي"},{"j","ج"},{"k","ك"},{"l","ل"},{"m","م"},{"n","ن"},
                {"o","و"},{"p","ب"},{"q","ق"},{"r","ر"},{"s","س"},{"t","ت"},{"u","و"},
                {"v","ف"},{"w","و"},{"x","كس"},{"y","ي"},{"z","ز"}
        };
        StringBuilder out = new StringBuilder();
        int i = 0;
        while (i < s.length()) {
            char ch = s.charAt(i);
            if (Character.isWhitespace(ch) || ch=='-' || Character.isDigit(ch)) {
                out.append(ch);
                i++;
                continue;
            }
            boolean matched = false;
            for (String[] pair : pairs) {
                if (s.startsWith(pair[0], i)) {
                    out.append(pair[1]);
                    i += pair[0].length();
                    matched = true;
                    break;
                }
            }
            if (!matched) {
                out.append(ch);
                i++;
            }
        }
        return out.toString().replaceAll("\\s+"," ").trim();
    }

    private Bitmap renderReceiptDetailsBitmap(JSONObject data) {
        String sender = trimReceiptText(arabicizeName(data.optString("sender", "")), 22);
        String senderMobile = data.optString("senderMobile", "");
        String recipient = trimReceiptText(arabicizeName(data.optString("recipient", "")), 22);
        String recipientMobile = data.optString("recipientMobile", "");
        String origin = trimReceiptText(data.optString("origin", ""), 22);
        String destination = trimReceiptText(data.optString("destination", ""), 22);
        String pieces = String.valueOf(data.optInt("pieces", 1));
        double weightValue = data.optDouble("weight", 0);
        String weight = weightValue > 0
                ? String.valueOf(weightValue).replaceAll("\\.0$", "") + " كجم" : "";
        String packageType = trimReceiptText(data.optString("packageType", ""), 22);
        String description = trimReceiptText(data.optString("description", ""), 38);
        String routeCode = trimReceiptText(data.optString("routeCode", ""), 18);
        String date = data.optString("date", "");
        String time = data.optString("time", "");

        String[][] rows = new String[][]{
                {origin, "من فرع:"},
                {destination, "إلى فرع:"},
                {routeCode, "الترميز:"},
                {pieces, "عدد الطرود:"},
                {weight, "الوزن:"},
                {(date + " " + time).trim(), "التاريخ:"},
                {sender, "المرسل:"},
                {senderMobile, "جوال المرسل:"},
                {recipient, "المستلم:"},
                {recipientMobile, "جوال المستلم:"}
        };

        int visible = 0;
        for (String[] row : rows) {
            String v = row[0] == null ? "" : row[0].trim();
            if (!v.isEmpty() && !"-".equals(v) && !"—".equals(v)) visible++;
        }

        boolean hasParcel = !packageType.isEmpty() || !description.isEmpty();
        int height = 28 + visible * 36 + 36 + (hasParcel ? 162 : 0);
        Bitmap out = Bitmap.createBitmap(384, Math.max(height, 300), Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        canvas.drawColor(Color.WHITE);

        float y = 28;
        for (String[] row : rows) {
            String v = row[0] == null ? "" : row[0].trim();
            if (v.isEmpty() || "-".equals(v) || "—".equals(v)) continue;

            if ("المرسل:".equals(row[1])) {
                drawReceiptDashedLine(canvas, y - 14);
                y += 16;
            }

            Paint valuePaint = receiptPaint(19f, true, Paint.Align.LEFT);
            Paint labelPaint = receiptPaint(19f, true, Paint.Align.RIGHT);
            canvas.drawText(v, 18, y, valuePaint);
            canvas.drawText(row[1], 366, y, labelPaint);
            y += 31;
        }

        drawReceiptDashedLine(canvas, y - 14);
        y += 14;

        if (hasParcel) {
            Paint border = new Paint(Paint.ANTI_ALIAS_FLAG);
            border.setColor(Color.BLACK);
            border.setStyle(Paint.Style.STROKE);
            border.setStrokeWidth(2f);

            float left = 18, right = 366, top = y, bottom = y + 132;
            canvas.drawRect(left, top, right, bottom, border);
            canvas.drawLine(96, top, 96, bottom - 42, border);
            canvas.drawLine(left, top + 42, right, top + 42, border);
            canvas.drawLine(left, top + 84, right, top + 84, border);

            Paint hdr = receiptPaint(18f, true, Paint.Align.CENTER);
            canvas.drawText("العدد", 57, top + 29, hdr);
            canvas.drawText("البيان / نوع الطرد", 231, top + 29, hdr);

            Paint val = receiptPaint(18f, true, Paint.Align.CENTER);
            canvas.drawText(pieces, 57, top + 71, val);
            canvas.drawText(packageType.isEmpty() ? "طرد" : packageType, 231, top + 71, val);

            Paint descPaint = receiptPaint(17f, true, Paint.Align.CENTER);
            canvas.drawText(description.isEmpty() ? "-" : description, 192, top + 113, descPaint);

            y = bottom + 18;
            drawReceiptDashedLine(canvas, y);
        }

        return out;
    }

    private Bitmap renderReceiptFooterBitmap() {
        Bitmap out = Bitmap.createBitmap(384, 142, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        canvas.drawColor(Color.WHITE);
        Paint p = receiptPaint(18f, true, Paint.Align.CENTER);
        canvas.drawText("امسح رمز QR لتتبع الشحنة مباشرة", 192, 40, p);
        Paint p2 = receiptPaint(17f, true, Paint.Align.CENTER);
        canvas.drawText("تصلك تحديثات الرحلة ورمز الاستلام عبر واتساب", 192, 74, p2);
        return out;
    }

    private String printSunmiReceipt(String json) {
        try {
            if (sunmiPrinterService == null) return "PRINTER_NOT_READY";

            JSONObject data = new JSONObject(json);
            String awb = data.optString("awb", "");
            String trackingUrl = data.optString("trackingUrl", awb);

            invokeSunmi("printerInit", new Object[]{null});
            invokeSunmi("setAlignment", 1, null);
            invokeSunmi("lineWrap", 1, null);

            // Render Arabic text through Android Canvas instead of the printer's weak built-in font.
            Bitmap header = thermalizeReceiptBitmap(renderReceiptHeaderBitmap(awb));
            invokeSunmi("printBitmap", header, null);

            invokeSunmi("setAlignment", 1, null);
            invokeSunmi("printBarCode", awb, 8, 80, 2, 0, null);
            invokeSunmi("lineWrap", 1, null);

            Bitmap details = thermalizeReceiptBitmap(renderReceiptDetailsBitmap(data));
            invokeSunmi("printBitmap", details, null);

            invokeSunmi("setAlignment", 1, null);
            invokeSunmi("printQRCode", trackingUrl.isEmpty() ? awb : trackingUrl, 4, 1, null);

            Bitmap footer = thermalizeReceiptBitmapStrong(renderReceiptFooterBitmap());
            invokeSunmi("printBitmap", footer, null);
            invokeSunmi("lineWrap", 5, null);

            return "OK";
        } catch (Exception ex) {
            return "ERROR:" + ex.getClass().getSimpleName() + ":" + String.valueOf(ex.getMessage());
        }
    }

    private String testSunmiPrinter() {
        try {
            if (sunmiPrinterService == null) return "PRINTER_NOT_READY";
            invokeSunmi("printerInit", new Object[]{null});
            invokeSunmi("setAlignment", 1, null);
            invokeSunmi("setFontSize", 26.0f, null);
            invokeSunmi("printText", "GHAZALA TRANSPORT\n", null);
            invokeSunmi("setFontSize", 20.0f, null);
            invokeSunmi("printText", "SUNMI V2 PRINTER TEST\n", null);
            invokeSunmi("printText", "Printer connection OK\n", null);
            invokeSunmi("lineWrap", 4, null);
            return "OK";
        } catch (Exception ex) {
            return "ERROR:" + ex.getClass().getSimpleName() + ":" + String.valueOf(ex.getMessage());
        }
    }

    private void showServerDialog(boolean required) {
        final EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setText(prefs.getString(PREF_SERVER_URL, "http://192.168.1.25:8000/"));
        input.setSelection(input.getText().length());

        AlertDialog.Builder builder = new AlertDialog.Builder(this)
                .setTitle("Ghazala POS Server")
                .setMessage("PC ka local server URL enter karein. Example: http://192.168.1.25:8000/")
                .setView(input)
                .setPositiveButton("Connect", (dialog, which) -> {
                    String url = normalizeUrl(input.getText().toString());
                    if (url.isEmpty()) {
                        Toast.makeText(this, "Valid server URL enter karein.", Toast.LENGTH_LONG).show();
                        showServerDialog(true);
                        return;
                    }
                    prefs.edit().putString(PREF_SERVER_URL, url).apply();
                    loadServer(url);
                });

        if (!required) {
            builder.setNegativeButton("Cancel", null);
        } else {
            builder.setCancelable(false);
        }
        builder.show();
    }

    private String normalizeUrl(String raw) {
        String value = raw == null ? "" : raw.trim();
        if (value.isEmpty()) return "";
        if (!value.startsWith("http://") && !value.startsWith("https://")) {
            value = "http://" + value;
        }
        if (!value.endsWith("/")) value += "/";
        return value;
    }

    private boolean isAllowedServer(android.net.Uri uri) {
        if (uri == null || uri.getUserInfo() != null) return false;
        if (BuildConfig.LOCAL_ACCEPTANCE) {
            return "http".equalsIgnoreCase(uri.getScheme())
                    && BuildConfig.LOCAL_TEST_HOST.equals(uri.getHost())
                    && uri.getPort() == BuildConfig.LOCAL_TEST_PORT;
        }
        return "https".equalsIgnoreCase(uri.getScheme())
                && BuildConfig.ONLINE_HOST.equalsIgnoreCase(uri.getHost())
                && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private void loadServer(String url) {
        if (!isAllowedServer(android.net.Uri.parse(url))) {
            Toast.makeText(this, "This build uses its configured test server only.", Toast.LENGTH_LONG).show();
            return;
        }
        try { webView.clearCache(true); } catch (Exception ignored) {}
        if (!BuildConfig.LOCAL_ACCEPTANCE && !networkAvailable()) {
            Toast.makeText(this, "Wi-Fi/network available nahi hai.", Toast.LENGTH_LONG).show();
        }
        webView.loadUrl(url);
    }

    private boolean networkAvailable() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return false;
        NetworkCapabilities caps = cm.getNetworkCapabilities(cm.getActiveNetwork());
        return caps != null && (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
                || caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR));
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && webView != null && webView.canGoBack()) {
            webView.goBack();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onDestroy() {
        if (sunmiBound) {
            try { unbindService(sunmiConnection); } catch (Exception ignored) {}
        }
        super.onDestroy();
    }

    private final class PosBridge {
        private final Activity activity;

        PosBridge(Activity activity) {
            this.activity = activity;
        }

        @JavascriptInterface
        public void printHtml(String html, int paperWidthMm) {
            activity.runOnUiThread(() -> printHtmlContent(html));
        }

        @JavascriptInterface
        public String getBridgeVersion() {
            return "0.20.0-prominent-details";
        }

        @JavascriptInterface
        public String getPrinterStatus() {
            return printerStatus();
        }

        @JavascriptInterface
        public String testPrinter() {
            return testSunmiPrinter();
        }

        @JavascriptInterface
        public String printReceipt(String json) {
            return printSunmiReceipt(json);
        }

        @JavascriptInterface
        public void printWaybill(String awb, int paperWidthMm) {
            activity.runOnUiThread(() -> {
                Toast.makeText(activity,
                        "Waybill print data web portal se tayar hota hai.",
                        Toast.LENGTH_SHORT).show();
            });
        }

        private void printHtmlContent(String html) {
            try {
                final PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                if (printManager == null) {
                    Toast.makeText(activity,
                            "Android print service available nahi hai. Vendor printer SDK chahiye.",
                            Toast.LENGTH_LONG).show();
                    return;
                }

                final WebView printView = new WebView(activity);
                WebSettings printSettings = printView.getSettings();
                printSettings.setJavaScriptEnabled(true);
                printSettings.setDomStorageEnabled(true);
                printSettings.setDefaultTextEncodingName("utf-8");

                printView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        try {
                            PrintDocumentAdapter adapter =
                                    printView.createPrintDocumentAdapter("Ghazala POS Receipt");
                            printManager.print("Ghazala POS Receipt", adapter, null);
                        } catch (Exception ex) {
                            Toast.makeText(activity,
                                    "Print service start nahi ho saki. Vendor printer SDK chahiye.",
                                    Toast.LENGTH_LONG).show();
                        }
                    }
                });

                String baseUrl = prefs.getString(PREF_SERVER_URL, "");
                if (baseUrl == null || baseUrl.trim().isEmpty()) {
                    baseUrl = "http://127.0.0.1/";
                }
                printView.loadDataWithBaseURL(baseUrl, html, "text/html", "UTF-8", null);
            } catch (Exception ex) {
                Toast.makeText(activity,
                        "Printer bridge ko device vendor SDK ki zarurat hai.",
                        Toast.LENGTH_LONG).show();
            }
        }
    }
}
