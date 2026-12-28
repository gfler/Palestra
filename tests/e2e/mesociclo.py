"""Prove a schermo di mesociclo e massimali a 360x740. Uso: python3 tests/e2e/mesociclo.py (SHOTS=cartella per le immagini)."""
import json, os, subprocess, sys, time
import obiettivi as o
from playwright.sync_api import sync_playwright

OUT = os.environ.get('SHOTS', '/tmp/fulcro-meso')
os.makedirs(OUT, exist_ok=True)
TEXT = "Giorno A\nPanca piana 4x6 @75% rec 3'; 5x5 @80%; scarico 3x5 @60%\nLat machine 3x8-10 @RIR2; 4x8 @RIR1\nPlank 3 x 30-60"

def shot(pg, n):
    pg.wait_for_timeout(500)
    assert pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), f'{n}: scorre in orizzontale'
    wide = pg.evaluate("""() => [...document.querySelectorAll('dialog[open] *, #v-train *')].filter(e => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1).slice(0, 4).map(e => e.tagName + '.' + e.className)""")
    assert not wide, f'{n}: fuori schermo {wide}'
    pg.screenshot(path=f'{OUT}/{n}.png')

def data(pg):
    return pg.evaluate("JSON.parse(localStorage.getItem('fulcro.data'))")

def test_blocco(pg):
    pg.click('#tabbar button[data-view="prog"]'); pg.click('text=Nuova scheda')
    pg.fill('[aria-label="Nome scheda"]', 'Forza'); pg.click('text=Incolla la scheda da testo')
    pg.fill('[aria-label="Testo della scheda"]', TEXT); pg.click('text=Leggi il testo'); shot(pg, '1editor')
    assert pg.input_value('[aria-label="Durata del mesociclo"]') == '3'
    pg.locator('.ex-row').first.click(); pg.locator('text=Progressione per settimana').first.click()
    pg.click('text=Riempi le settimane in automatico'); shot(pg, '2generatore')
    pg.fill('[aria-label="Settimana 2"]', '5x5 @boh'); pg.click('dialog >> button.meso-ok')
    assert pg.locator('input.bad').count() == 1
    pg.fill('[aria-label="Settimana 2"]', '5x5 @80% + 1xAMRAP @70%'); shot(pg, '3settimane'); pg.click('button.meso-ok')
    pg.click('text=Salva e usa'); pg.wait_for_timeout(500)
    prog = data(pg)['programs'][-1]
    assert prog['meso']['weeks'] == 3 and prog['meso']['deload'] == [3], prog['meso']

    pg.click('text=Massimali'); pg.locator('.max-item summary', has_text='Panca piana').click()
    item = pg.locator('.max-item', has_text='Panca piana')
    assert 'Stima dagli allenamenti' in item.inner_text()
    item.locator('[aria-label="Massimale Panca piana"]').fill('101'); item.locator('text=Salva').click()
    shot(pg, '4massimali'); pg.click('dialog[open] [aria-label="Chiudi"]'); pg.wait_for_timeout(400)

    pg.click('#tabbar button[data-view="train"]'); shot(pg, '5home')
    pg.click('.day-btn'); pg.click('dialog.checkin >> text=Salta'); pg.wait_for_selector('.ex-card')
    card = pg.locator('.ex-card').first
    assert card.locator('[aria-label="Kg serie 1"]').input_value() == '75'  # 75% di 101 = 75,75 -> disco da 2,5
    assert 'Settimana 1' in card.inner_text()
    shot(pg, '6allenamento')
    card.locator('[aria-label="Kg serie 1"]').fill('72,5')  # si può sempre correggere
    card.locator('.set-ok').first.click(); pg.wait_for_timeout(500)
    pg.click('.restbar >> text=Salta'); pg.click('text=Termina'); pg.click('button.ask-ok'); pg.wait_for_timeout(600)
    pg.click('dialog >> button:has-text("Fatto")'); pg.wait_for_timeout(600)
    w = data(pg)['workouts'][-1]
    assert w['meso']['week'] == 1 and w['exercises'][0]['sets'][0]['kg'] == 72.5
    assert pg.input_value('.meso-week') == '2'  # l'unico giorno della settimana è fatto
    pg.select_option('.meso-week', '3'); pg.wait_for_timeout(300); assert pg.input_value('.meso-week') == '3'
    pg.click('.day-btn'); pg.click('dialog.checkin >> text=Salta'); pg.wait_for_selector('.ex-card')
    assert '(scarico)' in pg.inner_text('.wo-head')
    for b in pg.locator('.ex-card').first.locator('.set-ok').all()[:1]: b.click()
    pg.wait_for_timeout(400); pg.click('.restbar >> text=Salta'); pg.click('text=Termina'); pg.click('button.ask-ok'); pg.wait_for_timeout(600)
    pg.click('dialog >> button:has-text("Fatto")'); pg.wait_for_timeout(600)
    assert 'Blocco completato' in pg.inner_text('#v-train'); shot(pg, '7blocco')
    before = data(pg)['maxes']['panca piana']['list']
    pg.click('text=Aggiorna i massimali'); shot(pg, '8proposta'); pg.click('dialog >> text=Non ora'); pg.wait_for_timeout(400)
    assert data(pg)['maxes']['panca piana']['list'] == before  # niente cambia da solo

def test_massimali(pg):
    pg.click('.meso-bar >> text=Massimali'); pg.locator('.max-item summary', has_text='Panca piana').click()
    pg.click('text=Metti nel test massimali'); pg.click('text=Avvia il test massimali (1)'); pg.wait_for_selector('.ex-card')
    shot(pg, '9test')
    oks = pg.locator('.ex-card').first.locator('.set-ok')
    for i in range(6):
        oks.nth(i).click(); pg.wait_for_timeout(200)
    pg.wait_for_timeout(500); pg.click('.restbar >> text=Salta'); pg.click('text=Termina'); pg.click('button.ask-ok'); pg.wait_for_timeout(700)
    pg.click('dialog >> button:has-text("Aggiorna i massimali")'); shot(pg, '10esito'); pg.click('button.max-save'); pg.wait_for_timeout(500)
    last = data(pg)['maxes']['panca piana']['list'][-1]
    assert last['src'] == 'test' and last['kg'] == 102.5, last

if __name__ == '__main__':
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', o.PORT, '--bind', '127.0.0.1'], cwd=o.ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(.8)
    try:
        with sync_playwright() as p:
            d = o.data(); d['programs'] = []
            b, pg, errors = o.make(p, **{'fulcro.data': json.dumps(d)})
            pg.set_viewport_size({'width': 360, 'height': 740})
            for t in (test_blocco, test_massimali):
                t(pg); print('PASS', t.__name__)
            assert not errors, errors
            b.close()
    finally:
        srv.terminate()
