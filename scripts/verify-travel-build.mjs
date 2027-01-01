// Build-time guard for the public travel snapshot.
//
// The authenticated itinerary contains exact dates, notes and tentative plans.
// The public page may contain only the permanent place-and-coordinate snapshot.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import trip from '../src/data/trips.json' with { type: 'json' };
import { publicTrip } from '@beek/shared/trip-public';

const dist = new URL('../dist/', import.meta.url).pathname;
const html = await readFile(join(dist, 'travel/index.html'), 'utf8');

assert.match(html, /<h1[^>]*class="page-title"[^>]*>travel\/<\/h1>/, 'travel must name itself as a directory');
assert.match(html, /Places I've been, in order/, 'travel must describe the static snapshot');
assert.doesNotMatch(html, /Long Way Round/, 'retired travel title must not ship');
assert.match(html, /role="tablist"[^>]*aria-label="Travel sections"/, 'travel section tabs must be built');
assert.doesNotMatch(html, /road-ahead|Trip started|Weather via Open-Meteo|edit trip|save to github/i, 'retired or admin travel UI must not ship');
assert.doesNotMatch(html, /travel-map-legend|legend-dot|been there/, 'the retired map legend must not ship');
assert.deepEqual(
  [...html.matchAll(/data-travel-tab="([^"]+)"/g)].map(([, name]) => name),
  ['stats', 'route', 'timeline'],
  'the public page publishes exactly three tabs',
);

const published = publicTrip(trip);
const fixedStops = trip.stops.filter((stop) => stop.tentative !== true);
const embedded = html.match(/<script id="travel-data"[^>]*>([\s\S]*?)<\/script>/);
assert.ok(embedded, 'the travel payload must be embedded in the page');
const payload = JSON.parse(embedded[1].replace(/\\u003c/g, '<'));

assert.deepEqual(Object.keys(payload).sort(), ['photoLinks', 'stops'], 'the public payload must contain only the snapshot and photo links');
assert.deepEqual(payload.stops, published.stops, 'the payload must match the static public reducer');
assert.equal(payload.stops.length, fixedStops.length, 'every fixed place should be in the snapshot');
assert.equal('planned' in payload, false, 'the public snapshot must not publish a forward route');
const PUBLIC_FIELDS = new Set(['name', 'country', 'cc', 'lat', 'lon']);
for (const stop of payload.stops) {
  for (const field of Object.keys(stop)) {
    assert.ok(PUBLIC_FIELDS.has(field), `the embedded payload carries private field "${field}"`);
  }
}

// Exact itinerary values must not reach the public travel page or any script
// shipped with it. Admin data is read by an authenticated Netlify function.
const tentativeNames = trip.stops.filter((stop) => stop.tentative === true).map((stop) => stop.name);
async function* scripts(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* scripts(path);
    else if (entry.name.endsWith('.js')) yield path;
  }
}
async function* surfaces() {
  yield join(dist, 'travel/index.html');
  yield* scripts(dist);
}

for await (const path of surfaces()) {
  const contents = await readFile(path, 'utf8');
  const relative = path.slice(dist.length);
  for (const stop of trip.stops) {
    for (const date of [stop.arrive, stop.depart]) {
      assert.ok(!contents.includes(date), `${relative} leaks itinerary date ${date}`);
    }
  }
  for (const name of tentativeNames) {
    assert.ok(!contents.includes(name), `${relative} leaks tentative stop "${name}"`);
  }
}

console.log(`travel snapshot guard: ok (${published.stops.length} places, ${tentativeNames.length} tentative stops withheld)`);
