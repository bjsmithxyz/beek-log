// Executes the built travel module twice to make sure the public route stays a
// fixed snapshot rather than changing with the browser clock.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const dist = new URL('../dist/', import.meta.url).pathname;
const html = await readFile(join(dist, 'travel/index.html'), 'utf8');
const scriptSrc = [...html.matchAll(/<script type="module" src="([^"]+)"/g)]
  .map((match) => match[1])
  .find((src) => src.includes('index.astro_astro_type_script'));
assert.ok(scriptSrc, 'travel client bundle not found in built HTML');

const dom = new JSDOM(html, {
  url: 'https://bjsmith.xyz/travel/',
  pretendToBeVisual: true,
  runScripts: 'outside-only',
});
const { window } = dom;
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.HTMLElement.prototype.scrollIntoView = () => {};
if (window.SVGSVGElement) window.SVGSVGElement.prototype.createSVGRect = () => ({});
for (const name of [
  'window', 'document', 'navigator', 'Element', 'HTMLElement', 'SVGElement',
  'MutationObserver', 'AbortController', 'AbortSignal', 'Event', 'CustomEvent',
]) {
  Object.defineProperty(globalThis, name, { value: window[name], configurable: true, writable: true });
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window);
globalThis.cancelAnimationFrame = window.cancelAnimationFrame.bind(window);
globalThis.matchMedia = window.matchMedia;
globalThis.fetch = async () => { throw new Error('the public travel page must not make network requests'); };

await import(pathToFileURL(join(dist, scriptSrc)).href);

async function stateAt(iso) {
  const fixed = new window.Event('astro:page-load');
  // A different browser clock must not change anything on the page.
  window.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [`${iso}T12:00:00`])); }
    static now() { return new Date(`${iso}T12:00:00`).getTime(); }
  };
  document.dispatchEvent(fixed);
  await new Promise((resolve) => setTimeout(resolve, 50));
  return {
    stats: document.querySelector('#travel-stats')?.textContent?.trim(),
    stops: [...document.querySelectorAll('#travel-map-stops .map-stop')].map((node) => node.textContent?.trim()),
    timeline: document.querySelector('#travel-timeline')?.textContent?.trim(),
  };
}

const early = await stateAt('2026-08-05');
const later = await stateAt('2030-09-20');
assert.deepEqual(later, early, 'the public snapshot must not change with the browser clock');
assert.ok(early.stops.length > 0, 'expected published places to render');
assert.equal(document.querySelector('#travel-day'), null, 'the live day counter must be removed');
assert.equal(document.querySelector('.map-stop.planned'), null, 'the public route must not render planned places');

const visible = document.querySelector('[data-travel-page]')?.cloneNode(true);
visible?.querySelectorAll('script').forEach((node) => node.remove());
const rendered = visible?.textContent || '';
assert.doesNotMatch(rendered, /\d{4}-\d{2}-\d{2}/, 'no ISO date may be rendered');
assert.doesNotMatch(rendered, /here now|planned|Months \+ weeks travelled|climate/i, 'live and dated travel language must be removed');
assert.equal(document.querySelector('#travel-timeline time'), null, 'timeline rows must not carry dates');

assert.equal(document.querySelector('[data-travel-tab="stats"]')?.getAttribute('aria-selected'), 'true');
assert.equal(document.querySelectorAll('[data-travel-panel]:not([hidden])').length, 1);
assert.ok(document.querySelectorAll('#travel-map-stops .map-stop-photos a').length > 0, 'matching stops must link to related photo rolls');
assert.equal(document.querySelector('[data-travel-tab="road-ahead"]'), null, 'the road-ahead tab must not exist');

for (const name of ['route', 'timeline', 'stats', 'route']) {
  document.querySelector(`[data-travel-tab="${name}"]`)?.click();
  await new Promise((resolve) => setTimeout(resolve, name === 'route' ? 50 : 0));
  assert.equal(document.querySelector('[data-travel-tab][aria-selected="true"]')?.getAttribute('data-travel-tab'), name);
  assert.equal(document.querySelector('[data-travel-panel]:not([hidden])')?.getAttribute('data-travel-panel'), name);
}
assert.ok(document.querySelector('#travel-map.leaflet-container'), 'Leaflet must initialise the route map once selected');
assert.ok(document.querySelectorAll('#travel-map .leaflet-interactive').length > 0, 'route map must render trip geometry');
console.log(`travel clock guard: static snapshot unchanged across ${early.stops.length} places`);
window.close();
