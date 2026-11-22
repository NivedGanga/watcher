// Rasterize the supplied mark; keep the white wordmark for the app's dark surfaces.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const icons = new URL('../public/icons/', import.meta.url);
const mark = readFileSync(new URL('snitch-mark.svg', icons), 'utf8');
const viewBox = mark.match(/viewBox="([^"]+)"/)?.[1];
assert(viewBox, 'The supplied mark must have a viewBox.');
const [, , width, height] = viewBox.split(/\s+/).map(Number);
assert(width > 0 && height > 0, 'The mark must have positive dimensions.');
const artwork = mark.replace(/^[\s\S]*?<svg\b[^>]*>/, '').replace(/<\/svg>\s*$/, '');

// Leave padding so launcher crops cannot cut off the tall mark.
const h = 512 * 0.44;
const w = h * width / height;
const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <title>Snitch</title>
  <svg x="${(512 - w) / 2}" y="${(512 - h) / 2}" width="${w}" height="${h}" viewBox="${viewBox}">${artwork}</svg>
</svg>`;
writeFileSync(new URL('snitch-icon.svg', icons), icon);

for (const [filename, size, background] of [
  ['snitch-icon-32.png', 32],
  ['snitch-icon-180.png', 180, '#191C21'],
  ['snitch-icon-192.png', 192],
  ['snitch-icon-512.png', 512],
  ['snitch-icon-maskable-192.png', 192, '#191C21'],
  ['snitch-icon-maskable-512.png', 512, '#191C21'],
]) {
  const rendered = new Resvg(icon, { background, fitTo: { mode: 'width', value: size }, font: { loadSystemFonts: false } }).render();
  assert.equal(rendered.width, size);
  assert.equal(rendered.height, size);
  const pixels = rendered.pixels;
  assert.deepEqual([...pixels.subarray(0, 4)], background ? [25, 28, 33, 255] : [0, 0, 0, 0], `${filename}: incorrect background.`);
  let hasArtwork = false;
  for (let i = 0; i < pixels.length; i += 4) {
    if (background) {
      assert.equal(pixels[i + 3], 255, `${filename}: background must be opaque.`);
      if (pixels[i] === 25 && pixels[i + 1] === 28 && pixels[i + 2] === 33) continue;
    } else if (pixels[i + 3] === 0) continue;
    hasArtwork = true;
    const x = (i / 4) % size + 0.5 - size / 2;
    const y = Math.floor(i / 4 / size) + 0.5 - size / 2;
    assert(x * x + y * y <= (size * 0.4) ** 2, `${filename}: artwork extends outside the safe circle.`);
  }
  assert(hasArtwork, `${filename}: mark did not render.`);
  writeFileSync(new URL(filename, icons), rendered.asPng());
}

console.log('Generated favicon, Apple touch icon, and PWA icons from snitch-mark.svg.');
