package io.github.quaitian.mada;
import java.io.*; import java.net.*; import java.nio.charset.StandardCharsets; import java.util.*; import org.json.*;
public class DriveTest {
    static String B; static int bad = 0;
    static String get(String p) throws IOException { try (InputStream in = new URL(B + p).openStream()) { return new String(in.readAllBytes(), StandardCharsets.UTF_8); } }
    static void ok(String what, boolean yes) { System.out.println((yes ? "ok   " : "FAIL ") + what); if (!yes) bad++; }
    static JSONObject e(long id, String t) { return Drive.json("id", id, "title", t, "body", "نص", "media", new JSONArray()); }
    static byte[] file(String id) throws IOException { return new Drive(B, f -> "t").open(id, 0).readAllBytes(); }
    public static void main(String[] a) throws Exception {
        B = a[0]; int[] fresh = {0};
        Drive d = new Drive(B, f -> { if (f) fresh[0]++; return "t"; });
        ok("سحابة فارغة", d.load().length() == 0);
        d.put(e(1, "زيارة للمكتبة الوطنية"), new HashSet<>()); d.put(e(2, "ثانية"), new HashSet<>());
        JSONArray l = new Drive(B, f -> "t").load();
        ok("هاتف آخر يقرأ اليوميتين بالعربية", l.length() == 2 && l.getJSONObject(0).getString("title").equals("زيارة للمكتبة الوطنية"));
        ok("مجلد وفهرس واحد فقط", new JSONArray(get("/_dump")).length() == 2);
        ok("تعديل لا يكرر", d.put(e(1, "معدّلة"), new HashSet<>()).length() == 2);
        get("/_fault?lag=1"); ok("تأخر بحث Drive لا يخفي شيئاً ولا يكرر المجلد", d.put(e(1, "معدّلة"), new HashSet<>()).length() == 2); get("/_fault"); ok("ملفان فقط", new JSONArray(get("/_dump")).length() == 2);
        ok("حذف", d.remove(2).length() == 1);
        Random r = new Random(1);
        for (int size : new int[] {0, 5, 1 << 20, (1 << 20) + 1, 3 << 20, 5_300_000}) {
            byte[] x = new byte[size]; r.nextBytes(x);
            ok("رفع " + size, Arrays.equals(file(d.upload(new ByteArrayInputStream(x), "a", "video/mp4", n -> { })), x));
        }
        byte[] x = new byte[4_200_000]; r.nextBytes(x);
        get("/_fault?cut=3"); ok("رفع مع قطع الاتصال ثلاث مرات", Arrays.equals(file(d.upload(new ByteArrayInputStream(x), "a", "image/png", n -> { })), x));
        get("/_fault?e500=2"); ok("عطل مؤقت في الخادم", d.load().length() == 1);
        get("/_fault?e401=1"); ok("رمز منتهٍ يتجدد", d.load().length() == 1 && fresh[0] > 0);
        get("/_fault?quota=1"); try { d.upload(new ByteArrayInputStream(x), "a", "image/png", n -> { }); ok("امتلاء المساحة", false); } catch (Drive.Trouble t) { ok("امتلاء المساحة", t.kind.equals("quota")); } get("/_fault");
        try { d.upload(new ByteArrayInputStream(x), "a", "image/png", n -> { if (n > 2_000_000) throw new Drive.Trouble("cancel", ""); }); ok("إلغاء", false); } catch (Drive.Trouble t) { ok("إلغاء", t.kind.equals("cancel")); }
        JSONObject m = e(3, "صور"); m.put("media", new JSONArray().put(Drive.json("id", "A", "thumb", "B")).put(Drive.json("id", "C"))); d.put(m, new HashSet<>());
        JSONObject m2 = e(3, "صور"); m2.put("media", new JSONArray().put(Drive.json("id", "C"))); Set<String> gone = new HashSet<>(); d.put(m2, gone);
        ok("ملفات الصورة المحذوفة تُعرف", gone.equals(Set.of("A", "B")));
        get("/_copyindex?text=" + URLEncoder.encode("{\"entries\":[{\"id\":9,\"title\":\"x\"},{\"id\":3}]}", "UTF-8"));
        ok("دمج فهرسين", d.load().length() == 3 && d.load().length() == 3);
        get("/_break?text=oops"); try { d.put(e(5, "x"), new HashSet<>()); ok("فهرس تالف لا يُكتب فوقه", false); } catch (Drive.Trouble t) { ok("فهرس تالف لا يُكتب فوقه", get("/_dump").contains("\"text\":\"oops\"")); }
        try { new Drive("http://127.0.0.1:9", f -> "t").load(); ok("بلا إنترنت", false); } catch (Drive.Trouble t) { ok("بلا إنترنت", t.kind.equals("net")); }
        System.out.println(bad == 0 ? "كل الاختبارات نجحت" : bad + " إخفاق"); System.exit(bad);
    }
}
