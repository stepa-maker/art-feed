// Просмотр на весь экран: щипок/двойной тап — зум, палец — двигать, свайп вбок — ракурсы, свайп вниз — закрыть.
window.Viewer = (() => {
  const V = document.getElementById('viewer');
  const img = V.querySelector('.stage img');
  const strip = V.querySelector('.strip');
  const hint = V.querySelector('.vhint');
  let list = [], his = [], idx = 0, onClose = null;
  let s = 1, tx = 0, ty = 0, fit = { w: 0, h: 0, l: 0, t: 0 };
  const pts = new Map();
  let pinch = null, drag = null, lastTap = 0, hiLoaded = {};

  const sized = (src, px) => /\/\d+px-[^/]+$/.test(src) ? src.replace(/\/(\d+)px-([^/]+)$/, `/${px}px-$2`) : src;

  function layout() {
    const W = innerWidth, H = innerHeight;
    const nw = img.naturalWidth || 1, nh = img.naturalHeight || 1;
    const k = Math.min(W / nw, H / nh);
    fit = { w: nw * k, h: nh * k, l: (W - nw * k) / 2, t: (H - nh * k) / 2 };
    Object.assign(img.style, { width: fit.w + 'px', height: fit.h + 'px', left: fit.l + 'px', top: fit.t + 'px' });
    apply();
  }
  function clamp() {
    const W = innerWidth, H = innerHeight;
    s = Math.min(Math.max(s, 1), 10);
    const w = fit.w * s, h = fit.h * s;
    tx = w <= W ? (W - w) / 2 - fit.l : Math.min(-fit.l, Math.max(W - fit.l - w, tx));
    ty = h <= H ? (H - h) / 2 - fit.t : Math.min(-fit.t, Math.max(H - fit.t - h, ty));
  }
  function apply(anim) {
    img.classList.toggle('anim', !!anim);
    img.style.transform = `translate(${tx}px,${ty}px) scale(${s})`;
    V.classList.toggle('zoomed', s > 1.05);
    if (s > 2.2) loadHi(3840);
  }
  function zoomAt(cx, cy, ns, anim) {
    const ux = (cx - fit.l - tx) / s, uy = (cy - fit.t - ty) / s;
    s = ns; tx = cx - fit.l - s * ux; ty = cy - fit.t - s * uy;
    clamp(); apply(anim);
  }
  function reset(anim) { s = 1; tx = 0; ty = 0; apply(anim); }

  // Подменяем картинку на более крупную, сохраняя положение.
  // his[idx] = { hi, hl } — адрес самой крупной версии и её длинная сторона (из hires.js); без него — пробуем стандартные ширины Викисклада.
  function loadHi(px) {
    const src = list[idx], h = his[idx];
    const thumb = /\/\d+px-[^/]+$/.test(src);
    let want;
    if (h && h.hi) want = px < 3840 && thumb && h.hl > 2400 ? sized(src, 1920) : h.hi;
    else if (thumb) want = sized(src, px);
    else return;
    if (hiLoaded[want] || want === src) return;
    hiLoaded[want] = true;
    const pre = new Image();
    pre.onload = () => { if (list[idx] === src && pre.naturalWidth > img.naturalWidth) { img._keep = true; img.src = want; } };
    pre.src = want;
  }

  function show(i) {
    idx = (i + list.length) % list.length;
    const src = list[idx];
    img.onload = () => { layout(); if (!img._keep) reset(); img._keep = false; };
    img._keep = false;
    img.src = src;
    if (img.complete && img.naturalWidth) { layout(); reset(); }
    loadHi(1920);
    V.querySelector('.vtop span').textContent = list.length > 1 ? `${idx + 1} из ${list.length} · ${V._sub}` : V._sub;
    strip.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === idx));
    const on = strip.children[idx]; if (on) on.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }

  function open(srcs, title, sub, start = 0, cb, hiList) {
    list = srcs; his = hiList || []; onClose = cb; hiLoaded = {};
    V._sub = sub || '';
    V.querySelector('.vtop b').textContent = title || '';
    V.classList.toggle('multi', list.length > 1);
    strip.innerHTML = list.length > 1 ? list.map((u, k) => `<button data-k="${k}"><img src="${sized(u, 250)}" alt="" loading="lazy"></button>`).join('') : '';
    strip.querySelectorAll('button').forEach(b => b.onclick = e => { e.stopPropagation(); show(+b.dataset.k); });
    V.classList.add('on'); V.setAttribute('aria-hidden', 'false');
    if (!localStorage.getItem('holst-vhint')) { hint.style.opacity = 1; setTimeout(() => hint.style.opacity = 0, 3500); localStorage.setItem('holst-vhint', '1'); }
    else hint.style.opacity = 0;
    show(start);
  }
  function close() { V.classList.remove('on'); V.setAttribute('aria-hidden', 'true'); img.removeAttribute('src'); if (onClose) onClose(); }


  V.querySelector('.vclose').onclick = close;
  V.querySelector('.vprev').onclick = e => { e.stopPropagation(); show(idx - 1); };
  V.querySelector('.vnext').onclick = e => { e.stopPropagation(); show(idx + 1); };
  addEventListener('resize', () => { if (V.classList.contains('on')) { layout(); clamp(); apply(); } });
  addEventListener('keydown', e => {
    if (!V.classList.contains('on')) return;
    if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); }
    if (e.key === 'ArrowRight') show(idx + 1);
    if (e.key === 'ArrowLeft') show(idx - 1);
  }, true);

  const stage = V.querySelector('.stage');
  stage.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, s * Math.exp(-e.deltaY * 0.0022)); }, { passive: false });

  stage.addEventListener('pointerdown', e => {
    stage.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s, ux: (mx - fit.l - tx) / s, uy: (my - fit.t - ty) / s };
      drag = null;
    } else if (pts.size === 1) {
      drag = { x: e.clientX, y: e.clientY, tx, ty, t: Date.now(), moved: false };
    }
  });
  stage.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      s = Math.min(Math.max(pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, 0.8), 10);
      tx = mx - fit.l - s * pinch.ux; ty = my - fit.t - s * pinch.uy;
      apply();
    } else if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
      if (s > 1.05) { tx = drag.tx + dx; ty = drag.ty + dy; clamp(); apply(); }
      else { tx = dx * (list.length > 1 ? 1 : 0.3); ty = Math.max(0, dy); apply(); V.style.background = `rgba(0,0,0,${1 - Math.min(Math.max(dy, 0) / 400, .6)})`; }
    }
  });
  const up = e => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (pinch) { if (pts.size < 2) { pinch = null; if (s < 1) reset(true); else { clamp(); apply(true); } const r = [...pts.values()][0]; if (r) drag = { x: r.x, y: r.y, tx, ty, t: Date.now(), moved: true }; } return; }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    V.style.background = '';
    if (s <= 1.05) {
      if (dy > 110 && Math.abs(dy) > Math.abs(dx)) { drag = null; return close(); }
      if (list.length > 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) { drag = null; return show(idx + (dx < 0 ? 1 : -1)); }
      reset(true);
    }
    if (!drag.moved) {
      const now = Date.now();
      if (now - lastTap < 300) { lastTap = 0; if (s > 1.05) reset(true); else zoomAt(e.clientX, e.clientY, 2.6, true); }
      else lastTap = now;
    }
    drag = null;
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);

  return { open, close, isOpen: () => V.classList.contains('on') };
})();
