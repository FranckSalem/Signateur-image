package cd.salem.signateur;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;
import java.util.concurrent.atomic.AtomicInteger;

public class MainActivity extends Activity {
    private static final String HOST = "signateur.app", ORIGIN = "https://" + HOST + "/";
    private static final int PHOTOS = 1, FOLDER = 2, LOGOS = 3, WRITE = 4;

    private WebView web;
    private Engine engine;
    private final Map<String, Uri> uris = new ConcurrentHashMap<String, Uri>();
    private final AtomicInteger ids = new AtomicInteger();
    private final ExecutorService importer = Executors.newSingleThreadExecutor();
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Semaphore decoding = new Semaphore(2);
    private final List<String> waiting = new ArrayList<String>();
    private final ArrayList<Uri> results = new ArrayList<Uri>();
    private volatile boolean cancelled;
    private boolean ready;
    private String pendingJob;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        engine = new Engine(this);
        web = new WebView(this);
        web.setBackgroundColor(0xFFE6E9E8);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.setWebViewClient(new Client());
        web.addJavascriptInterface(new Bridge(), "Droid");
        setContentView(web);
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | 0x10 /* barre de navigation claire */);
        web.loadUrl(ORIGIN + "index.html");
        if (state == null) shared(getIntent());
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); shared(i); }

    @Override protected void onDestroy() {
        cancelled = true;
        importer.shutdownNow();
        worker.shutdown();
        web.destroy();
        super.onDestroy();
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.App?App.back():false", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) { if (!"true".equals(v)) moveTaskToBack(true); }
        });
    }

    /** Appelle App.fn(argument JSON) dans l'interface, ou attend qu'elle soit prête. */
    private void call(String fn, Object json) {
        final String js = "App." + fn + "(" + (json == null ? "" : json.toString().replace("\u2028", " ").replace("\u2029", " ")) + ")";
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (isDestroyed()) return;
                if (ready) web.evaluateJavascript(js, null); else waiting.add(js);
            }
        });
    }

    // ---------------------------------------------------------------- choix des photos

    private void shared(Intent i) {
        if (i == null || i.getAction() == null) return;
        List<Uri> l = new ArrayList<Uri>();
        if (Intent.ACTION_SEND.equals(i.getAction())) {
            Uri u = i.getParcelableExtra(Intent.EXTRA_STREAM);
            if (u != null) l.add(u);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) {
            ArrayList<Uri> m = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (m != null) l.addAll(m);
        }
        if (!l.isEmpty()) addPhotos(l);
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (result != RESULT_OK || data == null) return;
        if (code == FOLDER) { if (data.getData() != null) addFolder(data.getData()); return; }
        List<Uri> l = new ArrayList<Uri>();
        ClipData c = data.getClipData();
        if (c != null) for (int i = 0; i < c.getItemCount(); i++) { if (c.getItemAt(i).getUri() != null) l.add(c.getItemAt(i).getUri()); }
        else if (data.getData() != null) l.add(data.getData());
        if (l.isEmpty()) return;
        if (code == LOGOS) {
            JSONArray a = new JSONArray();
            for (Uri u : l) {
                if (!"content".equals(u.getScheme())) continue;
                String id = "s" + ids.incrementAndGet();
                uris.put(id, u);
                a.put("img/" + id + "?w=1600&a=1");
            }
            call("onLogos", a);
        } else if (code == PHOTOS) addPhotos(l);
    }

    private void addPhotos(final List<Uri> list) {
        importer.execute(new Runnable() {
            @Override public void run() {
                JSONArray batch = new JSONArray();
                int bad = 0;
                for (int i = 0; i < list.size(); i++) {
                    if (Thread.interrupted()) return;
                    try {
                        // Seules les adresses « content: » (galerie, fichiers) sont acceptées.
                        Uri u = list.get(i);
                        int[] wh = "content".equals(u.getScheme()) ? engine.size(u) : null;
                        if (wh == null) { bad++; }
                        else {
                            String id = "p" + ids.incrementAndGet();
                            uris.put(id, u);
                            batch.put(new JSONObject().put("id", id).put("name", name(u)).put("w", wh[0]).put("h", wh[1]));
                        }
                        if (batch.length() == 12) { call("onPhotos", batch); batch = new JSONArray(); }
                    } catch (Throwable t) { bad++; }
                }
                if (batch.length() > 0) call("onPhotos", batch);
                call("onImported", bad);
            }
        });
    }

    private void addFolder(final Uri tree) {
        importer.execute(new Runnable() {
            @Override public void run() {
                final List<String[]> found = new ArrayList<String[]>();
                Cursor c = null;
                try {
                    Uri kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
                    c = getContentResolver().query(kids, new String[]{"document_id", "mime_type", "_display_name"}, null, null, null);
                    while (c != null && c.moveToNext())
                        if (c.getString(1) != null && c.getString(1).startsWith("image/")) found.add(new String[]{c.getString(0), String.valueOf(c.getString(2))});
                } catch (Throwable ignored) {
                } finally { if (c != null) c.close(); }
                Collections.sort(found, new java.util.Comparator<String[]>() {
                    @Override public int compare(String[] a, String[] b) { return a[1].compareToIgnoreCase(b[1]); }
                });
                List<Uri> l = new ArrayList<Uri>();
                for (String[] f : found) l.add(DocumentsContract.buildDocumentUriUsingTree(tree, f[0]));
                if (l.isEmpty()) call("onEmptyFolder", null); else addPhotos(l);
            }
        });
    }

    private String name(Uri u) {
        Cursor c = null;
        try {
            c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null);
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (Throwable ignored) {
        } finally { if (c != null) c.close(); }
        return "photo.jpg";
    }

    // ---------------------------------------------------------------- travail par lot

    private void start(final String job) {
        cancelled = false;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        worker.execute(new Runnable() { @Override public void run() { runJob(job); } });
    }

    private void runJob(String text) {
        JSONArray errors = new JSONArray();
        final ArrayList<Uri> ok = new ArrayList<Uri>();
        int done = 0, reduced = 0, total = 0;
        try {
            JSONObject job = new JSONObject(text), art = job.getJSONObject("art");
            JSONArray items = job.getJSONArray("items");
            total = items.length();
            Map<String, Bitmap> cache = new HashMap<String, Bitmap>();
            for (java.util.Iterator<String> k = art.keys(); k.hasNext(); ) {
                String id = k.next();
                byte[] raw = Base64.decode(art.getString(id), Base64.DEFAULT);
                cache.put(id, BitmapFactory.decodeByteArray(raw, 0, raw.length));
            }
            for (int i = 0; i < total && !cancelled; i++) {
                JSONObject it = items.getJSONObject(i);
                String name = it.optString("name");
                try {
                    Engine.Result r = engine.sign(uris.get(it.getString("id")), name, cache, it.getJSONArray("layers"),
                            job.optInt("quality", 95), job.optInt("maxSide", 0));
                    if (r.uri != null) ok.add(r.uri);
                    if (r.reduced) reduced++;
                    done++;
                } catch (Throwable t) {
                    android.util.Log.e("Signateur", name, t);
                    errors.put(name);
                }
                call("onProgress", i + 1);
            }
        } catch (Throwable t) {
            android.util.Log.e("Signateur", "lot", t);
        }
        final int d = done, red = reduced;
        final JSONArray err = errors;
        final boolean stopped = cancelled;
        runOnUiThread(new Runnable() {
            @Override public void run() {
                results.clear();
                results.addAll(ok);
                getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                try {
                    call("onDone", new JSONObject().put("done", d).put("errors", err).put("reduced", red).put("cancelled", stopped)
                            .put("folder", "Images › Signateur Image").put("canShare", !ok.isEmpty() && ok.size() <= 100));
                } catch (org.json.JSONException ignored) { }
            }
        });
    }

    @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) {
        if (code != WRITE || pendingJob == null) return;
        String job = pendingJob;
        pendingJob = null;
        if (r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED) start(job); else call("onRefused", null);
    }

    private void open(Intent i, int code) {
        try {
            if (code > 0) startActivityForResult(i, code); else startActivity(i);
        } catch (Exception e) { call("toast", JSONObject.quote("Aucune application ne peut ouvrir ceci.")); }
    }

    /** Fonctions appelées par l'interface (index.html). */
    private final class Bridge {
        @JavascriptInterface public void ready() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    ready = true;
                    for (String js : waiting) web.evaluateJavascript(js, null);
                    waiting.clear();
                }
            });
        }

        private void pick(final int code, final boolean many) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    Intent i = new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
                    i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many);
                    open(i, code);
                }
            });
        }

        @JavascriptInterface public void pickPhotos() { pick(PHOTOS, true); }
        @JavascriptInterface public void pickLogos(boolean many) { pick(LOGOS, many); }

        @JavascriptInterface public void pickFolder() {
            runOnUiThread(new Runnable() {
                @Override public void run() { open(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), FOLDER); }
            });
        }

        @JavascriptInterface public void sign(final String job) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    if (Build.VERSION.SDK_INT < 29 && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                        pendingJob = job;
                        requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, WRITE);
                    } else start(job);
                }
            });
        }

        @JavascriptInterface public void cancel() { cancelled = true; }

        @JavascriptInterface public void view() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    if (!results.isEmpty()) open(new Intent(Intent.ACTION_VIEW).setDataAndType(results.get(0), "image/*")
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), 0);
                }
            });
        }

        @JavascriptInterface public void share() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    if (results.isEmpty()) return;
                    Intent i = new Intent(Intent.ACTION_SEND_MULTIPLE).setType("image/*")
                            .putParcelableArrayListExtra(Intent.EXTRA_STREAM, new ArrayList<Uri>(results))
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    open(Intent.createChooser(i, "Partager les photos"), 0);
                }
            });
        }

        private String file(String key) { return key.replaceAll("[^a-z]", "") + ".json"; }

        @JavascriptInterface public String load(String key) {
            try {
                File f = new File(getFilesDir(), file(key));
                if (!f.exists()) return "";
                ByteArrayOutputStream b = new ByteArrayOutputStream();
                Engine.copy(new FileInputStream(f), b);
                return b.toString("UTF-8");
            } catch (Exception e) { return ""; }
        }

        @JavascriptInterface public boolean save(String key, String text) {
            try {
                File tmp = new File(getFilesDir(), file(key) + ".tmp");
                FileOutputStream o = new FileOutputStream(tmp);
                try { o.write(text.getBytes("UTF-8")); } finally { o.close(); }
                return tmp.renameTo(new File(getFilesDir(), file(key)));
            } catch (Exception e) { return false; }
        }
    }

    /** Sert l'interface depuis l'APK et les aperçus des photos ; tout autre accès est bloqué (l'application n'a pas Internet). */
    private final class Client extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return !url.startsWith(ORIGIN); }

        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if ("data".equals(u.getScheme()) || "blob".equals(u.getScheme())) return null;
            String path = u.getPath() == null ? "" : u.getPath().substring(Math.min(1, u.getPath().length()));
            try {
                if (!HOST.equals(u.getHost())) return missing();
                if (path.startsWith("img/")) return image(uris.get(path.substring(4)), Integer.parseInt(u.getQueryParameter("w")), u.getQueryParameter("a") != null);
                String mime = path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript"
                        : path.endsWith(".css") ? "text/css" : path.endsWith(".woff2") ? "font/woff2" : "application/octet-stream";
                return new WebResourceResponse(mime, mime.startsWith("text/") ? "UTF-8" : null, getAssets().open(path));
            } catch (Throwable t) { return missing(); }
        }

        private WebResourceResponse missing() {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Introuvable",
                    Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
        }

        private WebResourceResponse image(Uri uri, int max, boolean alpha) throws Exception {
            if (uri == null) return missing();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            boolean png;
            decoding.acquire();
            try {
                Bitmap b = engine.preview(uri, max);
                png = alpha && b.hasAlpha();
                if (!png && b.hasAlpha()) {
                    Bitmap flat = Bitmap.createBitmap(b.getWidth(), b.getHeight(), Bitmap.Config.ARGB_8888);
                    android.graphics.Canvas c = new android.graphics.Canvas(flat);
                    c.drawColor(0xFFFFFFFF);
                    c.drawBitmap(b, 0, 0, null);
                    b.recycle();
                    b = flat;
                }
                b.compress(png ? Bitmap.CompressFormat.PNG : Bitmap.CompressFormat.JPEG, 88, out);
                b.recycle();
            } finally { decoding.release(); }
            InputStream in = new ByteArrayInputStream(out.toByteArray());
            return new WebResourceResponse(png ? "image/png" : "image/jpeg", null, 200, "OK",
                    Collections.singletonMap("Cache-Control", "max-age=3600"), in);
        }
    }
}
