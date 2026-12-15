// Знаменитые фотографии → tools/photo-raw.json (дальше photos-build собирает photos.js)
const fs = require('fs'), crypto = require('crypto');
const UA = 'ArtFeedPersonal/0.1 (personal learning app; node fetch)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CACHE = __dirname + '/cache';
async function get(url, opts = {}) {
  const key = crypto.createHash('md5').update(url + (opts.body || '')).digest('hex');
  const f = `${CACHE}/${key}.json`;
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  for (let i = 0; i < 10; i++) {
    await sleep(1500);
    try {
      const r = await fetch(url, { ...opts, headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json, application/json', ...(opts.headers || {}) } });
      const t = await r.text();
      if (t.trim().startsWith('{')) { const j = JSON.parse(t); if (!j.error) { fs.writeFileSync(f, t); return j; } }
      console.error('retry', r.status);
    } catch (e) { console.error('err', e.message); }
    await sleep(15000 * (i + 1));
  }
  throw new Error('failed ' + url.slice(0, 200));
}
const api = (host, p) => get(`https://${host}/w/api.php?` + new URLSearchParams({ format: 'json', formatversion: '2', ...p }));
const sparql = q => get('https://query.wikidata.org/sparql', { method: 'POST', body: new URLSearchParams({ query: q }).toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });

async function wikiInfo(host, titles) {
  const res = [];
  for (let i = 0; i < titles.length; i += 20) {
    const j = await api(host, { action: 'query', titles: titles.slice(i, i + 20).join('|'), redirects: '1', prop: 'pageprops|pageimages|langlinks', ppprop: 'wikibase_item', piprop: 'name', pilicense: 'any', lllang: host.startsWith('en') ? 'ru' : 'en', lllimit: '500' });
    for (const p of j.query.pages) res.push(p.missing ? { missing: p.title } : { title: p.title, q: p.pageprops && p.pageprops.wikibase_item, img: p.pageimage, ll: p.langlinks && p.langlinks[0] && p.langlinks[0].title });
  }
  return res;
}
async function extracts(host, titles) {
  const out = {};
  for (let i = 0; i < titles.length; i += 20) {
    const j = await api(host, { action: 'query', titles: titles.slice(i, i + 20).join('|'), prop: 'extracts', exintro: '1', explaintext: '1', exlimit: '20' });
    for (const p of j.query.pages) out[p.title] = p.extract;
  }
  return out;
}
async function imageUrls(host, files) {
  const out = {};
  for (let i = 0; i < files.length; i += 40) {
    const j = await api(host, { action: 'query', titles: files.slice(i, i + 40).map(f => 'File:' + f).join('|'), prop: 'imageinfo', iiprop: 'url|size', iiurlwidth: '1280' });
    const norm = {}; for (const r of (j.query.normalized || [])) norm[r.to] = r.from;
    for (const p of j.query.pages) { const ii = p.imageinfo && p.imageinfo[0]; if (!ii) continue; const th = ii.width > 1280 && ii.thumburl; out[(norm[p.title] || p.title).slice(5)] = { src: (th ? ii.thumburl : ii.url).replace(/\?.*$/, ''), iw: th ? ii.thumbwidth : ii.width, ih: th ? ii.thumbheight : ii.height }; }
  }
  return out;
}

(async () => {
  const probe = JSON.parse(fs.readFileSync(__dirname + '/photo-probe.json', 'utf8'));
  const en = fs.readFileSync(__dirname + '/photo-en.txt', 'utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const ruI = await wikiInfo('ru.wikipedia.org', probe.map(x => x.t));
  const enI = await wikiInfo('en.wikipedia.org', en);
  console.log('нет en-статьи:', enI.filter(x => x.missing).map(x => x.missing).join(' | '));
  const by = new Map();
  for (const x of ruI) if (x.q) by.set(x.q, { q: x.q, ru: x.title, en: x.ll, ruImg: x.img });
  for (const x of enI) if (x.q) { const o = by.get(x.q) || { q: x.q }; o.en = x.title; if (x.ll) o.ru = o.ru || x.ll; o.enImg = x.img; by.set(x.q, o); }
  const all = [...by.values()];
  // ru-картинки для тех, у кого ru-статья найдена через en
  const needRu = all.filter(x => x.ru && !x.ruImg).map(x => x.ru);
  for (const x of await wikiInfo('ru.wikipedia.org', needRu)) { const o = all.find(o => o.ru === x.title); if (o) o.ruImg = x.img; }
  const qs = all.map(x => x.q); const meta = {};
  for (let i = 0; i < qs.length; i += 60) {
    const j = await sparql(`SELECT ?i ?n (SAMPLE(?img) AS ?p18) (SAMPLE(?cL) AS ?cr) (SAMPLE(?cE) AS ?cre) (SAMPLE(?d) AS ?date) WHERE {
      VALUES ?i { ${qs.slice(i, i + 60).map(q => 'wd:' + q).join(' ')} }
      ?i wikibase:sitelinks ?n.
      OPTIONAL { ?i wdt:P18 ?img }
      OPTIONAL { ?i wdt:P170 ?c. OPTIONAL { ?c rdfs:label ?cL. FILTER(LANG(?cL)="ru") } OPTIONAL { ?c rdfs:label ?cE. FILTER(LANG(?cE)="en") } }
      OPTIONAL { { ?i wdt:P571 ?d } UNION { ?i wdt:P577 ?d } UNION { ?i wdt:P585 ?d } }
    } GROUP BY ?i ?n`);
    for (const b of j.results.bindings) meta[b.i.value.split('/').pop()] = { n: +b.n.value, p18: b.p18 && decodeURIComponent(b.p18.value.split('/').pop()), cr: b.cr && b.cr.value, cre: b.cre && b.cre.value, date: b.date && b.date.value };
  }
  const ruEx = await extracts('ru.wikipedia.org', all.filter(x => x.ru).map(x => x.ru));
  const enEx = await extracts('en.wikipedia.org', all.filter(x => x.en).map(x => x.en));
  for (const x of all) Object.assign(x, meta[x.q] || {}, { ruEx: x.ru && ruEx[x.ru], enEx: x.en && enEx[x.en] });
  // Картинка: P18 (Commons) → картинка ru-статьи → картинка en-статьи (там бывают несвободные фото)
  const commons = await imageUrls('commons.wikimedia.org', all.map(x => x.p18 || x.ruImg || x.enImg).filter(Boolean));
  const ruLocal = await imageUrls('ru.wikipedia.org', all.filter(x => x.ruImg && !commons[x.ruImg]).map(x => x.ruImg));
  const enLocal = await imageUrls('en.wikipedia.org', all.filter(x => x.enImg && !commons[x.enImg]).map(x => x.enImg));
  for (const x of all) { x.img = (x.p18 && commons[x.p18]) || (x.ruImg && (commons[x.ruImg] || ruLocal[x.ruImg])) || (x.enImg && (commons[x.enImg] || enLocal[x.enImg])) || null; }
  fs.writeFileSync(__dirname + '/photo-raw.json', JSON.stringify(all, null, 1));
  console.log('всего', all.length, 'с картинкой', all.filter(x => x.img).length, 'с ru-статьёй', all.filter(x => x.ruEx).length);
  console.log('без картинки:', all.filter(x => !x.img).map(x => x.ru || x.en).join(' | '));
  console.log('без ru:', all.filter(x => !x.ruEx).map(x => x.en).join(' | '));
})();
