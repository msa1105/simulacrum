#!/usr/bin/env node
// MCP server that lets an agent test on the Simulacrum's Android emulators. No packages: `node mcp.mjs`, with the
// portal running. It speaks MCP over stdin and stdout and calls the portal's own local API.
import { createInterface } from 'node:readline';

const PORTAL = process.env.SIMULACRUM_URL || 'http://localhost:4000';
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function api(path, args = {}, method = 'POST') {
  const r = await fetch(`${PORTAL}/${path}?${new URLSearchParams(args)}`, { method }).catch(() => {
    throw new Error(`The Simulacrum is not running at ${PORTAL}. Start it in its folder with: cargo run --release`);
  });
  if (!r.ok) throw new Error(await r.text());
  return r;
}
const state = async () => (await api('api/state', {}, 'GET')).json();
let loaded;
/** The portal's device list and boot settings: the same code the page runs. */
const catalogue = () => loaded ??= api('devices.js', {}, 'GET').then((r) => r.text()).then((js) => import('data:text/javascript,' + encodeURIComponent(js)));

/** A device name as the portal lists it -> that name and its emulator's. Only Android devices are emulators. */
async function phone(wanted) {
  const { DEVICES, ANDROID, slug } = await catalogue();
  const name = Object.keys(DEVICES).find((n) => n.toLowerCase() === String(wanted).toLowerCase().trim());
  if (!name) throw new Error(`No device is called "${wanted}". Use list_devices to see the names.`);
  if (!ANDROID.has(DEVICES[name].group)) throw new Error(`${name} is a web preview, not an emulator: it only shows in Simulacrum's page (${PORTAL}). Pick an Android device.`);
  return { name, avd: slug(name, '_') };
}
const input = async (device, args) => { await api('api/android/input', { avd: (await phone(device)).avd, ...args }); await sleep(400); return 'Done.'; };

const device = { type: 'string', description: 'Device name from list_devices, for example "Galaxy S24 Ultra"' };
const px = (what) => ({ type: 'integer', description: `${what}, in screenshot pixels` });
const TOOLS = {
  status: {
    description: 'What is running: the dev servers found on this PC (name and port), the phones that are booted, and the PC memory free for more phones.',
    run: async () => {
      const [s, { DEVICES, slug }] = [await state(), await catalogue()];
      const names = new Map(Object.keys(DEVICES).map((n) => [slug(n, '_'), n]));
      return JSON.stringify({ ...s, avds: undefined, phones: s.avds.map((a) => ({ ...a, name: names.get(a.name) ?? a.name })) }, null, 1);
    },
  },
  list_devices: {
    description: 'The devices Simulacrum knows. Android ones boot as real emulators; the others (iPhone, iPad, big screens) are web previews that only show in the Simulacrum page.',
    properties: { search: { type: 'string', description: 'Only names containing this text, for example "fold" or "galaxy a"' } },
    run: async ({ search = '' }) => {
      const { DEVICES, ANDROID } = await catalogue();
      const rows = Object.entries(DEVICES).filter(([n]) => n.toLowerCase().includes(search.toLowerCase()) && n !== 'Nokia 3310');
      return rows.map(([n, d]) => `${n} | ${d.w}x${d.h} points | ${d.chip || 'no chip'}, ${d.ram} GB | ${ANDROID.has(d.group) ? 'Android emulator' : 'web preview only'}`).join('\n') || 'No device matches.';
    },
  },
  boot: {
    description: 'Boot a phone as an Android emulator and wait until it is ready (seconds from a snapshot, minutes the first time). Fails if the PC lacks the memory.',
    properties: { device, real: { type: 'boolean', description: 'Give it the real phone\'s memory, cores and speed (default). false boots a light 2 GB phone at full PC speed.' } },
    required: ['device'],
    run: async ({ device, real = true }) => {
      const [{ name, avd }, { bootArgs }, s] = [await phone(device), await catalogue(), await state()];
      await api('api/android/start', bootArgs(name, s.host, real));
      for (let i = 0; i < 150; i++, await sleep(2000)) {
        const now = (await state()).avds.find((a) => a.name === avd);
        if (!now) throw new Error(`${name} stopped while booting. Simulacrum's terminal shows why.`);
        if (now.status === 'ready') return `${name} is ready: ${now.ram} MB, ${now.cores} cores${now.quota ? `, each held to ${now.quota}% of a PC core` : ''}.`;
      }
      throw new Error(`${name} is still booting after 5 minutes.`);
    },
  },
  shut_down: {
    description: 'Shut a booted phone down, which frees its memory.',
    properties: { device }, required: ['device'],
    run: async ({ device }) => { await api('api/android/stop', { avd: (await phone(device)).avd }); return 'Shut down.'; },
  },
  open_app: {
    description: 'Open a dev server\'s app on a booted phone: Expo servers open in Expo Go, any other in the phone\'s browser. Wait a few seconds, then take a screenshot.',
    properties: { device, port: { type: 'integer', description: 'The dev server\'s port, from status. Not needed when only one is running.' }, route: { type: 'string', description: 'Screen to open, for example /settings. Letters, numbers and / - _ . only.' } },
    required: ['device'],
    run: async ({ device, port, route = '' }) => {
      const servers = (await state()).servers;
      if (!port && servers.length !== 1) throw new Error(servers.length ? `Several dev servers are running; give a port: ${servers.map((s) => s.name).join(', ')}` : 'No dev server is running on this PC. Start the app\'s dev server first.');
      await api('api/android/open', { avd: (await phone(device)).avd, port: port || servers[0].port, route });
      return 'Opening.';
    },
  },
  screenshot: {
    description: 'A picture of a booted phone\'s screen. Its pixels are the coordinates tap and swipe take.',
    properties: { device }, required: ['device'],
    run: async ({ device }) => {
      const png = await (await api('api/android/shot', { avd: (await phone(device)).avd }, 'GET')).arrayBuffer();
      return [{ type: 'image', data: Buffer.from(png).toString('base64'), mimeType: 'image/png' }];
    },
  },
  tap: {
    description: 'Tap the screen.',
    properties: { device, x: px('Across'), y: px('Down') }, required: ['device', 'x', 'y'],
    run: ({ device, x, y }) => input(device, { kind: 'tap', x, y }),
  },
  swipe: {
    description: 'Drag a finger from one point to another; this is also how to scroll.',
    properties: { device, x: px('Start across'), y: px('Start down'), x2: px('End across'), y2: px('End down'), ms: { type: 'integer', description: 'How long the drag takes, 50 to 5000 (default 300)' } },
    required: ['device', 'x', 'y', 'x2', 'y2'],
    run: ({ device, x, y, x2, y2, ms = 300 }) => input(device, { kind: 'swipe', x, y, x2, y2, ms }),
  },
  type_text: {
    description: 'Type into the focused field. Plain ASCII only.',
    properties: { device, text: { type: 'string' } }, required: ['device', 'text'],
    run: ({ device, text }) => input(device, { kind: 'text', text }),
  },
  press_key: {
    description: 'Press a phone key.',
    properties: { device, key: { type: 'string', enum: ['BACK', 'HOME', 'APP_SWITCH', 'ENTER', 'DEL', 'TAB', 'DPAD_LEFT', 'DPAD_RIGHT', 'DPAD_UP', 'DPAD_DOWN'] } },
    required: ['device', 'key'],
    run: ({ device, key }) => input(device, { kind: 'key', key }),
  },
  app_errors: {
    description: 'The JavaScript errors a React Native app logged on a booted phone, newest last (up to 200 lines).',
    properties: { device }, required: ['device'],
    run: async ({ device }) => (await (await api('api/android/log', { avd: (await phone(device)).avd, recent: 1 }, 'GET')).text()).trim() || 'No errors logged.',
  },
  set_conditions: {
    description: 'Set a booted phone\'s test conditions. Every call sets all of them, so leave one out to put it back to normal.',
    properties: {
      device, dark: { type: 'boolean', description: 'Dark mode (default off)' }, font: { type: 'integer', description: 'Text size in percent, 85 to 200 (default 100)' },
      net: { type: 'string', enum: ['full', 'lte', 'umts', 'edge'], description: 'Network speed (default full)' },
      lat: { type: 'number', description: 'Location latitude; needs lon' }, lon: { type: 'number', description: 'Location longitude; needs lat' },
    },
    required: ['device'],
    run: async ({ device, dark = false, font = 100, net = 'full', lat, lon }) => {
      await api('api/android/conditions', { avd: (await phone(device)).avd, dark: +dark, font, net, ...(lat != null && lon != null ? { lat, lon } : {}) });
      return 'Set.';
    },
  },
};

async function answer({ method, params = {} }) {
  if (method === 'initialize') return { protocolVersion: params.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'simulacrum', version: '0.1.0' } };
  if (method === 'ping') return {};
  if (method === 'tools/list') {
    return { tools: Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, inputSchema: { type: 'object', properties: t.properties ?? {}, required: t.required ?? [] } })) };
  }
  if (method === 'tools/call') {
    try {
      const tool = TOOLS[params.name];
      if (!tool) throw new Error(`Unknown tool: ${params.name}`);
      const out = await tool.run(params.arguments ?? {});
      return { content: typeof out === 'string' ? [{ type: 'text', text: out }] : out };
    } catch (e) { return { isError: true, content: [{ type: 'text', text: e.message }] }; }
  }
  throw Object.assign(new Error(`Unknown method: ${method}`), { code: -32601 });
}

for await (const line of createInterface({ input: process.stdin })) {
  let message;
  try { message = JSON.parse(line); } catch { continue; }
  if (message.id == null) continue; // a notification: nothing to answer
  const reply = await answer(message).then((result) => ({ result }), (e) => ({ error: { code: e.code ?? -32603, message: e.message } }));
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: message.id, ...reply }) + '\n');
}
