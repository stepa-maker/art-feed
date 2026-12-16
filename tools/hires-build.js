// Шаг 4: собирает ../hires.js — { id: { src?, hi, hl } }.
// src — замена картинки в ленте (только если нашли версию крупнее), hi — максимальная версия для просмотра с зумом,
// hl — её длинная сторона. Замены, забракованные при просмотре глазами, — в hires-reject.json (["auto:Q123:wikiart", ...]).
const fs = require('fs');
const M = require('./hires-meta.json');
const load = f => fs.existsSync(__dirname + '/' + f) ? require('./' + f) : {};
const C = load('hires-commons.json'), W = load('hires-wikiart.json'), MU = load('hires-museums.json');
const REJECT = new Set(fs.existsSync(__dirname + '/hires-reject.json') ? require('./hires-reject.json') : []);
const long = (w, h) => Math.max(w, h);

function thumb(orig, px, tif) {
  const base = orig.replace('/wikipedia/commons/', '/wikipedia/commons/thumb/'), name = base.split('/').pop();
  return tif ? `${base}/lossy-page1-${px}px-${name}.jpg` : `${base}/${px}px-${name}`;
}
// Википедия отдаёт превью только стандартных ширин (1280, 1920, 3840…), и не шире оригинала
function commons(orig, w, h, mime) {
  const tif = /tiff/.test(mime || '') || /\.tiff?$/i.test(orig), png = /png/.test(mime || '');
  const L = long(w, h), r = { src: w > 1280 ? thumb(orig, 1280, tif) : tif ? thumb(orig, w > 960 ? 960 : 500, true) : orig };
  if (w > 3840) Object.assign(r, { hi: thumb(orig, 3840, tif), hl: Math.round(L * 3840 / w) });
  else if (tif || (png && L > 2600)) { if (w > 1920) Object.assign(r, { hi: thumb(orig, 1920, tif), hl: Math.round(L * 1920 / w) }); }
  else if (w > 1280) Object.assign(r, { hi: orig, hl: L });
  return r;
}
function wikiart(url, w, h) {
  url = encodeURI(decodeURI(url)); // в адресах WikiArt бывают буквы с диакритикой
  const L = long(w, h);
  return { src: L > 2000 ? url + '!HD.jpg' : url, hi: url, hl: L };
}
const origOf = src => {
  const m = src.match(/^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?([0-9a-f]\/[0-9a-f]{2}\/[^/?]+)/);
  return m && 'https://upload.wikimedia.org/wikipedia/commons/' + m[1];
};

const out = {}, stat = { commons: 0, wikiart: 0, met: 0, goskatalog: 0, hiOnly: 0 };
// фото последними: у них приоритет над тем же Q-номером в общем каталоге
const keys = Object.keys(M).sort((a, b) => (a.startsWith('photo:') ? 1 : 0) - (b.startsWith('photo:') ? 1 : 0));
for (const key of keys) {
  const x = M[key], cur = long(x.ow, x.oh);
  const cands = [];
  if (C[key] && !REJECT.has(key + ':commons')) { const b = C[key].best; cands.push({ L: long(b.w, b.h), how: 'commons', r: () => commons(b.url, b.w, b.h, b.mime) }); }
  if (W[key] && !REJECT.has(key + ':wikiart')) { const b = W[key].best; cands.push({ L: long(b.w, b.h), how: 'wikiart', r: () => wikiart(b.url, b.w, b.h) }); }
  if (MU[key] && !REJECT.has(key + ':' + MU[key].best.src)) { const b = MU[key].best; cands.push({ L: long(b.w, b.h), how: b.src, r: () => ({ src: b.url, hi: b.url, hl: long(b.w, b.h) }) }); }
  cands.sort((a, b) => b.L - a.L);
  if (cands.length && cands[0].L > cur) { out[x.id] = cands[0].r(); stat[cands[0].how]++; continue; }
  // Замены нет — даём просмотрщику максимальную версию текущего файла
  const orig = x.wiki === 'commons' && origOf(x.src);
  if (orig) { const r = commons(orig, x.ow, x.oh, x.mime); if (r.hi) { out[x.id] = { hi: r.hi, hl: r.hl }; stat.hiOnly++; } }
}
fs.writeFileSync(__dirname + '/../hires.js', '// Картинки получше и максимальные версии для зума (tools/hires-build.js)\nconst HIRES = ' + JSON.stringify(out) + ';\n');
console.log('замен с Викисклада', stat.commons, 'с WikiArt', stat.wikiart, 'из Met', stat.met, 'из Госкаталога', stat.goskatalog, '; только зум крупнее', stat.hiOnly, '; всего', Object.keys(out).length);
