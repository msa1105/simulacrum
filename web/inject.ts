// Runs inside the app page, in a phone frame. The frame's name carries the safe areas and, if one is chosen, a place:
// "insets:top,right,bottom,left;dark:0;geo:latitude,longitude".
(() => {
  const m = /^insets:(\d+),(\d+),(\d+),(\d+);dark:([01])(?:;geo:(-?[\d.]+),(-?[\d.]+))?$/.exec(window.name);
  // Each phone has its own address (iphone-17.localhost), so the portal's address comes from the browser, checked here.
  const PORTAL = [location.ancestorOrigins?.[0], document.referrer && new URL(document.referrer).origin]
    .find((o) => /^http:\/\/(localhost|127\.0\.0\.1):4000$/.test(o ?? ''));
  if (!m || !PORTAL) return;
  const insets = { top: +m[1]!, right: +m[2]!, bottom: +m[3]!, left: +m[4]! };
  const SIDES = ['top', 'right', 'bottom', 'left'] as const;
  const tell = (type: string, data: object) => parent.postMessage({ type, ...data }, PORTAL);

  // ---- Location: the place chosen in the portal, not where this PC is ----
  if (m[6]) {
    const geo = navigator.geolocation, real = geo.watchPosition.bind(geo);
    const here = () => ({ coords: { latitude: +m[6]!, longitude: +m[7]!, accuracy: 20, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: Date.now() }) as GeolocationPosition;
    geo.getCurrentPosition = (ok) => { setTimeout(() => ok(here())); };
    geo.watchPosition = (ok, fail, options) => { setTimeout(() => ok(here())); return real(() => {}, fail && (() => {}), options); };
  }

  // ---- Dark mode: the portal's switch, not this PC's setting ----
  let dark = m[5] === '1';
  const schemes: (() => void)[] = [], match = window.matchMedia.bind(window);
  window.matchMedia = (query) => {
    const wants = /prefers-color-scheme:\s*(dark|light)/.exec(query)?.[1];
    if (!wants) return match(query);
    const list = new EventTarget() as MediaQueryList, on = () => (wants === 'dark') === dark;
    Object.defineProperties(list, { matches: { get: on }, media: { value: query } });
    list.addListener = (f) => list.addEventListener('change', f as EventListener);
    list.removeListener = (f) => list.removeEventListener('change', f as EventListener);
    schemes.push(() => list.dispatchEvent(Object.assign(new Event('change'), { matches: on(), media: query })));
    return list;
  };
  // Style sheets ask the browser, not matchMedia, so their dark and light rules are rewritten to follow the switch:
  // the question becomes one that is always true, or never.
  const asked = new WeakMap<CSSMediaRule, string>();
  const paint = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (rule instanceof CSSMediaRule) {
        const was = asked.get(rule) ?? rule.conditionText;
        if (/prefers-color-scheme/.test(was)) {
          asked.set(rule, was);
          rule.media.mediaText = was.replace(/\(\s*prefers-color-scheme:\s*(dark|light)\s*\)/g, (_, wants) => (wants === 'dark') === dark ? '(min-width: 0px)' : '(max-width: 0px)');
        }
      }
      if ('cssRules' in rule) paint(rule.cssRules as CSSRuleList);
    }
  };
  const repaint = () => {
    // A page that says it supports both gets the browser's own colours (page background, form controls) to match.
    if (document.querySelector('meta[name="color-scheme"]')) document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    for (const sheet of document.styleSheets) try { paint(sheet.cssRules); } catch { /* another site's sheet cannot be read */ }
  };
  // Again whenever a style sheet arrives, which is how frameworks add theirs.
  new MutationObserver((changes) => {
    if (changes.some((c) => [...c.addedNodes].some((n) => n.nodeName === 'STYLE' || n.nodeName === 'LINK'))) repaint();
  }).observe(document, { childList: true, subtree: true });
  addEventListener('DOMContentLoaded', repaint);
  addEventListener('load', repaint);

  // ---- Safe areas ----
  // Expo Router hard-codes zero safe areas on web (its frozen ZERO_INSETS), so fill in the phone's values as it is created.
  const freeze = Object.freeze;
  Object.freeze = ((o: Record<string, unknown>) => {
    if (o && Object.keys(o).length === 4 && SIDES.every((s) => o[s] === 0)) Object.assign(o, insets);
    return freeze(o);
  }) as typeof Object.freeze;
  // Browsers report env(safe-area-inset-*) as 0 on a PC, so replace it in react-native-safe-area-context's probe element.
  new MutationObserver((changes) => {
    for (const { addedNodes } of changes) for (const el of addedNodes) {
      if (!(el instanceof HTMLElement) || !el.style.paddingTop.includes('safe-area-inset-top')) continue;
      el.style.transition = 'none';
      for (const s of SIDES) el.style.setProperty(`padding-${s}`, insets[s] + 'px');
      window.dispatchEvent(new Event('resize'));
    }
  }).observe(document, { childList: true, subtree: true });

  document.addEventListener('DOMContentLoaded', () => {
    const css = document.createElement('style');
    const finger = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32'%3E%3Ccircle cx='16' cy='16' r='13' fill='%23808080' fill-opacity='.35' stroke='white' stroke-opacity='.8' stroke-width='2'/%3E%3C/svg%3E";
    css.textContent = `*{scrollbar-width:none;cursor:url("${finger}") 16 16,pointer!important}*::-webkit-scrollbar{display:none}
      :not(input,textarea){user-select:none;-webkit-user-select:none}`;
    document.head.append(css);
  });

  // ---- Mouse as a finger: drag to scroll, with momentum ----
  interface Drag {
    x: number; y: number; target: Element; trail: [time: number, at: number][];
    axis?: 'x' | 'y'; prop: 'scrollLeft' | 'scrollTop'; el?: HTMLElement | null; from: number; snap: string; pos?: number;
  }
  let touch: Drag | null = null, glide = 0, dragged = -1e9, lastUser = 0, lastRemote = 0;
  const scroller = (start: Element, axis: 'x' | 'y') => {
    for (let el: Element | null = start; el; el = el.parentElement) {
      const s = getComputedStyle(el);
      if (s.touchAction === 'none') return null; // the app handles this gesture itself
      const room = axis === 'x' ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight;
      if (room > 1 && (/auto|scroll/.test(axis === 'x' ? s.overflowX : s.overflowY) || el === document.scrollingElement)) return el as HTMLElement;
    }
    return null;
  };
  // Snapping fights a scripted scroll, so it is off while the finger moves. At the end, slide to where it would snap.
  const settle = (el: HTMLElement, snap: string, prop: Drag['prop']) => {
    const from = el[prop];
    el.style.scrollSnapType = snap;
    const to = el[prop];
    if (Math.abs(to - from) < 1) return;
    el.style.scrollSnapType = 'none';
    el[prop] = from;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 220);
      el[prop] = from + (to - from) * (1 - (1 - t) ** 3);
      if (t < 1) glide = requestAnimationFrame(step);
      else el.style.scrollSnapType = snap;
    };
    glide = requestAnimationFrame(step);
  };
  addEventListener('pointerdown', (e) => {
    lastUser = performance.now();
    const target = e.target as Element;
    if (e.pointerType !== 'mouse' || e.button || target.closest?.('input[type=range]')) return;
    cancelAnimationFrame(glide);
    touch = { x: e.clientX, y: e.clientY, target, trail: [], prop: 'scrollTop', from: 0, snap: '' };
  }, true);
  addEventListener('pointermove', (e) => {
    if (!touch) return;
    if (!e.buttons) { touch = null; return; }
    const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
    if (!touch.axis) {
      if (Math.hypot(dx, dy) < 8) return;
      touch.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      touch.prop = touch.axis === 'x' ? 'scrollLeft' : 'scrollTop';
      touch.el = scroller(touch.target, touch.axis);
      if (touch.el) {
        touch.from = touch.el[touch.prop];
        touch.snap = touch.el.style.scrollSnapType;
        touch.el.style.scrollSnapType = 'none';
        touch.el.style.scrollBehavior = 'auto';
      }
    }
    if (!touch.el) return;
    lastUser = performance.now();
    const at = touch.axis === 'x' ? dx : dy;
    touch.el[touch.prop] = touch.from - at;
    touch.trail.push([performance.now(), at]);
    touch.trail = touch.trail.filter(([t]) => performance.now() - t < 100);
  }, true);
  const lift = () => {
    const t = touch, el = t?.el;
    touch = null;
    if (!t || !el) return;
    dragged = performance.now();
    const first = t.trail[0], last = t.trail.at(-1);
    let speed = first && last && last[0] - first[0] > 10 && performance.now() - last[0] < 60 ? (last[1] - first[1]) / (last[0] - first[0]) : 0;
    let then = performance.now();
    const step = (now: number) => {
      const dt = Math.min(32, now - then), before = el[t.prop];
      then = now;
      lastUser = now;
      t.pos = (t.pos ?? before) - speed * dt;
      el[t.prop] = t.pos;
      speed *= 0.997 ** dt;
      if (Math.abs(speed) > 0.03 && t.pos > 0 && Math.abs(el[t.prop] - t.pos) < 2) glide = requestAnimationFrame(step);
      else settle(el, t.snap, t.prop);
    };
    glide = requestAnimationFrame(step);
  };
  addEventListener('pointerup', lift, true);
  addEventListener('pointercancel', lift, true);
  addEventListener('dragstart', (e) => e.preventDefault(), true);
  addEventListener('wheel', () => { lastUser = performance.now(); }, { capture: true, passive: true });

  // ---- Sync: repeat taps, typing and scrolling on the other frames ----
  // shortcut: matches elements by position in the page, so it needs the same screen on each phone; "Go" lines them up again.
  const pathOf = (start: Element) => {
    const path: number[] = [];
    let el: Element | null = start;
    for (; el && el !== document.body; el = el.parentElement) path.unshift([...el.parentElement?.children ?? []].indexOf(el));
    return el ? path : null;
  };
  const find = (path: number[]) => path.reduce<Element | undefined>((el, i) => el?.children[i], document.body);
  const share = (action: string, el: Element, extra?: object) => {
    const path = pathOf(el);
    if (path) tell('sync', { action, path, tag: el.tagName, ...extra });
  };
  addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    if (performance.now() - dragged < 50) { e.stopPropagation(); e.preventDefault(); } // a finger that scrolled does not also tap
    else share('click', e.target as Element);
  }, true);
  addEventListener('input', (e) => { if (e.isTrusted) share('input', e.target as Element, { value: (e.target as HTMLInputElement).value }); }, true);
  addEventListener('scroll', (e) => {
    if (lastUser <= lastRemote || performance.now() - lastUser > 400) return;
    const el = e.target === document ? document.scrollingElement : e.target as Element;
    if (el) share('scroll', el, { x: el.scrollLeft / (el.scrollWidth - el.clientWidth || 1), y: el.scrollTop / (el.scrollHeight - el.clientHeight || 1) });
  }, true);

  // ---- A slower, busier phone ----
  // A page cannot be given a slower processor, so the app's thread is held up after it works: a phone 3 times slower
  // waits twice as long again. Short bursts between two checks go unseen, so this is approximate.
  let slow = 1, monitor = false, running = false, lastEnd = 0, work = 0, since = 0, frames = 0;
  const frame = () => { frames++; if (monitor) requestAnimationFrame(frame); };
  const tick = () => {
    const now = performance.now(), gap = now - lastEnd;
    // Idle checks come about 4 ms apart; a longer gap was the app working. A hidden tab's timers are slow for other reasons.
    let busy = document.hidden || gap > 1000 ? 0 : Math.max(0, gap - 5);
    if (busy && slow > 1) {
      const until = now + Math.min(500, busy * (slow - 1));
      while (performance.now() < until);
      busy += performance.now() - now;
    }
    work += busy;
    lastEnd = performance.now();
    if (monitor && lastEnd - since >= 1000) {
      const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null;
      tell('stats', { busy: Math.min(1, work / (lastEnd - since)), heap, fps: Math.round(frames * 1000 / (lastEnd - since)) });
      work = frames = 0;
      since = lastEnd;
    }
    running = slow > 1 || monitor;
    if (running) setTimeout(tick, 0);
  };

  addEventListener('message', ({ origin, data }) => {
    if (origin !== PORTAL) return;
    if (data?.type === 'perf') {
      if (dark !== !!data.dark) { dark = !!data.dark; schemes.forEach((tell) => tell()); repaint(); }
      slow = Math.min(8, Math.max(1, +data.slow || 1));
      if (!monitor && data.monitor) requestAnimationFrame(frame);
      monitor = !!data.monitor;
      if (!running && (slow > 1 || monitor)) { running = true; lastEnd = since = performance.now(); work = 0; setTimeout(tick, 0); }
      return;
    }
    if (data?.type !== 'sync') return;
    lastRemote = performance.now();
    const el = data.tag === 'HTML' ? document.scrollingElement : find(data.path);
    if (!el || el.tagName !== data.tag) return;
    if (data.action === 'click') el instanceof HTMLElement ? el.click() : el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    else if (data.action === 'input') {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(el, data.value); // React ignores a plain el.value =
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      el.scrollLeft = data.x * (el.scrollWidth - el.clientWidth);
      el.scrollTop = data.y * (el.scrollHeight - el.clientHeight);
    }
  });

  // ---- Tell the portal about the current screen and any errors ----
  const route = () => tell('route', { route: location.pathname + location.search });
  for (const name of ['pushState', 'replaceState'] as const) {
    const original = history[name];
    history[name] = function (this: History, ...args: Parameters<History['pushState']>) { original.apply(this, args); route(); };
  }
  addEventListener('popstate', route);
  route();
  const problem = (text: unknown) => tell('problem', { text: String(text).slice(0, 500) });
  addEventListener('error', (e) => { if (e.message) problem(e.message); });
  addEventListener('unhandledrejection', (e) => problem(e.reason?.message ?? e.reason));
  const error = console.error;
  console.error = (...args: unknown[]) => {
    let i = 1;
    const first = args[0];
    problem(typeof first === 'string' ? first.replace(/%[sdo]/g, () => String(args[i++])) : (first as Error)?.message ?? first);
    error.apply(console, args);
  };
})();
