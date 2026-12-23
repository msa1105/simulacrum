// The MCP server against a pretend portal: it must list its tools and turn a call into the portal's API.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import test from 'node:test';

test('an agent can read the status and tap a phone', async () => {
  const asked: string[] = [];
  const portal = createServer((req, res) => {
    asked.push(`${req.method} ${req.url}`);
    if (req.url!.startsWith('/devices.js')) return res.end("export const DEVICES = { 'Test Phone': { group: 'Google', w: 400, h: 800 }, 'iPhone X': { group: 'iPhone' } }, ANDROID = new Set(['Google']); export const slug = (n, s = '-') => n.toLowerCase().replaceAll(' ', s);");
    res.end(req.url!.startsWith('/api/state') ? '{"servers":[{"name":"shop :8081","port":8081,"expo":true}],"avds":[{"name":"test_phone","status":"ready"}],"host":{}}' : 'ok');
  }).listen(0);
  await once(portal, 'listening');
  const mcp = spawn(process.execPath, ['mcp.mjs'], { env: { ...process.env, SIMULACRUM_URL: `http://localhost:${(portal.address() as { port: number }).port}` }, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: mcp.stdout })[Symbol.asyncIterator]();
  let id = 0;
  const call = async (method: string, params = {}) => {
    mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n');
    const reply = JSON.parse((await lines.next()).value);
    assert.equal(reply.id, id);
    return reply.result;
  };
  const tool = async (name: string, args = {}) => (await call('tools/call', { name, arguments: args })).content[0].text;
  try {
    assert.equal((await call('initialize', { protocolVersion: '2025-06-18' })).serverInfo.name, 'simulacrum');
    mcp.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n'); // must get no answer
    assert.ok((await call('tools/list')).tools.some((t: { name: string }) => t.name === 'screenshot'));
    assert.match(await tool('status'), /"shop :8081"[^]*"name": "Test Phone"/);
    assert.equal(await tool('tap', { device: 'test phone', x: 5, y: 9 }), 'Done.');
    assert.ok(asked.includes('POST /api/android/input?avd=test_phone&kind=tap&x=5&y=9'));
    assert.match(await tool('tap', { device: 'iPhone X', x: 1, y: 1 }), /web preview/);
    assert.match(await tool('boot', { device: 'Nope' }), /No device is called/);
  } finally { mcp.kill(); portal.close(); }
});
