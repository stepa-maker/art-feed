// Доп. ракурсы для скульптур: категория Викисклада (P373) → несколько разных фото → gallery.js
const fs = require('fs'), crypto = require('crypto');
const { AUTO } = require('../auto.js');
const UA = 'ArtFeedPersonal/0.1 (personal learning app; node fetch)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CACHE = __dirname + '/cache';
async function get(url, opts = {}) {
  const f = `${CACHE}/${crypto.createHash('md5').update(url + (opts.body || '')).digest('hex')}.json`;
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  for (let i = 0; i < 8; i++) {
    try {
      const r = await fetch(url, { ...opts, headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json, application/json', ...(opts.headers || {}) } });
      const t = await r.text();
      if (t.trim().startsWith('{')) { const j = JSON.parse(t); if (!j.error) { fs.writeFileSync(f, t); return j; } }
    } catch (e) {}
    await sleep(5000 * (i + 1));
  }
  throw new Error('failed ' + url.slice(0, 150));
}
const api = (host, p) => get(`https://${host}/w/api.php?` + new URLSearchParams({ format: 'json', formatversion: '2', ...p }));
const sparql = q => get('https://query.wikidata.org/sparql', { method: 'POST', body: new URLSearchParams({ query: q }).toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });

const CURATED = { teresa: 'en:Ecstasy of Saint Teresa', mukhina: 'en:Worker and Kolkhoz Woman', balloondog: 'en:Balloon Dog', shark: 'en:The Physical Impossibility of Death in the Mind of Someone Living' };
const BAD = /(label|cartel|infotafel|drawing|engraving|gravure|illustration|litho|postcard|ansichtskarte|carte postale|fortepan|brockhaus|meyers|book|page \d|scan|press|conference|visit|ceremony|opening|medvedev|putin|president|minister|comic|star trail|milky|aerial|luftbild|night sky|crowd|protest|demonstration|tourist|selfie|construction|restoration works|plaque|inscription|tafel|schild|signage|sign[ _.]|map|plan\b|plan[ _.]|drawing|sketch|postcard|stamp|coin|banknote|ticket|poster|logo|diagram|letter|text|label|beschriftung|panneau|cartel|placa|lapide|табличк|надпис|марка|открытк|\.svg|\.tif|\.pdf|\.gif|\.png|\.webp)/i;

(async () => {
  const items = AUTO.filter(x => /^(Скульптура|Рельеф)/.test(x.m)).map(x => ({ id: x.id, q: x.id, main: decodeURIComponent(x.src.split('/').pop()).replace(/^\d+px-/, '') }));
  for (const [id, w] of Object.entries(CURATED)) {
    const j = await api(`${w.slice(0, 2)}.wikipedia.org`, { action: 'query', titles: w.slice(3), redirects: '1', prop: 'pageprops', ppprop: 'wikibase_item' });
    const p = j.query.pages[0]; if (p.pageprops) items.push({ id, q: p.pageprops.wikibase_item, main: '' });
  }
  // Категории Викисклада
  const cats = {};
  for (let i = 0; i < items.length; i += 150) {
    const vals = items.slice(i, i + 150).map(x => 'wd:' + x.q).join(' ');
    const j = await sparql(`SELECT ?i ?cat WHERE { VALUES ?i { ${vals} } ?i wdt:P373 ?cat }`);
    for (const b of j.results.bindings) cats[b.i.value.split('/').pop()] = b.cat.value;
    await sleep(1500);
  }
  console.log('скульптур', items.length, 'с категорией', Object.keys(cats).length);
  const out = {};
  let n = 0;
  for (const x of items) {
    const cat = cats[x.q]; if (!cat) continue;
    const j = await api('commons.wikimedia.org', { action: 'query', generator: 'categorymembers', gcmtitle: 'Category:' + cat, gcmtype: 'file', gcmlimit: '100', prop: 'imageinfo', iiprop: 'url|size|mime', iiurlwidth: '1280' });
    const files = ((j.query && j.query.pages) || [])
      .filter(p => p.imageinfo && p.imageinfo[0].mime === 'image/jpeg' && !BAD.test(p.title))
      .map(p => ({ t: p.title.replace(/^File:/, ''), ii: p.imageinfo[0] }))
      .filter(f => Math.min(f.ii.width, f.ii.height) >= 800 && f.t.replace(/ /g, '_') !== x.main.replace(/ /g, '_'))
      .sort((a, b) => a.t.localeCompare(b.t));
    // Берём до 7 фото, равномерно по списку — так попадают разные авторы и ракурсы
    const k = Math.min(7, files.length), pick = [];
    for (let m = 0; m < k; m++) pick.push(files[Math.floor(m * files.length / k)]);
    if (pick.length) out[x.id] = pick.map(f => (f.ii.width > 1280 ? f.ii.thumburl : f.ii.url).replace(/\?.*$/, ''));
    if (++n % 25 === 0) console.log(n, '…');
    await sleep(700);
  }
  // Ручная правка: Родина-мать — крупные планы вместо дальних видов
  const RM = JSON.parse(fs.readFileSync(__dirname + '/rm2.json', 'utf8')).map(x => x[1]);
  out.Q1601986 = [37, 38, 40, 44, 36, 47, 31, 1].map(i => RM[i]);
  fs.writeFileSync(__dirname + '/../gallery.js', '// Доп. ракурсы скульптур с Викисклада (tools/gallery.js)\nconst GALLERY = ' + JSON.stringify(out) + ';\n');
  const tot = Object.values(out).reduce((a, b) => a + b.length, 0);
  console.log('готово: работ с ракурсами', Object.keys(out).length, 'фото', tot);
})();
