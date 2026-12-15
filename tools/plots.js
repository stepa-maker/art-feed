// Раздел «Сюжет» из русской Википедии → plots.json ({id: текст})
// Берём из статьи разделы про то, что изображено: «Сюжет», «Описание», «Интерпретации» и т.п.
const fs = require('fs'), crypto = require('crypto');
const { WORKS } = require('../works.js');
const { AUTO } = require('../auto.js');
const UA = 'ArtFeedPersonal/0.1 (personal learning app; node fetch)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CACHE = __dirname + '/cache';
async function get(url) {
  const key = crypto.createHash('md5').update(url).digest('hex');
  const f = `${CACHE}/${key}.json`;
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  for (let i = 0; i < 10; i++) {
    await sleep(1200);
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      const t = await r.text();
      if (t.trim().startsWith('{')) { const j = JSON.parse(t); if (!j.error) { fs.writeFileSync(f, t); return j; } }
      process.stderr.write('429 ');
    } catch (e) { process.stderr.write('E '); }
    await sleep(15000 * (i + 1));
  }
  return null;
}
// Статья целиком из REST API (отдаётся из кэша, лимиты мягче, чем у api.php)
async function rest(title) {
  const url = 'https://ru.wikipedia.org/api/rest_v1/page/html/' + encodeURIComponent(title.replace(/ /g, '_')) + '?redirect=true';
  const key = crypto.createHash('md5').update(url).digest('hex');
  const f = `${CACHE}/${key}.html`;
  if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8');
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA } });
      if (r.status === 404) return null;
      if (r.ok) { const t = await r.text(); fs.writeFileSync(f, t); await sleep(1200); return t; }
      process.stderr.write(r.status + ' ');
    } catch (e) { process.stderr.write('E '); }
    await sleep(5000 * (i + 1));
  }
  return null;
}
function htmlToText(h) {
  h = h.replace(/<(style|script|figure|figcaption)[\s\S]*?<\/\1>/g, '');
  for (let i = 0; i < 4; i++) h = h.replace(/<table(?:(?!<table)[\s\S])*?<\/table>/g, '');
  h = h.replace(/<sup[^>]*class="[^"]*(mw-ref|reference|noprint)[^"]*"[\s\S]*?<\/sup>/g, '')
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/g, '\n== $1 ==\n').replace(/<h3[^>]*>([\s\S]*?)<\/h3>/g, '\n=== $1 ===\n').replace(/<h4[^>]*>([\s\S]*?)<\/h4>/g, '\n==== $1 ====\n')
    .replace(/<\/p>|<\/li>|<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n));
  return h.replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n');
}
const api = (host, p) => get(`https://${host}/w/api.php?` + new URLSearchParams({ format: 'json', formatversion: '2', ...p }));

const GOOD = /^(детали|идентификац|композиция, иконограф|символик|анализ|сюжет|описание|содержание|изображ|что изображ|кто изображ|персонаж|иконограф|интерпретац|трактовк|толкован|символ|тема|модел|история сюжета|библейский сюжет|мифологический сюжет|сцена|героин|герой)/i;
const BAD = /(провенанс|история картины|выставк|литератур|примечан|ссылк|см\. также|источник|судьба|реставрац|в культуре|в искусстве|копии|галерея|аукцион|кража|похищен|создание|техника|приобретен)/i;

function pick(text) {
  const parts = text.split(/\n(?===+[^=])/);
  const keep = [];
  for (const p of parts) {
    const m = p.match(/^(=+)\s*(.+?)\s*=+/);
    if (!m) continue;
    const head = m[2];
    if (!GOOD.test(head) || BAD.test(head)) continue;
    let body = p.replace(/^=+.*?=+\s*/, '').replace(/\n=+[^\n]*=+\n?/g, '\n').replace(/\u0301/g, '').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
    if (body.length > 60) keep.push(body);
  }
  if (!keep.length) return null;
  const all = keep.join('\n');
  const sents = all.match(/[^.!?…]+(?:[.!?…]+[»"]?|$)/g) || [all];
  let out = '';
  for (const s of sents) { if ((out + s).length > 1500 && out.length > 400) break; out += s; }
  return out.replace(/\s*\[\d+\]/g, '').replace(/ \n/g, '\n').trim();
}

(async () => {
  // ru-названия: у авто-работ они уже есть; у ручных en-статей ищем ru-версию
  const targets = AUTO.filter(w => w.w.startsWith('ru:') && !/Фотограф/.test(w.m)).sort((a, b) => b.n - a.n).map(w => ({ id: w.id, ru: w.w.slice(3) }));
  for (const w of WORKS.filter(w => w.w.startsWith('ru:'))) targets.unshift({ id: w.id, ru: w.w.slice(3) });
  const enW = WORKS.filter(w => w.w.startsWith('en:'));
  for (let i = 0; i < enW.length; i += 20) {
    const ch = enW.slice(i, i + 20);
    const j = await api('en.wikipedia.org', { action: 'query', titles: ch.map(w => w.w.slice(3)).join('|'), redirects: '1', prop: 'langlinks', lllang: 'ru', lllimit: '500' });
    const map = {}; for (const r of [...(j.query.normalized || []), ...(j.query.redirects || [])]) map[r.from] = r.to;
    for (const w of ch) { let t = w.w.slice(3); t = map[map[t] || t] || map[t] || t; const p = j.query.pages.find(p => p.title === t); if (p && p.langlinks) targets.push({ id: w.id, ru: p.langlinks[0].title }); }
  }
  const MANUAL = JSON.parse(fs.readFileSync(__dirname + '/plots-manual.json', 'utf8'));
  const out = fs.existsSync(__dirname + '/../plots.json') ? JSON.parse(fs.readFileSync(__dirname + '/../plots.json', 'utf8')) : {};
  let done = 0, found = 0;
  for (const t of targets) {
    const html = await rest(t.ru);
    const txt = html && pick(htmlToText(html));
    if (txt) { out[t.id] = txt; found++; }
    if (++done % 50 === 0) { console.log(done, '/', targets.length, 'с сюжетом', found); fs.writeFileSync(__dirname + '/../plots.json', JSON.stringify({ ...out, ...MANUAL })); }
  }
  fs.writeFileSync(__dirname + '/../plots.json', JSON.stringify({ ...out, ...MANUAL }));
  console.log('готово', done, 'с сюжетом', Object.keys(out).length);
})();
