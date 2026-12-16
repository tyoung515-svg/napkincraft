package app.napkincraft.mobile;

import android.app.Activity;
import android.content.res.Configuration;
import android.content.Intent;
import android.content.ClipboardManager;
import android.content.ClipData;
import android.content.pm.ApplicationInfo;
import android.graphics.Insets;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.ImageDecoder;
import android.content.ContentResolver;
import android.database.Cursor;
import android.provider.OpenableColumns;
import android.provider.MediaStore;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String ROOT = "https://app.napkincraft.invalid/";
    private static final Set<String> ENDPOINTS = new HashSet<>(Arrays.asList(
        "https://openrouter.ai/api/v1/chat/completions",
        "https://api.openai.com/v1/chat/completions",
        "https://api.deepseek.com/chat/completions",
        "https://api.z.ai/api/paas/v4/chat/completions",
        "https://api.moonshot.ai/v1/chat/completions",
        "https://api.minimax.io/v1/chat/completions"));
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private WebView view;
    private String pending;
    private final java.util.concurrent.atomic.AtomicReference<String> incoming =
            new java.util.concurrent.atomic.AtomicReference<>("");

    private void receive(Intent intent) {
        if (!Intent.ACTION_SEND.equals(intent.getAction()) || !"text/plain".equals(intent.getType())) return;
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (text == null || text.length() > 65000) {
            notifyUser("Share the text of one reply under 65,000 characters.");
            return;
        }
        incoming.set(text.toString());
        view.evaluateJavascript("window.receiveNapkinReply?.()", null);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        receive(intent);
    }

    private boolean systemDark() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
    }

    private String appearance() {
        return getPreferences(MODE_PRIVATE).getString("appearance", "system");
    }

    private void themeBars(boolean dark) {
        int surface = dark ? 0xff1b1d27 : 0xffffffff;
        view.setBackgroundColor(surface);
        getWindow().getDecorView().setBackgroundColor(surface);
        getWindow().setStatusBarColor(surface);
        getWindow().setNavigationBarColor(surface);
        getWindow().getDecorView().setSystemUiVisibility(dark ? 0 :
                android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR |
                android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
    }

    @Override public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        view.evaluateJavascript("window.dispatchEvent(new Event('systemthemechange'))", null);
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null && state.containsKey("capture")) capture = Uri.parse(state.getString("capture"));
        FrameLayout frame = new FrameLayout(this);
        view = new WebView(this);
        frame.addView(view);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((v, insets) -> {
                Insets pad = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime()
                    | WindowInsets.Type.displayCutout());
                v.setPadding(pad.left, pad.top, pad.right, pad.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(frame);
        String mode = appearance();
        themeBars("system".equals(mode) ? systemDark() : "dark".equals(mode));
        WebSettings s = view.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        view.setImportantForAutofill(WebView.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE)!=0);
        view.addJavascriptInterface(new Bridge(), "Nap");
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                String name = u.getPath();
                if ("GET".equals(r.getMethod()) && u.toString().startsWith(ROOT) &&
                    name!=null && !name.contains("..") && name.matches("/[A-Za-z0-9_./-]*")) {
                    if (name.equals("/")) name = "/index.html";
                    String mime = name.endsWith(".js") ? "text/javascript" :
                        name.endsWith(".wasm") ? "application/wasm" :
                        name.endsWith(".css") ? "text/css" : name.endsWith(".svg") ? "image/svg+xml" :
                        name.endsWith(".txt") ? "text/plain" :
                        name.endsWith(".woff2") ? "font/woff2" : "text/html";
                    Map<String,String> headers = new HashMap<>();
                    headers.put("Content-Security-Policy", name.startsWith("/assets/cad.worker-") ? "default-src 'none'; script-src 'unsafe-eval'" : "default-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'");
                    headers.put("X-Content-Type-Options","nosniff");
                    try {
                        return new WebResourceResponse(mime, null, 200, "OK", headers,
                            getAssets().open(name.substring(1)));
                    } catch (IOException ignored) {}
                }
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
        });
        if (state == null) receive(getIntent());
        view.loadUrl(ROOT);
    }

    private void notifyUser(String message) {
        runOnUiThread(() -> Toast.makeText(this, message, Toast.LENGTH_LONG).show());
    }

    private static final int PHOTO = 2, DESIGN = 3, CAMERA = 4;
    private Uri capture;
    private final java.util.concurrent.atomic.AtomicReference<String> imported =
        new java.util.concurrent.atomic.AtomicReference<>("");

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (capture != null) state.putString("capture", capture.toString());
    }

    private void pickFile(String kind) {
        try {
            if ("camera".equals(kind)) {
                capture = MediaFiles.create(this, true);
                Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                    .putExtra(MediaStore.EXTRA_OUTPUT, capture)
                    .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                camera.setClipData(ClipData.newRawUri("Capture", capture));
                startActivityForResult(camera, CAMERA);
            } else {
                boolean photo = "photo".equals(kind);
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(photo ? "image/*" : "*/*");
                startActivityForResult(pick, photo ? PHOTO : DESIGN);
            }
        } catch (Exception e) { notifyUser("Could not open the camera or file picker. Try choosing a saved file."); }
    }

    private void readFile(Uri uri, int request) {
        boolean photo = request != DESIGN;
        try {
            if (uri == null || !"content".equals(uri.getScheme())) throw new IOException();
            ContentResolver resolver = getContentResolver();
            String name = "Camera photo";
            if (request != CAMERA) {
                name = "Photo";
                try (Cursor c = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                    if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0);
                }
            }
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            if (photo) {
                Bitmap bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, uri),
                    (decoder, info, src) -> {
                        int w = info.getSize().getWidth(), h = info.getSize().getHeight();
                        double scale = Math.min(1.0, 1800.0 / Math.max(w,h));
                        decoder.setTargetSize(Math.max(1,(int)(w*scale)), Math.max(1,(int)(h*scale)));
                        decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                    });
                try {
                    if (bitmap.hasAlpha()) {
                        // Flatten transparent diagrams on white before JPEG encoding.
                        Bitmap flat = Bitmap.createBitmap(bitmap.getWidth(),bitmap.getHeight(),Bitmap.Config.ARGB_8888);
                        Canvas canvas = new Canvas(flat);
                        canvas.drawColor(android.graphics.Color.WHITE);
                        canvas.drawBitmap(bitmap,0,0,null);
                        bitmap.recycle();
                        bitmap = flat;
                    }
                    if (!bitmap.compress(Bitmap.CompressFormat.JPEG,90,bytes)) throw new IOException();
                } finally { bitmap.recycle(); }
            } else {
                if (!name.toLowerCase(Locale.ROOT).matches(".+\\.(json|step|stp|stl)")) {
                    notifyUser("Choose a STEP, STP, STL or Napkincraft JSON file.");
                    return;
                }
                try (InputStream in = resolver.openInputStream(uri)) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n=in.read(buf))!=-1) {
                        if (bytes.size()+n > 5*1024*1024) {
                            notifyUser("Choose a design up to 5 MB.");
                            return;
                        }
                        bytes.write(buf,0,n);
                    }
                }
            }
            imported.set(new JSONObject().put("name",name).put("photo",photo)
                .put("data",Base64.encodeToString(bytes.toByteArray(),Base64.NO_WRAP)).toString());
            runOnUiThread(() -> { if (!isDestroyed()) view.evaluateJavascript("window.receiveNapkinFile?.()",null); });
        } catch (Exception e) {
            notifyUser(photo ? "Could not open that picture. Try a JPG or PNG." : "Could not read this design.");
        } finally {
            if (request == CAMERA && uri != null) {
                revokeUriPermission(uri, Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try { MediaFiles.file(this, uri).delete(); } catch (IOException ignored) {}
            }
        }
    }

    private final class Bridge {
        @JavascriptInterface public String appearance() { return MainActivity.this.appearance(); }
        @JavascriptInterface public void saveAppearance(String mode) {
            if ("light".equals(mode) || "dark".equals(mode) || "system".equals(mode))
                getPreferences(MODE_PRIVATE).edit().putString("appearance", mode).commit();
        }
        @JavascriptInterface public boolean systemDark() { return MainActivity.this.systemDark(); }
        @JavascriptInterface public void setDark(boolean dark) { runOnUiThread(() -> themeBars(dark)); }
        @JavascriptInterface public void pick(String kind) { runOnUiThread(() -> pickFile(kind)); }
        @JavascriptInterface public String takeImport() { return imported.getAndSet(""); }

        @JavascriptInterface public String takeReply() {
            return incoming.getAndSet("");
        }

        @JavascriptInterface public void share(String app, String text, String jpeg) {
            String target;
            if ("claude".equals(app)) target = "com.anthropic.claude";
            else if ("gemini".equals(app)) target = "com.google.android.apps.bard";
            else return;
            if (text.length() > 65000 || jpeg.length() > 6000000) return;
            io.execute(() -> {
                Intent intent = new Intent(Intent.ACTION_SEND).setType("text/plain")
                    .setPackage(target).putExtra(Intent.EXTRA_TEXT, text);
                if (!jpeg.isEmpty()) {
                    try {
                        Uri uri = MediaFiles.create(MainActivity.this,false);
                        try (OutputStream out = new FileOutputStream(MediaFiles.file(MainActivity.this,uri))) {
                            out.write(Base64.decode(jpeg,Base64.NO_WRAP));
                        }
                        intent.setType("image/jpeg").putExtra(Intent.EXTRA_STREAM,uri)
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        intent.setClipData(ClipData.newRawUri("Marked photo",uri));
                    } catch (Exception e) { notifyUser("Unable to attach photo. Try sharing just the text."); return; }
                }
                runOnUiThread(() -> {
                    try { startActivity(intent); }
                    catch (Exception e) {
                        notifyUser("Could not open this app. Copy the prompt and paste it in your chat instead.");
                    }
                });
            });
        }

        @JavascriptInterface public void copyPrompt(String text) {
            if (text.length() > 65000) return;
            runOnUiThread(() -> {
                ClipData clip = ClipData.newPlainText("Napkincraft request", text);
                android.os.PersistableBundle flags = new android.os.PersistableBundle();
                flags.putBoolean("android.content.extra.IS_SENSITIVE", true);
                clip.getDescription().setExtras(flags);
                getSystemService(ClipboardManager.class).setPrimaryClip(clip);
                if (Build.VERSION.SDK_INT < 33) notifyUser("Prompt copied");
            });
        }

        // Only invoked from the explicit Paste reply button.
        @JavascriptInterface public void pasteReply() {
            runOnUiThread(() -> {
                ClipData clip = getSystemService(ClipboardManager.class).getPrimaryClip();
                CharSequence text = clip == null || clip.getItemCount() == 0 ? null : clip.getItemAt(0).getText();
                if (text == null || text.length() > 65000) {
                    notifyUser("Copy the reply as text first.");
                    return;
                }
                incoming.set(text.toString());
                view.evaluateJavascript("window.receiveNapkinReply?.()", null);
            });
        }

        @JavascriptInterface public void save(String name, String content) {
            runOnUiThread(() -> {
                if (pending != null) return;
                pending = content;
                Intent pick = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("application/octet-stream");
                pick.putExtra(Intent.EXTRA_TITLE, name.replace('/', '_'));
                try { startActivityForResult(pick, 1); }
                catch (Exception e) { pending = null; notifyUser("No file picker found."); }
            });
        }

        @JavascriptInterface public void chat(String id, String url, String key, String body) {
            if (!ENDPOINTS.contains(url) || !id.matches("[a-f0-9-]{36}")) return;
            io.execute(() -> {
                HttpsURLConnection c = null;
                String reply = null, error = null;
                try {
                    c = (HttpsURLConnection)new URL(url).openConnection();
                    c.setConnectTimeout(12000);
                    c.setReadTimeout(70000);
                    c.setInstanceFollowRedirects(false);
                    c.setRequestMethod("POST");
                    c.setRequestProperty("Authorization", "Bearer "+key);
                    c.setRequestProperty("Content-Type", "application/json");
                    c.setDoOutput(true);
                    try (OutputStream out = c.getOutputStream()) {
                        out.write(body.getBytes(StandardCharsets.UTF_8));
                    }
                    int status = c.getResponseCode();
                    if (status!=200) error = "Provider returned HTTP "+status+". Check your key, model and quota.";
                    else try (InputStream in=c.getInputStream(); ByteArrayOutputStream bytes=new ByteArrayOutputStream()) {
                        byte[] buf = new byte[8192];
                        int n;
                        while ((n=in.read(buf))!=-1) {
                            if (bytes.size()+n>2000000) throw new IOException();
                            bytes.write(buf,0,n);
                        }
                        reply = bytes.toString("UTF-8");
                    }
                } catch (Exception ignored) { error = "Could not reach the AI provider. Check the connection or use Local tools."; }
                finally { if (c!=null) c.disconnect(); }
                String callback = "window['"+id+"']?.("+JSONObject.quote(reply)+","+JSONObject.quote(error)+")";
                runOnUiThread(() -> { if (!isDestroyed()) view.evaluateJavascript(callback, null); });
            });
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        if (request == PHOTO || request == DESIGN || request == CAMERA) {
            Uri uri = request == CAMERA ? capture : data == null ? null : data.getData();
            capture = null;
            if (result == RESULT_OK) io.execute(() -> readFile(uri, request));
            else if (request == CAMERA && uri != null) {
                try { MediaFiles.file(this, uri).delete(); } catch (IOException ignored) {}
            }
            return;
        }
        String file = pending;
        pending = null;
        if (request!=1 || result!=RESULT_OK || data==null || data.getData()==null) return;
        if (file==null) { notifyUser("Export expired. Please export again."); return; }
        io.execute(() -> {
            try (OutputStream out = getContentResolver().openOutputStream(data.getData(),"wt")) {
                out.write(Base64.decode(file, Base64.DEFAULT));
            } catch (Exception e) { notifyUser("Could not save this file."); return; }
            notifyUser("Export saved");
        });
    }
    @Override public void onBackPressed() {
        view.evaluateJavascript("window.backToPad?.()", result -> {
            if (!"true".equals(result)) moveTaskToBack(true);
        });
    }
    @Override protected void onDestroy() {
        io.shutdownNow();
        view.destroy();
        super.onDestroy();
    }
}
