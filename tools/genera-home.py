#!/usr/bin/env python3
"""Rigenera i dati e le miniature della Home a partire dagli esperimenti veri.

Va lanciato quando cambia il registro degli esperimenti o l'aspetto di un modello 3D:
    python3 .claude/devserver.py 5174              (in un'altra finestra)
    python3 tools/genera-home.py dati              indice, percorso, formule   -> js/landing-dati.js, js/landing-formule.js
    python3 tools/genera-home.py argomenti [id…]   le 55 miniature, dalle scene vere -> icons/argomenti/
Serve Playwright per Python. Caso, istante e inquadratura di ogni miniatura stanno in js/landing-pose.js, che serve anche alla teca dal vivo;
le formule in tools/home-formule.json.
"""
import base64
import os
import pathlib
import sys

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = f"http://localhost:{os.environ.get('PORTA', '5174')}/"   # PORTA=… se il server di questa cartella sta altrove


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
        pg.goto(URL + 'tools/home-posa.html')
        pg.wait_for_function('!!window.DATI')
        if cosa == 'dati':
            (ROOT / 'js/landing-dati.js').write_text(pg.evaluate('DATI'), encoding='utf-8')
            (ROOT / 'js/landing-formule.js').write_text(pg.evaluate('FORMULE'), encoding='utf-8')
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
