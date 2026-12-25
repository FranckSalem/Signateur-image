const $ = id => document.getElementById(id);
const el = (tag, cls, props) => Object.assign(document.createElement(tag), {className: cls || ''}, props);
const plural = (n, s) => `${n} ${s.replace(/\(s\)/g, n > 1 ? 's' : '')}`;
const src = (id, w) => Droid.web ? WebURLs[id] : `img/${id}?w=${w}`;

const S = {photos: [], cur: null, scope: 'all', all: Core.defaults(), sigs: [], tab: 'pos', quality: 95, maxSide: 0};
const sigImg = {}; // id -> image chargée

// ------------------------------------------------------------------ sauvegarde
try {
  const o = JSON.parse(Droid.load() || '{}');
  if (o.sigs) S.sigs = o.sigs;
  if (o.all) Object.assign(S.all, o.all);
  if (o.quality) S.quality = o.quality;
  if (o.maxSide) S.maxSide = o.maxSide;
} catch (e) { console.error(e); }
let saveT;
const saveNow = () => Droid.save(JSON.stringify({sigs: S.sigs, all: S.all, quality: S.quality, maxSide: S.maxSide}));
const save = () => { clearTimeout(saveT); saveT = setTimeout(saveNow, 400); };

const loadImg = u => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('image')); i.src = u; });
const sigReady = s => sigImg[s.id] ? Promise.resolve(sigImg[s.id]) : loadImg(s.png).then(i => sigImg[s.id] = i);

// ------------------------------------------------------------------ réglages actifs
const P = () => S.scope === 'one' && S.cur ? (S.cur.own || S.all) : S.all;
const shown = ph => ph.own || S.all;
function edit(fn) {
  if (S.scope === 'one' && S.cur) { S.cur.own = S.cur.own || {...S.all}; fn(S.cur.own); markOwn(); }
  else { fn(S.all); save(); }
  paint(); controls();
}

// ------------------------------------------------------------------ aperçu
const view = $('view'), vx = view.getContext('2d', {willReadFrequently: true});
let photoImg = null, loadN = 0, painting = false;
function layout() {
  if (!S.cur) return;
  const st = $('stage'), aw = st.clientWidth - 28, ah = st.clientHeight - 12, k = Math.min(aw / S.cur.w, ah / S.cur.h);
  const w = Math.max(1, S.cur.w * k), h = Math.max(1, S.cur.h * k), r = Math.min(3, devicePixelRatio || 1);
  view.style.width = w + 'px'; view.style.height = h + 'px';
  view.width = Math.round(w * r); view.height = Math.round(h * r);
  paint();
}
function paint() {
  if (painting) return;
  painting = true;
  requestAnimationFrame(() => {
    painting = false;
    if (!S.cur) return;
    vx.fillStyle = '#cfd6d8'; vx.fillRect(0, 0, view.width, view.height);
    if (!photoImg) return;
    vx.drawImage(photoImg, 0, 0, view.width, view.height);
    const p = shown(S.cur), im = sigImg[p.sig];
    if (im) Core.draw(vx, view.width, view.height, p, im);
  });
}
async function show(ph) {
  S.cur = ph; photoImg = null;
  if (!ph.own && S.scope === 'one' && S.photos.length < 2) S.scope = 'all';
  const n = ++loadN;
  refresh();
  if (!ph) return;
  layout();
  try {
    const im = await loadImg(src(ph.id, 1440));
    if (n === loadN) { photoImg = im; paint(); }
  } catch { if (n === loadN) App.toast(`Impossible d'afficher ${ph.name}.`); }
}
new ResizeObserver(layout).observe($('stage'));

// Un doigt déplace, deux doigts agrandissent et inclinent.
const fingers = new Map();
let grab = null;
const at = e => { const r = view.getBoundingClientRect(), k = view.width / r.width; return {x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k}; };
const pair = () => { const [a, b] = [...fingers.values()]; return {d: Math.hypot(a.x - b.x, a.y - b.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI}; };
view.addEventListener('pointerdown', e => {
  const p = shown(S.cur), im = sigImg[p.sig];
  if (!im) return;
  view.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, at(e));
  // Une photo déjà réglée à part se modifie seule.
  if (S.cur.own && S.scope === 'all') { S.scope = 'one'; refreshScope(); }
  start();
});
function start() {
  const p = shown(S.cur), im = sigImg[p.sig];
  if (!im) return;
  if (fingers.size === 1) {
    const f = [...fingers.values()][0], b = Core.box(p, view.width, view.height, im.width / im.height), pad = 30 * (devicePixelRatio || 1);
    const inside = f.x > b.x - pad && f.x < b.x + b.w + pad && f.y > b.y - pad && f.y < b.y + b.h + pad;
    grab = inside ? {mode: 'move', ox: f.x - b.x, oy: f.y - b.y} : null;
  } else if (fingers.size === 2) {
    const b = Core.box(p, view.width, view.height, im.width / im.height);
    grab = {mode: 'pinch', ...pair(), size: p.size, rot: p.rot, cx: b.x + b.w / 2, cy: b.y + b.h / 2};
  }
}
view.addEventListener('pointermove', e => {
  if (!fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId, at(e));
  const im = sigImg[shown(S.cur).sig];
  if (!grab || !im) return;
  const W = view.width, H = view.height, ar = im.width / im.height;
  if (grab.mode === 'move') { const f = fingers.get(e.pointerId); edit(p => Core.moveTo(p, W, H, ar, f.x - grab.ox, f.y - grab.oy)); }
  else if (fingers.size === 2) {
    const n = pair();
    edit(p => {
      p.size = Math.min(1, Math.max(.05, grab.size * n.d / grab.d));
      let r = grab.rot + n.a - grab.a;
      r = ((r + 180) % 360 + 360) % 360 - 180;
      p.rot = Math.abs(r) < 4 ? 0 : Math.round(Math.min(90, Math.max(-90, r)));
      const b = Core.box(p, W, H, ar);
      Core.moveTo(p, W, H, ar, grab.cx - b.w / 2, grab.cy - b.h / 2);
    });
  }
});
const lift = e => { fingers.delete(e.pointerId); grab = null; if (fingers.size) start(); };
view.addEventListener('pointerup', lift);
view.addEventListener('pointercancel', lift);

// ------------------------------------------------------------------ écran principal
function seg(id, get, set) {
  const paintSeg = () => { for (const b of $(id).children) { const on = b.dataset.v === String(get()); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } };
  $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (b) { set(b.dataset.v); paintSeg(); } });
  paintSeg();
  return paintSeg;
}
const refreshScope = seg('scope', () => S.scope, v => {
  if (v === 'all' && S.cur && S.cur.own) {
    confirmBox('Remettre cette photo avec les autres ?', 'Ses réglages particuliers seront remplacés par ceux du lot.', 'Remettre avec le lot', () => { S.cur.own = null; S.scope = 'all'; refresh(); paint(); });
    return;
  }
  S.scope = v; controls(); renderSigs();
});
const refreshTabs = seg('tabs', () => S.tab, v => { S.tab = v; for (const t of ['pos', 'size', 'color']) $('tab-' + t).hidden = t !== v; });
for (const t of ['pos', 'size', 'color']) $('tab-' + t).hidden = t !== S.tab;
const refreshTint = seg('tint', () => P().tint, v => edit(p => p.tint = v));
seg('quality', () => S.quality, v => { S.quality = +v; save(); });
seg('maxSide', () => S.maxSide, v => { S.maxSide = +v; save(); });

const names = [['en haut à gauche', 'en haut', 'en haut à droite'], ['à gauche', 'au centre', 'à droite'], ['en bas à gauche', 'en bas', 'en bas à droite']];
for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
  const b = el('button', '', {onclick: () => edit(p => Core.snap(p, i / 2, j / 2))});
  b.setAttribute('aria-label', names[j][i]);
  $('grid').append(b);
}
const slider = (id, key, k) => $(id).addEventListener('input', e => edit(p => {
  p[key] = e.target.value / k;
  if (key === 'margin') Core.snap(p, p.ax, p.ay);
}));
slider('margin', 'margin', 100); slider('size', 'size', 100); slider('rot', 'rot', 1); slider('opacity', 'opacity', 100);
$('shadow').addEventListener('change', e => edit(p => p.shadow = e.target.checked));

function controls() {
  const p = P();
  $('margin').value = p.margin * 100; $('o-margin').value = Math.round(p.margin * 1000) / 10 + ' %';
  $('size').value = p.size * 100; $('o-size').value = Math.round(p.size * 100) + ' %';
  $('rot').value = p.rot; $('o-rot').value = Math.round(p.rot) + '°';
  $('opacity').value = p.opacity * 100; $('o-opacity').value = Math.round(p.opacity * 100) + ' %';
  $('shadow').checked = p.shadow;
  [...$('grid').children].forEach((b, n) => { const on = p.ax === n % 3 / 2 && p.ay === (n / 3 | 0) / 2; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  refreshTint();
}

function renderSigs() {
  const box = $('sigs'), sel = P().sig;
  box.replaceChildren();
  for (const s of S.sigs) {
    const d = el('div', 'sg' + (s.dark ? ' dark' : '') + (s.id === sel ? ' on' : ''));
    d.tabIndex = 0; d.setAttribute('role', 'button'); d.setAttribute('aria-label', 'Signature ' + (s.id === sel ? 'choisie' : 'à choisir'));
    d.append(el('img', '', {src: s.png, alt: ''}));
    d.onclick = () => edit2(s.id);
    d.onkeydown = e => { if (e.key === 'Enter') d.click(); };
    if (s.id === sel) {
      const x = el('button', 'x', {onclick: e => { e.stopPropagation(); dropSig(s); }});
      x.setAttribute('aria-label', 'Supprimer cette signature');
      d.append(x);
    }
    box.append(d);
  }
  box.append(el('button', 'sg new' + (S.sigs.length ? '' : ' solo'), {textContent: S.sigs.length ? '+ Nouvelle' : 'Créer ma signature', onclick: openMaker}));
}
async function edit2(id) {
  const s = S.sigs.find(x => x.id === id);
  await sigReady(s);
  edit(p => { p.sig = id; p.dark = s.dark; p.tint = s.auto ? 'auto' : 'orig'; });
  renderSigs(); buttons();
}
function dropSig(s) {
  confirmBox('Supprimer cette signature ?', 'Les photos déjà enregistrées ne changent pas.', 'Supprimer', async () => {
    S.sigs = S.sigs.filter(x => x !== s);
    const next = S.sigs[0] ? S.sigs[0].id : null;
    if (next) await sigReady(S.sigs[0]);
    for (const p of [S.all, ...S.photos.map(x => x.own).filter(Boolean)]) if (p.sig === s.id) { p.sig = next; if (next) { p.dark = S.sigs[0].dark; p.tint = S.sigs[0].auto ? 'auto' : 'orig'; } }
    save(); renderSigs(); buttons(); paint();
  });
}

function markOwn() { for (const t of $('strip').children) if (t.ph) t.classList.toggle('own', !!t.ph.own); }
function renderStrip() {
  const box = $('strip'), old = new Map([...box.children].filter(t => t.ph).map(t => [t.ph, t]));
  const add = box.querySelector('.add') || el('button', 'th add', {textContent: '+', onclick: () => Droid.pickPhotos()});
  add.setAttribute('aria-label', 'Ajouter des photos');
  for (const [ph, t] of old) if (!S.photos.includes(ph)) t.remove();
  if (!add.parentNode) box.prepend(add);
  for (const ph of S.photos) {
    let t = old.get(ph);
    if (!t) {
      t = el('div', 'th'); t.ph = ph; t.tabIndex = 0; t.setAttribute('role', 'button'); t.setAttribute('aria-label', ph.name);
      t.append(el('img', '', {loading: 'lazy', src: src(ph.id, 160), alt: ''}));
      t.onclick = () => { S.scope = ph.own ? 'one' : 'all'; show(ph); };
      t.onkeydown = e => { if (e.key === 'Enter') t.click(); };
      box.append(t);
    }
    const on = ph === S.cur, x = t.querySelector('.x');
    t.classList.toggle('on', on);
    if (on && !x) {
      const b = el('button', 'x', {onclick: e => { e.stopPropagation(); removePhoto(ph); }});
      b.setAttribute('aria-label', 'Retirer du lot');
      t.append(b);
    } else if (!on && x) x.remove();
  }
  markOwn();
}
function removePhoto(ph) {
  const i = S.photos.indexOf(ph);
  S.photos.splice(i, 1);
  S.scope = 'all';
  show(S.photos[Math.min(i, S.photos.length - 1)] || null);
}
function buttons() {
  const n = S.photos.length, has = S.photos.some(ph => shown(ph).sig), any = S.sigs.length > 0;
  $('go').hidden = !n || !any;
  $('go').disabled = !has;
  $('go').textContent = n > 1 ? `Signer les ${n} photos` : 'Signer la photo';
  $('tools').hidden = !n || !any;
  $('scope').hidden = n < 2 || !any;
}
function refresh() {
  const n = S.photos.length;
  $('empty').hidden = n > 0; view.hidden = !n; $('strip').hidden = !n; $('clear').hidden = !n;
  $('count').textContent = n ? plural(n, 'photo(s)') : '';
  renderStrip(); renderSigs(); refreshScope(); controls(); buttons();
}
$('pick').onclick = () => Droid.pickPhotos();
$('pickDir').onclick = () => Droid.pickFolder();
$('clear').onclick = () => confirmBox('Retirer toutes les photos ?', 'Elles restent dans ta galerie ; seule la liste est vidée.', 'Tout retirer', () => { S.photos = []; S.scope = 'all'; show(null); });

// ------------------------------------------------------------------ création de signature
const INKS = ['#111111', '#17294d', '#1f4fbf', '#b92f26', '#c79a3b', '#ffffff'];
const FONTS = ['Great Vibes', 'Allura', 'Sacramento', 'Dancing Script', 'Caveat', 'Pacifico', 'UI', 'serif'];
const M = {mode: 'draw', ink: INKS[0], strokes: [], font: FONTS[0], img: null, cut: 'paper', keepInk: true};
const pad = $('pad'), px = pad.getContext('2d');

function openMaker() {
  Object.assign(M, {strokes: [], img: null, keepInk: true});
  $('maker').hidden = false;
  $('text').value = '';
  setMode('draw');
}
const refreshMode = seg('mode', () => M.mode, v => setMode(v));
function setMode(v) {
  M.mode = v;
  for (const m of ['draw', 'text', 'image']) $('m-' + m).hidden = m !== v;
  refreshMode(); renderInks(); redraw();
}
function renderInks() {
  const box = $('inks');
  box.replaceChildren();
  // Pour une image, on peut garder ses couleurs ou la recolorer.
  box.hidden = M.mode === 'image' && (!M.img || M.cut === 'none');
  for (const c of INKS) {
    const on = c === M.ink && !(M.mode === 'image' && M.keepInk);
    const b = el('button', on ? 'on' : '', {onclick: () => {
      if (M.mode === 'image' && on) M.keepInk = true; else { M.keepInk = false; M.ink = c; }
      M.strokes.forEach(s => s.color = M.ink);
      renderInks(); redraw();
    }});
    b.style.background = c;
    b.setAttribute('aria-label', 'Encre ' + c); b.setAttribute('aria-pressed', on);
    box.append(b);
  }
}
function fitCanvas(c) {
  const r = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
  c.width = Math.round(w * r); c.height = Math.round(h * r);
  return r;
}
function redraw() {
  if ($('maker').hidden) return;
  const white = M.ink === '#ffffff' && !(M.mode === 'image' && M.keepInk);
  for (const p of document.querySelectorAll('.paper')) p.classList.toggle('gris', white);
  if (M.mode === 'draw') {
    const r = fitCanvas(pad);
    Core.strokes(px, M.strokes, r, 0, 0);
    $('padHint').hidden = M.strokes.length > 0;
    $('undo').disabled = $('wipe').disabled = !M.strokes.length;
  } else if (M.mode === 'text') {
    renderFonts();
    contain($('textView'), makeText());
  } else {
    $('imgView').hidden = $('imgTools').hidden = !M.img; $('pickSig').hidden = !!M.img;
    if (!M.img) return;
    $('thrBox').hidden = M.cut === 'none';
    $('cutHint').textContent = {none: 'Pour un logo ou une image déjà détourée.', white: 'Enlève le blanc autour d\'un logo ou d\'un scan.', paper: 'Pour une signature au stylo, photographiée sur une feuille.'}[M.cut];
    contain($('imgView'), makeImage());
  }
}
function contain(c, im) {
  fitCanvas(c);
  if (!im) return;
  const k = Math.min(c.width * .88 / im.width, c.height * .8 / im.height), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(im, (c.width - im.width * k) / 2, (c.height - im.height * k) / 2, im.width * k, im.height * k);
}

let stroke = null;
pad.addEventListener('pointerdown', e => {
  if (stroke) return;
  pad.setPointerCapture(e.pointerId);
  const t = +$('thick').value;
  stroke = {id: e.pointerId, color: M.ink, thick: t, pts: [{x: e.offsetX, y: e.offsetY, t: e.timeStamp, w: t}]};
  M.strokes.push(stroke);
  redraw();
});
pad.addEventListener('pointermove', e => {
  if (!stroke || stroke.id !== e.pointerId) return;
  const many = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  for (const q of many.length ? many : [e]) {
    const r = pad.getBoundingClientRect(), a = stroke.pts[stroke.pts.length - 1], x = q.clientX - r.left, y = q.clientY - r.top, d = Math.hypot(x - a.x, y - a.y);
    if (d < 1.5) continue;
    const v = d / Math.max(1, q.timeStamp - a.t), goal = stroke.thick * Math.max(.35, 1.25 - v * .45);
    stroke.pts.push({x, y, t: q.timeStamp, w: a.w * .7 + goal * .3});
  }
  redraw();
});
const endStroke = e => { if (stroke && stroke.id === e.pointerId) stroke = null; };
pad.addEventListener('pointerup', endStroke);
pad.addEventListener('pointercancel', endStroke);
$('undo').onclick = () => { M.strokes.pop(); redraw(); };
$('wipe').onclick = () => { M.strokes = []; redraw(); };
$('thick').oninput = e => { const t = +e.target.value; for (const s of M.strokes) { const k = t / s.thick; s.thick = t; s.pts.forEach(p => p.w *= k); } redraw(); };

function makeDrawing() {
  if (!M.strokes.length) return null;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, t = 0;
  for (const s of M.strokes) { t = Math.max(t, s.thick); for (const p of s.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); } }
  x0 -= t; y0 -= t; x1 += t; y1 += t;
  const k = 1600 / Math.max(x1 - x0, y1 - y0, 60), c = el('canvas');
  c.width = Math.ceil((x1 - x0) * k); c.height = Math.ceil((y1 - y0) * k);
  Core.strokes(c.getContext('2d'), M.strokes, k, x0, y0);
  return Core.trim(c);
}
const fontCss = (f, n) => `${n}px ${f === 'serif' ? 'serif' : `"${f}"`}`;
function makeText() {
  const lines = $('text').value.replace(/\s+$/, '').split('\n');
  if (!lines.join('').trim()) return null;
  const c = el('canvas'), g = c.getContext('2d'), n = 200;
  g.font = fontCss(M.font, n);
  const w = Math.max(...lines.map(l => g.measureText(l).width)), k = Math.min(1, 3000 / (w + n * 2));
  c.width = Math.ceil((w + n * 2) * k); c.height = Math.ceil((lines.length * n * 1.25 + n * 1.5) * k);
  g.scale(k, k);
  g.font = fontCss(M.font, n); g.fillStyle = M.ink; g.textAlign = 'center';
  lines.forEach((l, i) => g.fillText(l, w / 2 + n, n * 1.5 + i * n * 1.25));
  return Core.trim(c);
}
const makeImage = () => M.img ? Core.trim(Core.cutout(M.img, M.cut, $('thr').value / 100, M.cut === 'none' || M.keepInk ? null : M.ink)) : null;

function renderFonts() {
  const box = $('fonts'), word = $('text').value.split('\n')[0].trim().slice(0, 16) || 'Signature';
  if (!box.children.length) for (const f of FONTS) {
    const b = el('button', '', {onclick: () => { M.font = f; redraw(); }});
    b.style.fontFamily = f === 'serif' ? 'serif' : `"${f}"`;
    if (f === 'UI' || f === 'serif') b.style.fontSize = '17px';
    box.append(b);
  }
  [...box.children].forEach((b, i) => { b.textContent = word; b.classList.toggle('on', FONTS[i] === M.font); b.setAttribute('aria-pressed', FONTS[i] === M.font); });
}
$('text').oninput = redraw;
const insert = t => { const a = $('text'); a.focus(); a.setRangeText(t, a.selectionStart, a.selectionEnd, 'end'); redraw(); };
$('addC').onclick = () => insert('© ');
$('addY').onclick = () => insert(String(new Date().getFullYear()));
$('pickSig').onclick = $('pickSig2').onclick = () => Droid.pickSignature();
const refreshCut = seg('cut', () => M.cut, v => { M.cut = v; renderInks(); redraw(); });
let thrT;
$('thr').oninput = () => { cancelAnimationFrame(thrT); thrT = requestAnimationFrame(redraw); };

$('keep').onclick = async () => {
  const c = {draw: makeDrawing, text: makeText, image: makeImage}[M.mode]();
  if (!c) { App.toast({draw: 'Dessine d\'abord ta signature.', text: 'Écris d\'abord ton texte.', image: M.img ? 'Il ne reste rien : baisse la force du détourage.' : 'Choisis d\'abord une image.'}[M.mode]); return; }
  // Signature sombre ou claire ? Sert au fond de sa vignette.
  const t = el('canvas'); t.width = t.height = 24;
  const g = t.getContext('2d'); g.drawImage(c, 0, 0, 24, 24);
  const d = g.getImageData(0, 0, 24, 24).data;
  let l = 0, a = 0;
  for (let i = 0; i < d.length; i += 4) { l += (.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]) * d[i + 3]; a += d[i + 3]; }
  const s = {id: 'g' + Date.now().toString(36), png: c.toDataURL('image/png'), dark: l / (a || 1) < 170,
    // Noir ou blanc : la couleur s'adapte d'office à chaque photo. Encre de couleur ou logo : on n'y touche pas.
    auto: M.mode !== 'image' && (M.ink === INKS[0] || M.ink === '#ffffff')};
  await sigReady(s);
  S.sigs.unshift(s);
  $('maker').hidden = true;
  const use = p => { p.sig = s.id; p.dark = s.dark; p.tint = s.auto ? 'auto' : 'orig'; };
  edit(use);
  if (!S.all.sig) use(S.all);
  clearTimeout(saveT);
  if (!saveNow()) App.toast('La signature marche, mais n\'a pas pu être gardée pour la prochaine fois.');
  renderSigs(); buttons(); paint();
};

// ------------------------------------------------------------------ enregistrement
let running = false;
const step = n => { for (const k of ['opts', 'run', 'end']) $('s-' + k).hidden = k !== n; };
$('go').onclick = () => {
  const n = S.photos.filter(ph => shown(ph).sig).length;
  $('s-title').textContent = n > 1 ? `Signer ${n} photos` : 'Signer 1 photo';
  $('s-where').textContent = Droid.web ? 'Les copies signées seront téléchargées sur ton ordinateur.' : 'Les copies signées vont dans ta galerie, album « Signateur Image ».';
  $('run').textContent = n > 1 ? 'Lancer la signature' : 'Signer maintenant';
  step('opts');
  $('saveSheet').hidden = false;
};
$('run').onclick = async () => {
  if (running) return;
  running = true;
  const items = [], signatures = {};
  for (const ph of S.photos) {
    const p = shown(ph), s = S.sigs.find(x => x.id === p.sig);
    if (!s) continue;
    const im = await sigReady(s), b = Core.box(p, ph.w, ph.h, im.width / im.height);
    signatures[s.id] = s.png.slice(s.png.indexOf(',') + 1);
    items.push({id: ph.id, name: ph.name, sig: s.id, x: b.x / ph.w, y: b.y / ph.h, w: b.w / ph.w, h: b.h / ph.h, rot: p.rot, opacity: p.opacity, tint: p.tint, shadow: p.shadow, dark: !!p.dark, ...(Droid.web && {p})});
  }
  $('s-bar').max = items.length;
  App.onProgress(0);
  step('run');
  Droid.sign(JSON.stringify({quality: S.quality, maxSide: S.maxSide, signatures, items}));
};
$('stop').onclick = () => { Droid.cancel(); $('s-num').textContent = 'Arrêt après la photo en cours…'; };
$('share').onclick = () => Droid.share();
$('see').onclick = () => Droid.view();
$('again').onclick = () => { $('saveSheet').hidden = true; S.photos = []; S.scope = 'all'; show(null); };

// ------------------------------------------------------------------ boîtes et messages
let yes = null;
function confirmBox(t, p, y, fn) { $('ask-t').textContent = t; $('ask-p').textContent = p; $('ask-y').textContent = y; yes = fn; $('ask').hidden = false; }
$('ask-y').onclick = () => { $('ask').hidden = true; yes && yes(); };
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => App.back();
let toastT;

/** Fonctions appelées par Android. */
const App = window.App = {
  onPhotos(list) {
    const first = !S.photos.length;
    S.photos.push(...list.map(p => ({...p, own: null})));
    if (first) show(S.photos[0]); else refresh();
  },
  onImported(bad) { if (bad) App.toast(bad > 1 ? `${bad} fichiers illisibles ont été ignorés.` : '1 fichier illisible a été ignoré.'); },
  onEmptyFolder() { App.toast('Aucune photo dans ce dossier.'); },
  async onSignatureImage(u) {
    try { M.img = await loadImg(u); renderInks(); redraw(); } catch { App.toast('Cette image est illisible.'); }
  },
  onProgress(i) { $('s-bar').value = i; $('s-num').textContent = `${i} sur ${$('s-bar').max}`; },
  onDone(r) {
    running = false;
    $('e-title').textContent = r.cancelled ? `Arrêté : ${plural(r.done, 'photo(s) signée(s)')}` : r.done ? plural(r.done, 'photo(s) signée(s)') : 'Aucune photo signée';
    $('e-text').textContent = (r.done ? `${r.done > 1 ? 'Enregistrées' : 'Enregistrée'} dans ${r.folder}.` : '') + (r.reduced ? ` ${plural(r.reduced, 'photo(s) trop grande(s)')} pour la mémoire du téléphone : dimensions réduites.` : '');
    $('e-errors').textContent = r.errors.length ? `Échec : ${r.errors.join(', ')}` : '';
    $('share').hidden = !r.canShare; $('see').hidden = !r.done;
    if (Droid.web) $('see').textContent = 'Télécharger à nouveau';
    step('end');
  },
  onRefused() { running = false; step('opts'); App.toast('Autorise l\'accès au stockage pour enregistrer les photos.'); },
  toast(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, 3500); },
  /** Bouton Retour : true si quelque chose a été fermé. */
  back() {
    if (!$('ask').hidden) { $('ask').hidden = true; refreshScope(); return true; }
    if (!$('saveSheet').hidden) { if (!running) $('saveSheet').hidden = true; return true; }
    if (!$('maker').hidden) { $('maker').hidden = true; return true; }
    return false;
  }
};

addEventListener('resize', () => { if (!stroke) redraw(); });
addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(saveT); saveNow(); } });
(async () => {
  await Promise.all(FONTS.slice(0, 7).map(f => document.fonts.load(fontCss(f, 40)).catch(() => 0)));
  await Promise.all(S.sigs.map(s => sigReady(s).catch(() => 0)));
  if (S.all.sig && !sigImg[S.all.sig]) S.all.sig = S.sigs[0] ? S.sigs[0].id : null;
  refresh();
  Droid.ready();
})();
