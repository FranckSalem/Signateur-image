/* Calculs communs à l'aperçu et à l'export : où et comment dessiner la signature. */
const Core = {
  // ax/ay = côté d'ancrage (0, .5, 1) ; dx/dy, margin et size en fraction du petit côté de la photo.
  // Ainsi, un même habillage garde la même allure sur une photo verticale, horizontale, petite ou grande.
  layer: (img, more) => ({id: 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), img, ax: .5, ay: 1, dx: 0, dy: -.04, margin: .04, size: .3, rot: 0, opacity: 1, tint: 'orig', shadow: false, ...more}),

  /** cx, cy : centre ; w, h : élément droit ; x, y, bw, bh : cadre qui l'entoure une fois incliné. */
  box(p, W, H, aspect) {
    const m = Math.min(W, H), t = p.rot * Math.PI / 180, c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t));
    let w, h;
    if (aspect >= 1) { w = p.size * m; h = w / aspect; } else { h = p.size * m; w = h * aspect; }
    let bw = w * c + h * s, bh = w * s + h * c;
    const k = Math.min(1, W / bw, H / bh);
    w *= k; h *= k; bw *= k; bh *= k;
    const fit = (v, max) => Math.min(Math.max(0, v), Math.max(0, max));
    const x = fit(p.ax * (W - bw) + p.dx * m, W - bw), y = fit(p.ay * (H - bh) + p.dy * m, H - bh);
    return {x, y, bw, bh, w, h, cx: x + bw / 2, cy: y + bh / 2};
  },

  snap(p, ax, ay) {
    const off = a => a === 0 ? p.margin : a === 1 ? -p.margin : 0;
    Object.assign(p, {ax, ay, dx: off(ax), dy: off(ay)});
  },

  // Déplacement libre : on mémorise la distance au bord le plus proche.
  moveTo(p, W, H, aspect, cx, cy) {
    const b = Core.box(p, W, H, aspect), m = Math.min(W, H);
    const x = Math.min(Math.max(0, cx - b.bw / 2), W - b.bw), y = Math.min(Math.max(0, cy - b.bh / 2), H - b.bh);
    const near = c => c < 1 / 3 ? 0 : c > 2 / 3 ? 1 : .5;
    p.ax = near((x + b.bw / 2) / W); p.ay = near((y + b.bh / 2) / H);
    p.dx = (x - p.ax * (W - b.bw)) / m; p.dy = (y - p.ay * (H - b.bh)) / m;
  },

  luminance(ctx, b) {
    const x = Math.max(0, Math.floor(b.x)), y = Math.max(0, Math.floor(b.y));
    const w = Math.max(1, Math.min(ctx.canvas.width - x, Math.ceil(b.bw))), h = Math.max(1, Math.min(ctx.canvas.height - y, Math.ceil(b.bh)));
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

  /** Dessine un élément sur ctx, qui contient déjà la photo en taille W x H. */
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
    ctx.translate(b.cx, b.cy);
    ctx.rotate(p.rot * Math.PI / 180);
    ctx.globalAlpha = p.opacity;
    ctx.imageSmoothingQuality = 'high';
    if (p.shadow) {
      const r = Math.max(b.w, b.h) * .02;
      ctx.shadowColor = tint === 'noir' ? 'rgba(255,255,255,.65)' : 'rgba(0,0,0,.65)';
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

  /** Enlève le fond uni d'un logo. how : none | out (fond extérieur) | all (aussi à l'intérieur des lettres). */
  cutout(img, how, force) {
    const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    const W = c.width = Math.max(1, Math.round(img.width * k)), H = c.height = Math.max(1, Math.round(img.height * k));
    const g = c.getContext('2d', {willReadFrequently: true});
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, W, H);
    if (how === 'none') return c;
    const im = g.getImageData(0, 0, W, H), d = im.data, edge = [[], [], []], ring = [];
    for (let x = 0; x < W; x++) ring.push(x, (H - 1) * W + x);
    for (let y = 0; y < H; y++) ring.push(y * W, y * W + W - 1);
    for (const j of ring) if (d[j * 4 + 3] > 200) for (let n = 0; n < 3; n++) edge[n].push(d[j * 4 + n]);
    if (!edge[0].length) return c; // déjà détouré
    const bg = edge.map(a => a.sort((p, q) => p - q)[a.length >> 1]), lo = 6 + force * 110, hi = lo + 60;
    const alpha = j => {
      const i = j * 4, r = Math.max(Math.abs(d[i] - bg[0]), Math.abs(d[i + 1] - bg[1]), Math.abs(d[i + 2] - bg[2]));
      return Math.min(1, Math.max(0, (r - lo) / (hi - lo)));
    };
    const put = (j, a) => {
      const i = j * 4;
      // Retire la couleur du fond mélangée aux bords.
      if (a > 0) for (let n = 0; n < 3; n++) d[i + n] = Math.min(255, Math.max(0, (d[i + n] - bg[n] * (1 - a)) / a));
      d[i + 3] = Math.round(d[i + 3] * a);
    };
    if (how === 'all') { for (let j = 0; j < W * H; j++) { const a = alpha(j); if (a < 1) put(j, a); } }
    else {
      const seen = new Uint8Array(W * H), stack = [];
      const push = j => { if (!seen[j]) { seen[j] = 1; const a = alpha(j); if (a < 1) { put(j, a); if (a < .5) stack.push(j); } } };
      ring.forEach(push);
      while (stack.length) { const j = stack.pop(), x = j % W; if (x > 0) push(j - 1); if (x < W - 1) push(j + 1); if (j >= W) push(j - W); if (j < W * (H - 1)) push(j + W); }
    }
    g.putImageData(im, 0, 0);
    return c;
  }
};
