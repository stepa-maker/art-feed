// Получает ссылки на картинки из Википедии для каждой работы → images.js
const { WORKS } = require('../works.js');
const fs = require('fs');
const UA = 'ArtFeedPersonal/0.1 (personal learning app; node fetch)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function q(lang, params) {
  const u = `https://${lang}.wikipedia.org/w/api.php?` + new URLSearchParams({ format: 'json', formatversion: '2', maxlag: '5', ...params });
  for (let i = 0; i < 6; i++) {
    const r = await fetch(u, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA } });
    const t = await r.text();
    if (t.startsWith('{')) return JSON.parse(t);
    await sleep(3000 * (i + 1));
  }
  throw new Error('rate limited');
}
(async () => {
  const prev = fs.existsSync(__dirname + '/../images.js') ? JSON.parse(fs.readFileSync(__dirname + '/../images.js', 'utf8').replace(/^const IMAGES = /, '').replace(/;\s*$/, '')) : {};
  const out = {}, bad = [];
  // Явно указанные файлы (f) — через imageinfo
  for (const w of WORKS.filter(w => w.f)) {
    const j = await q('en', { action: 'query', titles: 'File:' + w.f, prop: 'imageinfo', iiprop: 'url|size', iiurlwidth: '1280' });
    const p = j.query.pages[0], ii = p.imageinfo && p.imageinfo[0];
    if (!ii) { bad.push(`${w.id}\tFILE ${w.f}\tMISSING`); continue; }
    const thumb = ii.width > 1280;
    out[w.id] = { src: (thumb ? ii.thumburl : ii.url).replace(/\?utm_.*$/, ''), w: thumb ? ii.thumbwidth : ii.width, h: thumb ? ii.thumbheight : ii.height, file: w.f };
    await sleep(800);
  }
  for (const lang of ['en', 'ru']) {
    const list = WORKS.filter(w => !w.f && w.w.startsWith(lang + ':'));
    for (let i = 0; i < list.length; i += 20) {
      const chunk = list.slice(i, i + 20);
      const j = await q(lang, { action: 'query', titles: chunk.map(w => w.w.slice(3)).join('|'), redirects: '1', prop: 'pageimages', piprop: 'thumbnail|name', pithumbsize: '1280', pilicense: 'any', pilimit: '50' });
      const map = {};
      for (const n of (j.query.normalized || [])) map[n.from] = n.to;
      for (const n of (j.query.redirects || [])) map[map[n.from] || n.from] = n.to, map[n.from] = n.to;
      for (const w of chunk) {
        let t = w.w.slice(3); t = map[t] || t; t = map[t] || t;
        const p = j.query.pages.find(p => p.title === t);
        if (!p || p.missing || !p.thumbnail) { bad.push(`${w.id}\t${w.w}\t${!p ? '?' : p.missing ? 'MISSING' : 'NOIMG'}`); continue; }
        out[w.id] = { src: p.thumbnail.source, w: p.thumbnail.width, h: p.thumbnail.height, file: p.pageimage };
      }
      await sleep(1500);
    }
  }
  fs.writeFileSync(__dirname + '/../images.js', 'const IMAGES = ' + JSON.stringify(out, null, 1) + ';\n');
  console.log('ok', Object.keys(out).length, 'of', WORKS.length);
  console.log(bad.join('\n'));
  for (const [k, v] of Object.entries(out)) console.log(k, '|', v.file, v.w + 'x' + v.h);
})();
