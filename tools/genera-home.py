#!/usr/bin/env python3
"""Rigenera i dati e le miniature della Home a partire dagli esperimenti veri.

Va lanciato quando cambia il registro degli esperimenti o l'aspetto di un modello 3D:
    python3 .claude/devserver.py 5184              (in un'altra finestra)
    python3 tools/genera-home.py dati              indice, percorso e formule  -> js/landing-dati.js
    python3 tools/genera-home.py argomenti [id…]   le 55 miniature, dalle scene vere -> icons/argomenti/
    python3 tools/genera-home.py cubo              immagini di riserva         -> icons/cubo/
Serve Playwright per Python. Caso, istante e inquadratura di ogni miniatura stanno in tools/home-posa.html (SCENE).
"""
import base64
import pathlib
import sys

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = 'http://localhost:5184/'


def salva(nome, dataurl):
    f = ROOT / nome
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_bytes(base64.b64decode(dataurl.split(',')[1]))
    return f.stat().st_size


def main(cosa, scelti):
    tot = 0
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chromium', headless=True, args=['--use-angle=metal', '--ignore-gpu-blocklist'])
        pg = b.new_page(viewport={'width': 1280, 'height': 800})
        pg.on('pageerror', lambda e: print('ERRORE', e))
        if cosa == 'cubo':
            for forma, w, h in (('largo', 1280, 800), ('alto', 500, 1000)):
                pg.set_viewport_size({'width': w, 'height': h})
                for tema in ('dark', 'light'):
                    pg.goto(URL + 'index.html')
                    pg.evaluate("t => localStorage.setItem('fs.theme', JSON.stringify(t))", tema)
                    pg.reload()
                    pg.wait_for_function('!!window.cubo')
                    for i in range(4):
                        tot += salva(f'icons/cubo/{i}-{forma}-{tema}.webp', pg.evaluate('i => cubo.ritratto(i)', i))
        else:
            pg.goto(URL + 'tools/home-posa.html')
            pg.wait_for_function('!!window.DATI')
            if cosa == 'dati':
                (ROOT / 'js/landing-dati.js').write_text(pg.evaluate('DATI'), encoding='utf-8')
            else:
                for i in scelti or pg.evaluate('PIENI'):
                    for tema in ('dark', 'light'):
                        try:
                            tot += salva(f'icons/argomenti/{i}-{tema}.webp', pg.evaluate('([i, t]) => posa(i, t)', [i, tema]))
                        except Exception as e:
                            print('NON RIUSCITA', i, tema, str(e)[:240])
        b.close()
    print('fatto,', tot // 1024, 'kB')


main(sys.argv[1], sys.argv[2:])
