/* Calculs communs à l'aperçu et à l'export : où et comment dessiner la signature. */
const Core = {
  // Réglages : ax/ay = côté d'ancrage (0, .5, 1) ; dx/dy et size en fraction du petit côté de la photo.
  // Ainsi, une même signature garde la même allure sur une photo verticale, horizontale, petite ou grande.
  defaults: () => ({sig: null, ax: 1, ay: 1, dx: -0.04, dy: -0.04, margin: 0.04, size: 0.35, rot: 0, opacity: 1, tint: 'orig', shadow: false}),

  box(p, W, H, aspect) {
    const m = Math.min(W, H);
    let w, h;
    if (aspect >= 1) { w = p.size * m; h = w / aspect; } else { h = p.size * m; w = h * aspect; }
    const fit = (v, max) => Math.min(Math.max(0, v), Math.max(0, max));
    return {x: fit(p.ax * (W - w) + p.dx * m, W - w), y: fit(p.ay * (H - h) + p.dy * m, H - h), w, h};
  },

  snap(p, ax, ay) {
    const off = a => a === 0 ? p.margin : a === 1 ? -p.margin : 0;
    Object.assign(p, {ax, ay, dx: off(ax), dy: off(ay)});
  },

  // Déplacement libre : on mémorise la distance au bord le plus proche.
  moveTo(p, W, H, aspect, x, y) {
    const b = Core.box(p, W, H, aspect), m = Math.min(W, H);
    x = Math.min(Math.max(0, x), W - b.w); y = Math.min(Math.max(0, y), H - b.h);
    const near = c => c < 1 / 3 ? 0 : c > 2 / 3 ? 1 : .5;
    p.ax = near((x + b.w / 2) / W); p.ay = near((y + b.h / 2) / H);
    p.dx = (x - p.ax * (W - b.w)) / m; p.dy = (y - p.ay * (H - b.h)) / m;
  },

  luminance(ctx, b) {
    const x = Math.max(0, Math.floor(b.x)), y = Math.max(0, Math.floor(b.y));
    const w = Math.max(1, Math.min(ctx.canvas.width - x, Math.ceil(b.w))), h = Math.max(1, Math.min(ctx.canvas.height - y, Math.ceil(b.h)));
    const d = ctx.getImageData(x, y, w, h).data, step = Math.max(1, Math.floor(w * h / 900)) * 4;
    let s = 0, n = 0;
    for (let i = 0; i < d.length; i += step, n++) s += .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2];
    return s / n;
  },

  // Réduit par moitiés successives : les traits fins restent nets.
  shrink(img, w) {
    let c = img;
    while (c.width >= 2 * w && c.width > 16) {
      const n = document.createElement('canvas');
      n.width = c.width >> 1; n.height = Math.max(1, c.height >> 1);
      n.getContext('2d').drawImage(c, 0, 0, n.width, n.height);
      c = n;
    }
    return c;
  },

  /** Dessine la signature sur ctx, qui contient déjà la photo en taille W x H. */
  draw(ctx, W, H, p, img) {
    const b = Core.box(p, W, H, img.width / img.height);
    let tint = p.tint;
    if (tint === 'auto') tint = Core.luminance(ctx, b) > 140 ? 'noir' : 'blanc';
    let s = Core.shrink(img, b.w);
    if (tint !== 'orig') {
      const c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = s.width; c.height = s.height;
      g.drawImage(s, 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = tint === 'noir' ? '#111' : '#fff';
      g.fillRect(0, 0, c.width, c.height);
      s = c;
    }
    ctx.save();
    ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
    ctx.rotate(p.rot * Math.PI / 180);
    ctx.globalAlpha = p.opacity;
    ctx.imageSmoothingQuality = 'high';
    if (p.shadow) {
      const r = Math.max(b.w, b.h) * .02;
      ctx.shadowColor = tint === 'noir' || (tint === 'orig' && p.dark) ? 'rgba(255,255,255,.65)' : 'rgba(0,0,0,.65)';
      ctx.shadowBlur = r * 1.2; ctx.shadowOffsetY = r * .3;
    }
    ctx.drawImage(s, -b.w / 2, -b.h / 2, b.w, b.h);
    ctx.restore();
    return b;
  },

  /** Rogne les bords transparents ; null si l'image est vide. */
  trim(c, max = 1600) {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (let y = 0, i = 3; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) if (d[i] > 10) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 < 0) return null;
    const w = x1 - x0 + 1, h = y1 - y0 + 1, k = Math.min(1, max / Math.max(w, h)), o = document.createElement('canvas');
    o.width = Math.max(1, Math.round(w * k)); o.height = Math.max(1, Math.round(h * k));
    const g = o.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(c, x0, y0, w, h, 0, 0, o.width, o.height);
    return o;
  },

  /** Trait de stylo : plus on va vite, plus il s'affine. */
  strokes(ctx, list, k, ox, oy) {
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const s of list) {
      ctx.strokeStyle = ctx.fillStyle = s.color;
      const p = s.pts, X = q => (q.x - ox) * k, Y = q => (q.y - oy) * k;
      if (p.length < 3) {
        ctx.beginPath(); ctx.arc(X(p[0]), Y(p[0]), s.thick * k * .6, 0, 7); ctx.fill();
        continue;
      }
      for (let i = 1; i < p.length - 1; i++) {
        const a = p[i - 1], b = p[i], c = p[i + 1];
        ctx.beginPath();
        ctx.moveTo((X(a) + X(b)) / 2, (Y(a) + Y(b)) / 2);
        ctx.quadraticCurveTo(X(b), Y(b), (X(b) + X(c)) / 2, (Y(b) + Y(c)) / 2);
        ctx.lineWidth = b.w * k;
        ctx.stroke();
      }
    }
  },

  /** Enlève le fond d'une image de signature. how : none | white | paper ; force : 0-1 ; ink : couleur ou null. */
  cutout(img, how, force, ink) {
    const c = document.createElement('canvas'), k = Math.min(1, 1600 / Math.max(img.width, img.height));
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    const g = c.getContext('2d', {willReadFrequently: true}), W = c.width, H = c.height;
    g.drawImage(img, 0, 0, W, H);
    if (how !== 'none') {
      const im = g.getImageData(0, 0, W, H), d = im.data, L = new Float32Array(W * H);
      for (let i = 0, j = 0; j < L.length; i += 4, j++) {
        const a = d[i + 3] / 255;
        L[j] = (.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]) * a + 255 * (1 - a);
      }
      // Papier photographié : la lumière varie, on estime donc le blanc du papier zone par zone.
      let bg = () => 255;
      if (how === 'paper') {
        const N = 10, M = Math.max(3, Math.round(N * H / W)), t = new Float32Array(N * M);
        for (let q = 0; q < M; q++) for (let r = 0; r < N; r++) {
          const v = [];
          for (let y = Math.floor(q * H / M); y < (q + 1) * H / M; y += 3) for (let x = Math.floor(r * W / N); x < (r + 1) * W / N; x += 3) if (y < H && x < W) v.push(L[y * W + x]);
          v.sort((a, b) => a - b);
          t[q * N + r] = v[Math.floor(v.length * .8)] || 255;
        }
        bg = (x, y) => {
          const fx = Math.min(Math.max(x / W * N - .5, 0), N - 1.001), fy = Math.min(Math.max(y / H * M - .5, 0), M - 1.001);
          const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j;
          return (t[j * N + i] * (1 - u) + t[j * N + i + 1] * u) * (1 - v) + (t[(j + 1) * N + i] * (1 - u) + t[(j + 1) * N + i + 1] * u) * v;
        };
      }
      const hi = 1 - force * (how === 'paper' ? .4 : .3), lo = hi - .3;
      for (let y = 0, j = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, j++, i += 4) {
        const r = L[j] / Math.max(1, bg(x, y)), a = Math.min(1, Math.max(0, (hi - r) / (hi - lo)));
        // Retire le blanc du papier mélangé aux bords du trait.
        if (a > 0 && a < 1) for (let n = 0; n < 3; n++) d[i + n] = Math.max(0, (d[i + n] - 255 * (1 - a)) / a);
        d[i + 3] = Math.round(d[i + 3] * a);
      }
      g.putImageData(im, 0, 0);
    }
    if (ink) { g.globalCompositeOperation = 'source-in'; g.fillStyle = ink; g.fillRect(0, 0, W, H); }
    return c;
  }
};
