import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

test('--tabh include la zona sicura in basso (barra di sistema Android), così timer, dock e avvisi stanno sopra la barra', () => {
  const m = css.match(/--tabh:\s*([^;]+);/);
  assert.ok(m, '--tabh non definito');
  assert.match(m[1], /var\(--sab\)/);
  assert.match(css, /--sab:\s*var\(--safe-area-inset-bottom, env\(safe-area-inset-bottom/);
});
test('il report e il player hanno una colonna che non si allarga col contenuto (minmax(0, 1fr))', () => {
  for (const sel of ['.report', '.player']) {
    const rule = css.split('\n').filter((l) => l.startsWith(sel + ' {') || l.startsWith(sel + ' { ')).join('\n');
    assert.match(rule + css.match(new RegExp(`\\${sel}\\s*\\{[^}]*\\}`, 'g'))?.join('\n'), /grid-template-columns:\s*minmax\(0,\s*1fr\)/, sel);
  }
});
test('il pannello Impostazioni ha una colonna fissa e i messaggi lunghi vanno a capo', () => {
  assert.match(css, /dialog form\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(css, /\.hint\s*\{[^}]*overflow-wrap:\s*anywhere/);
});
