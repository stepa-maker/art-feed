// Чистит plots.json от вики-мусора: шаблоны, ref, служебные плашки.
const fs = require('fs');
const P = JSON.parse(fs.readFileSync(__dirname + '/../plots.json', 'utf8'));
const M = JSON.parse(fs.readFileSync(__dirname + '/plots-manual.json', 'utf8'));
const JUNK = /\{\{|\}\}|<ref|<\/ref|&apos;|&quot;|"template"|"wt"|"href"|\[https?:|https?:\/\/|ISBN|Необходимо перенести|Стиль этой статьи|Вы можете помочь проекту|Эта статья|Этот раздел|не указан источник|источник не указан|Шаблон:|^Оригинальный текст|\\n/;
const out = {}; let dropped = 0, fixedP = 0;
for (const [k, v] of Object.entries(P)) {
  if (M[k]) { out[k] = M[k]; continue; }
  const paras = v.split('\n').map(p => p
    .replace(/\[\d+\]|\[[a-zа-я]\]|\[источник[^\]]*\]|\[уточнить[^\]]*\]|\[нет в источнике\]/gi, '')
    .replace(/\s{2,}/g, ' ').trim());
  const keep = paras.filter(p => p.length > 25 && !JUNK.test(p) && !/^(Источник|Литература|Ссылки)\b/.test(p));
  if (keep.length !== paras.length) fixedP++;
  let t = keep.join('\n').trim();
  if (t.length < 140) { dropped++; continue; }
  out[k] = t;
}
fs.writeFileSync(__dirname + '/../plots.json', JSON.stringify(out));
console.log('was', Object.keys(P).length, 'now', Object.keys(out).length, 'dropped', dropped, 'edited', fixedP);
