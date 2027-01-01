import { test } from 'node:test';
import assert from 'node:assert/strict';
import currentTrip from '../src/data/trips.json' with { type: 'json' };
import { isPublishable, publicTrip } from './trip-public.mjs';

const trip = (stops) => ({ meta: { title: 'travel', subtitle: '' }, stops });
const BANGKOK = { name: 'Bangkok', country: 'Thailand', cc: 'TH', lat: 13.7563, lon: 100.5018, arrive: '2025-06-20', depart: '2025-06-23' };
const HANOI = { name: 'Hanoi', country: 'Vietnam', cc: 'VN', lat: 21.0278, lon: 105.8342, arrive: '2025-06-23', depart: '2025-06-30', note: 'private note' };
const TENTATIVE = { name: 'Lima', country: 'Peru', cc: 'PE', lat: -12.0464, lon: -77.0428, arrive: '2026-01-05', depart: '2026-01-12', tentative: true };

test('only non-tentative places are publishable', () => {
  assert.equal(isPublishable({ tentative: false }), true);
  assert.equal(isPublishable({ status: 'future' }), true);
  assert.equal(isPublishable({ tentative: true }), false);
});

test('the public payload is a static, date-free snapshot', () => {
  const early = publicTrip(trip([BANGKOK, HANOI, TENTATIVE]), new Date(2025, 5, 25));
  const later = publicTrip(trip([BANGKOK, HANOI, TENTATIVE]), new Date(2030, 5, 25));
  assert.deepEqual(early, later);
  assert.deepEqual(early.stops, [
    { name: 'Bangkok', country: 'Thailand', cc: 'TH', lat: 13.7563, lon: 100.5018 },
    { name: 'Hanoi', country: 'Vietnam', cc: 'VN', lat: 21.0278, lon: 105.8342 },
  ]);
  assert.doesNotMatch(JSON.stringify(early), /2025-06-20|2025-06-23|private note|Lima/);
});

test('the committed itinerary publishes every fixed place and withholds tentative plans', () => {
  const payload = publicTrip(currentTrip);
  const fixedStops = currentTrip.stops.filter((stop) => stop.tentative !== true);
  assert.equal(payload.stops.length, fixedStops.length);
  assert.deepEqual(payload.stops.map((stop) => stop.name), fixedStops.map((stop) => stop.name));
  assert.ok(!payload.stops.some((stop) => stop.name === 'Kuwait'));
  assert.ok(!payload.stops.some((stop) => stop.name === 'Guangzhou'));
  for (const stop of payload.stops) {
    assert.deepEqual(Object.keys(stop).sort(), ['cc', 'country', 'lat', 'lon', 'name']);
  }
});
