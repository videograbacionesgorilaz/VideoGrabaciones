/* =============================================
   GORILAZ — depth-carousel.js
   Port a JS puro del DepthCarousel de React Bits
   Requiere GSAP (CDN en el HTML). Sin GSAP funciona sin animación.
   ============================================= */
(function () {
  'use strict';

  /* ===== AJUSTES — cámbialos aquí ===== */
  const CONFIG = {
    cardWidth: 340,
    cardHeight: 460,
    radius: 18,
    depth: 220,            // separación en profundidad entre tarjetas
    spread: 90,            // separación lateral
    tilt: 22,              // inclinación 3D
    tiltDirection: 'right',// 'right' | 'left'
    visibleCards: 4,       // cuántas tarjetas se ven hacia atrás
    falloff: 0.2,          // qué tan rápido se oscurecen las de atrás
    blur: 6,
    duration: 700,         // ms
    ease: 'power3.out',
    autoplay: false,
    autoplayDelay: 3200,
    loop: true,
    // En celular se compacta para que quepa
    compactBreakpoint: 640,
    compactSpread: 42,
    compactVisible: 2
  };

  const root = document.getElementById('depthCarousel');
  if (!root) return;

  const cards = Array.from(root.querySelectorAll('.depth-carousel__card'));
  const tints = cards.map(c => c.querySelector('.depth-carousel__tint'));
  const count = cards.length;
  if (!count) return;

  const cap = {
    box:    document.getElementById('dcCaption'),
    tipo:   document.getElementById('dcTipo'),
    nombre: document.getElementById('dcNombre'),
    fecha:  document.getElementById('dcFecha'),
    link:   document.getElementById('dcLink')
  };

  const hasGsap = typeof window.gsap !== 'undefined';
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const mod = (v, n) => ((v % n) + n) % n;

  const cfg = Object.assign({}, CONFIG);
  let pos = 0;          // posición continua (puede tener decimales al arrastrar)
  let focus = 0;        // índice enfocado
  let scale = 1;
  let tween = null;
  let drag = null;
  let justDragged = false;
  let wheelTimer = null;
  let autoTimer = null;

  /* ---------- Construcción de controles ---------- */
  cards.forEach(c => {
    c.style.width = cfg.cardWidth + 'px';
    c.style.height = cfg.cardHeight + 'px';
    c.style.borderRadius = cfg.radius + 'px';
  });
  root.style.perspective = '1400px';

  let prevBtn, nextBtn, dots = [];
  if (count > 1) {
    const arrow = (dir, label, path) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'depth-carousel__arrow depth-carousel__arrow--' + dir;
      b.setAttribute('aria-label', label);
      b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="' + path +
        '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      root.appendChild(b);
      return b;
    };
    prevBtn = arrow('prev', 'Anterior', 'M15 5l-7 7 7 7');
    nextBtn = arrow('next', 'Siguiente', 'M9 5l7 7-7 7');
    prevBtn.addEventListener('click', () => navigateBy(-1));
    nextBtn.addEventListener('click', () => navigateBy(1));

    const dotsBox = document.createElement('div');
    dotsBox.className = 'depth-carousel__dots';
    dotsBox.setAttribute('role', 'tablist');
    cards.forEach((c, i) => {
      const d = document.createElement('button');
      d.type = 'button';
      d.className = 'depth-carousel__dot';
      d.setAttribute('role', 'tab');
      d.setAttribute('aria-label', c.dataset.nombre || ('Foto ' + (i + 1)));
      d.addEventListener('click', () => setFocus(i, true));
      dotsBox.appendChild(d);
      dots.push(d);
    });
    root.appendChild(dotsBox);
  }

  /* ---------- Layout 3D ---------- */
  function layout(p) {
    const dir = cfg.tiltDirection === 'left' ? -1 : 1;

    for (let i = 0; i < count; i++) {
      const el = cards[i];
      let d = i - p;
      if (cfg.loop && count > 1) {
        d = mod(d, count);
        if (d > count / 2) d -= count;
      }

      const back = Math.max(0, d);
      const az = Math.abs(d);
      const shown = az <= cfg.visibleCards + 0.5;

      const tz = -cfg.depth * d;
      const tx = dir * cfg.spread * d;
      const ry = dir * cfg.tilt * clamp(d, 0, 1);

      let opacity = d < 0 ? Math.max(0, 1 + d) : 1;
      if (!shown) opacity = 0;

      const brightness = Math.max(0.15, 1 - back * cfg.falloff);
      const blurPx = cfg.blur > 0
        ? Math.min(cfg.blur, (back / Math.max(1, cfg.visibleCards)) * cfg.blur)
        : 0;

      el.style.transform =
        'translate(-50%, -50%) scale(' + scale + ') translateX(' + tx.toFixed(2) + 'px) translateZ(' +
        tz.toFixed(2) + 'px) rotateY(' + ry.toFixed(3) + 'deg)';
      el.style.opacity = opacity.toFixed(3);
      el.style.filter = 'brightness(' + brightness.toFixed(3) + ') blur(' + blurPx.toFixed(2) + 'px)';
      el.style.zIndex = String(Math.round(2000 - d * 20));
      el.style.pointerEvents = shown && opacity > 0.05 ? 'auto' : 'none';

      if (tints[i]) tints[i].style.opacity = clamp(back * cfg.falloff * 1.25, 0, 0.86).toFixed(3);
    }
  }

  /* ---------- Animación ---------- */
  function tweenTo(target, animate) {
    if (tween) tween.kill();
    const dur = animate && !reduced && hasGsap ? cfg.duration / 1000 : 0;

    if (!hasGsap || dur === 0) {
      pos = cfg.loop ? mod(target, count) : target;
      layout(pos);
      return;
    }
    const proxy = { p: pos };
    tween = gsap.to(proxy, {
      p: target,
      duration: dur,
      ease: cfg.ease,
      onUpdate: function () { pos = proxy.p; layout(pos); },
      onComplete: function () {
        pos = mod(pos, count);
        layout(pos);
      }
    });
  }

  function setFocus(rawIndex, animate) {
    if (animate === undefined) animate = true;
    const idx = cfg.loop ? mod(rawIndex, count) : clamp(rawIndex, 0, count - 1);
    let delta = idx - pos;
    if (cfg.loop && count > 1) {
      delta = mod(delta, count);
      if (delta > count / 2) delta -= count;
    }
    tweenTo(pos + delta, animate);
    if (idx !== focus) {
      focus = idx;
      updateUI(idx, animate);
    }
  }

  function navigateBy(step) { setFocus(focus + step, true); }

  /* ---------- UI (puntos, aria, pie) ---------- */
  function updateUI(idx, animate) {
    dots.forEach((d, i) => {
      d.classList.toggle('is-active', i === idx);
      d.setAttribute('aria-selected', i === idx ? 'true' : 'false');
    });
    cards.forEach((c, i) => c.setAttribute('aria-hidden', i === idx ? 'false' : 'true'));

    const c = cards[idx];
    if (!cap.box) return;
    cap.nombre.textContent = c.dataset.nombre || '';
    cap.fecha.textContent = c.dataset.fecha || '';
    cap.tipo.textContent = c.dataset.tipo || '';
    cap.tipo.classList.toggle('is-mixto', (c.dataset.tipo || '').toLowerCase().indexOf('fotos') !== -1);
    cap.link.href = c.dataset.link || '#';
    if (hasGsap && animate && !reduced) {
      gsap.fromTo(cap.box, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out' });
    }
  }

  /* ---------- Tamaño responsivo ---------- */
  function onResize(w) {
    const compact = w < cfg.compactBreakpoint;
    cfg.spread = compact ? CONFIG.compactSpread : CONFIG.spread;
    cfg.visibleCards = compact ? CONFIG.compactVisible : CONFIG.visibleCards;
    const needed = cfg.cardWidth + Math.abs(cfg.spread) * 2 + 120;
    scale = clamp(w / needed, 0.4, 1);
    layout(pos);
  }
  if ('ResizeObserver' in window) {
    new ResizeObserver(entries => onResize(entries[0].contentRect.width)).observe(root);
  } else {
    window.addEventListener('resize', () => onResize(root.clientWidth));
  }

  /* ---------- Rueda: solo gesto horizontal (el scroll vertical de la página sigue normal) ---------- */
  root.addEventListener('wheel', function (e) {
    if (count < 2) return;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    if (tween) tween.kill();
    const delta = e.deltaMode === 1 ? e.deltaX * 24 : e.deltaX;
    pos += clamp(delta / (cfg.cardWidth * 0.9), -0.6, 0.6);
    layout(pos);
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(function () { setFocus(Math.round(pos), true); }, 130);
  }, { passive: false });

  /* ---------- Arrastre ---------- */
  root.addEventListener('pointerdown', function (e) {
    if (count < 2) return;
    if (e.target.closest('.depth-carousel__arrow, .depth-carousel__dots')) return;
    if (tween) tween.kill();
    drag = { x: e.clientX, startPos: pos, lastX: e.clientX, lastT: performance.now(), v: 0, moved: false, id: e.pointerId };
  });

  root.addEventListener('pointermove', function (e) {
    if (!drag) return;
    const stepPx = Math.max(cfg.cardWidth * 0.55 * scale, 40);
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 4) {
      drag.moved = true;
      try { root.setPointerCapture(drag.id); } catch (err) {}
    }
    if (!drag.moved) return;
    const now = performance.now();
    const dt = Math.max(now - drag.lastT, 1);
    drag.v = (e.clientX - drag.lastX) / dt;
    drag.lastX = e.clientX;
    drag.lastT = now;
    pos = drag.startPos - dx / stepPx;
    layout(pos);
  });

  function endDrag() {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (!d.moved) return;
    justDragged = true;
    setTimeout(function () { justDragged = false; }, 60);
    const stepPx = Math.max(cfg.cardWidth * 0.55 * scale, 40);
    setFocus(Math.round(pos - (d.v * 180) / stepPx), true);
  }
  root.addEventListener('pointerup', endDrag);
  root.addEventListener('pointercancel', endDrag);

  /* ---------- Teclado ---------- */
  root.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); navigateBy(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); navigateBy(1); }
    else if (e.key === 'Enter' && cards[focus].dataset.link) {
      window.open(cards[focus].dataset.link, '_blank', 'noopener');
    }
  });

  /* ---------- Clic en tarjeta: 1° la trae al frente, 2° abre Facebook ---------- */
  cards.forEach(function (card, i) {
    card.addEventListener('click', function () {
      if (justDragged) return;
      if (i !== focus) { setFocus(i, true); return; }
      if (card.dataset.link) window.open(card.dataset.link, '_blank', 'noopener');
    });
  });

  /* ---------- Autoplay (apagado por defecto) ---------- */
  if (cfg.autoplay && !reduced && count > 1) {
    let hovered = false, focused = false;
    root.addEventListener('mouseenter', function () { hovered = true; });
    root.addEventListener('mouseleave', function () { hovered = false; });
    root.addEventListener('focusin', function () { focused = true; });
    root.addEventListener('focusout', function () { focused = false; });
    autoTimer = setInterval(function () {
      if (!hovered && !focused) navigateBy(1);
    }, Math.max(cfg.autoplayDelay, 600));
  }

  /* ---------- Inicio ---------- */
  layout(0);
  updateUI(0, false);
})();