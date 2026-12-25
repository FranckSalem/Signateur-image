"""Parcours complet de l'interface dans Chrome (mode PC), captures dans build/shots."""
import io, os, zipfile
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); T = R + '/build/shots'; os.makedirs(T + '/b', exist_ok=True)
def photo(name, w, h, sky, ground):
    im = Image.new('RGB', (w, h)); d = ImageDraw.Draw(im)
    for y in range(h):
        k = y / h; c = sky if k < .6 else ground; d.line([(0, y), (w, y)], fill=tuple(int(v * (1.1 - .4 * k)) for v in c))
    d.ellipse([w*.6, h*.15, w*.6+h*.15, h*.3], fill=(255, 240, 200)); im.save(f'{T}/{name}', quality=92); return f'{T}/{name}'
ph = [photo('IMG_1.jpg', 1600, 2000, (60, 80, 90), (30, 60, 60)), photo('IMG_2.jpg', 3000, 2000, (235, 190, 150), (200, 195, 180)), photo('IMG_3.jpg', 1600, 1600, (60, 70, 120), (25, 28, 40)), photo('b/IMG_1.jpg', 800, 600, (200, 200, 200), (90, 60, 50))]
def logo(name, bg, fg):
    im = Image.new('RGBA', (900, 900), bg); d = ImageDraw.Draw(im)
    d.ellipse([150, 150, 750, 750], outline=fg, width=60); d.polygon([(450, 260), (640, 600), (260, 600)], fill=fg); im.save(f'{T}/{name}'); return f'{T}/{name}'
A = logo('logo-fond-blanc.png', (255, 255, 255, 255), (20, 70, 170, 255)); B = logo('logo-blanc.png', (0, 0, 0, 0), (255, 255, 255, 255)); C = logo('logo-or.png', (0, 0, 0, 0), (230, 170, 40, 255))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--allow-file-access-from-files'])
    c = b.new_context(viewport={'width': 384, 'height': 790}, device_scale_factor=2, has_touch=True, accept_downloads=True); g = c.new_page()
    errs = []; g.on('pageerror', lambda e: errs.append(str(e))); g.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    g.goto('file://' + R + '/web/index.html'); g.wait_for_timeout(1800)
    snap = lambda n: (g.wait_for_timeout(300), g.screenshot(path=f'{T}/{n}.png'))
    def choose(sel, f):
        with g.expect_file_chooser() as fc: g.click(sel)
        fc.value.set_files(f)
    add = lambda k: (g.click('.sg.new'), g.click(f'[data-k={k}]'))
    n = lambda: g.evaluate('live().length')
    snap('01-accueil'); choose('#pick', ph); g.wait_for_function('S.photos.length==4'); snap('02-vide')
    g.click('.sg.new'); snap('03-ajouter'); g.click('[data-k=band]'); choose('#bandLogo', B); g.fill('#text', 'CULTE DOMINICAL'); snap('04-bandeau'); g.click('#keep'); g.wait_for_selector('#maker', state='hidden'); snap('05-pose')
    g.click('.sg.new'); choose('[data-k=image]', A); g.wait_for_selector('#maker'); g.click('#cut [data-v=out]'); snap('06-logo')
    alpha = lambda: g.evaluate('(()=>{const c=build(),d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;const a=(x,y)=>d[(Math.round(y*c.height)*c.width+Math.round(x*c.width))*4+3];return [a(.02,.02),a(.5,.13),a(.5,.6)]})()')
    out = alpha(); g.click('#cut [data-v=all]'); al = alpha(); print('détourage', out, al); assert out == [0, 255, 255] and al == [0, 0, 255]
    g.click('#cut [data-v=out]'); g.click('#keep'); g.wait_for_selector('#maker', state='hidden')
    add('qr'); g.fill('#qrText', 'https://example.org/temple?é=1'); g.fill('#qrLabel', 'SCANNEZ'); snap('07-qr'); g.click('#keep'); g.wait_for_selector('#maker', state='hidden')
    add('text'); g.fill('#text', 'www.monsite.org'); snap('08-texte'); g.click('#keep'); g.wait_for_selector('#maker', state='hidden')
    # texte vertical collé au bord gauche
    g.click('#tabs [data-v=size]'); g.evaluate("for(const [i,v] of [['rot',-90],['size',30]]){$(i).value=v;$(i).dispatchEvent(new Event('input'))}"); g.click('#tabs [data-v=pos]'); g.click('#grid button:nth-child(4)')
    bb = g.evaluate('boxOf(sel())'); assert bb['x'] < .06 * g.evaluate('view.width'), bb
    add('text'); g.fill('#text', 'LIVE'); g.click('#inks button:nth-child(5)'); g.click('#fill [data-v=yes]'); g.click('#keep'); g.wait_for_selector('#maker', state='hidden'); g.evaluate("$('size').value=14;$('size').dispatchEvent(new Event('input'))"); g.click('#grid button:nth-child(3)')
    assert n() == 5; snap('09-complet')
    # toucher un élément le choisit ; le glisser le déplace et l'aimante au centre
    v = g.locator('#view').bounding_box(); bb = g.evaluate('boxOf(S.all[1])'); x, y = v['x'] + bb['cx'] / 2, v['y'] + bb['cy'] / 2
    g.mouse.click(x, y); assert g.evaluate('S.sel===S.all[1].id'); was = g.evaluate('JSON.stringify(S.all[1])')
    g.mouse.move(x, y); g.mouse.down(); g.mouse.move(v['x'] + v['width'] / 2 + 3, y + 30, steps=8); g.wait_for_timeout(100); g.screenshot(path=T + '/10-glisse.png'); g.mouse.up()
    assert g.evaluate('S.all[1].ax==.5&&Math.abs(S.all[1].dx)<1e-6'), g.evaluate('S.all[1]'); g.evaluate(f'Object.assign(S.all[1],{was});paint()')
    # actions
    g.click('#tabs [data-v=more]'); snap('11-actions'); g.click('#a-copy'); assert n() == 6; g.click('#a-del'); assert n() == 5
    # modifier garde la hauteur des lettres
    g.evaluate('S.sel=S.all[0].id;changed()'); h = g.evaluate('boxOf(sel()).h'); g.click('#a-edit'); g.wait_for_timeout(200); g.fill('#text', 'CULTE DES FAMILLES'); g.click('#keep'); g.wait_for_selector('#maker', state='hidden'); h2 = g.evaluate('boxOf(sel()).h'); print('bandeau', h, h2); assert abs(h - h2) < 1
    # modèle
    g.click('.sg.model'); g.fill('#modelName', 'Culte des familles'); g.click('#modelKeep'); snap('12-modeles'); g.click('#modelSheet [data-close]')
    # plusieurs logos d'un coup, une photo réglée à part
    g.click('.th:nth-child(3)'); g.click('#scope [data-v=one]'); g.click('.sg.new'); choose('[data-k=image]', [B, C]); g.wait_for_function('S.cur.own&&S.cur.own.length==7'); assert g.evaluate('S.all.length') == 5; snap('13-une-seule')
    g.click('.th:nth-child(4)'); assert n() == 5; g.click('#go'); snap('14-enregistrer')
    with g.expect_download() as dl: g.click('#run')
    dl.value.save_as(T + '/lot.zip'); g.wait_for_selector('#s-end'); snap('15-fini')
    z = zipfile.ZipFile(T + '/lot.zip'); assert z.testzip() is None and len(set(z.namelist())) == 4
    ims = [Image.open(io.BytesIO(z.read(k))).convert('RGB') for k in z.namelist()]; print([i.size for i in ims]); assert ims[1].size == (3000, 2000); ims[0].save(T + '/plein.png')
    sheet = Image.new('RGB', (1640, 620), 'white'); X = 0
    for i in ims: i.thumbnail((400, 600)); sheet.paste(i, (X, 10)); X += 410
    sheet.save(T + '/lot.png')
    # tout est gardé au redémarrage ; le travail envoyé à Android est bien formé
    g.reload(); g.wait_for_timeout(700); assert g.evaluate('S.all.length==5&&S.models.length==1&&S.photos.length==0')
    choose('#pick', ph[:1]); g.wait_for_function('S.photos.length==1'); g.wait_for_timeout(300)
    g.evaluate('S.all=[];changed()'); g.click('.sg.model'); g.click('.md'); g.wait_for_function('S.all.length==5')
    g.evaluate('window.J=null;Droid.sign=j=>{window.J=JSON.parse(j)}'); g.click('#go'); g.click('#run'); g.wait_for_function('window.J')
    ls = g.evaluate('J.items[0].layers'); assert all(l['img'] in g.evaluate('Object.keys(J.art)') and 0 < l['cx'] < 1 and 0 < l['cy'] < 1 for l in ls); print(ls[0])
    print('erreurs JS :', errs); assert not errs; b.close()
