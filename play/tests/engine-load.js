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
module.exports = { engineSource, loadEngineFromSource, loadEngine };
