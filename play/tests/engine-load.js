'use strict';
// Loads the card-play engine ("Bridge Quest - card play engine") straight out of an index.html so tests run on the real, shipped code.
const fs = require('fs'), vm = require('vm');
function engineSource(html) {
  const i = html.indexOf('/* Bridge Quest - card play engine');
  if (i < 0) throw new Error('engine not found in html');
  const start = html.lastIndexOf('<script>', i) + '<script>'.length;
  const end = html.indexOf('</script>', i);
  return html.slice(start, end);
}
function loadEngineFromSource(src) { const ctx = {}; vm.runInNewContext(src, ctx); return ctx.Play; }
function loadEngine(file) { return loadEngineFromSource(engineSource(fs.readFileSync(file, 'utf8'))); }
// Bridge (bidding rules) + Play (card engine) + PlusBid (MiniBridge Plus), loaded together the way the page loads them
function blockAt(html, marker) {
  const i = html.indexOf(marker);
  if (i < 0) throw new Error('block not found: ' + marker);
  const start = html.lastIndexOf('<script>', i) + '<script>'.length;
  return html.slice(start, html.indexOf('</script>', i));
}
function loadAll(file) {
  const html = fs.readFileSync(file, 'utf8'), ctx = {};
  ['/* Bridge Quest - core bridge helpers', '/* Bridge Quest - card play engine', '/* MiniBridge Plus engine'].forEach((m) => vm.runInNewContext(blockAt(html, m), ctx));
  return { Bridge: ctx.Bridge, Play: ctx.Play, PlusBid: ctx.PlusBid };
}
module.exports = { engineSource, loadEngineFromSource, loadEngine, loadAll };
