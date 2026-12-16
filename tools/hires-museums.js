// Шаг 3б: музейные архивы — Метрополитен-музей (открытый доступ, оригиналы) и Госкаталог музейного фонда РФ.
// Met: по номеру из Wikidata (P3634) или поиск по английскому названию; принимаем, только если совпали автор и название.
// Госкаталог: поиск по русскому названию + фамилии автора; только живопись/графика/скульптура, автор должен совпасть.
// Размер картинки меряем по заголовку файла. Пишет hires-museums.json.
const fs = require('fs');
const UA = 'ArtFeedPersonal/0.1 (personal learning app)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const M = require('./hires-meta.json');
const L = x => Math.max(x.ow || 0, x.oh || 0);

async function req(url, opt = {}, kind = 'json', tries = 5) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { ...opt, headers: { 'User-Agent': UA, ...(opt.headers || {}) }, signal: AbortSignal.timeout(40000) });
      if (r.status === 429 || r.status >= 500) { await sleep(6000 * (i + 1)); continue; }
      if (!r.ok) return null;
      return kind === 'json' ? await r.json().catch(() => null) : Buffer.from(await r.arrayBuffer());
    } catch { await sleep(3000); }
  }
  return null;
}
// Размер JPEG/PNG по первым байтам
function imgSize(b) {
  if (!b || b.length < 30) return null;
  if (b[0] === 0x89 && b[1] === 0x50) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b[0] !== 0xFF || b[1] !== 0xD8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xFF) { i++; continue; }
    const m = b[i + 1], len = b.readUInt16BE(i + 2);
    if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}
const sizeOf = async url => imgSize(await req(url, { headers: { Range: 'bytes=0-262143' } }, 'buf'));

const norm = s => (s || '').toLowerCase().replace(/ё/g, 'е').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zа-я0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const STOP = new Set(['the', 'and', 'with', 'von', 'van', 'der', 'del', 'des', 'les', 'for', 'икона', 'божией', 'матери', 'картина']);
const words = s => new Set(norm(s).split(' ').filter(w => w.length > 2 && !STOP.has(w)));
const overlap = (a, b) => { const A = words(a), B = words(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size); };
const surname = a => { const p = norm(a).split(' ').filter(w => w.length > 2); return p[p.length - 1]; };

async function wd(params) {
  for (let i = 0; i < 8; i++) { const j = await req('https://www.wikidata.org/w/api.php?' + new URLSearchParams(params)); if (j && j.entities) return j; await sleep(15000); }
  throw new Error('Wikidata не отвечает');
}

(async () => {
  const todo = Object.values(M).filter(x => L(x) < 2000);
  const lab = {}, creators = {};
  for (let i = 0; i < todo.length; i += 50) {
    const j = await wd({ action: 'wbgetentities', format: 'json', ids: [...new Set(todo.slice(i, i + 50).map(x => x.qid))].join('|'), props: 'labels|claims', languages: 'en' });
    for (const [q, e] of Object.entries(j.entities)) { lab[q] = { t: e.labels?.en?.value, cr: (e.claims?.P170 || []).map(s => s.mainsnak.datavalue?.value?.id).filter(Boolean) }; for (const c of lab[q].cr) creators[c] = null; }
    await sleep(1000);
  }
  const cids = Object.keys(creators);
  for (let i = 0; i < cids.length; i += 50) {
    const j = await wd({ action: 'wbgetentities', format: 'json', ids: cids.slice(i, i + 50).join('|'), props: 'labels', languages: 'en' });
    for (const [q, e] of Object.entries(j.entities)) creators[q] = e.labels?.en?.value;
    await sleep(1000);
  }

  const res = {}; let n = 0;
  const ok = (x, s) => s && Math.abs((s.w / s.h) / (x.ow / x.oh) - 1) <= 0.12 && Math.max(s.w, s.h) >= Math.max(1.3 * L(x), 900);
  for (const x of todo) {
    n++;
    const info = lab[x.qid] || {}, artist = (info.cr || []).map(c => creators[c]).filter(Boolean)[0];
    const found = [];
    // — Met
    let ids = x.met ? [x.met] : [];
    if (!ids.length && info.t && artist) {
      const s = await req('https://collectionapi.metmuseum.org/public/collection/v1.1/search?' + new URLSearchParams({ q: info.t, hasImages: 'true', limit: '8' }));
      ids = (s && s.objectIDs || []).slice(0, 8);
    }
    for (const id of ids) {
      const o = await req('https://collectionapi.metmuseum.org/public/collection/v1/objects/' + id); await sleep(300);
      if (!o || !o.isPublicDomain || !o.primaryImage) continue;
      if (!x.met && (overlap(o.artistDisplayName, artist) < 0.5 || overlap(o.title, info.t) < 0.6)) continue;
      const s = await sizeOf(o.primaryImage);
      if (ok(x, s)) { found.push({ src: 'met', url: o.primaryImage, small: o.primaryImageSmall, w: s.w, h: s.h, title: o.title, artist: o.artistDisplayName }); break; }
    }
    // — Госкаталог (только для работ с русским названием в каталоге — все наши названия русские, ищем всегда)
    const sur = x.a ? surname(x.a) : '';
    const q = (x.t + (sur ? ' ' + sur : '')).slice(0, 120);
    const g = await req('https://goskatalog.ru/muzfo-rest/rest/exhibits/ext?' + new URLSearchParams({ statusIds: '6', publicationLimit: 'false', calcCountsType: '0', dirFields: 'desc', limit: '60', offset: '0', q, sortFields: 'id' }),
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '[]' });
    const cand = (g && g.objects || []).filter(o => [1, 2, 3].includes(o.typologyId) && o.mainImage && o.mainImage.code
      && overlap(o.name, x.t) >= 0.75 && !/копия|репродукц|открытк|марка|фотокопия|литография с|гравюра с/i.test(o.name)
      && (sur ? (o.authors || []).some(a => norm(a.name).includes(sur)) : true));
    let best = null;
    for (const o of cand.slice(0, 6)) {
      const url = 'https://goskatalog.ru/muzfo-imaginator/rest/images/original/' + o.mainImage.code;
      const s = await sizeOf(url); await sleep(300);
      if (ok(x, s) && (!best || s.w * s.h > best.w * best.h)) best = { src: 'goskatalog', url, w: s.w, h: s.h, title: o.name, artist: (o.authors || []).map(a => a.name).join(', '), museumId: o.museumId };
    }
    if (best) found.push(best);
    found.sort((a, b) => b.w * b.h - a.w * a.h);
    if (found.length) res[x.k + ':' + x.id] = { t: x.t, a: x.a, cur: L(x), best: found[0], others: found.slice(1) };
    process.stdout.write(`\r${n}/${todo.length} найдено ${Object.keys(res).length}   `);
    await sleep(800);
  }
  fs.writeFileSync(__dirname + '/hires-museums.json', JSON.stringify(res, null, 1));
  console.log('\nготово, найдено крупнее:', Object.keys(res).length);
})();
