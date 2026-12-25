package cd.salem.signateur;
/** Affiche, pour chaque orientation EXIF, où tombe chaque pixel brut dans la photo redressée (comparé à Pillow par orient.py). */
public class OrientTest {
    public static void main(String[] a) {
        int w = 5, h = 3;
        for (int o = 1; o <= 8; o++) for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
            float[] m = Orient.rawToUpright(o, w, h), n = Orient.uprightToRaw(o, w, h);
            float X = m[0] * (x + .5f) + m[1] * (y + .5f) + m[2], Y = m[3] * (x + .5f) + m[4] * (y + .5f) + m[5];
            if (Math.abs(n[0] * X + n[1] * Y + n[2] - x - .5f) > .01 || Math.abs(n[3] * X + n[4] * Y + n[5] - y - .5f) > .01) throw new Error("inverse " + o);
            System.out.println(o + " " + x + " " + y + " " + (int) X + " " + (int) Y);
        }
    }
}
