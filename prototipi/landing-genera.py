"""Prepara i dati e le immagini delle due bozze della landing dai modelli veri dell'app.
Uso: server su localhost:5184, poi  python3 prototipi/landing-genera.py dati | teca [id…] | fermo   (serve Playwright per Python)."""
import base64, pathlib, re, sys
from playwright.sync_api import sync_playwright

QUI = pathlib.Path(__file__).parent
URL = 'http://localhost:5184/prototipi/'

def salva(nome, dataurl):
    f = QUI / nome; f.parent.mkdir(exist_ok=True); f.write_bytes(base64.b64decode(dataurl.split(',')[1])); return f.stat().st_size

def main(cosa, scelti):
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chromium', headless=True, args=['--use-angle=metal', '--ignore-gpu-blocklist'])
        pg = b.new_page(viewport={'width': 1280, 'height': 800})
        pg.on('pageerror', lambda e: print('ERRORE', e)); pg.on('console', lambda m: m.type == 'error' and print(m.text[:300]))
        if cosa == 'dati':
            pg.goto(URL + 'landing-genera.html'); pg.wait_for_function('window.OUT_A')
            (QUI / 'landing-b-dati.js').write_text(pg.evaluate('OUT')); (QUI / 'landing-a-dati.js').write_text(pg.evaluate('OUT_A'))
        if cosa == 'fermo':
            for tema in ('dark', 'light'):
                pg.goto(URL + 'landing-a.html'); pg.evaluate("t => localStorage.setItem('fs.theme', JSON.stringify(t))", tema); pg.reload(); pg.wait_for_function('window.landingA')
                print(tema, salva(f'landing-img/cubo-{tema}.webp', pg.evaluate('landingA.still()')))
        if cosa == 'teca':
            pg.goto(URL + 'landing-prova.html'); pg.wait_for_function('!!window.prova')
            tutti = re.findall(r'"id": "(\w+)",\n\s+"title": "[^"]+",\n\s+"sub"', (QUI / 'landing-b-dati.js').read_text())
            tot, solidi = 0, []
            for i in scelti or tutti:
                for tema in ('dark', 'light'):
                    solido, _, img = pg.evaluate('([i, t]) => prova(i, t)', [i, tema]); tot += salva(f'landing-img/{i}-{tema}.webp', img)
                if solido: solidi.append(i)
            if not scelti: (QUI / 'landing-b-solidi.js').write_text('// Generato da landing-genera.py: esperimenti disegnati col motore 3D.\nexport const SOLIDI = ' + str(solidi).replace("'", '"') + ';\n')
            print('totale kB', tot // 1024)
        b.close()

main(sys.argv[1], sys.argv[2:])
