// Шаг 2: ищем на Викискладе более крупный скан той же работы.
// Кандидаты: все значения P18 в Wikidata, файлы со структурной меткой «цифровое представление» (P6243) = работа,
// файлы категории работы (P373). Берём самый крупный с теми же пропорциями.
const fs = require('fs');
const UA = 'ArtFeedPersonal/0.1 (personal learning app)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const M = require('./hires-meta.json');
const L = x => Math.max(x.ow || 0, x.oh || 0);
let last = 0;
async function get(url, tries = 8) {
  for (let i = 0; i < tries; i++) {
    const wait = last + 2000 - Date.now(); if (wait > 0) await sleep(wait); last = Date.now();
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json' } }).catch(() => null);
    if (!r || r.status === 429 || r.status >= 500) { if (url.includes('list=search')) return null; await sleep(30000 * (i + 1)); continue; }
    if (!r.ok) throw new Error(r.status + ' ' + url);
    return r.json();
  }
  throw new Error('429 ' + url);
}
const api = (p) => get('https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({ format: 'json', formatversion: '2', ...p }));
const BAD = /detail|ausschnitt|crop|frame|rahmen|signature|verso|reverse|back|x-ray|infrared|reflectogra|uv |sketch|study|copy|replica|stamp|postage|marka|banknote|museum hall|exhibition|installation view|room|gallery view|\bin situ\b|visitors|logo/i;

(async () => {
  const OUT = __dirname + '/hires-commons.json', DONE = __dirname + '/hires-commons-done.json';
  const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
  const done = new Set(fs.existsSync(DONE) ? JSON.parse(fs.readFileSync(DONE, 'utf8')) : []);
  const todo = Object.values(M).filter(x => L(x) < 2000 && x.qid && !done.has(x.k + ':' + x.id)).sort((a, b) => L(a) - L(b));
  // Значения P18 и категория P373 из Wikidata
  const wd = {};
  for (let i = 0; i < todo.length; i += 50) {
    const ids = [...new Set(todo.slice(i, i + 50).map(x => x.qid))];
    const j = await get('https://www.wikidata.org/w/api.php?' + new URLSearchParams({ action: 'wbgetentities', format: 'json', ids: ids.join('|'), props: 'claims' }));
    for (const [q, e] of Object.entries(j.entities || {})) {
      const c = e.claims || {};
      wd[q] = { p18: (c.P18 || []).map(s => s.mainsnak.datavalue && s.mainsnak.datavalue.value).filter(Boolean),
                cat: ((c.P373 || [])[0] || {}).mainsnak?.datavalue?.value };
    }
    await sleep(800);
  }
  const res = prev;
  let n = 0;
  for (const x of todo) {
    n++;
    const files = new Set((wd[x.qid] || {}).p18 || []);
    try {
      const s = await api({ action: 'query', list: 'search', srnamespace: '6', srlimit: '30', srsearch: `haswbstatement:P6243=${x.qid}` });
      for (const h of (s ? s.query.search : [])) files.add(h.title.replace(/^File:/, ''));
      const cat = (wd[x.qid] || {}).cat;
      if (cat) {
        const c = await api({ action: 'query', list: 'categorymembers', cmtype: 'file', cmlimit: '60', cmtitle: 'Category:' + cat });
        for (const h of c.query.categorymembers) files.add(h.title.replace(/^File:/, ''));
      }
      files.delete(x.file);
      const list = [...files].filter(f => /\.(jpe?g|png|tiff?)$/i.test(f) && !BAD.test(f));
      const cands = [];
      for (let i = 0; i < list.length; i += 50) {
        const j = await api({ action: 'query', prop: 'imageinfo', iiprop: 'size|url|mime', titles: list.slice(i, i + 50).map(f => 'File:' + f).join('|') });
        for (const p of j.query.pages) {
          const ii = p.imageinfo && p.imageinfo[0]; if (!ii) continue;
          const ar = ii.width / ii.height, ar0 = x.ow / x.oh;
          const big = Math.max(ii.width, ii.height);
          if (Math.abs(ar / ar0 - 1) > 0.12) continue;          // другие пропорции — скорее всего не то (рама, деталь, зал)
          if (big < Math.max(1.5 * L(x), 1280)) continue;
          cands.push({ file: p.title.replace(/^File:/, ''), w: ii.width, h: ii.height, url: ii.url.split("?")[0], mime: ii.mime, inP18: (wd[x.qid] || {}).p18?.includes(p.title.replace(/^File:/, '')) });
        }
        await sleep(500);
      }
      cands.sort((a, b) => (b.inP18 - a.inP18) || (Math.max(b.w, b.h) - Math.max(a.w, a.h)));
      if (cands.length) res[x.k + ':' + x.id] = { t: x.t, a: x.a, cur: L(x), best: cands[0], others: cands.slice(1, 4) };
    } catch (e) { console.log('\n', x.t, e.message); }
    done.add(x.k + ':' + x.id);
    fs.writeFileSync(OUT, JSON.stringify(res, null, 1)); fs.writeFileSync(DONE, JSON.stringify([...done]));
    process.stdout.write(`\r${n}/${todo.length} найдено ${Object.keys(res).length}   `);
  }
  console.log('\nготово, найдено крупнее:', Object.keys(res).length);
})();
