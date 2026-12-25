package cd.salem.signateur;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BlurMaskFilter;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffColorFilter;
import android.media.ExifInterface;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Map;

/** Lecture, habillage et enregistrement des photos en pleine résolution. L'original n'est jamais modifié. */
final class Engine {
    static final String FOLDER = "Pictures/Signateur Image";

    /** Informations de prise de vue recopiées sur la copie (la position GPS ne l'est volontairement pas). */
    private static final String[] TAGS = {
        "DateTime", "DateTimeOriginal", "DateTimeDigitized", "OffsetTime", "OffsetTimeOriginal", "Make", "Model",
        "ExposureTime", "FNumber", "ISOSpeedRatings", "PhotographicSensitivity", "FocalLength",
        "FocalLengthIn35mmFilm", "Flash", "WhiteBalance", "ExposureBiasValue", "MeteringMode",
        "ExposureProgram", "LensModel", "Artist", "Copyright", "ImageDescription"
    };

    private final Context ctx;
    private final ContentResolver cr;

    Engine(Context c) { ctx = c; cr = c.getContentResolver(); }

    static final class Result { Uri uri; boolean reduced; }

    // ---------------------------------------------------------------- lecture

    /** ExifInterface(InputStream) existe depuis Android 7 ; appelé ainsi car on compile avec l'API 23. */
    private static ExifInterface exif(InputStream in) throws Exception {
        return ExifInterface.class.getConstructor(InputStream.class).newInstance(in);
    }

    int orientation(Uri u) {
        InputStream in = null;
        try {
            in = cr.openInputStream(u);
            int o = exif(in).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1);
            return o < 1 || o > 8 ? 1 : o;
        } catch (Throwable t) {
            return 1;
        } finally { close(in); }
    }

    /** {largeur, hauteur} telles qu'on voit la photo, ou null si le fichier est illisible. */
    int[] size(Uri u) {
        BitmapFactory.Options b = bounds(u);
        if (b == null || b.outWidth <= 0) return null;
        return Orient.swaps(orientation(u)) ? new int[]{b.outHeight, b.outWidth} : new int[]{b.outWidth, b.outHeight};
    }

    private BitmapFactory.Options bounds(Uri u) {
        InputStream in = null;
        try {
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inJustDecodeBounds = true;
            in = cr.openInputStream(u);
            BitmapFactory.decodeStream(in, null, o);
            return o;
        } catch (Throwable t) {
            return null;
        } finally { close(in); }
    }

    /** Aperçu redressé dont le plus grand côté ne dépasse pas max. */
    Bitmap preview(Uri u, int max) throws IOException {
        BitmapFactory.Options b = bounds(u);
        if (b == null || b.outWidth <= 0) throw new IOException("Image illisible");
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inSampleSize = 1;
        while (Math.max(b.outWidth, b.outHeight) / (o.inSampleSize * 2) >= max) o.inSampleSize *= 2;
        InputStream in = cr.openInputStream(u);
        Bitmap bm;
        try { bm = BitmapFactory.decodeStream(in, null, o); } finally { close(in); }
        if (bm == null) throw new IOException("Image illisible");
        float s = Math.min(1f, max / (float) Math.max(bm.getWidth(), bm.getHeight()));
        return upright(bm, orientation(u), s);
    }

    private static Bitmap upright(Bitmap bm, int o, float scale) {
        if (o == 1 && scale == 1f) return bm;
        Matrix m = matrix(Orient.rawToUpright(o, bm.getWidth(), bm.getHeight()));
        m.postScale(scale, scale);
        Bitmap r = Bitmap.createBitmap(bm, 0, 0, bm.getWidth(), bm.getHeight(), m, true);
        if (r != bm) bm.recycle();
        return r;
    }

    private static Matrix matrix(float[] a) {
        Matrix m = new Matrix();
        m.setValues(new float[]{a[0], a[1], a[2], a[3], a[4], a[5], 0, 0, 1});
        return m;
    }

    // ---------------------------------------------------------------- habillage

    /**
     * layers : éléments à dessiner dans l'ordre. Chacun : img ; cx, cy, w, h (centre et taille, en fractions de la photo
     * vue droite) ; rot (degrés) ; opacity (0-1) ; tint ("orig" | "blanc" | "noir" | "auto") ; shadow.
     */
    Result sign(Uri src, String name, Map<String, Bitmap> art, JSONArray layers, int quality, int maxSide) throws Exception {
        File in = File.createTempFile("src", null, ctx.getCacheDir());
        File out = File.createTempFile("out", null, ctx.getCacheDir());
        try {
            copy(cr.openInputStream(src), new FileOutputStream(in));

            BitmapFactory.Options b = new BitmapFactory.Options();
            b.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(in.getPath(), b);
            if (b.outWidth <= 0) throw new IOException("Image illisible");
            boolean png = "image/png".equals(b.outMimeType);

            ExifInterface ex = null;
            int o = 1;
            try {
                ex = new ExifInterface(in.getPath());
                o = ex.getAttributeInt(ExifInterface.TAG_ORIENTATION, 1);
                if (o < 1 || o > 8) o = 1;
            } catch (Throwable ignored) { }

            Result res = new Result();
            Bitmap bm = decode(in, b, maxSide, res);
            // Un PNG ne garde pas l'orientation EXIF partout : on redresse alors les pixels.
            if (png && o != 1) { bm = mutable(upright(bm, o, 1f)); o = 1; }

            for (int i = 0; i < layers.length(); i++) {
                JSONObject p = layers.getJSONObject(i);
                Bitmap img = art.get(p.getString("img"));
                if (img == null) throw new IOException("Élément introuvable");
                draw(bm, o, img, p);
            }
            write(bm, out, png, quality);

            if (!png && !writeExif(ex, out, o) && o != 1) {
                bm = upright(bm, o, 1f);
                write(bm, out, false, quality);
            }
            bm.recycle();
            res.uri = publish(out, outName(name, png), png ? "image/png" : "image/jpeg");
            return res;
        } finally {
            in.delete();
            out.delete();
        }
    }

    private static Bitmap decode(File f, BitmapFactory.Options b, int maxSide, Result res) throws IOException {
        int longest = Math.max(b.outWidth, b.outHeight);
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inMutable = true;
        o.inPreferredConfig = Bitmap.Config.ARGB_8888;
        o.inSampleSize = 1;
        if (maxSide > 0) while (longest / (o.inSampleSize * 2) >= maxSide) o.inSampleSize *= 2;
        Bitmap bm = null;
        for (int essai = 0; essai < 3; essai++) {
            try {
                bm = BitmapFactory.decodeFile(f.getPath(), o);
                break;
            } catch (OutOfMemoryError e) {
                System.gc();
                o.inSampleSize *= 2;
                res.reduced = true;
            }
        }
        if (bm == null) throw new IOException("Image illisible ou trop grande");
        int side = Math.max(bm.getWidth(), bm.getHeight());
        if (maxSide > 0 && side > maxSide) {
            float s = maxSide / (float) side;
            Bitmap r = Bitmap.createScaledBitmap(bm, Math.max(1, Math.round(bm.getWidth() * s)),
                    Math.max(1, Math.round(bm.getHeight() * s)), true);
            if (r != bm) bm.recycle();
            bm = r;
        }
        return mutable(bm);
    }

    private static Bitmap mutable(Bitmap bm) {
        if (bm.isMutable()) return bm;
        Bitmap c = bm.copy(Bitmap.Config.ARGB_8888, true);
        bm.recycle();
        return c;
    }

    private static void draw(Bitmap bm, int o, Bitmap sig, JSONObject p) {
        int rw = bm.getWidth(), rh = bm.getHeight();
        float uw = Orient.swaps(o) ? rh : rw, uh = Orient.swaps(o) ? rw : rh;
        float w = (float) p.optDouble("w") * uw, h = (float) p.optDouble("h") * uh;
        float x = (float) p.optDouble("cx") * uw - w / 2, y = (float) p.optDouble("cy") * uh - h / 2;
        float rot = (float) p.optDouble("rot", 0);
        float[] toRaw = Orient.uprightToRaw(o, rw, rh);

        String tint = p.optString("tint", "orig");
        if ("auto".equals(tint)) tint = luminance(bm, toRaw, x, y, w, h, rot) > 140 ? "noir" : "blanc";

        Bitmap s = shrink(sig, Math.round(w), Math.round(h));
        Canvas c = new Canvas(bm);
        c.concat(matrix(toRaw));
        c.rotate(rot, x + w / 2, y + h / 2);
        c.translate(x, y);
        c.scale(w / s.getWidth(), h / s.getHeight());

        int alpha = Math.round(255 * (float) p.optDouble("opacity", 1));
        Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG | Paint.ANTI_ALIAS_FLAG | Paint.DITHER_FLAG);

        if (p.optBoolean("shadow")) {
            float r = Math.max(1f, Math.max(s.getWidth(), s.getHeight()) * 0.02f);
            Paint blur = new Paint();
            blur.setMaskFilter(new BlurMaskFilter(r, BlurMaskFilter.Blur.NORMAL));
            int[] off = new int[2];
            Bitmap mask = s.extractAlpha(blur, off);
            Paint sp = new Paint(paint);
            sp.setColor("noir".equals(tint) ? Color.WHITE : Color.BLACK);
            sp.setAlpha(Math.round(alpha * 0.65f));
            c.drawBitmap(mask, off[0], off[1] + r * 0.3f, sp);
            mask.recycle();
        }
        if (!"orig".equals(tint)) {
            paint.setColorFilter(new PorterDuffColorFilter(
                    "noir".equals(tint) ? 0xFF111111 : 0xFFFFFFFF, PorterDuff.Mode.SRC_IN));
        }
        paint.setAlpha(alpha);
        c.drawBitmap(s, 0, 0, paint);
        if (s != sig) s.recycle();
    }

    /** Réduit par moitiés successives pour garder des traits nets. */
    private static Bitmap shrink(Bitmap sig, int w, int h) {
        Bitmap s = sig;
        while (s.getWidth() >= 2 * Math.max(1, w) && s.getHeight() >= 2 * Math.max(1, h)
                && s.getWidth() > 8 && s.getHeight() > 8) {
            Bitmap n = Bitmap.createScaledBitmap(s, s.getWidth() / 2, s.getHeight() / 2, true);
            if (s != sig) s.recycle();
            s = n;
        }
        return s;
    }

    private static float luminance(Bitmap bm, float[] m, float x, float y, float w, float h, float rot) {
        double t = Math.toRadians(rot), co = Math.cos(t), si = Math.sin(t);
        double sum = 0;
        int n = 0;
        for (int j = 0; j < 24; j++) for (int i = 0; i < 24; i++) {
            double a = w * ((i + .5) / 24 - .5), b = h * ((j + .5) / 24 - .5);
            float ux = (float) (x + w / 2 + a * co - b * si), uy = (float) (y + h / 2 + a * si + b * co);
            int px = (int) (m[0] * ux + m[1] * uy + m[2]), py = (int) (m[3] * ux + m[4] * uy + m[5]);
            if (px < 0 || py < 0 || px >= bm.getWidth() || py >= bm.getHeight()) continue;
            int c = bm.getPixel(px, py);
            sum += .2126 * Color.red(c) + .7152 * Color.green(c) + .0722 * Color.blue(c);
            n++;
        }
        return n == 0 ? 128 : (float) (sum / n);
    }

    // ---------------------------------------------------------------- enregistrement

    private static void write(Bitmap bm, File out, boolean png, int quality) throws IOException {
        FileOutputStream os = new FileOutputStream(out);
        try {
            if (!bm.compress(png ? Bitmap.CompressFormat.PNG : Bitmap.CompressFormat.JPEG, quality, os))
                throw new IOException("Enregistrement impossible");
        } finally { os.close(); }
    }

    private static boolean writeExif(ExifInterface from, File out, int o) {
        try {
            ExifInterface e = new ExifInterface(out.getPath());
            if (from != null) for (String t : TAGS) {
                String v = from.getAttribute(t);
                if (v != null) e.setAttribute(t, v);
            }
            e.setAttribute(ExifInterface.TAG_ORIENTATION, String.valueOf(o));
            e.saveAttributes();
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    static String outName(String name, boolean png) {
        String n = name == null || name.trim().isEmpty() ? "photo" : name.trim();
        int dot = n.lastIndexOf('.');
        if (dot > 0) n = n.substring(0, dot);
        return n.replaceAll("[\\\\/:*?\"<>|]", "_") + "_habille" + (png ? ".png" : ".jpg");
    }

    private Uri publish(File f, String name, String mime) throws IOException {
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put("_display_name", name);
            v.put("mime_type", mime);
            v.put("relative_path", FOLDER);
            v.put("is_pending", 1);
            Uri u = cr.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
            if (u == null) throw new IOException("Galerie inaccessible");
            try {
                copy(new FileInputStream(f), cr.openOutputStream(u));
                ContentValues done = new ContentValues();
                done.put("is_pending", 0);
                cr.update(u, done, null, null);
                return u;
            } catch (IOException e) {
                cr.delete(u, null, null);
                throw e;
            }
        }
        File dir = new File(Environment.getExternalStorageDirectory(), FOLDER);
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Dossier inaccessible");
        int dot = name.lastIndexOf('.');
        File dst = new File(dir, name);
        for (int i = 1; dst.exists(); i++) dst = new File(dir, name.substring(0, dot) + " (" + i + ")" + name.substring(dot));
        copy(new FileInputStream(f), new FileOutputStream(dst));
        final Uri[] got = new Uri[1];
        final java.util.concurrent.CountDownLatch l = new java.util.concurrent.CountDownLatch(1);
        MediaScannerConnection.scanFile(ctx, new String[]{dst.getPath()}, new String[]{mime},
            new MediaScannerConnection.OnScanCompletedListener() {
                @Override public void onScanCompleted(String path, Uri uri) { got[0] = uri; l.countDown(); }
            });
        try { l.await(5, java.util.concurrent.TimeUnit.SECONDS); } catch (InterruptedException ignored) { }
        return got[0];
    }

    static void copy(InputStream in, OutputStream out) throws IOException {
        if (in == null || out == null) { close(in); close(out); throw new IOException("Fichier inaccessible"); }
        try {
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            out.flush();
        } finally { close(in); out.close(); }
    }

    static void close(java.io.Closeable c) { if (c != null) try { c.close(); } catch (IOException ignored) { } }
}
