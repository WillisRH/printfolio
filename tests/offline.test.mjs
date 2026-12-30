import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Script } from 'node:vm';

const html = readFileSync('dist/index.html', 'utf8');
const scripts = ['print-color.js','editor.js', 'filters.js', 'flipbook.js'];
const script = scripts.map(file => readFileSync('dist/' + file, 'utf8')).join('\n');
test('built editor has no network or storage dependency', () => {
  new Script(script);
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /media-src blob:/);
  assert.match(html, /form-action 'none'/);
  assert.doesNotMatch(html, /(?:src|href|action)=["'](?:https?:|\/)/);
  assert.doesNotMatch(script, /\b(fetch|WebSocket|XMLHttpRequest|sendBeacon|indexedDB|localStorage)\b/);
  assert.match(script, /URL\.revokeObjectURL/);
  assert.ok(!html.includes('astro-dev-toolbar'));
});
test('all local images, icon and scripts are present and current', () => {
  const assets = readdirSync('public/samples');
  assert.equal(assets.length, 8);
  for (const file of ['mark.svg', ...scripts, ...assets.map(f => 'samples/'+f)]) {
    const contents = readFileSync('dist/' + file);
    assert.ok(contents.byteLength > 0);
    assert.ok(contents.equals(readFileSync('public/' + file)), file);
  }
});
test('controls have unique ids and label targets', () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(ids.length, new Set(ids).size);
  for (const [,id] of html.matchAll(/(?:for|aria-labelledby|aria-describedby)="([^"]+)"/g)) {
    assert.ok(ids.includes(id),id);
  }
});
test('print stylesheet and dynamic paper rule are in the offline build', () => {
  assert.match(html, /@media print/);
  assert.match(html, /break-after:\s*page/);
  assert.match(html, /break-after:\s*auto/);
  assert.match(script, /@page .*margin: 0/);
  assert.match(script, /window\.print\(\)/);
});
