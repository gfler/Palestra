import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const sw = readFileSync(new URL('sw.js', root), 'utf8');

test('ogni file JS/CSS della radice è nella cache offline (SHELL di sw.js)', () => {
  const files = readdirSync(root).filter((f) => /\.(js|css)$/.test(f) && f !== 'sw.js');
  const missing = files.filter((f) => !sw.includes(`'${f}'`));
  assert.deepEqual(missing, []);
});
test('la versione della cache è v15 e l\'app è 4.1.2', () => {
  assert.match(sw, /const VERSION = 'v15'/);
  assert.match(readFileSync(new URL('nav.js', root), 'utf8'), /const APP_VERSION = '4\.1\.2'/);
});
