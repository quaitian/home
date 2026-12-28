package io.github.quaitian.mada;

import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.ImageDecoder;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.provider.OpenableColumns;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import org.json.JSONObject;

/** الصور والفيديو كما هي في معرض الهاتف: تُقرأ من مكانها ولا تُنسخ. */
final class Media {
    private Media() { }

    static JSONObject describe(Context c, Uri uri) {
        String mime = c.getContentResolver().getType(uri), name = "ملف";
        long size = -1;
        try (Cursor q = c.getContentResolver().query(uri, null, null, null, null)) {
            if (q != null && q.moveToFirst()) {
                int n = q.getColumnIndex(OpenableColumns.DISPLAY_NAME), s = q.getColumnIndex(OpenableColumns.SIZE);
                if (n >= 0 && !q.isNull(n)) name = q.getString(n);
                if (s >= 0 && !q.isNull(s)) size = q.getLong(s);
            }
        } catch (RuntimeException ignored) { /* الاسم والحجم تحسين لا شرط */ }
        if (mime == null) mime = "image/jpeg";
        return Drive.json("k", mime.startsWith("video") ? "clip" : "img", "uri", uri.toString(), "name", name, "mime", mime, "size", size);
    }

    /** صورة مصغّرة، أو لقطة من الفيديو. تعيد null إن لم يفهم الهاتف الصيغة. */
    static byte[] thumb(Context c, Uri uri, boolean video, int side) {
        try {
            Bitmap b;
            if (video) {
                MediaMetadataRetriever r = new MediaMetadataRetriever();
                try { r.setDataSource(c, uri); b = r.getScaledFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, side, side); } finally { r.release(); }
            } else b = decode(c, uri, side);
            return b == null ? null : jpeg(b, 82);
        } catch (IOException | RuntimeException | OutOfMemoryError e) { return null; }
    }

    private static Bitmap decode(Context c, Uri uri, int side) throws IOException {
        return ImageDecoder.decodeBitmap(ImageDecoder.createSource(c.getContentResolver(), uri), (d, info, src) -> {
            d.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            int w = info.getSize().getWidth(), h = info.getSize().getHeight(), big = Math.max(w, h);
            if (big > side) d.setTargetSize(Math.max(1, w * side / big), Math.max(1, h * side / big));
        });
    }

    private static byte[] jpeg(Bitmap b, int quality) { ByteArrayOutputStream out = new ByteArrayOutputStream(); b.compress(Bitmap.CompressFormat.JPEG, quality, out); return out.toByteArray(); }

    /** صيغة HEIC لا تُعرض داخل WebView، فتُرفع JPEG. */
    static byte[] converted(Context c, Uri uri, String mime) throws IOException {
        if (!mime.equals("image/heic") && !mime.equals("image/heif")) return null;
        return jpeg(decode(c, uri, 4096), 92);
    }

    static InputStream open(Context c, Uri uri) throws IOException {
        try { InputStream in = c.getContentResolver().openInputStream(uri); if (in != null) return in; } catch (SecurityException | IOException ignored) { }
        throw new Drive.Trouble("other", "لم يعد الملف موجوداً على الهاتف. احذفه من المسودة وأعد إضافته.");
    }

    /**
     * ملف من Drive بحجم معلوم. WebView يطلب مقاطع الفيديو بأن يقرأ available() ثم يتخطى بـ skip()،
     * لذلك لا نفتح الاتصال إلا عند أول قراءة ومن الموضع المطلوب.
     */
    static final class Remote extends InputStream {
        interface Source { InputStream from(long at) throws IOException; }
        private final Source source;
        private final long size;
        private long at;
        private InputStream in;
        Remote(Source source, long size) { this.source = source; this.size = size; }
        @Override public int available() { return (int) Math.min(Integer.MAX_VALUE, size - at); }
        @Override public long skip(long n) throws IOException { long k = Math.max(0, Math.min(n, size - at)); if (in != null) { in.close(); in = null; } at += k; return k; }
        @Override public int read() throws IOException { byte[] b = new byte[1]; return read(b, 0, 1) < 0 ? -1 : b[0] & 255; }
        @Override public int read(byte[] b, int off, int len) throws IOException {
            if (len == 0) return 0;
            if (at >= size) return -1;
            if (in == null) in = source.from(at);
            int n = in.read(b, off, len);
            if (n > 0) at += n;
            return n;
        }
        @Override public void close() throws IOException { if (in != null) in.close(); }
    }
}
