package app.napkincraft.mobile;

import android.content.*;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;
import java.util.UUID;

// A temporary, single-file URI grant. No access to projects or other cache files.
public final class MediaFiles extends ContentProvider {
    private static final String ROOT = "content://app.napkincraft.mobile.media/";
    static Uri create(Context context, boolean camera) throws IOException {
        File dir = new File(context.getCacheDir(), "pictures");
        if (!dir.isDirectory() && !dir.mkdir()) throw new IOException();
        File[] old = dir.listFiles();
        if (old != null) for (File f : old)
            if (f.lastModified() < System.currentTimeMillis()-86400000L) f.delete();
        String name = (camera ? "camera-" : "markup-") + UUID.randomUUID() + ".jpg";
        if (!new File(dir, name).createNewFile()) throw new IOException();
        return Uri.parse(ROOT + name);
    }
    static File file(Context context, Uri uri) throws FileNotFoundException {
        String name = uri.getLastPathSegment();
        if (name == null || !name.matches("(camera|markup)-[0-9a-f-]{36}\\.jpg") ||
            !uri.toString().equals(ROOT + name)) throw new FileNotFoundException();
        return new File(new File(context.getCacheDir(), "pictures"), name);
    }
    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { return "image/jpeg"; }
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        File f = file(getContext(), uri);
        if (!f.isFile() || (!mode.equals("r") && !f.getName().startsWith("camera-")))
            throw new FileNotFoundException();
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.parseMode(mode));
    }
    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sort) {
        try {
            File f = file(getContext(), uri);
            if (projection == null) projection = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
            MatrixCursor data = new MatrixCursor(projection);
            MatrixCursor.RowBuilder row = data.newRow();
            for (String column : projection)
                row.add(OpenableColumns.DISPLAY_NAME.equals(column) ? f.getName() :
                    OpenableColumns.SIZE.equals(column) ? (Object) f.length() : null);
            return data;
        } catch (IOException e) { return null; }
    }
    @Override public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri u, String s, String[] a) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { throw new UnsupportedOperationException(); }
}
