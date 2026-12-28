package io.github.quaitian.mada;

import android.accounts.Account;
import android.accounts.AccountManager;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.Intent;
import android.content.IntentSender;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.AtomicFile;
import android.util.Log;
import android.util.LruCache;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import com.google.android.gms.auth.GoogleAuthUtil;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.tasks.Tasks;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** نافذة واحدة تعرض الواجهة من assets، وتصلها بـ Drive ومعرض الهاتف وملف المسودات. */
public final class MainActivity extends Activity {
    private static final String HOME = "https://mada.invalid/", SCOPE = "https://www.googleapis.com/auth/drive.file";
    private static final int ACCOUNT = 1, CONSENT = 2, PICK = 3;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Map<String, JSONObject> media = new ConcurrentHashMap<>();
    private final LruCache<String, byte[]> thumbs = new LruCache<>(24 << 20) { @Override protected int sizeOf(String k, byte[] v) { return v.length; } };
    private WebView web;
    private FrameLayout root;
    private SharedPreferences prefs;
    private AtomicFile drafts;
    private Drive drive;
    private volatile String email, token, fake;
    private volatile long tokenAt, loadedAt;
    private volatile int job; // يتغيّر مع كل حفظ أو إلغاء، فيتوقف الرفع الأقدم
    private volatile int insetTop = 28, insetBottom = 16;
    private volatile CompletableFuture<Intent> consent;

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("mada", MODE_PRIVATE);
        email = prefs.getString("email", null);
        drafts = new AtomicFile(new File(getFilesDir(), "drafts.json"));
        String base = "https://www.googleapis.com";
        if (BuildConfig.DEBUG && getIntent().getStringExtra("drive") != null) { fake = base = getIntent().getStringExtra("drive"); }
        drive = new Drive(base, this::token);

        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.sky));
        web = new WebView(this);
        root.addView(web);
        setContentView(root);
        edgeToEdge();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE); // لا شيء من السحابة يبقى على القرص
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.setBackgroundColor(getColor(R.color.sky));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.clearCache(true);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        web.setWebViewClient(new Pages());
        web.addJavascriptInterface(new Bridge(), "Bridge");
        web.loadUrl(HOME + "index.html");
    }

    @SuppressWarnings("deprecation")
    private void edgeToEdge() {
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) getWindow().setNavigationBarContrastEnforced(false);
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        else root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        root.setOnApplyWindowInsetsListener((v, in) -> {
            float d = getResources().getDisplayMetrics().density;
            int top, bottom, keys;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                top = bars.top; bottom = bars.bottom;
                keys = in.isVisible(WindowInsets.Type.ime()) ? in.getInsets(WindowInsets.Type.ime()).bottom : 0;
            } else {
                top = in.getSystemWindowInsetTop(); bottom = in.getSystemWindowInsetBottom();
                keys = bottom > 120 * d ? bottom : 0; // أكبر من أي شريط تنقل: لوحة المفاتيح
            }
            v.setPadding(0, 0, 0, keys);
            insetTop = Math.round(top / d);
            insetBottom = keys > 0 ? 0 : Math.round(bottom / d);
            emit("insets", Drive.json("t", insetTop, "b", insetBottom));
            return in;
        });
    }

    @SuppressWarnings("deprecation")
    private void bars(boolean whiteTop, boolean whiteBottom) {
        if (Build.VERSION.SDK_INT >= 30) {
            android.view.WindowInsetsController c = getWindow().getInsetsController();
            int t = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS, b = android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (c != null) c.setSystemBarsAppearance((whiteTop ? 0 : t) | (whiteBottom ? 0 : b), t | b);
        } else {
            int f = View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
            root.setSystemUiVisibility(f | (whiteTop ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR) | (whiteBottom ? 0 : View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR));
        }
    }

    private void emit(String name, JSONObject data) {
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.app&&app.on(" + JSONObject.quote(name) + "," + data + ")", null); });
    }

    // ---- ما تطلبه الواجهة

    final class Bridge {
        @JavascriptInterface public String boot() {
            JSONObject o = Drive.json("t", insetTop, "b", insetBottom);
            try {
                o.put("email", email);
                o.put("prefs", new JSONObject(prefs.getString("view", "{}")));
                JSONArray kept = new JSONArray(drafts.getBaseFile().exists() ? new String(drafts.readFully(), StandardCharsets.UTF_8) : "[]");
                o.put("drafts", kept);
                dropPermissions(kept.toString().replace("\\/", "/"));
            } catch (JSONException | IOException e) { Log.w("mada", "boot", e); }
            return o.toString();
        }

        @JavascriptInterface public void call(String name, String json) {
            if (name.equals("drafts")) { keepDrafts(json); return; }
            if (name.equals("prefs")) { prefs.edit().putString("view", json).apply(); return; }
            if (name.equals("cancel")) { job++; return; }
            JSONObject x;
            try { x = new JSONObject(json); } catch (JSONException e) { return; }
            switch (name) {
                case "bars" -> runOnUiThread(() -> bars(x.optBoolean("top"), x.optBoolean("low")));
                case "leave" -> runOnUiThread(() -> moveTaskToBack(true));
                case "pick" -> runOnUiThread(MainActivity.this::pick);
                case "signin" -> runOnUiThread(MainActivity.this::chooseAccount);
                case "signout" -> io.execute(MainActivity.this::forget);
                case "load" -> io.execute(MainActivity.this::load);
                case "save" -> { int mine = ++job; io.execute(() -> save(x, mine)); }
                case "remove" -> io.execute(() -> remove(x.optJSONObject("entry")));
                case "restore" -> io.execute(() -> restore(x.optJSONObject("entry")));
                case "trash" -> io.execute(() -> { for (String id : Drive.strings(x.optJSONArray("ids"))) try { drive.trash(id); } catch (IOException e) { Log.w("mada", "trash", e); } });
                default -> Log.w("mada", "call " + name);
            }
        }
    }

    private synchronized void keepDrafts(String json) {
        FileOutputStream out = null;
        try {
            if (json.equals("[]")) drafts.delete();
            else { out = drafts.startWrite(); out.write(json.getBytes(StandardCharsets.UTF_8)); drafts.finishWrite(out); }
        } catch (IOException e) { if (out != null) drafts.failWrite(out); emit("note", Drive.json("msg", "تعذّر حفظ المسودة. قد تكون مساحة الهاتف ممتلئة.")); return; }
    }

    /** عند الفتح فقط، حتى يبقى التراجع عن حذف مسودة ممكناً. */
    private void dropPermissions(String json) {
        for (UriPermission p : getContentResolver().getPersistedUriPermissions())
            if (!json.contains(JSONObject.quote(p.getUri().toString()).replace("\\/", "/"))) try { getContentResolver().releasePersistableUriPermission(p.getUri(), Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (SecurityException ignored) { }
    }

    // ---- الحساب

    private void chooseAccount() {
        if (fake != null) { enter("demo@example.com"); return; }
        Intent i = AccountManager.newChooseAccountIntent(null, null, new String[] {GoogleAuthUtil.GOOGLE_ACCOUNT_TYPE}, null, null, null, null);
        try { startActivityForResult(i, ACCOUNT); } catch (RuntimeException e) { emit("signFail", Drive.json("msg", "يحتاج التطبيق إلى خدمات Google على هذا الهاتف.")); }
    }

    private void enter(String who) {
        email = who; token = null; drive.reset();
        io.execute(() -> {
            try { token(false); prefs.edit().putString("email", who).apply(); emit("session", Drive.json("email", who)); load(); }
            catch (Drive.Trouble t) { email = null; emit("signFail", Drive.json("msg", t.kind.equals("cancel") ? "" : t.getMessage())); }
        });
    }

    private void forget() {
        email = null; token = null; drive.reset(); media.clear(); thumbs.evictAll();
        prefs.edit().remove("email").apply();
        keepDrafts("[]");
        runOnUiThread(() -> web.clearCache(true));
    }

    /** يعمل خارج خيط الواجهة. قد يعرض شاشة موافقة Google وينتظرها. */
    private synchronized String token(boolean fresh) throws Drive.Trouble {
        if (fake != null) return "fake";
        String who = email;
        if (who == null) throw new Drive.Trouble("auth", "ادخل بحسابك أولاً.");
        if (!fresh && token != null && SystemClock.elapsedRealtime() - tokenAt < 40 * 60_000) return token;
        try {
            if (fresh && token != null) GoogleAuthUtil.clearToken(this, token);
            AuthorizationRequest ask = AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(new Scope(SCOPE))).setAccount(new Account(who, GoogleAuthUtil.GOOGLE_ACCOUNT_TYPE)).build();
            AuthorizationResult r = Tasks.await(Identity.getAuthorizationClient(this).authorize(ask), 60, TimeUnit.SECONDS);
            if (r.hasResolution()) {
                PendingIntent screen = r.getPendingIntent();
                CompletableFuture<Intent> answer = consent = new CompletableFuture<>();
                runOnUiThread(() -> { try { startIntentSenderForResult(screen.getIntentSender(), CONSENT, null, 0, 0, 0); } catch (IntentSender.SendIntentException e) { answer.complete(null); } });
                Intent back = answer.get(5, TimeUnit.MINUTES);
                if (back == null) throw new Drive.Trouble("cancel", "لم يُمنح إذن الحفظ في Drive.");
                r = Identity.getAuthorizationClient(this).getAuthorizationResultFromIntent(back);
            }
            if (r.getAccessToken() == null || !r.getGrantedScopes().contains(SCOPE)) throw new Drive.Trouble("auth", "يحتاج التطبيق إلى إذن الحفظ في Drive. ادخل من جديد وفعّل خانة الإذن.");
            tokenAt = SystemClock.elapsedRealtime();
            return token = r.getAccessToken();
        } catch (ExecutionException e) { throw why(e.getCause()); } catch (Drive.Trouble t) { throw t; } catch (Exception e) { throw why(e); }
    }

    private static Drive.Trouble why(Throwable e) {
        Log.w("mada", "token", e);
        int code = e instanceof ApiException a ? a.getStatusCode() : 0;
        if (code == CommonStatusCodes.NETWORK_ERROR || code == CommonStatusCodes.TIMEOUT || e instanceof IOException || e instanceof java.util.concurrent.TimeoutException) return new Drive.Trouble("net", "لا اتصال بالإنترنت");
        if (code == CommonStatusCodes.CANCELED) return new Drive.Trouble("cancel", "لم يُمنح إذن الحفظ في Drive.");
        if (code == CommonStatusCodes.DEVELOPER_ERROR || String.valueOf(e.getMessage()).contains("UNREGISTERED")) return new Drive.Trouble("setup", "التطبيق غير مسجَّل في Google Cloud بعد. راجع اسم الحزمة وبصمة SHA-1.");
        return new Drive.Trouble("auth", "تعذّر الدخول بحساب Google" + (code != 0 ? " (رمز " + code + ")." : "."));
    }

    // ---- السحابة

    private void load() {
        try { show(drive.load()); }
        catch (Drive.Trouble t) { emit("loadFail", Drive.json("kind", t.kind, "msg", t.getMessage())); }
        catch (IOException e) { emit("loadFail", Drive.json("kind", "net", "msg", "")); }
    }

    private JSONArray show(JSONArray list) {
        remember(list);
        emit("entries", Drive.json("list", list));
        return list;
    }

    private void remember(JSONArray list) {
        loadedAt = SystemClock.elapsedRealtime();
        for (int i = 0; i < list.length(); i++) {
            JSONArray m = list.optJSONObject(i).optJSONArray("media");
            for (int j = 0; m != null && j < m.length(); j++) media.put(m.optJSONObject(j).optString("id"), m.optJSONObject(j));
        }
    }

    private void save(JSONObject x, int mine) {
        JSONObject entry = x.optJSONObject("entry");
        Object key = x.opt("key");
        runOnUiThread(() -> getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON));
        try {
            JSONArray items = entry.optJSONArray("media"), done = new JSONArray();
            long total = 1, before = 0;
            for (int i = 0; items != null && i < items.length(); i++) if (items.optJSONObject(i).optString("id").isEmpty()) total += Math.max(1 << 20, items.optJSONObject(i).optLong("size"));
            for (int i = 0; items != null && i < items.length(); i++) {
                JSONObject m = items.optJSONObject(i);
                if (m.optString("id").isEmpty()) { long weight = Math.max(1 << 20, m.optLong("size")); send(m, key, before, weight, total, mine); before += weight; }
                m.remove("uri");
                done.put(m);
            }
            stopIfCancelled(mine);
            entry.put("media", done);
            emit("progress", Drive.json("n", 97));
            Set<String> dropped = new HashSet<>();
            JSONArray list = drive.put(entry, dropped);
            remember(list);
            emit("saved", Drive.json("key", key, "id", entry.optLong("id"), "list", list));
            for (String id : dropped) try { drive.trash(id); } catch (IOException e) { Log.w("mada", "trash", e); }
        } catch (Drive.Trouble t) {
            if (!t.kind.equals("cancel")) emit("saveFail", Drive.json("msg", t.kind.equals("net") ? "انقطع الاتصال، ومسودتك محفوظة" : t.getMessage()));
        } catch (IOException | JSONException | RuntimeException e) {
            Log.w("mada", "save", e);
            emit("saveFail", Drive.json("msg", "توقف الرفع، ومسودتك محفوظة"));
        } finally { runOnUiThread(() -> getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)); }
    }

    /** يرفع ملفاً ومصغّرته، ويخبر الواجهة فوراً حتى لا يُرفع مرتين إن توقف ما بعده. */
    private void send(JSONObject m, Object key, long before, long weight, long total, int mine) throws IOException, JSONException {
        stopIfCancelled(mine);
        Uri uri = Uri.parse(m.optString("uri"));
        String mime = m.optString("mime"), name = m.optString("name");
        boolean video = m.optString("k").equals("clip");
        byte[] small = Media.thumb(this, uri, video, 960), jpeg = Media.converted(this, uri, mime);
        if (jpeg != null) { mime = "image/jpeg"; name = name.replaceFirst("\\.[^.]*$", "") + ".jpg"; }
        long[] sent = {0, -1};
        String id;
        try (InputStream in = jpeg != null ? new ByteArrayInputStream(jpeg) : Media.open(this, uri)) {
            id = drive.upload(in, name, mime, n -> {
                stopIfCancelled(mine);
                sent[0] = n;
                long pct = (before + Math.min(n, weight)) * 95 / total;
                if (pct != sent[1]) { sent[1] = pct; emit("progress", Drive.json("n", pct)); }
            });
        }
        JSONObject got = Drive.json("id", id, "mime", mime, "name", name, "size", sent[0]);
        if (small != null) { String t = drive.small("thumb.jpg", "image/jpeg", small); got.put("thumb", t); thumbs.put(t, small); }
        emit("part", Drive.json("key", key, "uri", uri.toString(), "item", got));
        for (java.util.Iterator<String> k = got.keys(); k.hasNext(); ) { String f = k.next(); m.put(f, got.get(f)); }
        media.put(id, m);
    }

    private void stopIfCancelled(int mine) throws Drive.Trouble { if (job != mine) throw new Drive.Trouble("cancel", ""); }

    private void remove(JSONObject entry) {
        try { drive.remove(entry.optLong("id")); }
        catch (IOException e) { emit("removeFail", Drive.json("entry", entry, "msg", "لم تُحذف اليومية: " + e.getMessage())); }
    }

    private void restore(JSONObject entry) {
        try { show(drive.put(entry, new HashSet<>())); }
        catch (IOException e) { emit("note", Drive.json("msg", "لم يتم التراجع عن الحذف: " + e.getMessage())); }
    }

    // ---- معرض الهاتف

    private void pick() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
            .putExtra(Intent.EXTRA_MIME_TYPES, new String[] {"image/*", "video/*"}).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        try { startActivityForResult(i, PICK); } catch (RuntimeException e) { emit("note", Drive.json("msg", "لا يوجد على الهاتف تطبيق لاختيار الصور.")); }
    }

    @Override protected void onActivityResult(int what, int result, Intent data) {
        super.onActivityResult(what, result, data);
        if (what == CONSENT) { CompletableFuture<Intent> c = consent; if (c != null) c.complete(result == RESULT_OK ? data : null); }
        if (what == ACCOUNT) {
            String who = result == RESULT_OK && data != null ? data.getStringExtra(AccountManager.KEY_ACCOUNT_NAME) : null;
            if (who != null) enter(who); else emit("signFail", Drive.json("msg", ""));
        }
        if (what == PICK && result == RESULT_OK && data != null) {
            JSONArray items = new JSONArray();
            ClipData many = data.getClipData();
            for (int i = 0; i < (many == null ? 1 : many.getItemCount()); i++) {
                Uri u = many == null ? data.getData() : many.getItemAt(i).getUri();
                if (u == null) continue;
                try { getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (SecurityException e) { Log.w("mada", "pick", e); }
                items.put(Media.describe(this, u));
            }
            emit("picked", Drive.json("items", items));
        }
    }

    // ---- ما تقرؤه الواجهة

    private final class Pages extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }

        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { root.removeView(v); v.destroy(); web = null; recreate(); return true; }

        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            String path = String.valueOf(u.getPath());
            try {
                if (!u.toString().startsWith(HOME)) return reply(403, "text/plain", new ByteArrayInputStream(new byte[0]));
                if (path.startsWith("/m/")) return remote(path.substring(3), r.getRequestHeaders().get("Range"));
                if (path.equals("/lt")) return local(Uri.parse(u.getQueryParameter("u")));
                return reply(200, path.endsWith(".js") ? "text/javascript" : path.endsWith(".woff2") ? "font/woff2" : "text/html", getAssets().open(path.substring(1)));
            } catch (IOException | RuntimeException e) { return reply(404, "text/plain", new ByteArrayInputStream(new byte[0])); }
        }

        private WebResourceResponse local(Uri u) throws IOException {
            JSONObject m = Media.describe(MainActivity.this, u);
            byte[] b = Media.thumb(MainActivity.this, u, m.optString("k").equals("clip"), 320);
            if (b == null) throw new IOException("thumb");
            return reply(200, "image/jpeg", new ByteArrayInputStream(b));
        }

        private WebResourceResponse remote(String id, String range) throws IOException {
            JSONObject m = media.get(id);
            if (m == null) { // مصغّرة: صغيرة فتبقى في الذاكرة وحدها
                byte[] b = thumbs.get(id);
                if (b == null) { try (InputStream in = drive.open(id, 0)) { b = Drive.all(in); } thumbs.put(id, b); }
                return reply(200, "image/jpeg", new ByteArrayInputStream(b));
            }
            long size = m.optLong("size");
            Media.Remote body = new Media.Remote(at -> drive.open(id, at), size);
            if (range == null || !range.startsWith("bytes=")) { WebResourceResponse all = reply(200, m.optString("mime"), body); all.getResponseHeaders().put("Accept-Ranges", "bytes"); return all; }
            String[] ends = range.substring(6).split("-", 2);
            long from = ends[0].isEmpty() ? 0 : Long.parseLong(ends[0].trim()), to = ends.length > 1 && !ends[1].trim().isEmpty() ? Math.min(size - 1, Long.parseLong(ends[1].trim())) : size - 1;
            WebResourceResponse some = reply(206, m.optString("mime"), body);
            some.getResponseHeaders().put("Accept-Ranges", "bytes");
            some.getResponseHeaders().put("Content-Range", "bytes " + from + "-" + to + "/" + size);
            return some;
        }

        private WebResourceResponse reply(int code, String mime, InputStream body) {
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", "no-store");
            return new WebResourceResponse(mime, mime.startsWith("text/") ? "utf-8" : null, code, code == 206 ? "Partial Content" : code == 200 ? "OK" : "Error", h, body);
        }
    }

    // ---- دورة الحياة

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() { emit("back", new JSONObject()); }

    @Override protected void onResume() {
        super.onResume();
        if (web == null) return;
        web.onResume();
        emit("resume", new JSONObject());
        // ما كُتب من هاتف آخر يظهر عند العودة إلى التطبيق
        if (email != null && loadedAt > 0 && SystemClock.elapsedRealtime() - loadedAt > 5 * 60_000) io.execute(this::load);
    }

    @Override protected void onPause() { if (web != null) web.onPause(); super.onPause(); }

    @Override protected void onDestroy() {
        job++;
        io.shutdown();
        if (web != null) { root.removeView(web); web.destroy(); web = null; }
        super.onDestroy();
    }
}
