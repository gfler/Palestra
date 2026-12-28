"""Il pallino di Sheets: verde solo se lo script risponde davvero. Esecuzione: python3 tests/e2e/badge.py"""
import asyncio, functools, http.server, json, pathlib, threading
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
URL = 'https://script.google.com/macros/s/prova/exec'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


async def main():
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_port}/'
    reply = {'ok': True}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(service_workers='block')
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))

        async def route(r):
            u = r.request.url
            if u.startswith(base):
                await r.continue_()
            elif u == URL:
                await r.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(reply))
            else:
                await r.abort()
        await pg.route('**/*', route)

        async def badge():
            await pg.wait_for_timeout(1500)
            return await pg.evaluate("[document.querySelector('#syncBadge').dataset.state, document.querySelector('#syncBadge').getAttribute('aria-label')]")

        await pg.goto(base)
        assert (await badge())[0] == 'off'
        await pg.click('#btnSettings')
        await pg.fill('#setScriptUrl', URL)
        await pg.fill('#setScriptKey', 'chiave-di-prova')
        await pg.click('#btnConnect')
        got = await badge()
        assert got[0] == 'saved', f'dopo il collegamento: {got}'
        await pg.reload()
        got = await badge()
        assert got[0] == 'saved', f'alla riapertura: {got}'
        reply.clear()
        reply.update(ok=False, error='Parola segreta (chiave) errata')
        await pg.reload()
        got = await badge()
        assert got[0] == 'error', f'con chiave sbagliata: {got}'
        await pg.click('#syncBadge')
        assert 'segreta' in await pg.text_content('#connectMsg')
        assert not errs, errs
        await b.close()
    srv.shutdown()
    print('OK badge')

asyncio.run(main())
