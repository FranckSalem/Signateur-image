"""Parcours complet de l'interface dans Chrome (mode PC), captures dans build/."""
import io, math, os, zipfile, random
from PIL import Image, ImageDraw, ImageFilter
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); T = R + '/build/shots'; os.makedirs(T, exist_ok=True)
def photo(name, w, h, sky, ground):
    im = Image.new('RGB', (w, h)); d = ImageDraw.Draw(im)
    for y in range(h):
        k = y / h; c = sky if k < .6 else ground; d.line([(0, y), (w, y)], fill=tuple(int(v * (1.1 - .4 * k)) for v in c))
    d.ellipse([w*.6, h*.15, w*.6+h*.15, h*.3], fill=(255, 240, 200)); im.save(f'{T}/{name}', quality=92); return f'{T}/{name}'
ph = [photo('IMG_1.jpg', 3000, 2000, (150, 190, 215), (70, 90, 60)), photo('IMG_2.jpg', 1500, 2400, (235, 190, 150), (230, 225, 210)), photo('IMG_3.jpg', 1600, 1600, (60, 70, 120), (25, 28, 40))]
os.makedirs(T+'/b', exist_ok=True); ph.append(photo('b/IMG_1.jpg', 800, 600, (200, 200, 200), (90, 60, 50)))
paper = Image.new('RGB', (1400, 900)); q = paper.load()
for y in range(900):
    for x in range(1400): v = int(225 - 90 * x / 1400 - 30 * y / 900 + random.random() * 6); q[x, y] = (v, v - 4, v - 14)
d = ImageDraw.Draw(paper); pts = [(300 + i * 4, 450 + 130 * math.sin(i / 9) * math.cos(i / 31)) for i in range(200)]
d.line(pts, fill=(30, 40, 110), width=9, joint='curve'); paper.save(T + '/papier.jpg')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--allow-file-access-from-files'])
    c = b.new_context(viewport={'width': 384, 'height': 790}, device_scale_factor=2, has_touch=True, accept_downloads=True); g = c.new_page()
    errs = []; g.on('pageerror', lambda e: errs.append(str(e))); g.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    g.goto('file://' + R + '/web/index.html'); g.wait_for_timeout(2300)
    snap = lambda n: (g.wait_for_timeout(250), g.screenshot(path=f'{T}/{n}.png'))
    snap('1-accueil')
    def choose(sel, f):
        with g.expect_file_chooser() as fc: g.click(sel)
        fc.value.set_files(f)
    choose('#pick', ph); g.wait_for_function('S.photos.length==4'); snap('2-sans-signature')
    g.click('.sg.new'); g.wait_for_timeout(200); bx = g.locator('#pad').bounding_box()
    for a, o in ((0, 0), (60, 40)):
        g.mouse.move(bx['x'] + 60 + a, bx['y'] + 170 + o); g.mouse.down()
        for i in range(60): g.mouse.move(bx['x'] + 60 + a + i * 3.4, bx['y'] + 170 + o + 60 * math.sin(i / 4) * math.exp(-i / 40)); g.wait_for_timeout(5)
        g.mouse.up()
    snap('3-dessin'); g.click('#keep'); g.wait_for_selector('#maker', state='hidden'); snap('4-apercu')
    g.click('.sg.new'); g.click('#mode [data-v=text]'); g.click('#addC'); g.keyboard.type('Franck Salem'); g.click('#inks button:last-child'); snap('5-texte'); g.click('#keep'); g.wait_for_selector('#maker', state='hidden')
    g.click('.sg.new'); g.click('#mode [data-v=image]'); choose('#pickSig', T + '/papier.jpg'); g.wait_for_selector('#imgTools'); snap('6-papier'); g.click('#keep'); g.wait_for_selector('#maker', state='hidden')
    assert g.evaluate('S.sigs.length') == 3
    # une photo réglée à part : autre signature, autre coin, glissée au doigt
    g.click('.th:nth-child(3)'); g.click('#scope [data-v=one]'); g.click('.sg:nth-child(3)'); g.click('#tabs [data-v=color]'); g.click('#tint [data-v=auto]'); snap('7-couleur')
    v = g.locator('#view').bounding_box(); bb = g.evaluate('(()=>{const p=shown(S.cur),i=sigImg[p.sig];return Core.box(p,view.width,view.height,i.width/i.height)})()')
    x, y = v['x'] + (bb['x'] + bb['w'] / 2) / 2, v['y'] + (bb['y'] + bb['h'] / 2) / 2
    g.mouse.move(x, y); g.mouse.down(); g.mouse.move(v['x'] + 20, v['y'] + 20, steps=6); g.mouse.up()
    assert g.evaluate('S.cur.own.ax==0&&S.cur.own.ay==0&&S.all.ax==1&&S.all.sig!=S.cur.own.sig')
    g.click('#tabs [data-v=size]'); snap('8-une-seule')
    g.click('.th:nth-child(2)'); g.click('#tabs [data-v=pos]'); g.click('#tabs [data-v=color]'); g.check('#shadow'); snap('9-ombre')
    g.click('#go'); snap('10-enregistrer')
    with g.expect_download() as dl: g.click('#run')
    dl.value.save_as(T + '/lot.zip'); g.wait_for_selector('#s-end'); snap('11-fini')
    z = zipfile.ZipFile(T + '/lot.zip'); assert z.testzip() is None; print(z.namelist())
    assert len(set(z.namelist())) == 4
    ims = [Image.open(io.BytesIO(z.read(n))).convert('RGB') for n in z.namelist()]; print([i.size for i in ims]); assert ims[0].size == (3000, 2000)
    sheet = Image.new('RGB', (1500, 500), 'white'); X = 0
    for i in ims: i.thumbnail((370, 480)); sheet.paste(i, (X, 10)); X += 375
    sheet.save(T + '/lot.png')
    # l'état est gardé ; et le travail envoyé à Android est bien formé
    g.reload(); g.wait_for_timeout(500); assert g.evaluate('S.sigs.length') == 3 and g.evaluate('S.photos.length') == 0
    choose('#pick', ph[:1]); g.wait_for_function('S.photos.length==1'); g.wait_for_timeout(400); snap('12-seule')
    g.evaluate('window.J=null;Droid.sign=j=>{window.J=JSON.parse(j)}'); g.click('#go'); g.click('#run'); g.wait_for_function('window.J')
    it = g.evaluate('J.items[0]'); print({k: it[k] for k in it if k != 'p'}); assert 0 <= it['x'] and it['x'] + it['w'] <= 1.0001 and it['y'] + it['h'] <= 1.0001
    assert g.evaluate('App.back()') is True
    g.evaluate("App.onDone({done:3,errors:['a.jpg'],reduced:1,cancelled:true,folder:'x',canShare:true})"); snap('13-erreurs')
    print('erreurs JS :', errs); assert not errs; b.close()
