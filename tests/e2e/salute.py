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

def make(p, reply, seed_cache=None, reduced=False):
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
    init = {'fulcro.scriptUrl': json.dumps(SCRIPT_URL), 'fulcro.scriptKey': json.dumps('k'), 'fulcro.splash': '1'}
    if seed_cache is not None: init['fulcro.health'] = json.dumps(seed_cache)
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

TESTS = [test_settings]

if __name__ == '__main__':
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8123', '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.8)
    failed = 0
    try:
        with sync_playwright() as p:
            for t in TESTS:
                try: t(p); print('PASS', t.__name__)
                except Exception as e: failed += 1; print('FAIL', t.__name__, '->', str(e).splitlines()[0][:300])
    finally:
        srv.terminate()
    sys.exit(1 if failed else 0)
