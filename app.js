// «Ёпт, сюда!» — лента искусства с вопросами и интервальным повторением.
(() => {
  // Вручную описанные работы + большой автоматический каталог
  WORKS.forEach(w => { if (IMAGES[w.id]) { w.src = IMAGES[w.id].src; w.cur = true; w.n = 45; } });
  const AUTO_LIST = typeof AUTO !== 'undefined' ? AUTO : [];
  const PHOTO_LIST = typeof PHOTOS !== 'undefined' ? PHOTOS : [];
  const PHOTO_IDS = new Set(PHOTO_LIST.map(p => p.id));
  const POOL = [...WORKS.filter(w => w.src), ...AUTO_LIST.filter(a => !PHOTO_IDS.has(a.id)), ...PHOTO_LIST];
  // Картинки получше (tools/hires-build.js): src — для ленты, hi — максимальная версия для просмотра с зумом
  if (typeof HIRES !== 'undefined') POOL.forEach(w => { const h = HIRES[w.id]; if (h) { if (h.src) w.src = h.src; w.hi = h.hi; w.hl = h.hl; } });
  // Хвост ?utm_… в адресах Викисклада ломает превью — убираем
  POOL.forEach(w => { w.src = w.src.replace(/\?utm_.*$/, ''); });
  const BY_ID = Object.fromEntries(POOL.map(w => [w.id, w]));
  const ERA_IDX = Object.fromEntries(ERAS.map((e, i) => [e.id, i]));
  const ERA_NAME = Object.fromEntries(ERAS.map(e => [e.id, e.name]));
  // Через сколько карточек повторить вопрос после верного ответа (по «коробкам»).
  const GAPS = [3, 6, 14, 30, 70, 160];
  const KNOWN_BOX = 3;
  const KEY = 'holst-v1';

  // ── состояние (localStorage)
  let S = load();
  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.cards) return s; } catch (e) {}
    return { cards: {}, step: 0, eras: [], right: 0, wrong: 0, streak: 0, best: 0, lastQuiz: -9 };
  }
  const save = () => localStorage.setItem(KEY, JSON.stringify(S));
  const st = id => S.cards[id] || (S.cards[id] = { box: 0, due: 0, seen: false, r: 0, w: 0 });
  const inFilter = w => !S.eras.length || S.eras.includes(w.e);

  // ── выбор следующей карточки
  let firstPick = true;
  function pick() {
    S.step++;
    const pool = POOL.filter(inFilter);
    const due = pool.filter(w => S.cards[w.id] && S.cards[w.id].seen && S.cards[w.id].due <= S.step)
                    .sort((a, b) => S.cards[a.id].due - S.cards[b.id].due);
    const fresh = pool.filter(w => !(S.cards[w.id] && S.cards[w.id].seen));
    const gapOk = S.step - S.lastQuiz >= 2;
    if (due.length && (gapOk || !fresh.length) && !(firstPick && fresh.length)) { firstPick = false; return quizOf(due[0]); }
    firstPick = false;
    if (fresh.length) {
      // Новые идут примерно по хронологии, но с перемешиванием внутри соседних эпох
      // Сначала самые известные работы всех эпох вперемешку: каждый раз берём из топ-40 непросмотренных
      const near = [...fresh].sort((a, b) => b.n - a.n).slice(0, 40);
      const w = near[Math.floor(Math.random() * near.length)];
      const c = st(w.id); c.seen = true; c.due = S.step + GAPS[0] + Math.floor(Math.random() * 3);
      return { kind: 'show', w };
    }
    // Всё уже видели и ничего не «созрело» — повторяем самое слабое
    const w = [...pool].sort((a, b) => st(a.id).box - st(b.id).box || st(a.id).due - st(b.id).due)[0];
    return quizOf(w);
  }

  // ── похожесть работ: чтобы неверные варианты были правдоподобными (тот же вид, близкий год и эпоха)
  const ROMAN = { I: 1, V: 5, X: 10, L: 50 };
  const roman = r => [...r].reduce((t, ch, i, a) => ROMAN[ch] < (ROMAN[a[i + 1]] || 0) ? t - ROMAN[ch] : t + ROMAN[ch], 0);
  function yearOf(w) {
    if (w._yr !== undefined) return w._yr;
    const s = String(w.y || ''), m = s.match(/\d[\d\s]*\d|\d/);
    let n = m ? parseInt(m[0].replace(/\s/g, ''), 10) : NaN;
    if (m && /лет назад/.test(s)) n = 2000 - n;
    else if (!m) { const r = s.match(/\b([IVXL]+)\b/); if (r) n = roman(r[1]) * 100 - 50; }
    if (/до н\.\s?э/.test(s)) n = -n;
    return (w._yr = n);
  }
  function kindOf(w) {
    if (w._kind) return w._kind;
    const m = (w.m || '') + ' ' + w.t;
    let k = 'paint';
    if (/Фотограф/i.test(w.m || '')) k = 'photo';
    else if (/скульпт/i.test(m) || (typeof GALLERY !== 'undefined' && GALLERY[w.id])) k = 'sculpt';
    else if (/Рукопис|миниатюр|Евангели|Псалт|Часослов|Библи|Изборник|Апокалипсис|Кодекс|Легендарий|Гомилии/i.test(m)) k = 'book';
    else if (w.e === 'byz' || /Икон|Византия|Русь|Богоматер|Божией Матери/i.test(m)) k = 'icon';
    else if (/Гравюр|Рисун|Плакат|укиё/i.test(m)) k = 'graph';
    else if (/роспис|фреск|мозаик|Палеолит|пещер/i.test(m)) k = 'wall';
    else if (/Инсталляц|концептуал|реди-мейд|Стрит-арт/i.test(m)) k = 'object';
    return (w._kind = k);
  }
  const firstWord = t => t.toLowerCase().replace(/[«»"]/g, '').split(/[\s,]+/)[0];
  function dist(x, w, byTitle) {
    const yw = yearOf(w), yx = yearOf(x), de = Math.abs(ERA_IDX[x.e] - ERA_IDX[w.e]);
    let d = isNaN(yw) || isNaN(yx) ? de * 3 : Math.abs(yx - yw) / Math.max(12, (2030 - Math.min(yw, 2025)) / 10);
    d += de * 0.7;
    if (kindOf(x) !== kindOf(w)) d += 3;
    if (byTitle && firstWord(x.t) === firstWord(w.t) && firstWord(w.t).length > 3) d -= 1;
    return d;
  }
  const person = a => String(a || '').replace(/\s*\(.*?\)\s*/g, '').trim();
  // Фамилии автора(ов): одного человека пишут по-разному («Джованни» и «Джан Лоренцо Бернини»), такие варианты не ставим рядом
  const surnames = a => person(a).split(/\s+и\s+|,\s*/).map(x => x.trim().split(/\s+/).filter(t => !/^(старший|младший)$/i.test(t)).pop()).filter(Boolean).map(x => x.toLowerCase());
  // «чибча» и подобное — культура, а не имя: такой «автор» не годится ни в ответ, ни в варианты
  const named = a => !!a && /^[A-ZА-ЯЁ]/.test(a);
  const BY_AUTHOR = {};
  POOL.forEach(w => { if (w.a) (BY_AUTHOR[person(w.a)] = BY_AUTHOR[person(w.a)] || []).push(w); });

  function quizOf(w) {
    S.lastQuiz = S.step;
    const c = st(w.id);
    c.due = S.step + 5; // если вопрос пролистали без ответа — вернётся позже
    const n = c.box >= 2 ? 4 : 2;
    // Эпоху в двух вариантах легко угадать по картинке — у безымянных работ сначала спрашиваем название
    const types = named(w.a) ? (c.box >= 2 ? ['author', 'author', 'title', 'era'] : ['author']) : (c.box >= 2 ? ['era', 'title', 'title'] : ['title']);
    const type = types[Math.floor(Math.random() * types.length)];
    let right, cands;
    if (type === 'author') {
      right = w.a;
      const me = person(w.a);
      // Автор-кандидат оценивается по самой похожей своей работе; берём его имя так, как оно написано у этой работы
      const mine = new Set(surnames(w.a));
      cands = Object.entries(BY_AUTHOR).filter(([p]) => p !== me && named(p) && !surnames(p).some(x => mine.has(x)))
        .map(([p, ws]) => { let best = ws[0], bd = Infinity; for (const x of ws) { const d = dist(x, w); if (d < bd) { bd = d; best = x; } } return { v: best.a, d: bd }; });
    } else if (type === 'title') {
      right = w.t;
      const seen = new Set([w.t]);
      cands = POOL.filter(x => !seen.has(x.t) && seen.add(x.t)).map(x => ({ v: x.t, d: dist(x, w, true) }));
    } else {
      right = ERA_NAME[w.e];
      cands = ERAS.filter(e => e.id !== w.e).map(e => ({ v: e.name, d: Math.abs(ERA_IDX[e.id] - ERA_IDX[w.e]) }));
    }
    // Самые похожие, с лёгкой случайностью, чтобы варианты не повторялись из раза в раз
    cands.forEach(o => o.d += Math.random() * 0.8);
    cands.sort((a, b) => a.d - b.d);
    const picked = [], used = new Set(type === 'author' ? surnames(right) : []);
    for (const o of cands) {
      if (picked.length >= n - 1) break;
      if (type === 'author') { const sn = surnames(o.v); if (sn.some(x => used.has(x))) continue; sn.forEach(x => used.add(x)); }
      picked.push(o.v);
    }
    const opts = shuffle([right, ...picked]);
    return { kind: 'quiz', w, type, right, opts };
  }

  function answer(card, w, chosen, right, el) {
    if (card.classList.contains('answered')) return;
    card.classList.add('answered');
    const ok = chosen === right;
    const c = st(w.id);
    if (ok) { c.box = Math.min(c.box + 1, GAPS.length - 1); c.r++; S.right++; S.streak++; S.best = Math.max(S.best, S.streak); }
    else { c.box = 0; c.w++; S.wrong++; S.streak = 0; }
    c.due = S.step + GAPS[c.box];
    save(); updateTop();
    card.querySelectorAll('.opt').forEach(b => {
      if (b.dataset.v === right) b.classList.add('right');
      else if (b === el) b.classList.add('wrong');
    });
    const v = card.querySelector('.verdict');
    v.innerHTML = `<span class="${ok ? 'ok' : 'no'}">${ok ? 'Верно' + (S.streak > 2 ? ` · серия ${S.streak}` : '') : 'Мимо'}</span> — <b>${esc(w.t)}</b>${w.a ? ', ' + esc(w.a) : ''}, ${esc(w.y)}`;
    if (navigator.vibrate) navigator.vibrate(ok ? 15 : [30, 40, 30]);
  }

  // ── отрисовка
  const feed = document.getElementById('feed');
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const QTEXT = { author: 'Кто автор?', title: 'Как называется работа?', era: 'Из какой эпохи?' };

  function render(item) {
    const { w } = item, img = { src: w.src };
    const card = document.createElement('section');
    card.className = 'card ' + item.kind;
    card.dataset.id = w.id;
    let cap;
    if (item.kind === 'show') {
      cap = `<div class="era-tag">${esc(ERA_NAME[w.e])} · ${esc(w.m)}</div>
        <h2>${esc(w.t)}</h2>
        <div class="by">${esc(w.a || 'Автор неизвестен')}</div>
        <div class="meta">${esc(w.y)}</div>
        <button class="more" data-info>История и композиция</button>`;
    } else {
      const four = item.opts.length > 2 && item.opts.every(o => o.length < 26);
      cap = `<div class="qlabel">Проверь себя</div>
        <div class="q">${QTEXT[item.type]}</div>
        <div class="opts ${four ? 'four' : ''}">${item.opts.map(o => `<button class="opt" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>
        <div class="verdict"></div>
        <button class="more" data-info style="display:none">Подробнее ↑</button>`;
    }
    card.innerHTML = `<div class="bgblur"></div>
      <div class="art"><img alt="${esc(w.t)}" decoding="async"><div class="spin"></div>${shots(w).length > 1 ? `<div class="badge">◐ ${shots(w).length} ракурс${plural(shots(w).length)}</div>` : ''}</div>
      <div class="cap">${cap}</div>`;
    const im = card.querySelector('.art img');
    im.onload = () => im.classList.add('ok');
    // Не загрузилась (часто Викисклад временно отвечает «слишком много запросов») — ещё две попытки с паузой
    let tries = 0;
    im.onerror = () => {
      if (tries < 2 && card._src) { const n = ++tries; setTimeout(() => { im.src = card._src + (card._src.includes('?') ? '&' : '?') + 'r=' + n; }, 2500 * n); return; }
      im.alt = 'Картинка не загрузилась'; im.classList.add('ok');
    };
    card._src = img.src.replace(/[?&]utm_.*$/, '');
    card.querySelector('[data-info]').onclick = () => openInfo(w);
    // Тап по картинке — смотреть на весь экран (в вопросе — только после ответа, чтобы не подсмотреть подпись)
    im.onclick = () => openViewer(w, item.kind === 'quiz' && !card.classList.contains('answered'));
    if (item.kind === 'quiz') {
      card.querySelectorAll('.opt').forEach(b => b.onclick = () => {
        answer(card, w, b.dataset.v, item.right, b);
        card.querySelector('[data-info]').style.display = '';
      });
    }
    return card;
  }

  function loadImg(card) {
    if (!card || card._loaded) return;
    card._loaded = true;
    card.querySelector('.art img').src = card._src;
    card.querySelector('.bgblur').style.backgroundImage = `url("${card._src}")`;
  }

  function append(n = 3) {
    for (let i = 0; i < n; i++) { const c = render(pick()); feed.appendChild(c); io.observe(c); }
    save();
  }

  // Активная карточка → подгружаем её и следующие, достраиваем ленту
  const io = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) {
      const cards = [...feed.children], i = cards.indexOf(e.target);
      for (let k = i; k <= i + 2; k++) loadImg(cards[k]);
      if (i >= cards.length - 3) append(3);
      trim(i);
    }
  }, { root: feed, threshold: 0.6 });

  // Не даём DOM расти бесконечно
  function trim(i) {
    if (i < 30) return;
    const drop = [...feed.children].slice(0, 15);
    let h = 0; drop.forEach(c => { h += c.offsetHeight; io.unobserve(c); c.remove(); });
    feed.scrollTop -= h;
  }


  // ── шторки
  const scrim = document.getElementById('scrim'), info = document.getElementById('info'), menu = document.getElementById('menu');
  function openSheet(el) { scrim.classList.add('on'); el.classList.add('on'); el.scrollTop = 0; }
  function closeSheets() { scrim.classList.remove('on'); info.classList.remove('on'); menu.classList.remove('on'); }
  scrim.onclick = closeSheets;
  document.addEventListener('keydown', e => {
    if (Viewer.isOpen()) return;
    if (e.key === 'Escape') closeSheets();
    if (scrim.classList.contains('on')) return;
    if (e.key === 'ArrowDown' || e.key === 'j') feed.scrollBy({ top: innerHeight, behavior: 'smooth' });
    if (e.key === 'ArrowUp' || e.key === 'k') feed.scrollBy({ top: -innerHeight, behavior: 'smooth' });
  });
  // Свайп вниз по шторке закрывает её
  [info, menu].forEach(el => {
    let y0 = null;
    el.addEventListener('touchstart', e => { y0 = el.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
    el.addEventListener('touchmove', e => { if (y0 !== null && e.touches[0].clientY - y0 > 90) { closeSheets(); y0 = null; } }, { passive: true });
  });

  function wikiUrl(w) { const [l, t] = [w.w.slice(0, 2), w.w.slice(3)]; return `https://${l}.m.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, '_'))}`; }

  function openInfo(w) {
    const c = S.cards[w.id];
    info.innerHTML = `<div class="grab"></div><button class="close" aria-label="Закрыть">×</button>
      <img class="thumb" src="${w.src}" alt="" title="Открыть на весь экран">${shots(w).length > 1 ? `<div class="meta" style="margin:-8px 0 10px">◐ ${shots(w).length} ракурс${plural(shots(w).length)} — нажми на фото</div>` : ''}
      <div class="era-tag">${esc(ERA_NAME[w.e])} · ${esc(w.m)}</div>
      <h3>${esc(w.t)}</h3>
      <div class="by">${esc(w.a || 'Автор неизвестен')}</div>
      <div class="meta">${esc(w.y)}${c && (c.r || c.w) ? ` · ответов: ${c.r} ✓ ${c.w} ✗` : ''}</div>
      ${w.s ? `<p>${esc(w.s)}</p>` : ''}
      ${w.l ? `<div class="look"><div class="h">На что смотреть</div><p>${esc(w.l)}</p></div>` : ''}
      <div class="plot" hidden></div>
      ${w.museum ? `<div class="meta" style="margin-top:16px">Где посмотреть: ${esc(w.museum)}</div>` : ''}
      <a href="${wikiUrl(w)}" target="_blank" rel="noopener">Статья в Википедии →</a>`;
    info.querySelector('.close').onclick = closeSheets;
    info.querySelector('.thumb').onclick = () => openViewer(w, false);
    openSheet(info);
    plotOf(w).then(t => {
      const box = info.querySelector('.plot');
      if (!t || !box) return;
      box.innerHTML = `<div class="h">${w.m && /Фотограф/.test(w.m) ? 'Что на снимке' : 'Сюжет'}</div>` + t.split('\n').map(p => `<p>${esc(p)}</p>`).join('');
      box.hidden = false;
    });
  }

  // Сюжеты лежат отдельным файлом и грузятся при первом открытии истории
  let plotsP = null;
  function plotOf(w) {
    if (w.plot) return Promise.resolve(w.plot);
    if (!plotsP) plotsP = fetch('plots.json').then(r => r.ok ? r.json() : {}).catch(() => { plotsP = null; return {}; });
    return plotsP.then(P => P[w.id] || null);
  }

  function openMenu() {
    const pool = POOL;
    const known = pool.filter(w => S.cards[w.id] && S.cards[w.id].box >= KNOWN_BOX).length;
    const seen = pool.filter(w => S.cards[w.id] && S.cards[w.id].seen).length;
    const acc = S.right + S.wrong ? Math.round(100 * S.right / (S.right + S.wrong)) : 0;
    const grid = ERAS.map(e => {
      const ws = pool.filter(w => w.e === e.id);
      if (!ws.length) return '';
      return `<div class="era-h">${esc(e.name)}</div><div class="grid">${ws.map(w => {
        const c = S.cards[w.id]; const s = !c || !c.seen ? 0 : c.box >= KNOWN_BOX ? 2 : 1;
        return `<button class="s${s}" data-id="${w.id}" title="${esc(w.t)}"><img loading="lazy" src="${thumbOf(w.src)}" alt=""></button>`;
      }).join('')}</div>`;
    }).join('');
    menu.innerHTML = `<div class="grab"></div><button class="close" aria-label="Закрыть">×</button>
      <h3>Прогресс</h3>
      <div class="sec"><div class="stats">
        <div class="stat"><b>${known}</b><span>знаю из ${pool.length}</span></div>
        <div class="stat"><b>${seen}</b><span>видел</span></div>
        <div class="stat"><b>${acc}%</b><span>точность</span></div>
      </div></div>
      <div class="sec"><div class="h">Что показывать в ленте</div><div class="chips">
        <button class="chip ${S.eras.length ? '' : 'on'}" data-era="">Все эпохи</button>
        ${ERAS.map(e => `<button class="chip ${S.eras.includes(e.id) ? 'on' : ''}" data-era="${e.id}">${esc(e.name)}</button>`).join('')}
      </div></div>
      <div class="sec"><div class="h">Коллекция · цветные — уже знаешь</div>${grid}</div>
      <button class="btn-ghost" id="reset">Сбросить прогресс</button>`;
    menu.querySelector('.close').onclick = closeSheets;
    menu.querySelectorAll('.chip').forEach(b => b.onclick = () => {
      const id = b.dataset.era;
      if (!id) S.eras = [];
      else S.eras = S.eras.includes(id) ? S.eras.filter(x => x !== id) : [...S.eras, id];
      save(); const top = menu.scrollTop; openMenu(); menu.scrollTop = top; restartFeed();
    });
    menu.querySelectorAll('.grid button').forEach(b => b.onclick = () => { closeSheets(); setTimeout(() => openInfo(BY_ID[b.dataset.id]), 280); });
    menu.querySelector('#reset').onclick = () => {
      if (!confirm('Стереть весь прогресс?')) return;
      localStorage.removeItem(KEY); S = load(); updateTop(); closeSheets(); restartFeed();
    };
    openSheet(menu);
  }
  document.getElementById('menuBtn').onclick = openMenu;

  // После смены фильтра: оставляем текущую карточку, остальное перестраиваем
  function restartFeed() {
    const cards = [...feed.children];
    const cur = Math.round(feed.scrollTop / feed.clientHeight);
    cards.slice(cur + 1).forEach(c => { io.unobserve(c); c.remove(); });
    append(3);
  }

  function updateTop() {

  }

  // Маленькое превью для коллекции
  function thumbOf(src) {
    if (/wikiart\.org\//.test(src)) return src.replace(/!\w+\.jpg$/, '') + '!Blog.jpg';
    if (/images\.metmuseum\.org\//.test(src)) return src.replace('/original/', '/web-large/');
    const m = src.match(/^(https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/\w+\/)(?:thumb\/)?([0-9a-f]\/[0-9a-f]{2}\/[^/]+)/);
    if (!m) return src;
    const name = m[2].split('/').pop();
    if (/\.pdf$/i.test(name)) return `${m[1]}thumb/${m[2]}/page1-250px-${name}.jpg`;
    return `${m[1]}thumb/${m[2]}/250px-${name}${/\.tiff?$/i.test(name) ? '.jpg' : ''}`;
  }

  // Все фото работы: основное + дополнительные ракурсы (для скульптур)
  function shots(w) { return [w.src, ...((typeof GALLERY !== 'undefined' && GALLERY[w.id]) || [])]; }
  function plural(n) { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? '' : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'а' : 'ов'; }
  function openViewer(w, hideTitle) {
    Viewer.open(shots(w), hideTitle ? 'Сначала ответь на вопрос' : w.t, hideTitle ? '' : [w.a, w.y].filter(Boolean).join(', '), 0, null, [{ hi: w.hi, hl: w.hl }]);
  }

  function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  updateTop();
  append(4);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
