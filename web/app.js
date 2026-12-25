const $ = id => document.getElementById(id);
const el = (tag, cls, props) => Object.assign(document.createElement(tag), {className: cls || ''}, props);
const plural = (n, s) => `${n} ${s.replace(/\(s\)/g, n > 1 ? 's' : '')}`;
const src = (id, w) => Droid.web ? WebURLs[id] : `img/${id}?w=${w}`;
const uid = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const clone = o => JSON.parse(JSON.stringify(o));

/* all : éléments posés sur tout le lot. photo.own : éléments d'une photo réglée à part.
   art : images des éléments {png, spec} ; spec permet de rouvrir l'élément pour le modifier. */
const S = {photos: [], cur: null, scope: 'all', all: [], sel: null, art: {}, models: [], tab: 'pos', quality: 95, maxSide: 0};
const pics = {};

// ------------------------------------------------------------------ sauvegarde
try {
  const o = JSON.parse(Droid.load('habillage') || '{}'), a = JSON.parse(Droid.load('images') || '{}');
  S.art = a;
  S.all = (o.all || []).filter(l => a[l.img]);
  S.models = (o.models || []).filter(m => m.layers.every(l => a[l.img]));
  S.quality = o.quality || 95; S.maxSide = o.maxSide || 0;
} catch (e) { console.error(e); }
let saveT;
const saveNow = () => { clearTimeout(saveT); return Droid.save('habillage', JSON.stringify({all: S.all, models: S.models, quality: S.quality, maxSide: S.maxSide})); };
const save = () => { clearTimeout(saveT); saveT = setTimeout(saveNow, 400); };
function saveArt() {
  const used = new Set([S.all, ...S.models.map(m => m.layers), ...S.photos.map(p => p.own || [])].flat().map(l => l.img));
  for (const k in S.art) if (!used.has(k)) { delete S.art[k]; delete pics[k]; }
  const ok = Droid.save('images', JSON.stringify(S.art));
  if (!(saveNow() && ok)) App.toast('Mémoire pleine : cet habillage ne sera pas gardé pour la prochaine fois.');
}
const loadImg = u => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('image')); i.src = u; });
const ready = id => pics[id] ? Promise.resolve(pics[id]) : loadImg(S.art[id].png).then(i => pics[id] = i);

// ------------------------------------------------------------------ éléments actifs
const layersOf = ph => ph.own || S.all;
const live = () => S.scope === 'one' && S.cur ? layersOf(S.cur) : S.all;
const sel = () => live().find(l => l.id === S.sel);
const ratio = l => pics[l.img].width / pics[l.img].height;
/** Prépare la modification : une photo réglée à part reçoit sa propre copie. */
function own() { if (S.scope === 'one' && S.cur && !S.cur.own) { S.cur.own = clone(S.all); markOwn(); } return live(); }
function edit(fn) { own(); const l = sel(); if (!l) return; fn(l); save(); paint(); controls(); }

// ------------------------------------------------------------------ aperçu
const view = $('view'), vx = view.getContext('2d', {willReadFrequently: true});
let photoImg = null, loadN = 0, painting = false, guides = [];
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
    const W = view.width, H = view.height, r = devicePixelRatio || 1;
    vx.fillStyle = '#cfd6d8'; vx.fillRect(0, 0, W, H);
    if (!photoImg) return;
    vx.drawImage(photoImg, 0, 0, W, H);
    for (const l of layersOf(S.cur)) if (pics[l.img]) Core.draw(vx, W, H, l, pics[l.img]);
    const l = layersOf(S.cur).find(x => x.id === S.sel);
    if (l && pics[l.img]) {
      const b = Core.box(l, W, H, ratio(l)), q = 4 * r;
      for (const [c, d] of [['#fff', 0], ['#17294d', 5 * r]]) {
        vx.save(); vx.translate(b.cx, b.cy); vx.rotate(l.rot * Math.PI / 180);
        vx.strokeStyle = c; vx.lineWidth = 1.5 * r; vx.setLineDash([5 * r, 5 * r]); vx.lineDashOffset = d;
        vx.strokeRect(-b.w / 2 - q, -b.h / 2 - q, b.w + 2 * q, b.h + 2 * q); vx.restore();
      }
    }
    vx.fillStyle = '#ff4fa0';
    for (const [axis, v] of guides) axis === 'x' ? vx.fillRect(v - r / 2, 0, r, H) : vx.fillRect(0, v - r / 2, W, r);
  });
}
async function show(ph) {
  S.cur = ph; photoImg = null;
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

// Un doigt choisit et déplace un élément ; deux doigts l'agrandissent et l'inclinent.
const fingers = new Map();
let grab = null;
const at = e => { const r = view.getBoundingClientRect(), k = view.width / r.width; return {x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k}; };
const pair = () => { const [a, b] = [...fingers.values()]; return {d: Math.hypot(a.x - b.x, a.y - b.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI}; };
const boxOf = l => Core.box(l, view.width, view.height, ratio(l));
function hit(f) {
  const r = devicePixelRatio || 1;
  // Au plus près d'abord ; les petits éléments ont une zone de toucher élargie.
  for (const pad of [2, 18]) for (const l of [...layersOf(S.cur)].reverse()) {
    const b = boxOf(l), t = -l.rot * Math.PI / 180, dx = f.x - b.cx, dy = f.y - b.cy;
    if (Math.abs(dx * Math.cos(t) - dy * Math.sin(t)) < b.w / 2 + pad * r && Math.abs(dx * Math.sin(t) + dy * Math.cos(t)) < b.h / 2 + pad * r) return l;
  }
  return null;
}
view.addEventListener('pointerdown', e => {
  view.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, at(e));
  if (S.cur.own && S.scope === 'all') { S.scope = 'one'; refreshScope(); }
  if (fingers.size === 1) {
    const l = hit([...fingers.values()][0]);
    if (l) { S.sel = l.id; renderLayers(); controls(); buttons(); paint(); }
    grab = null;
    if (!l) return;
  }
  start();
});
function start() {
  const l = sel();
  if (!l) return;
  const b = boxOf(l), f = [...fingers.values()][0];
  if (fingers.size === 1) grab = {mode: 'move', x: f.x, y: f.y, ox: f.x - b.cx, oy: f.y - b.cy};
  else if (fingers.size === 2) grab = {mode: 'pinch', ...pair(), size: l.size, rot: l.rot, cx: b.cx, cy: b.cy};
}
/** Aimante au centre de la photo et à l'alignement des autres éléments. */
function magnet(l, cx, cy) {
  const W = view.width, H = view.height, near = 6 * (devicePixelRatio || 1), xs = [W / 2], ys = [H / 2];
  for (const o of live()) if (o.id !== l.id) { const b = boxOf(o); xs.push(b.cx); ys.push(b.cy); }
  const pick = (v, list) => { const c = list.reduce((m, x) => Math.abs(x - v) < Math.abs(m - v) ? x : m); return Math.abs(c - v) < near ? c : null; };
  const x = pick(cx, xs), y = pick(cy, ys);
  guides = [...(x === null ? [] : [['x', x]]), ...(y === null ? [] : [['y', y]])];
  return [x === null ? cx : x, y === null ? cy : y];
}
view.addEventListener('pointermove', e => {
  if (!fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId, at(e));
  if (!grab || !sel()) return;
  const W = view.width, H = view.height;
  if (grab.mode === 'move') {
    const f = fingers.get(e.pointerId);
    // Un simple toucher ne déplace rien.
    if (!grab.on && Math.hypot(f.x - grab.x, f.y - grab.y) < 5 * (devicePixelRatio || 1)) return;
    grab.on = true;
    edit(l => Core.moveTo(l, W, H, ratio(l), ...magnet(l, f.x - grab.ox, f.y - grab.oy)));
  } else if (fingers.size === 2) {
    const n = pair();
    edit(l => {
      l.size = Math.min(1.5, Math.max(.03, grab.size * n.d / grab.d));
      const r = ((grab.rot + n.a - grab.a + 180) % 360 + 360) % 360 - 180;
      l.rot = Math.abs(r) < 5 ? 0 : Math.round(Math.min(90, Math.max(-90, r)));
      Core.moveTo(l, W, H, ratio(l), grab.cx, grab.cy);
    });
  }
});
const lift = e => { fingers.delete(e.pointerId); grab = null; guides = []; if (fingers.size) start(); paint(); };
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
  S.scope = v; refresh();
});
const TABS = ['pos', 'size', 'color', 'more'], showTab = () => TABS.forEach(t => $('tab-' + t).hidden = t !== S.tab);
seg('tabs', () => S.tab, v => { S.tab = v; showTab(); });
showTab();
const refreshTint = seg('tint', () => (sel() || {}).tint, v => edit(l => l.tint = v));
seg('quality', () => S.quality, v => { S.quality = +v; save(); });
seg('maxSide', () => S.maxSide, v => { S.maxSide = +v; save(); });

const names = [['en haut à gauche', 'en haut', 'en haut à droite'], ['à gauche', 'au centre', 'à droite'], ['en bas à gauche', 'en bas', 'en bas à droite']];
for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
  const b = el('button', '', {onclick: () => edit(l => Core.snap(l, i / 2, j / 2))});
  b.setAttribute('aria-label', names[j][i]);
  $('grid').append(b);
}
const slider = (id, k, fn) => $(id).addEventListener('input', e => edit(l => { l[id] = e.target.value / k; fn && fn(l); }));
slider('margin', 100, l => Core.snap(l, l.ax, l.ay)); slider('size', 100); slider('rot', 1); slider('opacity', 100);
$('shadow').addEventListener('change', e => edit(l => l.shadow = e.target.checked));

function controls() {
  const l = sel();
  if (!l) return;
  $('margin').value = l.margin * 100; $('o-margin').value = Math.round(l.margin * 1000) / 10 + ' %';
  $('size').value = l.size * 100; $('o-size').value = Math.round(l.size * 100) + ' %';
  $('rot').value = l.rot; $('o-rot').value = Math.round(l.rot) + '°';
  $('opacity').value = l.opacity * 100; $('o-opacity').value = Math.round(l.opacity * 100) + ' %';
  $('shadow').checked = l.shadow;
  [...$('grid').children].forEach((b, n) => { const on = l.ax === n % 3 / 2 && l.ay === (n / 3 | 0) / 2; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  refreshTint();
}

function renderLayers() {
  const box = $('layers'), list = live(), at = box.scrollLeft;
  box.replaceChildren();
  if (S.models.length || list.length) box.append(el('button', 'sg model', {textContent: 'Modèles', onclick: openModels}));
  box.append(el('button', 'sg new' + (list.length ? '' : ' solo'), {textContent: list.length ? '+ Ajouter' : 'Ajouter un logo, un texte…', onclick: () => $('addSheet').hidden = false}));
  for (const l of [...list].reverse()) {
    const on = l.id === S.sel, d = el('div', 'sg' + (on ? ' on' : ''));
    d.tabIndex = 0; d.setAttribute('role', 'button'); d.setAttribute('aria-pressed', on); d.setAttribute('aria-label', KINDS[S.art[l.img].spec.kind]);
    d.append(el('img', '', {src: S.art[l.img].png, alt: ''}));
    d.onclick = () => { S.sel = on ? null : l.id; renderLayers(); controls(); buttons(); paint(); };
    d.onkeydown = e => { if (e.key === 'Enter') d.click(); };
    box.append(d);
  }
  box.scrollLeft = at;
}
$('a-edit').onclick = () => { const l = sel(); if (l) openMaker(S.art[l.img].spec.kind, l); };
$('a-copy').onclick = () => {
  const l = sel();
  if (!l) return;
  const c = Core.layer(l.img, {...clone(l), id: uid()});
  c.dy += c.ay === 1 ? -.08 : .08;
  own().push(c); S.sel = c.id; changed();
};
$('a-front').onclick = () => { own(); const a = live(), i = a.findIndex(l => l.id === S.sel); if (i >= 0) { a.push(...a.splice(i, 1)); changed(); } };
$('a-del').onclick = () => { own(); const a = live(), i = a.findIndex(l => l.id === S.sel); if (i >= 0) { a.splice(i, 1); S.sel = null; changed(); } };
function changed() { save(); renderLayers(); controls(); buttons(); markOwn(); paint(); }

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
  const next = S.photos[Math.min(i, S.photos.length - 1)] || null;
  S.scope = next && next.own ? 'one' : 'all';
  show(next);
}
function buttons() {
  const n = S.photos.length, some = S.photos.some(ph => layersOf(ph).length);
  $('panel').hidden = !n;
  $('go').hidden = !some;
  $('go').textContent = n > 1 ? `Appliquer aux ${n} photos` : 'Appliquer à la photo';
  $('tools').hidden = !sel();
  $('scope').hidden = n < 2 || !some;
}
function refresh() {
  const n = S.photos.length;
  $('empty').hidden = n > 0; view.hidden = !n; $('strip').hidden = !n; $('clear').hidden = !n;
  $('count').textContent = n ? plural(n, 'photo(s)') : '';
  renderStrip(); renderLayers(); refreshScope(); controls(); buttons();
}
$('pick').onclick = () => Droid.pickPhotos();
$('pickDir').onclick = () => Droid.pickFolder();
$('clear').onclick = () => confirmBox('Retirer toutes les photos ?', 'Elles restent dans ta galerie ; seule la liste est vidée.', 'Tout retirer', () => { S.photos = []; S.scope = 'all'; show(null); });

// ------------------------------------------------------------------ créer ou modifier un élément
const KINDS = {image: 'Logo ou image', band: 'Bandeau', text: 'Texte', qr: 'Code QR', line: 'Trait'};
const FRESH = {
  image: {cut: 'none', force: .35}, band: {text: '', font: 'Bebas Neue', ink: '#ffffff', len: 3, sameInk: false, logo: null},
  text: {text: '', font: 'Poppins', ink: '#ffffff', fill: false}, qr: {text: '', label: ''}, line: {ink: '#ffffff', thick: 3}
};
// Première place de chaque sorte d'élément.
const PLACE = {
  image: {ax: 0, ay: 0, dx: .04, dy: .04, size: .28}, band: {size: .62, shadow: true}, text: {ay: .5, dy: 0, size: .45, shadow: true},
  qr: {ax: 1, dx: -.04, size: .17}, line: {ay: .5, dy: 0, size: .4}
};
let M = null, waitLogo = null;
function openMaker(kind, layer) {
  M = {layer, spec: layer ? clone(S.art[layer.img].spec) : {kind, ...clone(FRESH[kind])}, img: null, logo: null};
  const s = M.spec;
  $('m-title').textContent = KINDS[kind];
  $('keep').textContent = layer ? 'Valider' : 'Poser';
  for (const m of document.querySelectorAll('#maker [data-for]')) m.hidden = !m.dataset.for.split(' ').includes(kind);
  $('text').value = s.text || ''; $('text').placeholder = kind === 'band' ? 'Culte dominical' : 'Ton texte';
  $('qrText').value = s.text || ''; $('qrLabel').value = s.label || '';
  if (s.force != null) $('thr').value = s.force * 100;
  if (s.len != null) $('bandLen').value = s.len;
  if (s.thick != null) $('thick').value = s.thick;
  $('bandTint').checked = !!s.sameInk;
  $('maker').hidden = false; $('maker').scrollTop = 0;
  if (kind === 'image') loadImg(s.src).then(i => { M.img = i; redraw(); });
  if (s.logo) loadImg(s.logo).then(i => { M.logo = i; redraw(); });
  redraw();
}
const build = () => Make[M.spec.kind](M.spec, M.spec.kind === 'band' ? M.logo : M.img);
const refreshCut = seg('cut', () => M && M.spec.cut, v => { M.spec.cut = v; redraw(); });
const refreshFill = seg('fill', () => M && M.spec.fill ? 'yes' : 'no', v => { M.spec.fill = v === 'yes'; redraw(); });
function redraw() {
  if (!M || $('maker').hidden) return;
  const s = M.spec, c = $('shot'), r = devicePixelRatio || 1;
  refreshCut(); refreshFill();
  if (s.kind === 'image') {
    $('thrBox').hidden = s.cut === 'none';
    $('cutHint').textContent = {none: 'Pour un logo déjà transparent, un autocollant ou une photo.', out: 'Enlève le fond uni autour du logo.', all: 'Enlève aussi le fond resté dans les lettres et les creux.'}[s.cut];
  }
  if (s.kind === 'band') { $('bandLogo').textContent = M.logo ? 'Changer le logo' : 'Choisir le logo'; $('bandNo').disabled = !M.logo; }
  renderFonts(); renderInks();
  c.width = Math.round(c.clientWidth * r); c.height = Math.round(c.clientHeight * r);
  let im = null;
  try { im = build(); } catch (e) { if (s.kind === 'qr') App.toast('Ce texte est trop long pour un code QR.'); else throw e; }
  if (!im) return;
  const k = Math.min(c.width * .88 / im.width, c.height * .8 / im.height), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(im, (c.width - im.width * k) / 2, (c.height - im.height * k) / 2, im.width * k, im.height * k);
}
let soonT;
const soon = () => { cancelAnimationFrame(soonT); soonT = requestAnimationFrame(redraw); };
function renderFonts() {
  const s = M.spec, box = $('fonts');
  if (!s.font) return;
  if (!box.children.length) for (const f of Make.FONTS) {
    const b = el('button', '', {onclick: () => { M.spec.font = f; redraw(); }});
    b.style.fontFamily = f === 'serif' ? 'serif' : `"${f}"`;
    box.append(b);
  }
  const word = s.text.split('\n')[0].trim().slice(0, 14) || 'Culte';
  [...box.children].forEach((b, i) => { const on = Make.FONTS[i] === s.font; b.textContent = word; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
}
function renderInks() {
  const s = M.spec, box = $('inks');
  if (!s.ink) return;
  box.replaceChildren(...Make.INKS.map(c => {
    const b = el('button', c === s.ink ? 'on' : '', {onclick: () => { s.ink = c; redraw(); }});
    b.style.background = c; b.setAttribute('aria-label', 'Couleur ' + c); b.setAttribute('aria-pressed', c === s.ink);
    return b;
  }));
}
const bind = (id, key, k = 1) => $(id).addEventListener('input', e => { M.spec[key] = k ? e.target.value / k : e.target.value; soon(); });
bind('text', 'text', 0); bind('qrText', 'text', 0); bind('qrLabel', 'label', 0); bind('thr', 'force', 100); bind('bandLen', 'len'); bind('thick', 'thick');
$('bandTint').onchange = e => { M.spec.sameInk = e.target.checked; redraw(); };
$('bandLogo').onclick = () => { waitLogo = 'band'; Droid.pickLogos(false); };
$('bandNo').onclick = () => { M.logo = M.spec.logo = null; redraw(); };
for (const b of document.querySelectorAll('[data-k]')) b.onclick = () => {
  $('addSheet').hidden = true;
  if (b.dataset.k === 'image') { waitLogo = 'image'; Droid.pickLogos(true); } else openMaker(b.dataset.k);
};
/** Réduit l'image choisie pour la garder avec l'élément. */
const pack = (i, max) => { const k = Math.min(1, max / Math.max(i.width, i.height)), c = Make.canvas(i.width * k, i.height * k), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height); return c; };

async function addArt(canvas, spec) {
  const id = uid();
  S.art[id] = {png: canvas.toDataURL('image/png'), spec};
  await ready(id);
  return id;
}
/** Garde la place prévue si elle est libre, sinon prend le coin ou le bord le moins encombré. */
function settle(l, list) {
  const {w: W, h: H} = S.cur, mine = p => Core.box(p, W, H, ratio(p)), others = list.map(mine);
  const clash = p => { const a = mine(p); return others.reduce((s, b) => s + Math.max(0, Math.min(a.x + a.bw, b.x + b.bw) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.bh, b.y + b.bh) - Math.max(a.y, b.y)), 0); };
  let best = l, cost = clash(l);
  for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1], [.5, 0], [.5, 1], [1, .5], [0, .5], [.5, .5]]) {
    if (!cost) break;
    const p = {...l};
    Core.snap(p, x, y);
    const c = clash(p);
    if (c < cost) { best = p; cost = c; }
  }
  return best;
}
$('keep').onclick = async () => {
  let c = null;
  try { c = build(); } catch { App.toast('Ce texte est trop long pour un code QR.'); return; }
  const s = M.spec, old = M.layer;
  if (!c) { App.toast({band: 'Choisis un logo ou écris un titre.', qr: 'Écris d\'abord le lien.', image: 'Il ne reste rien : baisse la force.'}[s.kind] || 'Écris d\'abord ton texte.'); return; }
  const id = await addArt(c, s);
  $('maker').hidden = true;
  const list = own();
  if (old) {
    // Même hauteur de lettres et même place après modification.
    const l = list.find(x => x.id === old.id), was = pics[l.img], now = pics[id];
    if (s.kind === 'text' || s.kind === 'band') {
      const h = was.width >= was.height ? l.size * was.height / was.width : l.size, lines = t => Make.lines(t || '').length;
      const h2 = s.kind === 'text' ? h * lines(s.text) / lines(S.art[l.img].spec.text) : h;
      l.size = Math.min(1.5, Math.max(.03, now.width >= now.height ? h2 * now.width / now.height : h2));
    }
    l.img = id;
  } else {
    const l = settle(Core.layer(id, PLACE[s.kind]), list);
    list.push(l); S.sel = l.id;
  }
  M = null;
  changed(); saveArt();
};

// ------------------------------------------------------------------ modèles
function openModels() {
  const list = live();
  $('saveModel').hidden = !list.length;
  $('modelName').value = '';
  $('models').replaceChildren(...S.models.map(m => {
    const d = el('div', 'md'), c = Make.canvas(240, 300), g = c.getContext('2d', {willReadFrequently: true}), t = el('span', '', {textContent: m.name});
    g.fillStyle = '#6d7a85'; g.fillRect(0, 0, 240, 300);
    Promise.all(m.layers.map(l => ready(l.img))).then(() => { for (const l of m.layers) Core.draw(g, 240, 300, l, pics[l.img]); });
    const x = el('button', 'x', {onclick: e => { e.stopPropagation(); confirmBox(`Supprimer « ${m.name} » ?`, 'Les photos déjà enregistrées ne changent pas.', 'Supprimer', () => { S.models = S.models.filter(o => o !== m); saveArt(); openModels(); renderLayers(); }); }});
    x.setAttribute('aria-label', 'Supprimer ce modèle');
    d.tabIndex = 0; d.setAttribute('role', 'button');
    d.onclick = async () => {
      await Promise.all(m.layers.map(l => ready(l.img)));
      const copy = clone(m.layers);
      if (S.scope === 'one' && S.cur) S.cur.own = copy; else S.all = copy;
      S.sel = null; $('modelSheet').hidden = true; changed();
    };
    d.append(c, t, x);
    return d;
  }));
  $('modelSheet').hidden = false;
}
$('modelKeep').onclick = () => {
  const name = $('modelName').value.trim() || $('modelName').placeholder, was = S.models.find(m => m.name === name), layers = clone(live());
  const put = () => { if (was) was.layers = layers; else S.models.unshift({id: uid(), name, layers}); saveArt(); openModels(); renderLayers(); App.toast(`Modèle « ${name} » gardé.`); };
  if (was) confirmBox(`Remplacer « ${name} » ?`, 'Un modèle porte déjà ce nom.', 'Remplacer', put); else put();
};

// ------------------------------------------------------------------ enregistrement
let running = false;
const step = n => { for (const k of ['opts', 'run', 'end']) $('s-' + k).hidden = k !== n; };
$('go').onclick = () => {
  const n = S.photos.filter(ph => layersOf(ph).length).length;
  $('s-title').textContent = `Enregistrer ${plural(n, 'photo(s)')}`;
  $('s-where').textContent = Droid.web ? 'Les copies seront téléchargées sur ton ordinateur.' : 'Les copies vont dans ta galerie, album « Signateur Image ».';
  step('opts');
  $('saveSheet').hidden = false;
};
$('run').onclick = async () => {
  if (running) return;
  running = true;
  const items = [], art = {};
  for (const ph of S.photos) {
    const list = layersOf(ph);
    if (!list.length) continue;
    const layers = [];
    for (const l of list) {
      const im = await ready(l.img), b = Core.box(l, ph.w, ph.h, im.width / im.height), u = S.art[l.img].png;
      art[l.img] = u.slice(u.indexOf(',') + 1);
      layers.push({img: l.img, cx: b.cx / ph.w, cy: b.cy / ph.h, w: b.w / ph.w, h: b.h / ph.h, rot: l.rot, opacity: l.opacity, tint: l.tint, shadow: l.shadow});
    }
    items.push({id: ph.id, name: ph.name, layers, ...(Droid.web && {p: list})});
  }
  $('s-bar').max = items.length;
  App.onProgress(0);
  step('run');
  Droid.sign(JSON.stringify({quality: S.quality, maxSide: S.maxSide, art, items}));
};
$('stop').onclick = () => { Droid.cancel(); $('s-num').textContent = 'Arrêt après la photo en cours…'; };
$('share').onclick = () => Droid.share();
$('see').onclick = () => Droid.view();
$('again').onclick = () => { $('saveSheet').hidden = true; S.photos = []; S.scope = 'all'; S.sel = null; show(null); };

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
  async onLogos(urls) {
    const got = [];
    for (const u of urls) try { got.push(await loadImg(u)); } catch { App.toast('Une image est illisible.'); }
    if (!got.length) return;
    if (waitLogo === 'band') {
      if (!M) return;
      const c = Core.trim(pack(got[0], 900));
      if (c) { M.spec.logo = c.toDataURL('image/png'); M.logo = c; }
      redraw();
      return;
    }
    // Un seul logo : on propose de le détourer. Plusieurs : posés tout de suite, l'un à côté de l'autre.
    if (got.length === 1) {
      FRESH.image.src = pack(got[0], 1600).toDataURL('image/png');
      openMaker('image');
      return;
    }
    const list = own();
    for (const im of got) {
      const p = pack(im, 1600), c = Core.trim(p);
      if (!c) continue;
      const id = await addArt(c, {kind: 'image', ...clone(FRESH.image), src: p.toDataURL('image/png')});
      const l = settle(Core.layer(id, {ax: 0, ay: 0, dx: .04, dy: .04, size: .22}), list);
      list.push(l); S.sel = l.id;
    }
    changed(); saveArt();
  },
  onProgress(i) { $('s-bar').value = i; $('s-num').textContent = `${i} sur ${$('s-bar').max}`; },
  onDone(r) {
    running = false;
    $('e-title').textContent = (r.cancelled ? 'Arrêté : ' : '') + (r.done ? plural(r.done, 'photo(s) enregistrée(s)') : 'aucune photo enregistrée');
    $('e-text').textContent = (r.done ? `Dans ${r.folder}.` : '') + (r.reduced ? ` ${plural(r.reduced, 'photo(s) trop grande(s)')} pour la mémoire du téléphone : dimensions réduites.` : '');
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
    for (const id of ['maker', 'addSheet', 'modelSheet']) if (!$(id).hidden) { $(id).hidden = true; return true; }
    if (S.sel) { S.sel = null; renderLayers(); buttons(); paint(); return true; }
    return false;
  }
};

addEventListener('resize', soon);
addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
(async () => {
  await Promise.all(Make.FONTS.concat('Allura').map(f => document.fonts.load(Make.css(f, 40)).catch(() => 0)));
  const need = new Set([S.all, ...S.models.map(m => m.layers)].flat().map(l => l.img));
  await Promise.all([...need].map(id => ready(id).catch(() => 0)));
  S.all = S.all.filter(l => pics[l.img]);
  S.models = S.models.filter(m => m.layers.every(l => pics[l.img]));
  refresh();
  Droid.ready();
})();
