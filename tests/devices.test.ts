// Run with: npm test
import assert from 'node:assert/strict';
import test from 'node:test';
import { ANDROID, CHIPS, DEVICES, PRESETS, pixels, slug } from '../web/devices.ts';

test('every phone has its own address and a known chip', () => {
  const names = Object.keys(DEVICES), slugs = new Set(names.map((n) => slug(n)));
  assert.equal(slugs.size, names.length); // "Galaxy S21" and "Galaxy S21+" must not collide
  assert.equal(slug('Galaxy S21+', '_'), 'galaxy_s21_plus');
  assert.equal(slug('Pixel (2016)', '_'), 'pixel_2016');
  for (const name of Object.values(PRESETS).flat()) assert.ok(DEVICES[name], `preset names an unknown device: ${name}`);
  for (const [name, dev] of Object.entries(DEVICES)) {
    assert.ok(!dev.chip || CHIPS[dev.chip], `${name}: unknown chip ${dev.chip}`);
    assert.ok(!ANDROID.has(dev.group) || dev.ram >= 2, `${name}: Android needs 2 GB to boot`);
  }
});

test('emulator screens keep the phone size in points', () => {
  assert.deepEqual(pixels(DEVICES['Galaxy S24 Ultra']!), { w: 1080, h: 2340, density: 450 });
  const fold = DEVICES['Galaxy Z Fold8']!;
  assert.deepEqual(pixels(fold, fold.fold!.w, fold.fold!.h), { w: 2122, h: 1602, density: 364 });
});
