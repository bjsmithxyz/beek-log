// Executes the built travel controller to verify the static place list.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import trip from '../src/data/trips.json' with { type: 'json' };
import { publicTrip } from '@beek/shared/trip-public';

const dist = new URL('../dist/', import.meta.url).pathname;
const html = await readFile(`${dist}travel/index.html`, 'utf8');
const dom = new JSDOM(html, { url: 'https://bjsmith.xyz/travel/', pretendToBeVisual: true });
const { window } = dom;
for (const name of ['window', 'document', 'HTMLElement', 'Event', 'localStorage', 'matchMedia', 'requestAnimationFrame', 'MutationObserver', 'AbortController']) {
  Object.defineProperty(globalThis, name, { value: window[name], configurable: true });
}

const chunk = [...document.querySelectorAll('script[type="module"][src]')]
  .map((script) => script.getAttribute('src'))
  .find((src) => src.startsWith('/_assets/') && !src.includes('ClientRouter'));
assert.ok(chunk, 'travel controller chunk not found on the page');

const published = publicTrip(trip);
await import(`${dist}${chunk.replace(/^\//, '')}`);
document.dispatchEvent(new window.Event('astro:page-load'));

const rows = [...document.querySelectorAll('#travel-timeline .timeline-row')];
assert.equal(rows.length, published.stops.length, 'every published place must appear exactly once');
for (const [index, row] of rows.entries()) {
  const stop = published.stops[index];
  assert.match(row.textContent || '', new RegExp(stop.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(row.textContent || '', new RegExp(stop.country.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.equal(row.querySelector('.timeline-dates'), null);
  assert.equal(row.querySelector('.timeline-month'), null);
  assert.equal(row.querySelector('.timeline-year'), null);
}

const rendered = document.querySelector('[data-travel-page]')?.textContent || '';
assert.doesNotMatch(rendered, /\d{4}-\d{2}-\d{2}/, 'the timeline must not render dates');
assert.doesNotMatch(rendered, /January|February|March|April|May|June|July|August|September|October|November|December/, 'the timeline must not render months');
console.log(`travel timeline guard: ok (${rows.length} places, no dates)`);
window.close();
