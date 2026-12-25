/* Hors d'Android (navigateur d'un PC), mêmes fonctions que MainActivity.Bridge ; le lot est rendu dans un fichier .zip. */
if (!window.Droid) window.Droid = (() => {
  let n = 0, stop = false, last = null;
  const urls = window.WebURLs = {};
  const ask = (many, dir, cb) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = 'image/*'; i.multiple = many; i.webkitdirectory = dir;
    i.onchange = () => cb([...i.files].filter(f => f.type.startsWith('image/')));
    i.click();
  };
  const add = async files => {
    let bad = 0;
    for (const f of files) try {
      const b = await createImageBitmap(f), id = 'p' + ++n;
      urls[id] = URL.createObjectURL(f);
      App.onPhotos([{id, name: f.name, w: b.width, h: b.height}]);
      b.close();
    } catch { bad++; }
    App.onImported(bad);
  };
  const crcT = Array.from({length: 256}, (_, c) => { for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = d => { let c = ~0; for (const b of d) c = crcT[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const zip = files => {
    const parts = [], dir = [];
    let off = 0;
    for (const {name, data} of files) {
      const nm = new TextEncoder().encode(name), c = crc(data);
      const head = (sig, extra) => {
        const v = new DataView(new ArrayBuffer(extra ? 46 : 30)), o = extra ? 2 : 0;
        v.setUint32(0, sig, true); if (extra) v.setUint16(4, 20, true);
        v.setUint16(4 + o, 20, true); v.setUint16(6 + o, 0x800, true); v.setUint16(12 + o, 0x21, true);
        v.setUint32(14 + o, c, true); v.setUint32(18 + o, data.length, true); v.setUint32(22 + o, data.length, true);
        v.setUint16(26 + o, nm.length, true); if (extra) v.setUint32(42, off, true);
        return v;
      };
      parts.push(head(0x04034b50), nm, data); dir.push(head(0x02014b50, true), nm);
      off += 30 + nm.length + data.length;
    }
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, dir.reduce((s, x) => s + x.byteLength, 0), true); e.setUint32(16, off, true);
    return new Blob([...parts, ...dir, e], {type: 'application/zip'});
  };
  const load = src => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
  return {
    web: true,
    ready() {}, load: k => { try { return localStorage[k] || ''; } catch { return ''; } },
    save: (k, t) => { try { localStorage[k] = t; return true; } catch { return false; } },
    pickPhotos: () => ask(true, false, add), pickFolder: () => ask(true, true, add),
    pickLogos: many => ask(many, false, f => f.length && App.onLogos(f.map(x => URL.createObjectURL(x)))),
    cancel() { stop = true; },
    async sign(text) {
      const job = JSON.parse(text), files = [], errors = [], used = {}, art = {};
      stop = false;
      for (const k in job.art) art[k] = await load('data:image/png;base64,' + job.art[k]);
      let i = 0;
      for (const it of job.items) {
        if (stop) break;
        try {
          const im = await load(urls[it.id]), k = job.maxSide ? Math.min(1, job.maxSide / Math.max(im.width, im.height)) : 1;
          const c = document.createElement('canvas');
          c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
          const g = c.getContext('2d', {willReadFrequently: true}), png = /\.png$/i.test(it.name);
          g.drawImage(im, 0, 0, c.width, c.height);
          for (const l of it.p) Core.draw(g, c.width, c.height, l, art[l.img]);
          const b = await new Promise(r => c.toBlob(r, png ? 'image/png' : 'image/jpeg', job.quality / 100));
          const base = it.name.replace(/\.[^.]*$/, '') + '_habille', ext = png ? '.png' : '.jpg';
          let name = base + ext;
          for (let q = 1; used[name]; q++) name = `${base} (${q})${ext}`;
          used[name] = 1;
          files.push({name, data: new Uint8Array(await b.arrayBuffer())});
        } catch { errors.push(it.name); }
        App.onProgress(++i);
      }
      last = files.length === 1 ? {name: files[0].name, blob: new Blob([files[0].data])} : {name: 'photos-habillees.zip', blob: zip(files)};
      App.onDone({done: files.length, errors, reduced: 0, cancelled: stop, folder: 'Téléchargements', canShare: false});
      if (files.length) this.view();
    },
    view() { const a = document.createElement('a'); a.href = URL.createObjectURL(last.blob); a.download = last.name; a.click(); },
    share() {}
  };
})();
