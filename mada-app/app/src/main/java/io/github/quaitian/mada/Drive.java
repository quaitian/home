package io.github.quaitian.mada;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * اليوميات في Google Drive: مجلد «مضى»، وفيه ملف yawmiyat.json لكل النصوص، وملف مستقل لكل صورة أو فيديو.
 * لا تعتمد على أندرويد حتى تُختبر على سطح المكتب. كل النداءات متزامنة، ويستدعيها خيط واحد.
 */
final class Drive {
    interface Tokens { String get(boolean fresh) throws IOException; }
    interface Progress { void sent(long bytes) throws IOException; }

    /** kind: net أو auth أو quota أو setup أو cancel أو other */
    static final class Trouble extends IOException {
        final String kind;
        Trouble(String kind, String message) { super(message); this.kind = kind; }
    }

    private static final int CHUNK = 1 << 20; // مضاعف 256 ك.ب كما تشترط Drive
    private static final String FOLDER = "application/vnd.google-apps.folder";
    private final String base;
    private final Tokens tokens;
    private String folder, index;

    Drive(String base, Tokens tokens) { this.base = base; this.tokens = tokens; }

    // ---- اليوميات

    /** يقرأ كل اليوميات. إن وُجد أكثر من فهرس (هاتفان بدآ معاً) يُدمجان في الأقدم. */
    synchronized JSONArray load() throws IOException {
        JSONArray found = find("root", folder), lists;
        if (found.length() == 0) { folder = null; index = null; }
        if (found.length() == 0) return new JSONArray();
        folder = found.optJSONObject(0).optString("id");
        lists = find("index", index);
        if (lists.length() == 0) { index = null; return new JSONArray(); }
        index = lists.optJSONObject(0).optString("id");
        JSONArray all = read(index);
        if (lists.length() > 1) {
            for (int i = 1; i < lists.length(); i++) all = union(all, read(lists.optJSONObject(i).optString("id")));
            write(all);
            for (int i = 1; i < lists.length(); i++) trash(lists.optJSONObject(i).optString("id"));
        }
        return all;
    }

    /** يقرأ آخر نسخة من السحابة ثم يضيف اليومية أو يستبدلها، فلا تضيع كتابة من هاتف آخر. */
    synchronized JSONArray put(JSONObject entry, Set<String> dropped) throws IOException {
        JSONArray before = load(), after = new JSONArray();
        Set<String> keep = files(entry);
        for (int i = 0; i < before.length(); i++) {
            JSONObject e = before.optJSONObject(i);
            if (e.optLong("id") != entry.optLong("id")) { after.put(e); continue; }
            for (String id : files(e)) if (!keep.contains(id)) dropped.add(id);
        }
        after.put(entry);
        write(after);
        return after;
    }

    synchronized JSONArray remove(long id) throws IOException {
        JSONArray before = load(), after = new JSONArray();
        for (int i = 0; i < before.length(); i++) if (before.optJSONObject(i).optLong("id") != id) after.put(before.optJSONObject(i));
        if (after.length() != before.length()) write(after);
        return after;
    }

    static Set<String> files(JSONObject entry) {
        Set<String> ids = new HashSet<>();
        JSONArray media = entry.optJSONArray("media");
        for (int i = 0; media != null && i < media.length(); i++) {
            JSONObject m = media.optJSONObject(i);
            for (String k : new String[] {"id", "thumb"}) if (!m.optString(k).isEmpty()) ids.add(m.optString(k));
        }
        return ids;
    }

    private static JSONArray union(JSONArray a, JSONArray b) {
        Set<Long> seen = new HashSet<>();
        JSONArray out = new JSONArray();
        for (JSONArray list : new JSONArray[] {a, b})
            for (int i = 0; i < list.length(); i++) if (seen.add(list.optJSONObject(i).optLong("id"))) out.put(list.optJSONObject(i));
        return out;
    }

    private JSONArray read(String id) throws IOException {
        // فهرس لا يُقرأ يوقف العملية: لا نكتب أبداً فوق ما لم نفهمه
        try { return new JSONObject(text(call("GET", "/drive/v3/files/" + id + "?alt=media", null, null))).getJSONArray("entries"); }
        catch (JSONException e) { throw new Trouble("other", "ملف اليوميات في Drive تالف. استعد نسخة سابقة منه من سجل الإصدارات في Drive."); }
    }

    private void write(JSONArray entries) throws IOException {
        byte[] body = json("v", 1, "entries", entries).toString().getBytes(StandardCharsets.UTF_8);
        if (index != null) { text(call("PATCH", "/upload/drive/v3/files/" + index + "?uploadType=media", "application/json; charset=UTF-8", body)); return; }
        index = multipart(json("name", "yawmiyat.json", "parents", new JSONArray().put(home()), "appProperties", json("mada", "index")), "application/json", body);
    }

    private String home() throws IOException {
        if (folder == null) {
            byte[] meta = json("name", "مضى", "mimeType", FOLDER, "appProperties", json("mada", "root")).toString().getBytes(StandardCharsets.UTF_8);
            folder = object(text(call("POST", "/drive/v3/files?fields=id", "application/json; charset=UTF-8", meta))).optString("id");
        }
        return folder;
    }

    /** بحث Drive قد يتأخر عن ملف أُنشئ للتو، فنسأل عنه بمعرّفه قبل أن نعدّه غير موجود. */
    private JSONArray find(String role, String known) throws IOException {
        String q = "appProperties has { key='mada' and value='" + role + "' } and trashed = false";
        String at = "/drive/v3/files?spaces=drive&orderBy=createdTime&fields=files(id)&q=" + URLEncoder.encode(q, "UTF-8");
        JSONArray files = object(text(call("GET", at, null, null))).optJSONArray("files");
        if (files == null) throw new Trouble("other", "رد غير مفهوم من Drive.");
        if (files.length() == 0 && known != null) {
            try { if (!object(text(call("GET", "/drive/v3/files/" + known + "?fields=trashed", null, null))).optBoolean("trashed")) files.put(json("id", known)); }
            catch (Trouble t) { if (!t.getMessage().contains("404")) throw t; }
        }
        return files;
    }

    /** عند تغيير الحساب. */
    synchronized void reset() { folder = null; index = null; }

    // ---- الملفات

    void trash(String id) throws IOException {
        text(call("PATCH", "/drive/v3/files/" + id + "?fields=id", "application/json", "{\"trashed\":true}".getBytes(StandardCharsets.UTF_8)));
    }

    synchronized String small(String name, String mime, byte[] body) throws IOException {
        if (folder == null) load();
        return multipart(json("name", name, "parents", new JSONArray().put(home()), "appProperties", json("mada", "thumb")), mime, body);
    }

    /** رفع على أجزاء. إن انقطع جزء سألنا Drive عمّا وصله وأكملنا منه. */
    synchronized String upload(InputStream in, String name, String mime, Progress progress) throws IOException {
        if (folder == null) load();
        byte[] meta = json("name", name, "parents", new JSONArray().put(home()), "appProperties", json("mada", "media")).toString().getBytes(StandardCharsets.UTF_8);
        HttpURLConnection start = call("POST", "/upload/drive/v3/files?uploadType=resumable&fields=id", "application/json; charset=UTF-8", meta, "X-Upload-Content-Type", mime);
        String to = start.getHeaderField("Location");
        text(start);
        if (to == null) throw new Trouble("other", "رفضت Drive بدء الرفع.");
        byte[] buf = new byte[CHUNK], next = new byte[CHUNK];
        int n = fill(in, buf);
        long at = 0;
        while (true) {
            int more = n < CHUNK ? 0 : fill(in, next);
            boolean last = more == 0;
            String done = chunk(to, buf, n, at, last, progress);
            at += n;
            if (last) { if (done == null) throw new Trouble("other", "لم يكتمل الرفع."); return done; }
            byte[] t = buf; buf = next; next = t; n = more;
        }
    }

    private String chunk(String to, byte[] buf, int n, long at, boolean last, Progress progress) throws IOException {
        int from = 0;
        for (int tries = 0; ; tries++) {
            try {
                HttpURLConnection c = open("PUT", to, tokens.get(false));
                String total = last ? String.valueOf(at + n) : "*";
                c.setRequestProperty("Content-Range", n == 0 ? "bytes */0" : "bytes " + (at + from) + "-" + (at + n - 1) + "/" + total);
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(n - from);
                try (OutputStream out = c.getOutputStream()) {
                    for (int i = from; i < n; i += 32768) { int len = Math.min(32768, n - i); out.write(buf, i, len); progress.sent(at + i + len); }
                }
                int code = c.getResponseCode();
                if (code == 308) { from = (int) (received(c) - at); drain(c); if (from >= n && !last) return null; if (tries < 5) continue; }
                if (code >= 500 && tries < 5) { drain(c); throw new IOException("HTTP " + code); }
                return object(text(check(c))).optString("id");
            } catch (Trouble t) { throw t; } catch (IOException e) {
                if (tries >= 4) throw net(e);
                pause(500L << tries);
                try { // أين توقفنا؟
                    HttpURLConnection c = open("PUT", to, tokens.get(false));
                    c.setRequestProperty("Content-Range", "bytes */" + (last ? String.valueOf(at + n) : "*"));
                    c.setDoOutput(true); c.setFixedLengthStreamingMode(0); c.getOutputStream().close();
                    int code = c.getResponseCode();
                    if (code == 308) { from = Math.max(0, (int) (received(c) - at)); drain(c); if (from >= n && !last) return null; }
                    else if (code == 200 || code == 201) return object(text(c)).optString("id");
                } catch (Trouble t) { throw t; } catch (IOException ignored) { /* نعيد المحاولة من البداية */ }
            }
        }
    }

    private static long received(HttpURLConnection c) { String r = c.getHeaderField("Range"); return r == null ? 0 : Long.parseLong(r.substring(r.indexOf('-') + 1)) + 1; }

    /** يفتح ملفاً للقراءة من موضع معيّن، دون حفظه. */
    InputStream open(String id, long from) throws IOException {
        return call("GET", "/drive/v3/files/" + id + "?alt=media", null, null, "Range", "bytes=" + from + "-").getInputStream();
    }

    // ---- HTTP

    private String multipart(JSONObject meta, String mime, byte[] body) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        String edge = "mada-" + System.nanoTime();
        b.write(("--" + edge + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + meta + "\r\n--" + edge + "\r\nContent-Type: " + mime + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        b.write(body);
        b.write(("\r\n--" + edge + "--").getBytes(StandardCharsets.UTF_8));
        return object(text(call("POST", "/upload/drive/v3/files?uploadType=multipart&fields=id", "multipart/related; boundary=" + edge, b.toByteArray()))).optString("id");
    }

    private HttpURLConnection call(String method, String path, String type, byte[] body, String... headers) throws IOException {
        for (int tries = 0; ; tries++) {
            HttpURLConnection c;
            int code;
            try {
                c = open(method, base + path, tokens.get(tries == 1));
                for (int i = 0; i < headers.length; i += 2) c.setRequestProperty(headers[i], headers[i + 1]);
                if (body != null) {
                    c.setRequestProperty("Content-Type", type);
                    c.setDoOutput(true);
                    c.setFixedLengthStreamingMode(body.length);
                    try (OutputStream out = c.getOutputStream()) { out.write(body); }
                }
                code = c.getResponseCode();
            } catch (Trouble t) { throw t; } catch (IOException e) { throw net(e); }
            if (code == 401 && tries == 0) { drain(c); continue; }
            if ((code == 429 || code >= 500) && tries < 3) { drain(c); pause(600L << tries); continue; }
            return check(c);
        }
    }

    private HttpURLConnection open(String method, String url, String token) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        c.setConnectTimeout(15000);
        c.setReadTimeout(60000);
        c.setRequestMethod(method.equals("PATCH") ? "POST" : method);
        if (method.equals("PATCH")) c.setRequestProperty("X-HTTP-Method-Override", "PATCH");
        c.setRequestProperty("Authorization", "Bearer " + token);
        return c;
    }

    private static HttpURLConnection check(HttpURLConnection c) throws IOException {
        int code = c.getResponseCode();
        if (code < 300) return c;
        String why = "";
        try (InputStream in = c.getErrorStream()) { if (in != null) why = new String(all(in), StandardCharsets.UTF_8); }
        if (code == 401) throw new Trouble("auth", "انتهت صلاحية الدخول. ادخل بحسابك من جديد.");
        if (why.contains("storageQuotaExceeded")) throw new Trouble("quota", "مساحة Google Drive ممتلئة، ومسودتك محفوظة");
        if (why.contains("accessNotConfigured") || why.contains("SERVICE_DISABLED")) throw new Trouble("setup", "لم تُفعَّل Google Drive API في مشروع التطبيق بعد.");
        if (why.contains("insufficientPermissions") || why.contains("ACCESS_TOKEN_SCOPE_INSUFFICIENT")) throw new Trouble("auth", "لم يُمنح التطبيق إذن الحفظ في Drive. ادخل من جديد ووافق على الإذن.");
        throw new Trouble("other", "تعذّر الاتصال بـ Drive (رمز " + code + ").");
    }

    static Trouble net(IOException e) { return new Trouble("net", "لا اتصال بالإنترنت"); }
    private static void pause(long ms) { try { Thread.sleep(ms); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } }
    private static int fill(InputStream in, byte[] b) throws IOException { int n = 0, k; while (n < b.length && (k = in.read(b, n, b.length - n)) > 0) n += k; return n; }
    private static void drain(HttpURLConnection c) { try (InputStream in = c.getResponseCode() < 400 ? c.getInputStream() : c.getErrorStream()) { if (in != null) all(in); } catch (IOException ignored) { } }
    private static String text(HttpURLConnection c) throws IOException { try (InputStream in = c.getInputStream()) { return new String(all(in), StandardCharsets.UTF_8); } catch (Trouble t) { throw t; } catch (IOException e) { throw net(e); } }
    private static JSONObject object(String s) throws IOException { try { return new JSONObject(s); } catch (JSONException e) { throw new Trouble("other", "رد غير مفهوم من Drive."); } }

    static byte[] all(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] b = new byte[32768];
        for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
        return out.toByteArray();
    }

    static JSONObject json(Object... kv) {
        JSONObject o = new JSONObject();
        try { for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); } catch (JSONException e) { throw new IllegalArgumentException(e); }
        return o;
    }

    static List<String> strings(JSONArray a) { List<String> out = new ArrayList<>(); for (int i = 0; a != null && i < a.length(); i++) out.add(a.optString(i)); return out; }
}
