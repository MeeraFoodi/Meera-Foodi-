package xyz.meerafoodi.merchant;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.List;

/**
 * Minimal file provider for the in-app updater (no AndroidX dependency).
 * Serves only APK files saved under cacheDir/updates/ so Android's package
 * installer can read them through a content:// URI with a temporary grant.
 */
public class ApkProvider extends ContentProvider {
    public static final String AUTHORITY = "xyz.meerafoodi.merchant.files";

    public static Uri uriFor(File file) {
        return Uri.parse("content://" + AUTHORITY + "/apk/" + Uri.encode(file.getName()));
    }

    private static File updatesDir(Context ctx) {
        return new File(ctx.getCacheDir(), "updates");
    }

    private File resolve(Uri uri) {
        if (uri == null) return null;
        List<String> seg = uri.getPathSegments();
        if (seg == null || seg.size() != 2 || !"apk".equals(seg.get(0))) return null;
        String name = seg.get(1);
        if (name == null || name.isEmpty() || name.contains("/") || name.contains("\\") || name.contains("..")) {
            return null;
        }
        Context ctx = getContext();
        if (ctx == null) return null;
        File dir = updatesDir(ctx);
        File f = new File(dir, name);
        if (!f.isFile()) return null;
        try {
            String base = dir.getCanonicalPath() + File.separator;
            if (!f.getCanonicalPath().startsWith(base)) return null;
        } catch (IOException e) {
            return null;
        }
        return f;
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        File f = resolve(uri);
        if (f == null) return null;
        if (projection == null) {
            projection = new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
        }
        String[] cols = new String[projection.length];
        Object[] vals = new Object[projection.length];
        for (int i = 0; i < projection.length; i++) {
            String col = projection[i];
            cols[i] = col;
            if (OpenableColumns.DISPLAY_NAME.equals(col)) {
                vals[i] = f.getName();
            } else if (OpenableColumns.SIZE.equals(col)) {
                vals[i] = f.length();
            }
        }
        MatrixCursor c = new MatrixCursor(cols, 1);
        c.addRow(vals);
        return c;
    }

    @Override
    public String getType(Uri uri) {
        return "application/vnd.android.package-archive";
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        File f = resolve(uri);
        if (f == null) throw new FileNotFoundException("APK not found");
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        throw new UnsupportedOperationException("read only");
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        return 0;
    }
}
