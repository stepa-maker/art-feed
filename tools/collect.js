// Собирает большой каталог из Wikidata + русской Википедии → auto.js
// Картинка берётся из свойства P18 самого произведения (это изображение работы, а не статьи).
const fs = require('fs');
const crypto = require('crypto');
const { WORKS } = require('../works.js');
const UA = 'ArtFeedPersonal/0.1 (personal learning app; node fetch)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CACHE = __dirname + '/cache';
if (!fs.existsSync(CACHE)) fs.mkdirSync(CACHE);

async function get(url, opts = {}) {
  const key = crypto.createHash('md5').update(url + (opts.body || '')).digest('hex');
  const f = `${CACHE}/${key}.json`;
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  for (let i = 0; i < 8; i++) {
    try {
      const r = await fetch(url, { ...opts, headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json, application/json', ...(opts.headers || {}) } });
      const t = await r.text();
      if (t.trim().startsWith('{')) { const j = JSON.parse(t); if (!j.error) { fs.writeFileSync(f, t); return j; } }
      console.error('retry', r.status, t.slice(0, 120));
    } catch (e) { console.error('err', e.message); }
    await sleep(5000 * (i + 1));
  }
  throw new Error('failed ' + url.slice(0, 200));
}
const sparql = q => get('https://query.wikidata.org/sparql', { method: 'POST', body: new URLSearchParams({ query: q }).toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
const api = (host, p) => get(`https://${host}/w/api.php?` + new URLSearchParams({ format: 'json', formatversion: '2', ...p }));

// Виды искусства: [QID, подпись, сколько брать, минимум языковых версий]
const TYPES = [
  ['Q3305213', 'Живопись', 900, 6],
  ['Q132137', 'Икона', 120, 2],
  ['Q134194', 'Фреска', 120, 2],
  ['Q219423', 'Монументальная роспись', 60, 3],
  ['Q133067', 'Мозаика', 60, 2],
  ['Q860861', 'Скульптура', 200, 6],
  ['Q179700', 'Скульптура', 200, 8],
  ['Q245117', 'Рельеф', 50, 3],
  ['Q11060274', 'Гравюра', 80, 3],
  ['Q18218093', 'Гравюра на дереве', 60, 2],
  ['Q11835431', 'Гравюра', 60, 2],
  ['Q429785', 'Плакат', 80, 2],
  ['Q48498', 'Рукопись с миниатюрами', 60, 4],
  ['Q93184', 'Рисунок', 60, 3],
  ['Q184296', 'Гобелен', 30, 3],
  ['Q125191', 'Фотография', 60, 4],
];

function q(type, limit, min) {
  return `SELECT ?i ?title ?img ?n (SAMPLE(?c) AS ?cr) (SAMPLE(?cL) AS ?creator) (SAMPLE(?inc) AS ?date) (SAMPLE(?mL) AS ?mov) (SAMPLE(?colL) AS ?coll) WHERE {
  ?a schema:isPartOf <https://ru.wikipedia.org/>; schema:about ?i; schema:name ?title.
  ?i wdt:P31 wd:${type}; wdt:P18 ?img; wikibase:sitelinks ?n. FILTER(?n >= ${min})
  OPTIONAL { ?i wdt:P170 ?c. OPTIONAL { ?c rdfs:label ?cL. FILTER(LANG(?cL)="ru") } }
  OPTIONAL { ?i wdt:P571 ?inc }
  OPTIONAL { ?i wdt:P135 ?m. ?m rdfs:label ?mL. FILTER(LANG(?mL)="ru") }
  OPTIONAL { ?i wdt:P195 ?col. ?col rdfs:label ?colL. FILTER(LANG(?colL)="ru") }
} GROUP BY ?i ?title ?img ?n`;
}

function eraOf(year, type) {
  if (type === 'Икона' && year < 1700) return 'byz';
  if (year < 500) return 'anc';
  if (year < 1400) return 'med';
  if (year < 1530) return 'ren';
  if (year < 1700) return 'bar';
  if (year < 1800) return 'c18';
  if (year < 1863) return 'c19';
  if (year < 1900) return 'imp';
  if (year < 1907) return 'mod';
  if (year < 1936) return 'avg';
  if (year < 1960) return 'c20';
  return 'now';
}
function yearText(v) {
  if (!v) return null;
  const m = v.match(/^(-?)0*(\d+)-/); if (!m) return null;
  const y = +m[2] * (m[1] ? -1 : 1);
  return { y, t: y < 0 ? `${-y} до н. э.` : `${y}` };
}
const cleanTitle = t => t.replace(/\s*\((картина|фреска|икона|скульптура|гравюра|плакат|статуя|мозаика|рисунок|фотография)[^)]*\)\s*$/i, '').replace(/\s*\([^)]*\)\s*$/, '');

function story(ex) {
  if (!ex) return null;
  let t = ex.replace(/\s*\([^()]*\)/g, '').replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
  const sents = t.match(/[^.!?]+(?:[.!?]+|$)/g) || [t];
  let out = '';
  for (const s of sents) { if ((out + s).length > 520 && out) break; out += s; }
  return out.trim();
}

(async () => {
  // Q-номера уже вручную описанных работ, чтобы не дублировать
  const curatedQ = new Set();
  for (const lang of ['en', 'ru']) {
    const list = WORKS.filter(w => w.w.startsWith(lang + ':')).map(w => w.w.slice(3));
    for (let i = 0; i < list.length; i += 40) {
      const j = await api(`${lang}.wikipedia.org`, { action: 'query', titles: list.slice(i, i + 40).join('|'), redirects: '1', prop: 'pageprops', ppprop: 'wikibase_item' });
      for (const p of j.query.pages) if (p.pageprops) curatedQ.add(p.pageprops.wikibase_item);
      await sleep(800);
    }
  }
  const items = new Map();
  for (const [type, label, limit, min] of TYPES) {
    const j = await sparql(q(type, limit, min));
    let n = 0;
    const rows = j.results.bindings.sort((x, y) => +y.n.value - +x.n.value);
    for (const b of rows) {
      if (n >= limit) break;
      const qid = b.i.value.split('/').pop();
      if (items.has(qid) || curatedQ.has(qid)) continue;
      const yt = yearText(b.date && b.date.value);
      if (!yt) continue;
      const anon = !b.cr || /Q4233718$/.test(b.cr.value);
      if (!anon && !b.creator) continue; // автор без русского имени
      items.set(qid, { qid, title: b.title.value, file: decodeURIComponent(b.img.value.split('/').pop()), n: +b.n.value, kind: label,
        a: anon ? null : (b.creator ? b.creator.value : null), year: yt.y, yt: yt.t, m: b.mov ? b.mov.value : null, coll: b.coll ? b.coll.value : null });
      n++;
    }
    console.log(label, type, '→', n);
    await sleep(2000);
  }
  const all = [...items.values()];
  console.log('всего кандидатов', all.length);

  // Тексты из русской Википедии
  for (let i = 0; i < all.length; i += 20) {
    const chunk = all.slice(i, i + 20);
    const j = await api('ru.wikipedia.org', { action: 'query', titles: chunk.map(x => x.title).join('|'), prop: 'extracts', exintro: '1', explaintext: '1', exlimit: '20', redirects: '1' });
    const norm = {}; for (const r of [...(j.query.normalized || []), ...(j.query.redirects || [])]) norm[r.from] = r.to;
    for (const x of chunk) { const t = norm[norm[x.title] || x.title] || norm[x.title] || x.title; const p = j.query.pages.find(p => p.title === t); x.ex = p && p.extract; }
    await sleep(600);
  }
  // Ссылки на картинки нужного размера
  for (let i = 0; i < all.length; i += 40) {
    const chunk = all.slice(i, i + 40);
    const j = await api('commons.wikimedia.org', { action: 'query', titles: chunk.map(x => 'File:' + x.file).join('|'), prop: 'imageinfo', iiprop: 'url|size', iiurlwidth: '1280' });
    const norm = {}; for (const r of (j.query.normalized || [])) norm[r.from] = r.to;
    for (const x of chunk) {
      const t = norm['File:' + x.file] || 'File:' + x.file;
      const p = j.query.pages.find(p => p.title === t); const ii = p && p.imageinfo && p.imageinfo[0];
      if (ii) { const th = ii.width > 1280; x.src = (th ? ii.thumburl : ii.url).replace(/\?.*$/, ''); x.w = th ? ii.thumbwidth : ii.width; x.h = th ? ii.thumbheight : ii.height; if (/\.(tiff?|pdf|djvu)$/i.test(x.src)) x.src = ii.thumburl ? ii.thumburl.replace(/\?.*$/, '') : null; }
    }
    await sleep(600);
  }
  const out = all.filter(x => x.src && x.ex && x.ex.length > 80 && x.w >= 300).map(x => ({
    id: x.qid, w: 'ru:' + x.title, t: cleanTitle(x.title), a: x.a, y: x.yt, e: eraOf(x.year, x.kind),
    m: [x.kind, x.m].filter(Boolean).join(' · '), s: story(x.ex), museum: x.coll, src: x.src, iw: x.w, ih: x.h, n: x.n,
  }));
  fs.writeFileSync(__dirname + '/../auto.js', '// Сгенерировано tools/collect.js из Wikidata и Википедии\nconst AUTO = ' + JSON.stringify(out) + ';\nif (typeof module !== "undefined") module.exports = { AUTO };\n');
  const byEra = {}; for (const x of out) byEra[x.e] = (byEra[x.e] || 0) + 1;
  console.log('итого', out.length, byEra);
})();
