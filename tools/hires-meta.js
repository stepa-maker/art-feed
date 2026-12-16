// Шаг 1 поиска картинок получше: точный размер оригинала на Викискладе + номера работы в музейных каталогах (из Wikidata).
// Пишет tools/hires-meta.json: { key: { id, t, a, k, src, file, wiki, ow, oh, qid, wikiart, met, aic, nga } }
const fs = require('fs'), vm = require('vm');
const UA = 'ArtFeedPersonal/0.1 (personal learning app)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ROOT = __dirname + '/..';
const ctx = {}; vm.createContext(ctx);
for (const f of ['works.js', 'images.js', 'auto.js', 'photos.js']) vm.runInContext(fs.readFileSync(ROOT + '/' + f, 'utf8').replace(/^const (\w+)/mg, 'var $1'), ctx);

async function get(url, tries = 6) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json' } });
    if (r.status === 429 || r.status >= 500) { await sleep(5000 * (i + 1)); continue; }
    if (!r.ok) throw new Error(r.status + ' ' + url);
    return r.json();
  }
  throw new Error('429 ' + url);
}
function fileOf(src) {
  const m = src.match(/wikipedia\/(commons|ru|en)\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?]+)/);
  return m ? { wiki: m[1], file: decodeURIComponent(m[2]) } : null;
}

(async () => {
  const items = [
    ...ctx.WORKS.filter(w => ctx.IMAGES[w.id]).map(w => ({ id: w.id, t: w.t, a: w.a, k: 'cur', page: w.w, src: ctx.IMAGES[w.id].src })),
    ...ctx.AUTO.map(x => ({ id: x.id, t: x.t, a: x.a, k: 'auto', qid: x.id, src: x.src })),
    ...ctx.PHOTOS.map(x => ({ id: x.id, t: x.t, a: x.a, k: 'photo', qid: x.id, src: x.src })),
  ];
  for (const x of items) Object.assign(x, fileOf(x.src) || {});

  // 1. Точные размеры оригиналов
  for (const wiki of ['commons', 'ru', 'en']) {
    const list = items.filter(x => x.wiki === wiki);
    const host = wiki === 'commons' ? 'commons.wikimedia.org' : wiki + '.wikipedia.org';
    for (let i = 0; i < list.length; i += 50) {
      const chunk = list.slice(i, i + 50);
      const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', prop: 'imageinfo', iiprop: 'size|mime', titles: chunk.map(x => 'File:' + x.file).join('|') });
      const j = await get(`https://${host}/w/api.php?${q}`);
      const norm = {}; for (const r of (j.query.normalized || [])) norm[r.from] = r.to;
      for (const x of chunk) {
        const t = norm['File:' + x.file] || 'File:' + x.file;
        const p = j.query.pages.find(p => p.title === t), ii = p && p.imageinfo && p.imageinfo[0];
        if (ii) { x.ow = ii.width; x.oh = ii.height; x.mime = ii.mime; }
      }
      process.stdout.write(`\r${wiki} ${Math.min(i + 50, list.length)}/${list.length}   `);
      await sleep(1000);
    }
  }
  console.log();

  // 2. QID для отобранных вручную работ (у них ключ — слово, а не Q-номер)
  const cur = items.filter(x => !x.qid && x.page);
  for (const lang of ['ru', 'en']) {
    const list = cur.filter(x => x.page.startsWith(lang + ':'));
    for (let i = 0; i < list.length; i += 50) {
      const chunk = list.slice(i, i + 50);
      const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', prop: 'pageprops', ppprop: 'wikibase_item', redirects: '1', titles: chunk.map(x => x.page.slice(3)).join('|') });
      const j = await get(`https://${lang}.wikipedia.org/w/api.php?${q}`);
      const norm = {}; for (const r of [...(j.query.normalized || []), ...(j.query.redirects || [])]) norm[r.from] = r.to;
      for (const x of chunk) {
        let t = x.page.slice(3); t = norm[t] || t; t = norm[t] || t;
        const p = j.query.pages.find(p => p.title === t);
        if (p && p.pageprops) x.qid = p.pageprops.wikibase_item;
      }
      await sleep(1000);
    }
  }

  // 3. Номера в каталогах: WikiArt (P6002), Met (P3634), Чикаго (P4610), Вашингтон NGA (P4683)
  const qids = [...new Set(items.map(x => x.qid).filter(Boolean))];
  const ext = {};
  for (let i = 0; i < qids.length; i += 300) {
    const vals = qids.slice(i, i + 300).map(q => 'wd:' + q).join(' ');
    const sparql = `SELECT ?it ?wa ?met ?aic ?nga WHERE { VALUES ?it { ${vals} } OPTIONAL{?it wdt:P6002 ?wa} OPTIONAL{?it wdt:P3634 ?met} OPTIONAL{?it wdt:P4610 ?aic} OPTIONAL{?it wdt:P4683 ?nga} }`;
    const r = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'User-Agent': UA, 'Accept': 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'query=' + encodeURIComponent(sparql) });
    const j = await r.json();
    for (const b of j.results.bindings) {
      const q = b.it.value.split('/').pop(), e = ext[q] || (ext[q] = {});
      for (const k of ['wa', 'met', 'aic', 'nga']) if (b[k] && !e[k]) e[k] = b[k].value;
    }
    await sleep(2000);
  }
  for (const x of items) { const e = ext[x.qid] || {}; x.wikiart = e.wa; x.met = e.met; x.aic = e.aic; x.nga = e.nga; }

  const out = {}; for (const x of items) out[x.k + ':' + x.id] = x;
  fs.writeFileSync(__dirname + '/hires-meta.json', JSON.stringify(out, null, 1));
  const L = x => Math.max(x.ow || 0, x.oh || 0);
  console.log('работ', items.length, 'без размера', items.filter(x => !x.ow).length, 'без QID', items.filter(x => !x.qid).length);
  console.log('WikiArt', items.filter(x => x.wikiart).length, 'Met', items.filter(x => x.met).length, 'Чикаго', items.filter(x => x.aic).length, 'NGA', items.filter(x => x.nga).length);
  const small = items.filter(x => L(x) < 2000);
  console.log('оригинал < 2000px:', small.length, '— из них есть в каталогах:', small.filter(x => x.wikiart || x.met || x.aic || x.nga).length);
})();
