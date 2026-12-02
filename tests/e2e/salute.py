"""Prove a schermo di Fulcro 4.1 «Salute». Uso: python3 tests/e2e/salute.py  (avvia da sola il server su :8123)."""
import datetime as dt, json, subprocess, sys, time, os
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
URL = 'http://localhost:8123/index.html'
SCRIPT_URL = 'https://script.google.com/macros/s/test/exec'
OUT = '/tmp'

def days(n=30, last=None, end=None, **base):
    """n giorni finti di intervals.icu che finiscono a `end` (oggi); `last` sovrascrive l'ultimo."""
    end = end or dt.date.today()
    b = dict(hrv=60, restingHR=50, sleepSecs=27000, steps=8000); b.update(base)
    out = []
    for i in range(n):
        d = dict(b, id=(end - dt.timedelta(days=n - 1 - i)).isoformat())
        if i == n - 1 and last: d.update(last)
        out.append(d)
    return out

def make(p, reply, seed_cache=None, reduced=False, configured=True, extra=None):
    """Apre l'app con lo script finto; reply() ritorna il JSON della risposta (dict) o None per simulare la rete assente."""
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block',
                        reduced_motion='reduce' if reduced else 'no-preference')
    def handler(route):
        r = reply()
        if r is None: route.abort()
        else: route.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(r))
    ctx.route('https://script.google.com/**', handler)
    pg = ctx.new_page()
    pg.goto(URL)
    init = {'fulcro.splash': '1'}
    if configured: init.update({'fulcro.scriptUrl': json.dumps(SCRIPT_URL), 'fulcro.scriptKey': json.dumps('k')})
    if seed_cache is not None: init['fulcro.health'] = json.dumps(seed_cache)
    if extra: init.update(extra)
    pg.evaluate("o => { for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); }", init)
    pg.reload()
    pg.wait_for_timeout(600)
    return b, pg

def test_settings(p):
    state = {'r': {'ok': True, 'days': days(30)}}
    b, pg = make(p, lambda: state['r'])
    pg.click('#btnSettings')
    pg.fill('#setScriptUrl', SCRIPT_URL)
    pg.click('#btnGarmin')
    pg.wait_for_function("document.querySelector('#garminMsg').textContent.includes('Collegato')", timeout=5000)
    assert '30 giorni' in pg.inner_text('#garminMsg'), pg.inner_text('#garminMsg')
    state['r'] = {'ok': False, 'error': 'Chiave intervals.icu mancante: Proprietà dello script → INTERVALS_KEY'}
    pg.click('#btnGarmin')
    pg.wait_for_function("document.querySelector('#garminMsg').textContent.includes('INTERVALS_KEY')", timeout=5000)
    b.close()

def cache_of(ds, hours_ago=0):
    return {'days': [{'date': d['id'], 'hrv': d.get('hrv'), 'restingHR': d.get('restingHR'), 'sleepSecs': d.get('sleepSecs'), 'steps': d.get('steps')} for d in ds],
            'updatedAt': int((time.time() - hours_ago * 3600) * 1000)}

def card_text(pg):
    pg.wait_for_selector('.health-card', timeout=5000)
    pg.wait_for_timeout(500)
    return pg.inner_text('.health-card')

def test_card_yellow(p):
    # HRV −18% sulla norma, il resto normale → un solo giallo
    b, pg = make(p, lambda: {'ok': True, 'days': days(30, last={'hrv': 49})})
    t = card_text(pg)
    assert 'Stato di oggi' in t, t
    assert 'HRV −18%' in t, t
    assert pg.locator('.hs-orb[data-state="yellow"]').count() == 1
    pg.screenshot(path=f'{OUT}/salute-yellow.png')
    b.close()

def test_card_offline_uses_cache(p):
    ds = days(30, last={'hrv': 49})
    b, pg = make(p, lambda: None, seed_cache=cache_of(ds, hours_ago=5))
    t = card_text(pg)
    assert 'aggiornato alle' in t, t
    assert pg.locator('.hs-orb[data-state="yellow"]').count() == 1
    b.close()

def test_card_yesterday(p):
    ds = days(30, end=dt.date.today() - dt.timedelta(days=1))
    b, pg = make(p, lambda: {'ok': True, 'days': ds})
    assert 'ieri' in card_text(pg)
    b.close()

def test_card_learning(p):
    b, pg = make(p, lambda: {'ok': True, 'days': days(5)})
    t = card_text(pg)
    assert 'Sto imparando la tua norma (4/10 giorni)' in t, t
    assert pg.locator('.hs-orb[data-state="learning"]').count() == 1
    b.close()

def test_card_hidden_when_not_configured(p):
    b, pg = make(p, lambda: {'ok': True, 'days': days(30)}, configured=False)
    assert pg.locator('.health-card').count() == 0
    b.close()

def test_sheet_has_four_charts(p):
    b, pg = make(p, lambda: {'ok': True, 'days': days(30)})
    card_text(pg)
    pg.click('.health-card')
    pg.wait_for_selector('dialog.sheet .chart', timeout=5000)
    pg.wait_for_timeout(1500)
    assert pg.locator('dialog.sheet .chart').count() == 4
    pg.screenshot(path=f'{OUT}/salute-sheet.png')
    b.close()

SEED_PROGRAM = """async () => { const s = await import('./store.js'); const p = s.newProgram('Test');
  p.days = [{ id: 'd1', name: 'Upper A', exercises: [{ name: 'Panca piana', sets: 3, repMin: 8, repMax: 10, rir: '2', restSec: 90 }] }];
  s.saveProgram(p, { makeActive: true }); }"""

def open_checkin(p, reply, configured=True):
    b, pg = make(p, reply, configured=configured)
    pg.evaluate(SEED_PROGRAM)
    pg.reload()
    pg.wait_for_selector('.day-btn', timeout=5000)
    if configured: card_text(pg)
    pg.click('.day-btn')
    pg.wait_for_selector('dialog.checkin', timeout=5000)
    pg.wait_for_timeout(700)
    return b, pg

def ci_value(pg, title):
    return pg.locator('.ci-q', has_text=title).locator('button[aria-checked="true"]').inner_text()

RED = lambda: {'ok': True, 'days': days(30, last={'hrv': 47, 'sleepSecs': 19800})}

def test_checkin_red_prefills_sleep_and_offers_light(p):
    b, pg = open_checkin(p, RED)
    assert ci_value(pg, 'Sonno') == 'Scarso', ci_value(pg, 'Sonno')       # suggerito dal dato Garmin, visibile e modificabile
    assert pg.locator('dialog.checkin >> text=Usa seduta leggera').count() == 1
    pg.screenshot(path=f'{OUT}/salute-checkin-red.png')
    b.close()

def test_checkin_red_without_tap_changes_nothing(p):
    # solo HRV in rosso, sonno normale: senza toccare «Usa seduta leggera» la seduta resta quella della scheda
    b, pg = open_checkin(p, lambda: {'ok': True, 'days': days(30, last={'hrv': 47})})
    assert ci_value(pg, 'Sonno') == 'Buono'
    pg.click('dialog.checkin >> text=Inizia')
    pg.wait_for_timeout(800)
    assert 'fermati alla base del range' not in pg.inner_text('body')
    active = pg.evaluate("localStorage.getItem('fulcro.active')")
    assert '"readiness":{"state":"red"' in active, active[:400]          # il semaforo resta nel diario
    b.close()

def test_checkin_red_light_button_applies_light_session(p):
    b, pg = open_checkin(p, RED)
    pg.click('dialog.checkin >> text=Usa seduta leggera')
    pg.click('dialog.checkin >> text=Inizia')
    pg.wait_for_function("document.body.innerText.includes('Oggi seduta leggera: fermati alla base del range')", timeout=5000)
    b.close()

def test_checkin_green_has_no_light_row(p):
    b, pg = open_checkin(p, lambda: {'ok': True, 'days': days(30)})
    assert ci_value(pg, 'Sonno') == 'Buono'
    assert pg.locator('dialog.checkin >> text=Usa seduta leggera').count() == 0
    b.close()

def test_checkin_without_garmin_is_unchanged(p):
    b, pg = open_checkin(p, lambda: None, configured=False)
    assert ci_value(pg, 'Sonno') == 'Ok'
    assert pg.locator('dialog.checkin >> text=Usa seduta leggera').count() == 0
    b.close()

TESTS = [test_settings, test_card_yellow, test_card_offline_uses_cache, test_card_yesterday, test_card_learning, test_card_hidden_when_not_configured, test_sheet_has_four_charts,
         test_checkin_red_prefills_sleep_and_offers_light, test_checkin_red_without_tap_changes_nothing, test_checkin_red_light_button_applies_light_session, test_checkin_green_has_no_light_row, test_checkin_without_garmin_is_unchanged]

GLASS_ON = {'fulcro.glass': 'on'}   # forza il vetro: in headless la misura dei frame non è affidabile
def bf(pg, sel):
    return pg.evaluate("s => getComputedStyle(document.querySelector(s)).backdropFilter", sel)
OK30 = lambda: {'ok': True, 'days': days(30)}

def test_glass_only_on_three_surfaces(p):
    b, pg = make(p, OK30, extra=GLASS_ON); card_text(pg)
    assert 'blur(18px)' in bf(pg, '.health-card'), bf(pg, '.health-card')
    assert 'blur' in bf(pg, '.tabbar')
    assert bf(pg, '.card.empty') == 'none'                       # le altre card restano piene
    pg.click('.health-card'); pg.wait_for_selector('dialog.sheet'); pg.wait_for_timeout(500)
    assert 'blur' in bf(pg, 'dialog.sheet')
    pg.screenshot(path=f'{OUT}/salute-glass.png')
    b.close()

def test_glass_flat_when_reduced_motion(p):
    b, pg = make(p, OK30, reduced=True, extra=GLASS_ON); card_text(pg)
    assert bf(pg, '.health-card') == 'none' and bf(pg, '.tabbar') == 'none'
    assert pg.evaluate("getComputedStyle(document.querySelector('.hs-orb')).animationName") == 'none'
    b.close()

def test_glass_flat_attribute(p):
    b, pg = make(p, OK30, extra=GLASS_ON); card_text(pg)
    assert 'blur' in bf(pg, '.health-card')
    pg.evaluate("document.documentElement.dataset.glass = 'flat'")
    assert bf(pg, '.health-card') == 'none'
    b.close()

def test_orb_breathes(p):
    b, pg = make(p, OK30, extra=GLASS_ON); card_text(pg)
    assert pg.evaluate("getComputedStyle(document.querySelector('.hs-orb')).animationName") == 'hs-breathe'
    b.close()

def test_tab_indicator_is_a_drop(p):
    b, pg = make(p, OK30, extra=GLASS_ON); card_text(pg)
    pg.click('#tabbar button[data-view="prog"]'); pg.wait_for_timeout(80)
    assert pg.evaluate("document.querySelector('.smooth-ind.ind-tab').getAnimations().some(a => a.effect && a.effect.getKeyframes && a.effect.getKeyframes().some(k => String(k.transform || '').includes('scaleX')))")
    b.close()
    b, pg = make(p, OK30, reduced=True, extra=GLASS_ON); card_text(pg)
    pg.click('#tabbar button[data-view="prog"]'); pg.wait_for_timeout(80)
    assert pg.evaluate("document.querySelector('.smooth-ind.ind-tab').getAnimations().length") == 0
    b.close()

def test_reflection_follows_pointer(p):
    b, pg = make(p, OK30, extra=GLASS_ON); card_text(pg)
    box = pg.locator('.health-card').bounding_box()
    pg.mouse.move(box['x'] + box['width'] * 0.9, box['y'] + box['height'] * 0.5); pg.wait_for_timeout(150)
    gx = pg.evaluate("document.querySelector('.health-card').style.getPropertyValue('--gx')")
    assert gx not in ('', '0px') and float(gx.replace('px', '')) > 5, gx
    pg.mouse.move(5, 5); pg.wait_for_timeout(150)
    assert pg.evaluate("document.querySelector('.health-card').style.getPropertyValue('--gx')") == '0px'
    b.close()

TESTS += [test_glass_only_on_three_surfaces, test_glass_flat_when_reduced_motion, test_glass_flat_attribute, test_orb_breathes, test_tab_indicator_is_a_drop, test_reflection_follows_pointer]


if __name__ == '__main__':
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8123', '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.8)
    failed = 0
    try:
        with sync_playwright() as p:
            for t in TESTS:
                try: t(p); print('PASS', t.__name__)
                except Exception as e: failed += 1; print('FAIL', t.__name__, '->', (str(e).splitlines() or [repr(e)])[0][:300])
    finally:
        srv.terminate()
    sys.exit(1 if failed else 0)
