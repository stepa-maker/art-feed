// Шаг 3: ищем крупную версию на WikiArt (там есть и современное искусство, которого нет на Викискладе).
// С номером WikiArt из Wikidata (P6002) — читаем страницу работы; без него — поиск по английскому названию + автору,
// принимаем только если совпал автор и пропорции.
const fs = require('fs');
const UA = 'ArtFeedPersonal/0.1 (personal learning app)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const M = require('./hires-meta.json');
const L = x => Math.max(x.ow || 0, x.oh || 0);
const LIMIT = +process.argv[2] || 2000;
async function wd(params) { // Wikidata: при отказе ждём и повторяем
  for (let i = 0; i < 8; i++) { const j = await fetchT('https://www.wikidata.org/w/api.php?' + new URLSearchParams(params), true); if (j && j.entities) return j; await sleep(15000); }
  throw new Error('Wikidata не отвечает');
}
async function fetchT(url, json, tries = 5) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA } });
    if (r.status === 429 || r.status >= 500) { await sleep(6000 * (i + 1)); continue; }
    if (!r.ok) return null;
    return json ? r.json().catch(() => null) : r.text();
  }
  return null;
}
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const words = s => new Set(norm(s).split(' ').filter(w => w.length > 2 && !['the', 'and', 'with', 'von', 'van', 'der', 'del', 'des', 'les', 'for'].includes(w)));
const overlap = (a, b) => { const A = words(a), B = words(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size); };

(async () => {
  const todo = Object.values(M).filter(x => L(x) < LIMIT && x.k !== 'photo');
  // Английские названия работ и имена авторов
  const lab = {}, creators = {};
  for (let i = 0; i < todo.length; i += 50) {
    const ids = [...new Set(todo.slice(i, i + 50).map(x => x.qid))];
    const j = await wd({ action: 'wbgetentities', format: 'json', ids: ids.join('|'), props: 'labels|claims', languages: 'en' });
    for (const [q, e] of Object.entries(j.entities || {})) {
      lab[q] = { t: e.labels?.en?.value, cr: (e.claims?.P170 || []).map(s => s.mainsnak.datavalue?.value?.id).filter(Boolean) };
      for (const c of lab[q].cr) creators[c] = null;
    }
    await sleep(800);
  }
  const cids = Object.keys(creators);
  for (let i = 0; i < cids.length; i += 50) {
    const j = await wd({ action: 'wbgetentities', format: 'json', ids: cids.slice(i, i + 50).join('|'), props: 'labels', languages: 'en' });
    for (const [q, e] of Object.entries(j.entities || {})) creators[q] = e.labels?.en?.value;
    await sleep(800);
  }

  const res = {}; let n = 0;
  for (const x of todo) {
    n++;
    const info = lab[x.qid] || {}, artist = (info.cr || []).map(c => creators[c]).filter(Boolean)[0];
    const ar0 = x.ow / x.oh;
    let best = null;
    if (x.wikiart && x.wikiart.includes('/')) {
      const html = await fetchT('https://www.wikiart.org/en/' + x.wikiart, false);
      if (html) {
        const re = /src="(https:\/\/uploads\d*\.wikiart\.org\/[^"]+?)!Large\.jpg"[^>]*?data-max-resolution="(\d+)x(\d+)px"/g; let m;
        while ((m = re.exec(html))) {
          const w = +m[2], h = +m[3];
          if (!best || w * h > best.w * best.h) best = { url: m[1], w, h, how: 'id' };
        }
      }
    } else if (info.t && artist) {
      const arr = await fetchT('https://www.wikiart.org/en/search/' + encodeURIComponent(info.t + ' ' + artist) + '/1?json=2', true);
      for (const p of (Array.isArray(arr) ? arr : [])) {
        if (overlap(p.artistName, artist) < 0.5 || overlap(p.title, info.t) < 0.6) continue;
        if (!best || p.width * p.height > best.w * best.h) best = { url: p.image.replace(/!Large\.jpg$/, ''), w: p.width, h: p.height, how: 'search', title: p.title, artist: p.artistName };
      }
    }
    if (best && Math.abs((best.w / best.h) / ar0 - 1) <= 0.12 && Math.max(best.w, best.h) >= Math.max(1.4 * L(x), 1000))
      res[x.k + ':' + x.id] = { t: x.t, a: x.a, en: info.t, artist, cur: L(x), best };
    process.stdout.write(`\r${n}/${todo.length} найдено ${Object.keys(res).length}   `);
    await sleep(1200);
  }
  fs.writeFileSync(__dirname + '/hires-wikiart.json', JSON.stringify(res, null, 1));
  console.log('\nготово, найдено крупнее:', Object.keys(res).length);
})();
