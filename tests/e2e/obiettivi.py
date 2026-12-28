"""Conferme, obiettivo settimanale, allenamento passato, sostituisci/sposta, muscoli, rinomina. Uso: python3 tests/e2e/obiettivi.py"""
import subprocess, time, os, sys, json, datetime as dt
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.environ.get('SHOTS', '/tmp/fulcro-shots')
PORT = os.environ.get('PORT', '8810')
URL = f'http://127.0.0.1:{PORT}/index.html'

def data():
    now = dt.datetime.now().replace(hour=12, minute=0, second=0, microsecond=0)
    monday = now - dt.timedelta(days=now.weekday())
    def wo(i, day, names):
        t = day.astimezone().isoformat()
        return {'id': f'w{i}', 'dayName': 'Upper A', 'startedAt': t, 'endedAt': t, 'exercises': [
            {'name': n, 'sets': [{'type': 'normal', 'kg': 60, 'reps': 8, 'done': True}] * k} for n, k in names]}
    ws = [wo(i, monday - dt.timedelta(days=7 * w - d), [('Panca piana', 4), ('Lat machine', 4)]) for i, (w, d) in enumerate([(2, 0), (2, 2), (2, 4), (1, 0), (1, 2), (1, 3)])]
    ws.append(wo(9, monday, [('Panca piana', 4), ('Lat machine', 3), ('Squat', 5), ('Leg curl', 3), ('Alzate laterali', 4), ('Curl manubri', 3)]))
    prog = {'id': 'p', 'name': 'Scheda', 'createdAt': ws[0]['startedAt'], 'days': [{'id': 'd', 'name': 'Upper A', 'exercises': [
        {'name': 'Panca piana', 'sets': 3, 'repMin': 8, 'repMax': 10}, {'name': 'Rematore con bilanciere', 'sets': 3, 'repMin': 8, 'repMax': 10}]}]}
    return {'v': 1, 'programs': [prog], 'workouts': ws, 'links': {}, 'prefs': {'inc': 2.5}}

def make(p, **ls):
    b = p.chromium.launch(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', reduced_motion='reduce', permissions=['camera'])
    ctx.route(lambda u: not u.startswith('http://127.0.0.1'), lambda r: r.abort())
    pg = ctx.new_page()
    errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(URL)
    pg.evaluate("o => { for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v) }", {'fulcro.splash': '1', **ls})
    pg.reload(); pg.wait_for_timeout(600)
    return b, pg, errors

def shot(pg, name, **kw):
    pg.wait_for_timeout(500); pg.screenshot(path=f'{OUT}/{name}.png', **kw)

def no_overflow(pg):
    assert pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), 'scorre in orizzontale'

def base(p):
    return make(p, **{'fulcro.data': json.dumps(data())})

def test_home_goal_and_past_workout(p):
    b, pg, err = base(p)
    assert '1/4' in pg.inner_text('.goal'), pg.inner_text('.goal')
    assert '2 settimane di fila' in pg.inner_text('.goal')
    no_overflow(pg); shot(pg, 'home', full_page=True)
    pg.click('.add-past')
    pg.select_option('dialog.sheet select', 'd'); pg.wait_for_timeout(200)
    for i, inp in enumerate(pg.locator('dialog.sheet input[aria-label^="Rep serie"]').all()): inp.fill('8')
    shot(pg, 'passato')
    pg.click('.edit-save'); pg.wait_for_timeout(600)
    assert len(json.loads(pg.evaluate("localStorage.getItem('fulcro.data')"))['workouts']) == 8
    pg.locator('.wo-item').first.click(); pg.click('dialog.sheet >> text=Modifica'); pg.wait_for_selector('.edit-ex')
    pg.locator('dialog.sheet input[aria-label^="Kg serie 1"]').first.fill('72,5'); pg.click('.edit-save'); pg.wait_for_timeout(500)
    assert '"kg":72.5' in pg.evaluate("localStorage.getItem('fulcro.data')")
    assert not err, err; b.close()

def test_confirms_swap_and_order(p):
    b, pg, err = base(p)
    pg.click('.day-btn'); pg.wait_for_selector('dialog.checkin'); pg.click('dialog.checkin >> text=Salta')
    pg.wait_for_selector('.ex-card')
    card = pg.locator('.ex-card').first
    reps = card.locator('input[aria-label^="Rep serie 3"]'); reps.fill('8')
    card.locator('.set-ok').nth(2).click()
    card.locator('text=− Serie').click(); pg.wait_for_selector('.ask-ok'); shot(pg, 'conferma-serie')
    pg.click('.ask-no'); pg.wait_for_timeout(500)
    assert card.locator('.set-row').count() == 3
    no_overflow(pg); card.scroll_into_view_if_needed(); shot(pg, 'allenamento')
    card.locator('.ex-actions').scroll_into_view_if_needed(); shot(pg, 'allenamento-azioni')
    card.locator('text=Altro').click(); shot(pg, 'altro')
    pg.click('dialog.sheet >> text=Sposta giù'); pg.wait_for_timeout(500)
    assert pg.locator('.ex-name b').all_inner_texts() == ['Rematore con bilanciere', 'Panca piana']
    pg.locator('.ex-card').nth(1).locator('text=Altro').click(); pg.click('dialog.sheet >> text=Sostituisci'); pg.wait_for_selector('dialog.sheet input')
    pg.fill('dialog.sheet input', 'Chest press'); pg.click('dialog.sheet .btn-primary'); pg.wait_for_timeout(500)
    assert pg.locator('.ex-name b').all_inner_texts() == ['Rematore con bilanciere', 'Panca piana', 'Chest press']
    pg.locator('.wo-head >> text=Termina').click(); pg.wait_for_selector('.ask-ok')
    assert 'non spuntate' in pg.inner_text('dialog.sheet'); shot(pg, 'conferma-termina')
    pg.click('.ask-no'); pg.wait_for_timeout(500)
    assert pg.evaluate("!!localStorage.getItem('fulcro.active')")
    pg.locator('.wo-head >> text=Termina').click(); pg.click('.ask-ok'); pg.wait_for_selector('.finish-hero')
    assert not pg.evaluate("!!localStorage.getItem('fulcro.active')")
    assert not err, err; b.close()

def test_muscles_and_rename(p):
    b, pg, err = base(p)
    pg.click('#tabbar button[data-view="stats"]'); pg.wait_for_selector('.body-fig polygon')
    assert pg.locator('.body-fig polygon[style*="rgb(255, 181, 71)"], .body-fig polygon[style*="rgb(185, 132, 52)"]').count() > 0
    no_overflow(pg)
    pg.locator('.body-map').scroll_into_view_if_needed(); pg.evaluate("window.scrollBy(0, -80)"); shot(pg, 'muscoli')
    pg.click('text=Rinomina o unisci questo esercizio')
    pg.fill('dialog.sheet input', 'Lat machine' if pg.input_value('dialog.sheet input') != 'Lat machine' else 'Squat')
    shot(pg, 'rinomina'); pg.click('dialog.sheet .btn-primary'); pg.wait_for_selector('.ask-ok'); pg.click('.ask-ok'); pg.wait_for_timeout(800)
    assert not err, err; b.close()

def test_settings_and_corrupt_data(p):
    b, pg, err = make(p, **{'fulcro.data': '{"programs":['})
    pg.wait_for_selector('dialog.sheet'); assert 'Dati illeggibili' in pg.inner_text('dialog.sheet'); shot(pg, 'corrotto')
    assert pg.evaluate("localStorage.getItem('fulcro.data')") == '{"programs":['
    pg.click('dialog.sheet [aria-label="Chiudi"]'); pg.wait_for_timeout(500)
    pg.click('#btnSettings'); pg.locator('#btnBackup').scroll_into_view_if_needed(); shot(pg, 'impostazioni')
    assert not err, err; b.close()

def test_countdown_cancelled_on_close(p):
    b, pg, err = base(p)
    pg.evaluate("""() => { window.__rec = 0; const M = window.MediaRecorder; window.MediaRecorder = class extends M { start(x) { window.__rec++; super.start(x); } }; window.MediaRecorder.isTypeSupported = (t) => M.isTypeSupported(t);
      import('./recorder.js').then((m) => m.openRecorder()); }""")
    pg.wait_for_selector('.rec-go'); pg.click('[data-d="3"]'); pg.wait_for_timeout(500); pg.click('.rec-go'); pg.wait_for_timeout(500); pg.click('.rec-x')
    pg.wait_for_timeout(3600)
    assert pg.evaluate('window.__rec') == 0
    assert not err, err; b.close()

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT, '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.8)
    failed = 0
    try:
        with sync_playwright() as p:
            for t in [test_home_goal_and_past_workout, test_confirms_swap_and_order, test_muscles_and_rename, test_settings_and_corrupt_data, test_countdown_cancelled_on_close]:
                try: t(p); print('PASS', t.__name__)
                except Exception as e: failed += 1; print('FAIL', t.__name__, '->', str(e)[:700])
    finally:
        srv.terminate()
    sys.exit(1 if failed else 0)
