/* Fabrique l'image de chaque élément (logo, bandeau, texte, code QR, trait) à partir de sa description. */
qrcode.stringToBytes = s => [...new TextEncoder().encode(s)];
const Make = {
  FONTS: ['Poppins', 'Bebas Neue', 'Anton', 'UI', 'Pacifico', 'Dancing Script', 'Great Vibes', 'serif'],
  INKS: ['#ffffff', '#111111', '#17294d', '#1f5fd0', '#c4261d', '#f0a11f', '#e9d9a6', '#1f7a4d'],
  css: (f, n) => `${n}px ${f === 'serif' ? 'serif' : `"${f}"`}`,
  canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; },
  lines: t => t.replace(/\s+$/, '').split('\n'),

  text(s) {
    const L = Make.lines(s.text), n = 180, f = Make.css(s.font, n), m = Make.canvas(1, 1).getContext('2d');
    if (!L.join('').trim()) return null;
    m.font = f;
    const w = Math.max(...L.map(l => m.measureText(l).width)), k = Math.min(1, 2400 / (w + n * 2)), lh = n * 1.15;
    const c = Make.canvas((w + n * 2) * k, (L.length * lh + n * 1.4) * k), g = c.getContext('2d');
    g.scale(k, k); g.font = f; g.textAlign = 'center';
    g.fillStyle = s.fill ? Make.over(s.ink) : s.ink;
    L.forEach((l, i) => g.fillText(l, w / 2 + n, n * 1.4 + i * lh));
    const t = Core.trim(c);
    if (!s.fill || !t) return t;
    const q = n * k * .3, o = Make.canvas(t.width + q * 2.6, t.height + q * 2), h = o.getContext('2d');
    h.fillStyle = s.ink; h.beginPath(); h.roundRect(0, 0, o.width, o.height, q * .5); h.fill();
    h.drawImage(t, (o.width - t.width) / 2, q);
    return o;
  },
  // Couleur lisible par-dessus une étiquette pleine.
  over(ink) { const v = parseInt(ink.slice(1), 16); return .2126 * (v >> 16) + .7152 * (v >> 8 & 255) + .0722 * (v & 255) > 150 ? '#111111' : '#ffffff'; },

  band(s, logo) {
    const t = Make.text({...s, fill: false});
    if (!t && !logo) return null;
    const H = 260, n = Make.lines(s.text).length, th = t ? H * (n > 1 ? .92 : .5) : 0, tw = t ? t.width * th / t.height : 0;
    let L = logo;
    if (logo && s.sameInk) {
      L = Make.canvas(logo.width, logo.height);
      const g = L.getContext('2d');
      g.drawImage(logo, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = s.ink; g.fillRect(0, 0, L.width, L.height);
    }
    const lw = L ? Math.min(H * 5, L.width * H / L.height) : 0, lh = L ? L.height * lw / L.width : 0;
    const bar = s.len * H, gap = H * .13, both = lw && tw;
    const W = lw + tw + (bar ? bar + (lw ? gap : 0) + (tw ? gap : 0) : both ? gap * 2 : 0), k = Math.min(1, 2400 / W);
    const c = Make.canvas(W * k, H * k), g = c.getContext('2d');
    g.scale(k, k); g.imageSmoothingQuality = 'high';
    let x = 0;
    if (L) { const z = Core.shrink(L, lw * k); g.drawImage(z, 0, (H - lh) / 2, lw, lh); x = lw + (bar ? gap : gap * 2); }
    if (bar) { g.fillStyle = s.ink; g.fillRect(x, H / 2 - 3, bar, 6); x += bar + gap; }
    if (t) g.drawImage(t, x, (H - th) / 2, tw, th);
    return Core.trim(c, 2400);
  },

  qr(s) {
    if (!s.text.trim()) return null;
    const q = qrcode(0, 'M');
    q.addData(s.text.trim()); q.make();
    const n = q.getModuleCount(), u = Math.max(8, Math.floor(900 / (n + 8))), S = (n + 8) * u;
    const label = s.label.trim() ? Make.text({text: s.label.trim(), font: 'Poppins', ink: '#111111'}) : null;
    const lw = label ? Math.min(S * .84, label.width * S * .09 / label.height) : 0, lh = label ? label.height * lw / label.width : 0;
    const c = Make.canvas(S, S + (label ? lh + u * 2.5 : 0)), g = c.getContext('2d');
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect(0, 0, c.width, c.height, u * 1.5); g.fill();
    g.fillStyle = '#111';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * u, (y + 4) * u, u, u);
    if (label) g.drawImage(label, (S - lw) / 2, S - u, lw, lh);
    return c;
  },

  line(s) { const c = Make.canvas(1600, Math.max(3, s.thick * 4)), g = c.getContext('2d'); g.fillStyle = s.ink; g.fillRect(0, 0, c.width, c.height); return c; },

  image: (s, src) => src ? Core.trim(Core.cutout(src, s.cut, s.force)) : null
};
