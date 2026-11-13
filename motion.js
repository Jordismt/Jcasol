/* The workspace unfolds with the visitor's scroll. No wheel interception,
   dependencies, layout changes, or perpetual animation loop. */
(() => {
  function initializeScrollMotion() {
    const root = document.documentElement;
    if (root.dataset.scrollMotionReady || !Element.prototype.animate) return;
    root.dataset.scrollMotionReady = 'true';
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const compact = matchMedia('(max-width: 700px)');
    const all = selector => [...document.querySelectorAll(selector)];
    const records = [];
    let animations = [];
    let fallback = [];
    let frame = 0;
    let needsMeasure = true;
    let suspended = false;
    const clamp = value => Math.max(0, Math.min(1, value));

    function add(target, subject, frames, kind = 'entry', range = ['entry 0%', 'entry 100%']) {
      if (target && subject) records.push({ target, subject, frames, kind, range });
    }
    function decoration(parent, className) {
      const element = document.createElement('span');
      element.className = className;
      element.setAttribute('aria-hidden', 'true');
      parent.append(element);
      return element;
    }

    // Windows settle into the workspace independently of the existing pointer tilt.
    all('.profile-file, .stack-primary, #stack .editor, .rbx-card, .cartaliax-card, .heroProject, .case-file, .interactiveTerm, .contactForm').forEach(element => {
      element.classList.add('motion-window');
      element.parentElement.classList.add('motion-perspective');
      add(element, element, () => [
        { rotate: `x ${compact.matches ? 5 : 9}deg`, translate: `0 ${compact.matches ? 24 : 52}px`, scale: '.975' },
        { rotate: 'x 0deg', translate: '0 0', scale: '1' },
      ]);
      if (element.matches('.rbx-card, .cartaliax-card, .heroProject')) {
        const sheen = decoration(element, 'motion-window-sheen');
        add(sheen, element, () => [
          { clipPath: 'inset(0 100% 0 0)', opacity: 0 },
          { clipPath: 'inset(0 0 0 0)', opacity: .9, offset: .65 },
          { clipPath: 'inset(0 0 0 100%)', opacity: 0 },
        ]);
      }
    });

    // The original portrait keeps its size; three layers separate on departure.
    const hero = document.querySelector('.hero');
    add(document.querySelector('.heroCopy'), hero, () => [
      { translate: '0 0' }, { translate: `0 -${compact.matches ? 14 : 55}px` },
    ], 'hero');
    add(document.querySelector('.portrait-viewport'), hero, () => [
      { translate: '0 0' }, { translate: `0 ${compact.matches ? 26 : 100}px` },
    ], 'hero');
    all('.terminalWrap > .terminal, .terminalWrap > .session-chrome, .terminalWrap > .termcaption').forEach(element => {
      add(element, hero, () => [
        { translate: '0 0' }, { translate: `0 -${compact.matches ? 18 : 36}px` },
      ], 'hero');
    });

    // Project photography moves inside its existing clipped viewport.
    all('.project-thumb > img, .client-shot > img, .case-screenshot img, .launched-screenshot img, .carteliax-site-preview > img').forEach(image => {
      image.parentElement.classList.add('motion-image-viewport');
      add(image, image.parentElement, () => [
        { translate: '0 2%', scale: '1.06' },
        { translate: '0 -2%', scale: '1.06' },
      ], 'travel', ['cover 0%', 'cover 100%']);
    });

    // Trace the actual architecture, without changing the existing hover paths.
    all('.stack-circuit .circuit-signal').forEach(path => {
      const trace = path.cloneNode(false);
      trace.setAttribute('class', 'motion-circuit-trace');
      trace.setAttribute('pathLength', '1');
      path.parentElement.append(trace);
      add(trace, document.querySelector('.stack-blueprint'), () => [
        { strokeDashoffset: '1' }, { strokeDashoffset: '0' },
      ], 'entry', ['entry 10%', 'entry 100%']);
    });
    const gitlog = document.querySelector('.gitlog');
    if (gitlog) {
      add(decoration(gitlog, 'motion-git-trace'), gitlog, () => [
        { transform: 'scaleY(0)' }, { transform: 'scaleY(1)' },
      ], 'reading', ['cover 20%', 'cover 85%']);
      all('.commit > i').forEach(dot => {
        add(dot, dot.parentElement, () => [
          { backgroundColor: '#325273', boxShadow: '0 0 0 0px #76d7ed00' },
          { backgroundColor: '#76d7ed', boxShadow: '0 0 0 7px #76d7ed18' },
        ]);
      });
    }

    // Offset coordinates ignore the animated transforms, preventing feedback drift.
    function layoutTop(element) {
      let top = 0;
      for (let node = element; node; node = node.offsetParent) top += node.offsetTop;
      return top;
    }
    function measure() {
      const cache = new Map();
      fallback.forEach(record => {
        if (!cache.has(record.subject)) cache.set(record.subject, {
          top: layoutTop(record.subject), height: record.subject.offsetHeight,
          visible: record.subject.getClientRects().length > 0,
        });
        Object.assign(record, cache.get(record.subject));
      });
      needsMeasure = false;
    }
    function update() {
      frame = 0;
      if (reduced.matches || document.hidden || suspended || !fallback.length) return;
      if (needsMeasure) measure();
      const y = window.scrollY;
      const viewport = window.innerHeight;
      fallback.forEach(record => {
        if (!record.visible) return;
        let start = record.top - viewport;
        let distance = Math.min(viewport, record.height);
        if (record.kind === 'hero') { start = 0; distance = record.height; }
        if (record.kind === 'travel') distance = viewport + record.height;
        if (record.kind === 'reading') {
          start += (viewport + record.height) * .2;
          distance = (viewport + record.height) * .65;
        }
        const progress = clamp((y - start) / Math.max(1, distance));
        if (progress !== record.progress) {
          record.animation.currentTime = progress * 1000;
          record.progress = progress;
        }
      });
    }
    function schedule(measureAgain = false) {
      needsMeasure ||= measureAgain;
      if (!frame && fallback.length && !reduced.matches && !document.hidden && !suspended) frame = requestAnimationFrame(update);
    }
    function cancel() {
      cancelAnimationFrame(frame);
      frame = 0;
      animations.forEach(animation => animation.cancel());
      animations = [];
      fallback = [];
      root.classList.remove('scroll-motion');
    }
    function build() {
      cancel();
      if (reduced.matches || suspended) return;
      root.classList.add('scroll-motion');
      records.forEach(record => {
        let animation;
        // Native timelines run with the browser's scroll compositor when available.
        // SVG stroke timelines vary by engine; use the measured path for them.
        if (record.kind !== 'hero' && !(record.target instanceof SVGElement) && typeof ViewTimeline === 'function') {
          try {
            animation = record.target.animate(record.frames(), {
              timeline: new ViewTimeline({ subject: record.subject, axis: 'block' }),
              rangeStart: record.range[0], rangeEnd: record.range[1],
              fill: 'both', easing: 'linear',
            });
          } catch { /* Older engines use the same keyframes below. */ }
        }
        if (!animation) {
          animation = record.target.animate(record.frames(), { duration: 1000, fill: 'both', easing: 'linear' });
          animation.pause();
          animation.currentTime = 0;
          fallback.push({ ...record, animation, progress: -1 });
        }
        animations.push(animation);
      });
      schedule(true);
    }

    window.addEventListener('scroll', () => schedule(), { passive: true });
    window.addEventListener('resize', () => schedule(true), { passive: true });
    window.addEventListener('load', () => schedule(true), { once: true });
    document.fonts?.ready.then(() => schedule(true));
    // Filters, accordions, code expansion and async images can move the story.
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(() => schedule(true));
      observer.observe(document.body);
      new Set(records.map(record => record.subject)).forEach(element => observer.observe(element));
    }
    document.addEventListener('toggle', () => schedule(true), true);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { cancelAnimationFrame(frame); frame = 0; }
      else schedule(true);
    });
    window.addEventListener('pagehide', () => { suspended = true; cancel(); });
    window.addEventListener('pageshow', () => { suspended = false; build(); });
    reduced.addEventListener('change', build);
    compact.addEventListener('change', build);
    build();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initializeScrollMotion, { once: true });
  else initializeScrollMotion();
})();
