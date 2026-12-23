import { ANDROID, CHIPS, DEVICES, PLACES, PRESETS, SLOWEST, bootArgs as boot, measure, pixels, slug, type Device, type Hole } from './devices.js';

/** A dev server found running on this PC. Expo ones open in Expo Go on Android, any other in the phone's browser. */
interface Server { name: string; port: number; expo: boolean }
/** A running emulator: what it really has. `quota` is the share of a PC core each of its cores may use, in percent; 0 is no limit. */
interface Avd { name: string; status: 'booting' | 'ready'; ram: number; cores: number; quota: number }
/** One of Apple's iOS simulators, which only a Mac with Xcode has. */
interface Sim { name: string; udid: string; booted: boolean }
interface State { ios: Sim[]; servers: Server[]; avds: Avd[]; host: { ram: number; usable: number; limits: boolean; threads: number; cores: number; single: number; multi: number } }
type Level = 'off' | 'medium' | 'heavy';
interface Box extends HTMLDivElement { size: [number, number]; fit(): void; fold?(open: boolean): void }
interface Card {
  name: string; root: HTMLElement; route: string;
  load(route: string): void;
  settings(): void; // the monitor, load or real-limits switch changed
  gone?(): void;
  // web previews
  view?: HTMLIFrameElement; origin?(): string; caption?(): void; problem?(text: string): void; stats?(busy: number, heap: number | null, fps: number): void;
  // emulators
  avd?: string; update?(avd: Avd | undefined): void; open?(): void; poll?(): void;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) {
  const n = document.createElement(tag);
  Object.assign(n, props);
  n.append(...kids);
  return n;
}
function css<T extends HTMLElement>(n: T, styles: Record<string, string | number>) {
  const style = n.style as unknown as Record<string, string>;
  for (const [k, v] of Object.entries(styles)) style[k] = typeof v === 'number' && k !== 'zIndex' && k !== 'opacity' ? v + 'px' : String(v);
  return n;
}
const defaults = { app: '', scale: 0.6, sync: false, route: '', load: 'off' as Level, monitor: false, real: true, dark: false, net: 'full', font: 100, place: '',
  colours: {} as Record<string, string>, unfolded: {} as Record<string, boolean>,
  shown: ['iPhone 18 Pro', 'iPhone SE (2020, 2022)', 'Galaxy S26 Ultra'] };
const prefs: typeof defaults = { ...defaults, ...JSON.parse(localStorage.portal2 || '{}') };
const save = () => { localStorage.portal2 = JSON.stringify(prefs); };
let state: State = { ios: [], servers: [], avds: [], host: { ram: 0, usable: 0, limits: true, threads: 4, cores: 4, single: 1, multi: 1 } }, pictures: string[] = [];
const cards = new Map<string, Card>(), building = new Set<string>();
const app = () => state.servers.find((a) => a.name === prefs.app);
const gb = (mb: number) => (mb / 1024).toFixed(1).replace('.0', '');

/** Extra load: how much slower a web preview's thread runs, and the share of an emulator's cores and memory kept busy. */
const LOADS: Record<Level, { slow: number; cpu: number; ram: number }> =
  { off: { slow: 1, cpu: 0, ram: 0 }, medium: { slow: 1.5, cpu: .5, ram: .4 }, heavy: { slow: 3, cpu: 1, ram: .7 } };

/** Sends a command to the portal. Returns what went wrong, or '' when it worked. */
async function post(path: string, args: Record<string, string | number>) {
  try {
    const r = await fetch(`/api/${path}?${new URLSearchParams(args as Record<string, string>)}`, { method: 'POST' });
    return r.ok ? '' : $('message').textContent = await r.text();
  } catch (e) { return $('message').textContent = (e as Error).message; }
}

// ---- Pictures ----
const url = (file: string) => `/bezel?file=${encodeURIComponent(file)}`;
const measured = new Map<string, Promise<Hole | null>>();
function picture(file: string) {
  if (!measured.has(file)) measured.set(file, (async () => {
    const img = new Image();
    img.src = url(file);
    await img.decode();
    return measure(img, file.startsWith('Nokia') ? 0.31 : 0.5);
  })().catch(() => null));
  return measured.get(file)!;
}
/** Pictures are named "<device> - <colour> - <Folded|Unfolded|Cover> - <width>x<height>.png"; colour and state are optional. */
function variants(name: string, unfolded = false): Record<string, string> {
  const out: Record<string, string> = {}, start = name.replace(/ ?\/ ?/g, ' + ') + ' - ';
  for (const f of pictures) {
    const size = / - \d+x\d+\.png$/.exec(f);
    if (!size || !f.startsWith(start)) continue;
    const parts = f.slice(start.length, size.index).split(' - ').filter(Boolean);
    const state = ['Folded', 'Unfolded', 'Cover'].includes(parts.at(-1)!) ? parts.pop() : '';
    if (state !== 'Cover' && (state === 'Unfolded') === unfolded) out[parts.join(' - ') || 'Standard'] = f;
  }
  return out;
}
const colours = (name: string) => variants(name);
const choose = (own: Record<string, string>, name: string, named = '') =>
  own[prefs.colours[name] ?? ''] ?? Object.values(own)[0] ?? (pictures.includes(named) ? named : null);
const pictureFor = (name: string) => choose(colours(name), name, DEVICES[name]!.picture);
const openFor = (name: string) => choose(variants(name, true), name, DEVICES[name]!.fold?.open);
const radii = (m: Hole, k: number) => m.r.map((r) => r * k + 'px').join(' ');
const art = (file: string) => make('img', { className: 'art', src: url(file), alt: '' });

/** Wraps a phone so it can be shown at any size. `full` is the most room it ever takes, for the focused view. */
function scaled(phone: HTMLElement, size: [number, number], full = size, shrink = 1): Box {
  const box: Box = Object.assign(make('div', { className: 'scaled' }, phone), { size, fit: () => {
    const stage = $('stage');
    const s = box.closest('.focus') ? Math.min(1.2, (stage.clientHeight - 190) / full[1], (stage.clientWidth - 50) / full[0]) : prefs.scale * shrink;
    phone.style.transform = `scale(${s})`;
    css(box, { width: box.size[0] * s, height: box.size[1] * s });
  } });
  return box;
}
const fitAll = () => document.querySelectorAll<Box>('.scaled').forEach((b) => b.fit());

/** Puts a screen of w × h points in a phone picture, or in a plain frame if there is none. */
function shell(screen: HTMLElement, w: number, h: number, file: string | null, m: Hole | null, notch: boolean) {
  const phone = make('div', { className: 'phone' });
  const fit = <T extends HTMLElement>(n: T, x: number, y: number, W: number, H: number) => css(n, { left: x, top: y, width: W, height: H });
  let size: [number, number];
  if (m && file) {
    const kx = w / m.sw, ky = h / m.sh;
    size = [m.w * kx, m.h * ky];
    fit(screen, m.x * kx, m.y * ky, w, h).style.borderRadius = radii(m, kx);
    phone.append(screen, fit(art(file), 0, 0, ...size));
  } else {
    const r = notch ? 44 : 6, bar = notch ? 14 : 70;
    size = [w + 28, h + 2 * bar];
    phone.append(css(fit(make('div', { className: 'plain' }), 0, 0, ...size), { borderRadius: r + 14 }), css(fit(screen, 14, bar, w, h), { borderRadius: r }));
    if (notch) screen.append(make('div', { className: 'notch' }));
  }
  return scaled(phone, size, size, Math.min(1, 900 / Math.max(w, h) * 1.1)); // kiosks and monitors shrink to sit beside phones
}

/** Runs a folding phone: `draw(t)` poses it (0 folded, 1 open) and returns its size at that moment. */
function folding(phone: HTMLElement, full: [number, number], isOpen: boolean, draw: (t: number) => [number, number]) {
  let turn = +isOpen, frame = 0;
  const box = scaled(phone, draw(turn), full);
  box.fold = (open) => {
    cancelAnimationFrame(frame);
    const from = turn, to = +open, start = performance.now(), ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 1100;
    const step = (now: number) => {
      const p = Math.min(1, Math.max(0, now - start) / ms), ease = p < .5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2;
      box.size = draw(turn = p === 1 ? to : from + (to - from) * ease);
      box.fit();
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
  return box;
}

/** A phone that folds top to bottom. Folded, the app is out of sight behind the cover display. */
function flippable(screen: HTMLElement, name: string, dev: Device, file: string, m: Hole, resized: (open: boolean) => void) {
  const { w, h } = dev, kx = w / m.sw, ky = h / m.sh, W = m.w * kx, H = m.h * ky;
  const at = <T extends HTMLElement>(n: T, x: number, y: number, wide: number, high: number) => css(n, { position: 'absolute', left: x, top: y, width: wide, height: high });
  at(screen, m.x * kx, m.y * ky, w, h).style.borderRadius = radii(m, kx);
  const asleep = css(at(make('div', { className: 'asleep' }), m.x * kx, m.y * ky, w, h), { borderRadius: radii(m, kx) });
  const base = at(art(file), 0, 0, W, H);
  const top = css(at(make('div', {}, asleep, at(art(file), 0, 0, W, H)), 0, 0, W, H), { clipPath: 'inset(-20px -20px 50% -20px)', pointerEvents: 'none' });
  const clock = make('span', { className: 'clock' });
  const cover = at(make('div', { className: 'cover' }, make('div', { className: 'panel' }, make('i'), make('i'), clock)), 0, H / 2, W, H / 2);
  // The scene moves up when folded, and would sit unseen over the phone's own buttons: only its screen takes clicks.
  const scene = css(at(make('div', {}, screen, base, top, cover), 0, 0, W, H), { perspective: '2600px', pointerEvents: 'none' });
  screen.style.pointerEvents = 'auto';
  let placed: boolean | null = null;
  return folding(make('div', { className: 'phone' }, scene), [W, H], prefs.unfolded[name] ?? true, (t) => {
    const angle = (1 - t) * 180, past = angle > 90, open = t === 1;
    if (placed !== !past) { placed = !past; screen.inert = past; resized(placed); }
    clock.textContent = new Date().toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' });
    screen.style.clipPath = open ? 'none' : `inset(${h / 2}px 0 0 0)`;
    base.style.clipPath = open ? 'none' : 'inset(50% -20px -20px -20px)';
    css(top, { transform: `rotateX(${-angle}deg)`, opacity: open ? 0 : 1, transition: open ? 'opacity .35s' : 'none', visibility: past ? 'hidden' : '' });
    css(cover, { transformOrigin: '50% 0', transform: `rotateX(${180 - angle}deg)`, visibility: past ? '' : 'hidden' });
    scene.style.top = -H / 2 * (1 - t) + 'px';
    return [W, H / 2 * (1 + t)];
  });
}

/** A phone that opens like a book. One live screen moves between the two displays, so the app really resizes. */
function foldable(screen: HTMLElement, name: string, dev: Device, file: string, open: string, m: Hole, mo: Hole, resized: (open: boolean) => void) {
  const { w, h } = dev, W = dev.fold!.w!, H = dev.fold!.h!;
  const k = w / m.sw, ky = h / m.sh, K = W / mo.sw, Ky = H / mo.sh;
  const full: [number, number] = [mo.w * K, mo.h * Ky], half = full[0] / 2, tall = Math.max(full[1], m.h * ky), narrow = m.w * k;
  const top = (tall - full[1]) / 2, frontTop = (tall - m.h * ky) / 2;
  const phone = make('div', { className: 'phone' });
  // Folded, the scene reaches left over the next phone: only its screen takes clicks.
  const scene = css(make('div'), { left: 0, top: 0, width: full[0], height: tall, perspective: '2600px', pointerEvents: 'none' });
  screen.style.pointerEvents = 'auto';
  const at = <T extends HTMLElement>(n: T, x: number, y: number, wide: number, high: number, z: number) =>
    css(n, { position: 'absolute', left: x, top: y, width: wide, height: high, zIndex: z });
  const side = (clip: string, z: number) => { // one half of the open phone, its screen off while it turns
    const asleep = at(make('div', { className: 'asleep' }), mo.x * K, top + mo.y * Ky, W, H, 0);
    asleep.style.borderRadius = radii(mo, K);
    return css(at(make('div', {}, asleep, at(art(open), 0, top, ...full, 1)), 0, 0, full[0], tall, z), { clipPath: clip, pointerEvents: 'none' });
  };
  const right = side('inset(-20px -20px -20px 50%)', 1), left = side('inset(-20px 50% -20px -20px)', 4);
  const front = at(art(file), half, frontTop, narrow, m.h * ky, 6);
  const rim = at(art(open), 0, top, ...full, 5); // the picture again, above the live screen
  scene.append(right, left, screen, front, rim);
  phone.append(scene);
  let placed: boolean | null = null;
  const place = (isOpen: boolean) => {
    if (placed === isOpen) return;
    placed = isOpen;
    if (isOpen) at(screen, mo.x * K - .5, top + mo.y * Ky, W, H, 3).style.borderRadius = radii(mo, K);
    else at(screen, half + m.x * k, frontTop + m.y * ky, w, h, 5).style.borderRadius = radii(m, k);
    resized(isOpen);
  };
  return folding(phone, [full[0], tall], !!prefs.unfolded[name], (t) => {
    const angle = t * 180, past = angle > 90;
    place(past);
    const lift = `rotateY(${-angle}deg)`;
    front.style.visibility = past ? 'hidden' : '';
    css(front, { transformOrigin: '0 50%', transform: lift });
    css(screen, { transformOrigin: past ? '50% 50%' : `${-m.x * k}px 50%`, transform: past ? 'none' : lift });
    screen.style.clipPath = past && t < 1 ? 'inset(0 0 0 50%)' : 'none';
    css(left, { visibility: past ? '' : 'hidden', opacity: t < 1 ? 1 : 0, transition: t < 1 ? 'none' : 'opacity .35s', // the inner screen wakes up
      transformOrigin: '50% 50%', transform: `rotateY(${180 - angle}deg)` });
    right.style.visibility = t ? '' : 'hidden';
    rim.style.visibility = past ? '' : 'hidden';
    rim.style.clipPath = t < 1 ? 'inset(-20px -20px -20px 50%)' : 'none';
    scene.style.left = -half * (1 - t) + 'px';
    return [narrow + (full[0] - narrow) * t, tall];
  });
}

/** A small graph of a reading's last minute. */
function spark() {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), line = document.createElementNS(NS, 'polyline');
  svg.setAttribute('viewBox', '0 0 60 16');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true'); // the figure beside it says the same
  svg.append(line);
  const past: number[] = [];
  return { svg, push: (now: number | null) => {
    if (now == null) past.length = 0; else if (past.push(now) > 30) past.shift();
    line.setAttribute('points', past.map((v, i) => `${60 - (past.length - i) * 2},${15 - Math.min(1, v) * 14}`).join(' '));
    line.style.stroke = (past.at(-1) ?? 0) > .85 ? 'var(--bad)' : '';
  } };
}

// ---- What every device card has ----
let unfocus: (() => void) | null = null, monitoring = false;
function frame(name: string) {
  const root = make('section', { className: 'device' });
  const caption = make('p'), hardware = make('p', { className: 'hw' });
  const cpu = spark(), ram = spark(), cpuText = make('span'), ramText = make('span');
  // Its readings live in the performance panel on the right, not on the card. Clicking them finds the card.
  const monitor = make('section', { className: 'monitor', onclick: () => root.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) },
    make('h3', { textContent: name }), make('p', {}, 'CPU'), cpu.svg, cpuText, make('p', {}, 'RAM'), ram.svg, ramText);
  monitor.dataset.for = name;
  $('perf').append(monitor);
  const problems = make('ol', { className: 'problems', hidden: true });
  const alert = make('button', { className: 'bad', hidden: true, onclick: () => { problems.hidden = !problems.hidden; } });
  let count = 0;
  const problem = (text: string) => {
    alert.hidden = false;
    alert.textContent = `${++count} error${count > 1 ? 's' : ''}`;
    if (count <= 50) problems.append(make('li', { textContent: text }));
  };
  const clear = () => { count = 0; alert.hidden = problems.hidden = true; problems.replaceChildren(); };
  const focus = make('button', { textContent: 'Focus', onclick: () => {
    const on = !root.classList.contains('focus');
    unfocus?.();
    const set = (now: boolean) => { root.classList.toggle('focus', now); focus.textContent = now ? 'Show all' : 'Focus'; };
    set(on);
    unfocus = on ? () => set(false) : null;
    $('stage').classList.toggle('focused', on);
    fitAll();
  } });
  const bar = make('div', { className: 'bar' }, focus);
  const own = Object.keys(colours(name));
  if (own.length > 1) {
    const pick = make('select', { onchange: () => { prefs.colours[name] = pick.value; save(); redraw(name); } }, ...own.map((c) => make('option', { textContent: c })));
    pick.value = prefs.colours[name] ?? own[0]!;
    pick.setAttribute('aria-label', `${name} colour`);
    bar.append(pick);
  }
  root.append(make('h2', { textContent: name }), caption, hardware, bar, problems);
  /** Shows the monitor's two readings as a share of the whole; null starts a graph again. */
  const stats = (cpuNow: number | null, cpuLabel: string, ramNow: number | null, ramLabel: string) => {
    cpu.push(cpuNow); ram.push(ramNow);
    cpuText.textContent = cpuLabel; ramText.textContent = ramLabel;
  };
  stats(null, '…', null, '…');
  /** Says what this device is, then what is real (✓), approximate (≈) and not simulated (✕) about it. */
  const badges = (plain: string, list: [kind: 'real' | 'approx' | 'none' | 'warn', text: string, why: string][]) => {
    const key = JSON.stringify([plain, list]);
    if (hardware.dataset.key === key) return;
    hardware.dataset.key = key;
    const mark = { real: '✓ ', approx: '≈ ', none: '✕ ', warn: '! ' };
    hardware.replaceChildren(plain, ...list.map(([kind, text, title]) => make('span', { className: `badge ${kind}`, textContent: mark[kind] + text, title })));
  };
  return { root, caption, monitor, bar, stats, alert, problem, clear, badges };
}
/** The Fold / Unfold button of a folding phone. */
function foldButton(name: string, startsOpen: boolean, box: Box) {
  let open = prefs.unfolded[name] ?? startsOpen;
  const b = make('button', { textContent: open ? 'Fold' : 'Unfold', onclick: () => {
    open = prefs.unfolded[name] = !open;
    save(); b.textContent = open ? 'Fold' : 'Unfold'; box.fold!(open);
  } });
  return b;
}
const removeButton = (name: string) => {
  const b = make('button', { textContent: 'Remove', onclick: () => toggle(name, false) });
  b.setAttribute('aria-label', `Remove ${name}`);
  return b;
};

// ---- Web previews: the app's web version at the device's size ----
async function webCard(name: string): Promise<Card> {
  const dev = DEVICES[name]!, { group, w, h, insets, notes, fold } = dev, chip = CHIPS[dev.chip];
  const ui = frame(name), file = pictureFor(name);
  // What the app page reads as it starts. A frame's name cannot change later, so a new place means a new frame.
  const named = () => `insets:${insets};dark:${+prefs.dark}${PLACES[prefs.place] ? `;geo:${PLACES[prefs.place]}` : ''}`;
  const place = () => named().split(';geo:')[1];
  const newView = () => make('iframe', { title: `${name} preview`, name: named() });
  let view = newView();
  const screen = make('div', { className: 'screen' }, view);
  const apple = group === 'iPhone' && !fold;
  if (apple) {
    const time = make('div', { className: 'overlay time', textContent: '9:41' });
    time.style.top = Math.max(1, insets[0] / 2 - 10) + 'px';
    screen.append(time);
    if (insets[2] > 0) screen.append(make('div', { className: 'overlay homebar' }));
  }
  let size: (number | string)[] = [w, h];
  // Every preview has its own web address, so the browser gives each its own process: slowing one leaves the rest alone.
  const origin = () => `http://${slug(name)}.${app()?.port}.localhost:4001`;
  const card: Card = { name, root: ui.root, route: '', view, origin,
    caption: () => {
      ui.caption.textContent = `${size.join(' × ')}${notes.startsWith('~') ? ' (estimated)' : ''} · ${card.route || 'not loaded'}`;
      ui.caption.title = ui.caption.textContent + (notes ? ` · ${notes}` : '');
    },
    problem: ui.problem,
    load: (route) => {
      ui.clear(); card.route = '';
      if (view.name.split(';geo:')[1] !== place()) { const next = newView(); view.replaceWith(next); view = card.view = next; }
      if (app()) { view.removeAttribute('srcdoc'); view.src = origin() + (route || '/'); }
      else { view.removeAttribute('src'); view.srcdoc = '<p style="font:16px system-ui;padding:80px 24px;text-align:center">No dev server is running on this PC. Start yours (for example <code>npx expo start</code>) and it appears here.</p>'; }
      card.caption!();
    },
    settings: () => {
      const slow = Math.min(8, (prefs.real && chip ? Math.max(1, state.host.single / chip[1]) : 1) * LOADS[prefs.load].slow);
      ui.badges(chip ? `${dev.chip} · ${dev.ram} GB` : '', [
        ['none', group === 'iPhone' || group === 'iPad' ? 'not iOS' : 'web preview', 'The web version of your app at this device\'s size and safe areas. Native parts (camera, push, haptics) need a real device.'],
        slow > 1.05 ? ['approx', `${slow.toFixed(1)}× slower`, 'A browser cannot give a page a slower processor. The app\'s thread is held up after it works, by the ratio of this PC\'s speed to the chip\'s, and by the load setting. Short bursts of work go unslowed.']
          : ['none', 'not slowed', chip && prefs.real ? 'This chip is at least as fast per core as this PC, so there is nothing to slow down.' : 'No slowdown is set.'],
        ...(chip ? [['none', 'memory not limited', `A browser cannot cap a page's memory. The real device has ${dev.ram} GB; the monitor shows what the app uses.`] as ['none', string, string]] : []),
      ]);
      ui.monitor.hidden = !prefs.monitor;
      view.style.colorScheme = prefs.dark ? 'dark' : 'light'; // the app sees this as the phone's dark mode
      if (card.route) view.contentWindow?.postMessage({ type: 'perf', slow, monitor: prefs.monitor, dark: prefs.dark }, origin());
    },
    stats: (busy, heap, fps) => ui.stats(busy, `${Math.round(busy * 100)}% of app thread · ${fps} fps`,
      heap && dev.ram ? heap / 2 ** 30 / dev.ram : null,
      heap == null ? 'not readable in this browser' : `${Math.round(heap / 2 ** 20)} MB app memory${dev.ram ? ` of ${dev.ram} GB, not capped` : ''}`),
  };
  const m = file ? await picture(file) : null, unfolded_ = fold ? openFor(name) : null, mo = unfolded_ ? await picture(unfolded_) : null;
  let box: Box;
  if (m && fold && (mo || fold.flip)) {
    box = fold.flip ? flippable(screen, name, dev, file!, m, (open) => { size = open ? [w, h] : ['folded']; card.caption!(); })
      : foldable(screen, name, dev, file!, unfolded_!, m, mo!, (open) => { size = open ? [fold.w!, fold.h!] : [w, h]; card.caption!(); });
    ui.bar.append(foldButton(name, !!fold.flip, box));
  } else box = shell(screen, w, h, file, m, insets[2] > 0);
  ui.bar.append(removeButton(name), ui.alert);
  ui.root.append(box);
  return card;
}

// ---- iPhones and iPads on a Mac: Apple's own iOS simulators ----
const sim = (name: string) => state.ios.find((s) => s.name === name);
async function iosCard(name: string): Promise<Card> {
  const dev = DEVICES[name]!, ui = frame(name), file = pictureFor(name), udid = sim(name)!.udid;
  const view = make('img', { alt: `${name} screen`, draggable: false });
  css(view, { width: '100%', height: '100%', touchAction: 'none' });
  const wait = make('div', { className: 'wait' });
  const screen = make('div', { className: 'screen' }, view, wait);
  const send = (args: Record<string, string | number>) => post('ios/input', { udid, ...args });
  let booted: boolean | null = null, applied = '', from: [number, number] | null = null;
  // The simulator takes touches in points, as the device list gives its size.
  const point = (e: PointerEvent): [number, number] => {
    const r = view.getBoundingClientRect();
    return [Math.round((e.clientX - r.x) / r.width * dev.w), Math.round((e.clientY - r.y) / r.height * dev.h)];
  };
  view.onpointerdown = (e) => { from = point(e); view.setPointerCapture(e.pointerId); };
  view.onpointerup = (e) => {
    if (!from) return;
    const [x, y] = from, [x2, y2] = point(e);
    from = null;
    send(Math.hypot(x2 - x, y2 - y) > 8 ? { kind: 'swipe', x, y, x2, y2 } : { kind: 'tap', x: x2, y: y2 });
  };
  const power = make('button', { onclick: async () => {
    power.disabled = true;
    wait.hidden = false; wait.textContent = booted ? 'Shutting down…' : 'Booting iOS…';
    await post(booted ? 'ios/stop' : 'ios/start', { udid });
    refresh();
  } });
  const open = make('button', { textContent: 'Open app', onclick: () => card.open!() });
  const home = make('button', { textContent: 'Home', onclick: () => send({ kind: 'home' }) });
  const box = shell(screen, dev.w, dev.h, file, file ? await picture(file) : null, false);
  ui.bar.append(power, open, home, removeButton(name), ui.alert);
  ui.root.append(box);
  const card: Card = { name, root: ui.root, route: '', load: () => {}, gone: () => view.removeAttribute('src'),
    open: async () => { if (booted && app()) await post('ios/open', { udid, port: app()!.port, route: prefs.route }); },
    update: () => {
      const now = !!sim(name)?.booted, was = booted;
      if (now !== was) {
        booted = now; applied = '';
        power.disabled = false; power.textContent = now ? 'Shut down' : 'Boot'; open.disabled = home.disabled = !now;
        wait.hidden = now; wait.textContent = 'Off. Press Boot to start this simulator.';
        if (now) view.src = `/api/ios/screen?udid=${udid}`; else view.removeAttribute('src');
        if (now && was === false) card.open!(); // a simulator that has just booted goes straight to the app
      }
      card.settings();
    },
    settings: () => {
      ui.caption.textContent = `${dev.w} × ${dev.h} · ${booted ? 'ready' : 'off'}`;
      ui.monitor.hidden = true;
      ui.badges(`${dev.chip} · ${dev.ram} GB`, [
        ['real', 'iOS simulator', 'Apple\'s own simulator from Xcode, running real iOS on this Mac.'],
        ['none', 'Mac speed and memory', `Apple's simulator runs at this Mac's speed with this Mac's memory. It does not imitate the ${dev.chip} or its ${dev.ram} GB.`],
        ['none', 'no network or load setting', 'Network speed, text size and load apply to Android emulators only. Dark mode and location work here.']]);
      const want = `${+prefs.dark};${prefs.place}`, at = PLACES[prefs.place];
      if (booted && applied !== want) { applied = want; post('ios/conditions', { udid, dark: +prefs.dark, ...(at ? { lat: at[0], lon: at[1] } : {}) }); }
    } };
  return card;
}

// ---- Android phones: real emulators ----
const bootArgs = (name: string) => boot(name, state.host, prefs.real);
async function androidCard(name: string): Promise<Card> {
  const dev = DEVICES[name]!, fold = dev.fold, avd = slug(name, '_'), ui = frame(name), file = pictureFor(name);
  const canvas = make('canvas', { tabIndex: 0 });
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', `${name} screen. The mouse works as a finger; type to enter text.`);
  const wait = make('div', { className: 'wait' });
  const screen = make('div', { className: 'screen' }, canvas, wait);
  const send = (args: Record<string, string>) => post('android/input', { avd, ...args });
  const key = (label: string, code: string) => make('button', { textContent: label, onclick: () => send({ kind: 'key', key: code }) });
  const open = make('button', { textContent: 'Open app', onclick: () => card.open!() });
  const shot = make('button', { textContent: 'Screenshot', onclick: () => canvas.toBlob((png) => {
    if (png) make('a', { href: URL.createObjectURL(png), download: `${name}.png` }).click();
  }) });
  const keys = [open, key('Back', 'BACK'), key('Home', 'HOME'), key('Recents', 'APP_SWITCH'), shot];
  const remove = removeButton(name);
  let status: 'off' | Avd['status'] = 'off', info: Avd | undefined, error = '', abort: AbortController | null = null;
  let size = [1080, 2340], physical = size, unfolded = false, applied = '', conditions = '', logging: AbortController | null = null;
  let last: { busy: number; total: number; appBusy: number } | null = null;
  /** The app's JavaScript errors, read from Android's log as they happen. */
  const logs = async () => {
    const mine = logging = new AbortController();
    try {
      const r = await fetch(`/api/android/log?avd=${avd}`, { signal: mine.signal });
      const lines = r.body!.pipeThrough(new TextDecoderStream()).getReader();
      for (let rest = ''; ;) {
        const { done, value } = await lines.read();
        if (done) break;
        const whole = (rest + value).split('\n');
        rest = whole.pop()!;
        whole.filter((l) => l.trim()).forEach(ui.problem);
      }
    } catch { /* the emulator went away */ }
  };
  const power = make('button', { onclick: async () => {
    power.disabled = true;
    if (status === 'off') { wait.textContent = 'Starting…'; error = await post('android/start', bootArgs(name)); }
    else await post('android/stop', { avd });
    refresh();
  } });

  const m = file ? await picture(file) : null, unfolded_ = fold ? openFor(name) : null, mo = unfolded_ ? await picture(unfolded_) : null;
  /** Folding changes the size of the real Android screen, so the app lays itself out again. */
  const resize = async () => {
    if (status !== 'ready' || !mo) return;
    await post('android/resize', unfolded ? { avd, ...pixels(dev, fold!.w, fold!.h) } : { avd, w: 0, h: 0 });
    abort?.abort();
    stream();
  };
  let box: Box;
  if (m && fold && (mo || fold.flip)) {
    box = fold.flip ? flippable(screen, name, dev, file!, m, () => {})
      : foldable(screen, name, dev, file!, unfolded_!, m, mo!, (isOpen) => { if (unfolded !== isOpen) { unfolded = isOpen; resize(); } });
    ui.bar.append(foldButton(name, !!fold.flip, box));
  } else {
    box = shell(screen, dev.w, dev.h, file, m, true);
    screen.querySelector('.notch')?.remove();
  }
  ui.bar.append(power, ...keys, remove, ui.alert);
  ui.root.append(box);

  async function stream() {
    const mine = abort = new AbortController();
    try {
      if (!window.VideoDecoder) throw new Error('This browser cannot decode the Android screen (no WebCodecs).');
      const r = await fetch(`/api/android/screen?avd=${avd}`, { signal: mine.signal });
      if (!r.ok) throw new Error(await r.text());
      const sizes = ['X-Size', 'X-Physical'].map((h) => r.headers.get(h)!.split('x').map(Number));
      if (sizes.every((s) => s[0] && s[1])) [size, physical] = sizes as [number[], number[]];
      await decode(r.body!.getReader(), canvas);
      if (abort === mine) return stream();
    } catch (e) {
      if (!mine.signal.aborted) $('message').textContent = `${name}: ${(e as Error).message}`;
    }
    if (abort === mine) abort = null; // the next state refresh reconnects
  }

  const card: Card = { name, root: ui.root, route: '', avd, load: () => {}, gone: () => { abort?.abort(); logging?.abort(); },
    open: async () => {
      if (status !== 'ready') return;
      open.disabled = true;
      ui.caption.textContent = 'Opening…';
      await post('android/open', { avd, port: app()?.port ?? 0, route: prefs.route });
      open.disabled = false;
      card.settings();
    },
    update: (now) => {
      const next = now?.status ?? 'off', was = status;
      info = now; status = next;
      power.disabled = false;
      power.textContent = next === 'off' ? 'Boot' : 'Shut down';
      remove.hidden = next !== 'off';
      keys.forEach((k) => { k.disabled = next !== 'ready'; });
      wait.hidden = next === 'ready';
      if (next === 'booting') { error = ''; wait.textContent = 'Booting Android…'; }
      if (next !== 'ready') { abort?.abort(); logging?.abort(); abort = null; applied = conditions = ''; last = null; ui.stats(null, '…', null, '…'); }
      else if (was !== 'ready') {
        resize().then(() => { if (!abort) stream(); });
        logs();
        if (was === 'booting' && app()) card.open!(); // a phone that has just booted goes straight to the app
      }
      else if (!abort) stream();
      card.settings();
    },
    settings: () => {
      const want = bootArgs(name), chip = prefs.real && CHIPS[dev.chip] ? dev.chip : '';
      ui.caption.textContent = `${dev.w} × ${dev.h}${dev.notes.startsWith('~') ? ' (estimated)' : ''} · ${status}`;
      ui.caption.title = dev.notes;
      ui.monitor.hidden = !prefs.monitor || status === 'off';
      const plain = `${dev.chip || 'Generic phone'} · ${dev.ram} GB`, real = CHIPS[dev.chip]?.[0] ?? 0, has = info ?? want;
      const android: ['real', string, string] = ['real', 'Android 16', 'Real Android running in an emulator. Every phone gets standard Android 16, not the version or the maker\'s skin it shipped with.'];
      const cores: ['real', string, string] = ['real', has.cores < real ? `${has.cores} of ${real} cores` : `${has.cores} cores`,
        has.cores < real ? `This PC has ${state.host.cores} processor cores, so the emulator cannot give the phone all ${real}.` : 'The emulator gives Android this many processor cores.'];
      const unlimited: ['none', string, string] = chip && !state.host.limits ? ['none', 'speed not simulated', `Only Linux can hold an emulator's cores back to a chip's speed. Here the phone runs at the emulator's full speed, which may be faster or slower than a real ${dev.chip}.`]
        : ['none', chip ? 'slower than the real phone' : 'no speed limit', chip ? `Nothing is held back, and the emulator is still slower than a real ${dev.chip}: it draws the screen through this PC. Expect about 40 frames a second where the phone does 60 to 120, so do not judge this phone's smoothness here.` : 'Runs at this PC\'s full speed.'];
      const speed = (quota: number, text: string): ['approx', string, string] => ['approx', text,
        `Each of the phone's cores is held to ${quota}% of a PC core, to match the chip's benchmark score against what an emulator manages on this PC with no limit. It is PC cores slowed down, not the chip itself.${quota <= SLOWEST ? ` This is the slowest the emulator stays usable at: the real ${dev.chip} is slower still.` : ''}`];
      if (!info) {
        ui.badges(plain, chip ? [android, ['real', `boots with ${gb(want.ram)} GB`, `Needs ${gb(want.ram + 1024)} GB of this PC's memory. It is refused if that is not free.`], cores, want.quota ? speed(want.quota, `${dev.chip} speed`) : unlimited]
          : [android, ['none', 'boots with 2 GB, full speed', 'Real RAM and CPU is off, or this is a generic phone.']]);
        wait.textContent = error || 'Off. Press Boot to start this phone.';
        return;
      }
      ui.badges(plain, [android, ['real', `${gb(info.ram)} GB memory`, 'Android really has this much memory.'], cores,
        info.quota ? speed(info.quota, info.quota <= SLOWEST && want.quota === SLOWEST ? 'slowest setting' : `${dev.chip} speed`) : status === 'booting' && want.quota ? speed(want.quota, 'speed limit after boot') : unlimited,
        ...(chip && (info.ram !== want.ram || info.cores !== want.cores || !info.quota !== !want.quota && status === 'ready')
          ? [['warn', 'not this phone\'s specs', `It was booted without them. Shut down and boot again for ${dev.ram} GB and the speed limit.`] as ['warn', string, string]] : [])]);
      if (status === 'ready' && applied !== prefs.load) {
        applied = prefs.load;
        post('android/load', { avd, cpu: Math.round(info.cores * LOADS[applied as Level].cpu), ram: Math.round(LOADS[applied as Level].ram * 100) });
      }
      const place = PLACES[prefs.place];
      const now = { avd, dark: +prefs.dark, font: prefs.font, net: prefs.net, ...(place ? { lat: place[0], lon: place[1] } : {}) };
      if (status === 'ready' && conditions !== JSON.stringify(now)) { conditions = JSON.stringify(now); post('android/conditions', now); }
    },
    poll: async () => {
      if (status !== 'ready' || !info) return;
      const r = await fetch(`/api/android/stats?avd=${avd}`).catch(() => null);
      if (!r?.ok) return;
      const now: { busy: number; total: number; mem: number; free: number; app: number; appBusy: number } = await r.json();
      const share = (key: 'busy' | 'appBusy') => last && now.total > last.total ? Math.max(0, now[key] - last[key]) / (now.total - last.total) : null;
      const cpu = share('busy'), mine = share('appBusy');
      last = now;
      ui.stats(cpu, cpu == null ? '…' : `${Math.round(cpu * 100)}% of ${info.cores} cores${now.app && mine != null ? `, the app ${Math.round(mine * 100)}%` : ''}`,
        1 - now.free / now.mem, `${gb((now.mem - now.free) / 1024)} of ${gb(now.mem / 1024)} GB${now.app ? `, the app ${Math.round(now.app / 1024)} MB` : ''} · inside Android, without the screen stream`);
    },
  };

  // ---- The mouse is a finger: every press, move and lift goes to the phone, in order ----
  const queue: { x: number; y: number; down: number; move: boolean }[] = [];
  let sending = false, pressed = false;
  const finger = async (p: number[], down: boolean) => {
    if (down && queue.at(-1)?.move) queue.pop(); // only the newest position matters
    // A folded-out screen is drawn smaller, centred on the emulator's display: touches are sent in the display's own pixels.
    const s = Math.min(physical[0]! / size[0]!, physical[1]! / size[1]!);
    queue.push({ x: Math.round((physical[0]! - size[0]! * s) / 2 + p[0]! * s), y: Math.round((physical[1]! - size[1]! * s) / 2 + p[1]! * s), down: +down, move: down && pressed });
    pressed = down;
    if (sending) return;
    sending = true;
    for (let next; (next = queue.shift());) await post('android/touch', { avd, x: next.x, y: next.y, down: next.down });
    sending = false;
  };
  const at = (e: MouseEvent) => {
    const b = canvas.getBoundingClientRect();
    return [(e.clientX - b.left) / b.width * size[0]!, (e.clientY - b.top) / b.height * size[1]!]
      .map((v, i) => Math.round(Math.min(Math.max(v, 0), size[i]! - 1)));
  };
  let held = false;
  canvas.onpointerdown = (e) => { if (e.button) return; canvas.setPointerCapture(e.pointerId); held = true; finger(at(e), true); };
  canvas.onpointermove = (e) => { if (held) finger(at(e), true); };
  canvas.onpointerup = canvas.onpointercancel = (e) => { if (held) { held = false; finger(at(e), false); } };
  // The wheel drags a finger too.
  let wheel: number[] | null = null, timer = 0;
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (held) return;
    if (!wheel) { wheel = at(e); finger(wheel, true); }
    const here = wheel = [wheel[0]!, Math.round(Math.min(Math.max(wheel[1]! - e.deltaY * 1.5, 1), size[1]! - 2))];
    finger(here, true);
    clearTimeout(timer);
    timer = setTimeout(() => { finger(here, false); wheel = null; }, 90);
  }, { passive: false });
  const KEYS: Record<string, string> = { Enter: 'ENTER', Backspace: 'DEL', Escape: 'BACK', ArrowLeft: 'DPAD_LEFT', ArrowRight: 'DPAD_RIGHT', ArrowUp: 'DPAD_UP', ArrowDown: 'DPAD_DOWN' };
  let typed = '', typing = 0;
  const flush = () => { clearTimeout(typing); const text = typed; typed = ''; if (text) return send({ kind: 'text', text }); };
  canvas.onkeydown = async (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const code = KEYS[e.key];
    if (code) { e.preventDefault(); await flush(); send({ kind: 'key', key: code }); }
    else if (e.key.length === 1) { e.preventDefault(); typed += e.key; clearTimeout(typing); typing = setTimeout(flush, 120); }
  };
  return card;
}

// Splits the raw H.264 stream into frames and draws them.
// shortcut: assumes one slice per frame, which the emulator's encoder produces; group slices if a device ever splits frames.
async function decode(reader: ReadableStreamDefaultReader<Uint8Array>, canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!, problem: { error: DOMException | null } = { error: null };
  const decoder = new VideoDecoder({
    output: (f) => {
      if (canvas.width !== f.displayWidth || canvas.height !== f.displayHeight) { canvas.width = f.displayWidth; canvas.height = f.displayHeight; }
      ctx.drawImage(f, 0, 0); f.close();
    },
    error: (e) => { problem.error = e; },
  });
  type Bytes = Uint8Array<ArrayBuffer>;
  let buf: Bytes = new Uint8Array(0), headers: Bytes[] = [], ready = false, stamp = 0, idle = 0;
  const join = (parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
  const nal = (unit: Bytes) => {
    if (problem.error) return;
    const start = unit[2] === 1 ? 3 : 4, type = unit[start]! & 31;
    if (type === 7) {
      headers = [unit];
      const hex = [...unit.slice(start + 1, start + 4)].map((b) => b.toString(16).padStart(2, '0')).join('');
      decoder.configure({ codec: `avc1.${hex}`, optimizeForLatency: true });
      ready = true;
    } else if (type === 8) headers.push(unit);
    else if (ready && (type === 5 || type === 1)) {
      decoder.decode(new EncodedVideoChunk({ type: type === 5 ? 'key' : 'delta', timestamp: stamp++, data: type === 5 ? join([...headers, unit]) : unit }));
    }
  };
  const drain = (all: boolean) => {
    const starts: number[] = [];
    for (let i = 0; i + 3 < buf.length; i++) {
      if (buf[i] === 0 && buf[i + 1] === 0 && (buf[i + 2] === 1 || (buf[i + 2] === 0 && buf[i + 3] === 1))) { starts.push(i); i += 3; }
    }
    starts.forEach((s, i) => { if (i + 1 < starts.length || all) nal(buf.slice(s, starts[i + 1])); });
    if (starts.length) buf = all ? new Uint8Array(0) : buf.slice(starts.at(-1));
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      clearTimeout(idle);
      if (problem.error?.name === 'NotSupportedError') throw problem.error;
      if (problem.error || done) return; // on an error a frame arrived in pieces: reconnect for a clean picture
      buf = join([buf, value]);
      drain(false);
      idle = setTimeout(() => drain(true), 100); // a still screen sends nothing more, so show the last frame
    }
  } finally {
    clearTimeout(idle);
    reader.cancel().catch(() => {});
    if (decoder.state !== 'closed') decoder.close();
  }
}

// ---- The stage and the library ----
const isAndroid = (name: string) => ANDROID.has(DEVICES[name]!.group);
const byAvd = new Map(Object.keys(DEVICES).filter(isAndroid).map((n) => [slug(n, '_'), n]));
/** The chosen devices, plus any emulator that is running. */
const wanted = () => [...new Set([...prefs.shown, ...state.avds.map((a) => byAvd.get(a.name) ?? '')])].filter((n) => DEVICES[n]);
async function redraw(only?: string) {
  const want = wanted();
  for (const [name, c] of cards) if (name === only || !want.includes(name)) { c.root.remove(); c.gone?.(); cards.delete(name); [...$('perf').children].find((m) => (m as HTMLElement).dataset.for === name)?.remove(); }
  for (const name of want) {
    if (cards.has(name) || building.has(name)) continue;
    building.add(name);
    const c = await (isAndroid(name) ? androidCard(name) : sim(name) ? iosCard(name) : webCard(name));
    building.delete(name);
    if (!wanted().includes(name)) continue;
    cards.set(name, c);
    c.load(prefs.route);
    c.update?.(state.avds.find((a) => a.name === c.avd));
    c.settings();
  }
  // Moving an iframe reloads it, so only add what is missing, in the right place.
  const roots = wanted().flatMap((n) => cards.get(n)?.root ?? []);
  roots.forEach((n, i) => { if (!n.isConnected) $('stage').insertBefore(n, roots.slice(i + 1).find((x) => x.isConnected) ?? null); });
  document.querySelector<HTMLElement>('.empty')!.hidden = roots.length > 0;
  if (!document.querySelector('.focus')) $('stage').classList.remove('focused');
  fitAll();
}
function toggle(name: string, on: boolean) {
  prefs.shown = prefs.shown.filter((n) => n !== name);
  if (on) prefs.shown.push(name);
  save(); library(); redraw();
}
function library() {
  const find = $<HTMLInputElement>('search').value.toLowerCase(), groups = Object.groupBy(Object.keys(DEVICES), (n) => DEVICES[n]!.group);
  const open = new Map([...$('library').querySelectorAll('details')].map((d) => [d.dataset.group, d.open]));
  $('library').replaceChildren(...Object.entries(groups).flatMap(([group, names = []]) => {
    const list = names.filter((n) => n.toLowerCase().includes(find) && (group !== 'Secret' || prefs.shown.includes(n)));
    if (!list.length) return [];
    const kind = ANDROID.has(group) ? ' · real Android' : group === 'Secret' ? '' : ' · web preview';
    const box = make('details', { open: !!find || (open.get(group) ?? group === 'iPhone') }, make('summary', { textContent: `${group} (${list.length})${kind}` }),
      ...list.map((n) => {
        const check = make('input', { type: 'checkbox', checked: prefs.shown.includes(n), onchange: () => toggle(n, check.checked) });
        const { w, h, fold } = DEVICES[n]!;
        return make('label', { className: 'pick' }, check, make('span', { textContent: n }), make('span', { textContent: fold ? 'folds' : `${w} × ${h}` }));
      }));
    box.dataset.group = group;
    return [box];
  }));
}
let leader: Card | null = null, follow = 0;
addEventListener('message', ({ origin, source, data }) => {
  const from = [...cards.values()].find((c) => c.view?.contentWindow === source);
  if (!from || !app() || origin !== from.origin!()) return;
  if (data.type === 'route') {
    from.route = data.route;
    from.caption!();
    from.settings(); // a page that has just loaded needs its slowdown again
    // A phone with a different layout can miss a tap, so it is sent to the leader's screen instead.
    clearTimeout(follow);
    const lead = leader;
    if (prefs.sync && lead) follow = setTimeout(() => cards.forEach((c) => { if (c !== lead && c.route && c.route !== lead.route) c.load(lead.route); }), 900);
  }
  else if (data.type === 'problem') from.problem!(data.text);
  else if (data.type === 'stats') from.stats!(data.busy, data.heap, data.fps);
  else if (data.type === 'sync' && prefs.sync) {
    leader = from;
    for (const c of cards.values()) if (c !== from && c.view && c.route) c.view.contentWindow?.postMessage(data, c.origin!());
  }
});

// ---- Page ----
const pressed = (id: string, on: boolean) => $(id).setAttribute('aria-pressed', String(on));
const loadAll = () => cards.forEach((c) => c.load(prefs.route));
const settingsAll = () => { save(); controls(); cards.forEach((c) => c.settings()); };
function controls() {
  pressed('sync', prefs.sync); pressed('monitor', prefs.monitor);
  if (document.body.classList.toggle('monitoring', prefs.monitor) !== monitoring) { monitoring = prefs.monitor; fitAll(); } pressed('real', prefs.real); pressed('dark', prefs.dark);
  $('pc').textContent = state.host.ram ? `This PC: ${gb(Math.max(0, state.host.usable))} of ${gb(state.host.ram)} GB free for emulators` : '';
}
let refreshing = false;
async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    const before = app()?.port;
    state = await (await fetch('/api/state')).json();
    if (!app()) prefs.app = state.servers[0]?.name || '';
    const pick = $<HTMLSelectElement>('app');
    if ([...pick.options].map((o) => o.value).join() !== state.servers.map((a) => a.name).join()) pick.replaceChildren(...state.servers.map((a) => make('option', { textContent: a.name })));
    pick.value = prefs.app;
    if (before !== app()?.port) loadAll();
    controls();
    await redraw(); // an emulator started elsewhere appears by itself
    cards.forEach((c) => c.update?.(state.avds.find((a) => a.name === c.avd)));
  } catch { $('message').textContent = 'Simulacrum is not running.'; }
  refreshing = false;
}
addEventListener('click', () => { $('message').textContent = ''; }, true);
const route = $<HTMLInputElement>('route'), search = $<HTMLInputElement>('search'), scale = $<HTMLInputElement>('scale'), load = $<HTMLSelectElement>('load');
$<HTMLSelectElement>('app').onchange = (e) => {
  prefs.app = (e.target as HTMLSelectElement).value; prefs.route = route.value = '';
  save(); controls(); loadAll();
};
$('go').onsubmit = (e) => {
  e.preventDefault();
  const r = route.value.trim();
  prefs.route = route.value = r && !r.startsWith('/') ? '/' + r : r;
  save(); loadAll(); cards.forEach((c) => c.open?.());
};
$('sync').onclick = () => { prefs.sync = !prefs.sync; leader = null; settingsAll(); };
$('monitor').onclick = () => { prefs.monitor = !prefs.monitor; settingsAll(); };
$('real').onclick = () => { prefs.real = !prefs.real; settingsAll(); };
load.onchange = () => { prefs.load = load.value as Level; settingsAll(); };
$('dark').onclick = () => { prefs.dark = !prefs.dark; settingsAll(); };
const pick = (id: string, set: (value: string) => void, value: string, options?: string[]) => {
  const select = $<HTMLSelectElement>(id);
  if (options) select.append(...options.map((o) => make('option', { textContent: o })));
  select.value = value;
  select.onchange = () => { set(select.value); settingsAll(); };
};
pick('net', (v) => { prefs.net = v; }, prefs.net);
pick('font', (v) => { prefs.font = +v; }, String(prefs.font));
pick('place', (v) => { prefs.place = v; loadAll(); }, prefs.place, Object.keys(PLACES)); // previews read their place as they load
pick('preset', (v) => { if (PRESETS[v]) prefs.shown = [...PRESETS[v]]; $<HTMLSelectElement>('preset').value = ''; library(); redraw(); }, '', Object.keys(PRESETS));
$('reload').onclick = loadAll;
$('clear').onclick = () => { prefs.shown = []; save(); library(); redraw(); };
search.oninput = () => { if (search.value === '3310' && !prefs.shown.includes('Nokia 3310')) { search.value = ''; toggle('Nokia 3310', true); } else library(); };
scale.oninput = () => { prefs.scale = +scale.value; save(); fitAll(); };
addEventListener('resize', fitAll);
scale.value = String(prefs.scale);
route.value = prefs.route;
load.value = prefs.load;
(async () => {
  pictures = await (await fetch('/api/bezels')).json();
  await refresh();
  library();
  setInterval(refresh, 3000);
  setInterval(() => { if (prefs.monitor) cards.forEach((c) => c.poll?.()); }, 2000);
})();
