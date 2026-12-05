"""Layout: niente scorrimento orizzontale a 393px, anche con 10 ripetizioni. Uso: python3 tests/e2e/layout.py"""
import subprocess, time, os, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
URL = 'http://localhost:8125/index.html'

def open_tech(p, width=393):
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': width, 'height': 851}, device_scale_factor=2, service_workers='block')
    pg = ctx.new_page()
    pg.goto(URL)
    pg.evaluate("localStorage.setItem('fulcro.splash','1')"); pg.reload(); pg.wait_for_timeout(500)
    pg.click('.tabbar button:last-child'); pg.wait_for_timeout(300)
    return b, pg

def overflow(pg):
    return pg.evaluate("""() => { const W = document.documentElement.clientWidth;
      const bad = [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > W + 1 && getComputedStyle(e).position !== 'fixed' && !e.closest('.vbars'); })
        .map(e => e.tagName + '.' + e.className).slice(0, 6);
      return {W, sw: document.documentElement.scrollWidth, bad}; }""")

def test_velocity_bars_do_not_widen_page(p):
    for n in (10, 14):
        b, pg = open_tech(p)
        pg.evaluate("""n => { document.querySelector('#report').hidden = false; const c = document.querySelector('#velCard'); c.hidden = false;
          const body = c.querySelector('#velBody'); const bars = document.createElement('div'); bars.className = 'vbars';
          for (let i = 1; i <= n; i++) { const d = document.createElement('div'); d.className = 'vbar'; d.dataset.valid = '1'; d.innerHTML = '<i style="height:60%"></i><b>0.52</b><small>#' + i + '</small>'; bars.appendChild(d); }
          body.replaceChildren(bars); }""", n)
        pg.wait_for_timeout(200)
        o = overflow(pg)
        assert o['sw'] <= o['W'] and not o['bad'], (n, o)
        b.close()

def test_player_controls_fit(p):
    b, pg = open_tech(p, 360)
    pg.evaluate("""() => { document.querySelector('#player').hidden = false; document.querySelector('#btnTrimReset').hidden = false; document.querySelector('.layers').open = true;
      const lc = document.querySelector('#layerChips'); ['Coach','Segmenti','Zona ideale','Angoli','Linea guida','Traiettoria','Fantasma','ROM','Barra rep'].forEach(t => { const l = document.createElement('label'); l.innerHTML = '<input type=checkbox checked><span>' + t + '</span>'; lc.appendChild(l); }); }""")
    pg.wait_for_timeout(200)
    o = overflow(pg)
    assert o['sw'] <= o['W'] and not o['bad'], o
    b.close()

TESTS = [test_velocity_bars_do_not_widen_page, test_player_controls_fit]

def test_settings_long_error_wraps(p):
    b, pg = open_tech(p)
    pg.click('#btnSettings'); pg.wait_for_timeout(300)
    pg.evaluate("""() => { document.querySelector('#garminMsg').textContent = 'Non disponi dell\\'autorizzazione necessaria per chiamare UrlFetchApp.fetch. Autorizzazioni obbligatorie: https://www.googleapis.com/auth/script.external_request Per saperne di più https://developers.google.com/apps-script/guides/support/troubleshooting#authorization-issues'; }""")
    pg.wait_for_timeout(200)
    r = pg.evaluate("""() => { const f = document.querySelector('#settingsForm'); const m = document.querySelector('#garminMsg').getBoundingClientRect(); const d = document.querySelector('#settings').getBoundingClientRect(); return {fw: f.scrollWidth, fc: f.clientWidth, mr: Math.round(m.right), dr: Math.round(d.right)}; }""")
    assert r['fw'] <= r['fc'] + 1 and r['mr'] <= r['dr'], r
    b.close()

TESTS.append(test_settings_long_error_wraps)

if __name__ == '__main__':
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8125'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    fails = 0
    try:
        with sync_playwright() as p:
            for t in TESTS:
                try: t(p); print('ok  ', t.__name__)
                except Exception as e: fails += 1; print('FAIL', t.__name__, '-', str(e)[:300])
    finally:
        srv.terminate()
    sys.exit(1 if fails else 0)
