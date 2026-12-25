package cd.salem.signateur;

/** Géométrie de l'orientation EXIF. Matrices affines {a,b,c,d,e,f} : X = a*x + b*y + c ; Y = d*x + e*y + f. */
final class Orient {
    private Orient() {}

    static boolean swaps(int o) { return o >= 5 && o <= 8; }

    /** Photo « droite » (telle qu'on la voit) -> pixels bruts du fichier, w et h étant les dimensions brutes. */
    static float[] uprightToRaw(int o, float w, float h) {
        switch (o) {
            case 2: return new float[]{-1, 0, w, 0, 1, 0};
            case 3: return new float[]{-1, 0, w, 0, -1, h};
            case 4: return new float[]{1, 0, 0, 0, -1, h};
            case 5: return new float[]{0, 1, 0, 1, 0, 0};
            case 6: return new float[]{0, 1, 0, -1, 0, h};
            case 7: return new float[]{0, -1, w, -1, 0, h};
            case 8: return new float[]{0, -1, w, 1, 0, 0};
            default: return new float[]{1, 0, 0, 0, 1, 0};
        }
    }

    /** Pixels bruts -> photo droite (inverse exact de la précédente). */
    static float[] rawToUpright(int o, float w, float h) {
        float[] m = uprightToRaw(o, w, h);
        float det = m[0] * m[4] - m[1] * m[3];
        float a = m[4] / det, b = -m[1] / det, d = -m[3] / det, e = m[0] / det;
        return new float[]{a, b, -(a * m[2] + b * m[5]), d, e, -(d * m[2] + e * m[5])};
    }
}
