// Public travel page controller.
//
// The page is a static snapshot. Its payload contains only places and
// coordinates; dates, notes, tentative stops and forward-plan state stay in
// the authenticated admin editor. Nothing here consults the current clock.
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { continentOf, flagOf, haversine } from '@beek/shared/trip-runtime';
import { escapeHtml } from '@beek/shared/escape-html';

let cleanup = null;

function setupTravel() {
  cleanup?.();
  const root = document.querySelector('[data-travel-page]');
  if (!root) {
    cleanup = null;
    return;
  }

  const get = (id) => root.querySelector(`#${id}`);
  let payload = { stops: [], photoLinks: {} };
  try {
    payload = { ...payload, ...JSON.parse(get('travel-data')?.textContent || '{}') };
  } catch {
    // Leave the defaults; the page degrades to its empty state.
  }

  const stops = (payload.stops || []).map((stop, index) => ({ ...stop, index }));
  const photoLinks = payload.photoLinks || {};
  const abortController = new AbortController();
  let map = null;

  const isLight = () => document.documentElement.getAttribute('data-theme') === 'light';
  const colours = () => isLight()
    ? { route: '#008833', tile: 'light_all' }
    : { route: '#33ff66', tile: 'dark_all' };
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function popupFor(stop) {
    return `<b>${flagOf(stop.cc)} ${escapeHtml(stop.name)}</b>`
      + `<br><span class="popup-muted">${escapeHtml(stop.country)}</span>`;
  }

  function markerFor(stop) {
    const colour = colours().route;
    const marker = L.circleMarker([stop.lat, stop.lon], {
      radius: 4,
      color: colour,
      weight: 1.5,
      fillColor: colour,
      fillOpacity: 0.92,
    });
    marker.bindPopup(popupFor(stop));
    stop._marker = marker;
    return marker;
  }

  function renderMap() {
    const mapElement = get('travel-map');
    if (!mapElement || !stops.length) return;
    map?.remove();
    const palette = colours();
    map = L.map(mapElement, {
      worldCopyJump: true,
      scrollWheelZoom: false,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
    }).setView([25, 40], 2);
    L.tileLayer(`https://{s}.basemaps.cartocdn.com/${palette.tile}/{z}/{x}/{y}{r}.png?key=cb1_2hoi_1_b8b3b9742f2144629a3d27a1`, {
      attribution: '© OpenStreetMap contributors © CARTO', subdomains: 'abcd', maxZoom: 19,
    }).addTo(map);

    const route = stops.map((stop) => [stop.lat, stop.lon]);
    if (route.length > 1) {
      L.polyline(route, { color: palette.route, weight: 2.5, opacity: 0.88 }).addTo(map);
    }
    const markers = L.layerGroup().addTo(map);
    stops.forEach((stop) => markers.addLayer(markerFor(stop)));

    const renderedMap = map;
    requestAnimationFrame(() => {
      if (map !== renderedMap) return;
      renderedMap.invalidateSize();
      if (route.length > 1) renderedMap.fitBounds(L.latLngBounds(route).pad(0.05));
      else renderedMap.setView(route[0], 4);
    });
  }

  function flyToStop(stop) {
    if (!stop || !map) return;
    if (reduceMotion()) map.setView([stop.lat, stop.lon], 6, { animate: false });
    else map.flyTo([stop.lat, stop.lon], 6, { duration: 0.6 });
    stop._marker?.openPopup();
    get('travel-map').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function renderMapStops() {
    const chips = stops.map((stop) => {
      const entry = document.createElement('div');
      entry.className = 'map-stop-entry';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'map-stop';
      button.textContent = `${flagOf(stop.cc)} ${stop.name}`;
      button.addEventListener('click', () => flyToStop(stop), { signal: abortController.signal });
      entry.append(button);

      const related = photoLinks[stop.index] || [];
      if (related.length) {
        const links = document.createElement('span');
        links.className = 'map-stop-photos';
        links.setAttribute('aria-label', `Photo rolls related to ${stop.name}`);
        related.forEach((roll, index) => {
          const link = document.createElement('a');
          link.href = roll.href;
          link.textContent = related.length === 1 ? 'photos →' : `photos ${index + 1} →`;
          link.title = roll.title;
          links.append(link);
        });
        entry.append(links);
      }
      return entry;
    });
    get('travel-map-stops').replaceChildren(...chips);
  }

  function renderStats() {
    const countries = new Set(stops.map((stop) => stop.cc));
    const continents = new Set(stops.map((stop) => continentOf(stop.cc)));
    let totalKm = 0;
    let longestHop = null;
    for (let index = 1; index < stops.length; index += 1) {
      const km = haversine(stops[index - 1], stops[index]);
      totalKm += km;
      if (!longestHop || km > longestHop.km) {
        longestHop = { km, from: stops[index - 1], to: stops[index] };
      }
    }

    const stats = [
      [stops.length, 'Stops'],
      [countries.size, 'Countries & territories'],
      [continents.size, 'Continents'],
      [`${(totalKm / 1000).toFixed(1)}k`, 'Kilometres by route'],
    ];
    get('travel-stats').innerHTML = stats.map(([number, label]) => `
      <div class="travel-stat"><strong>${escapeHtml(number)}</strong><span>${escapeHtml(label)}</span></div>
    `).join('');
    get('travel-facts').innerHTML = [
      continents.size ? `<span>continents: <b>${escapeHtml([...continents].join(' · '))}</b></span>` : '',
      longestHop
        ? `<span>longest hop: <b>${flagOf(longestHop.from.cc)} ${escapeHtml(longestHop.from.name)} → ${flagOf(longestHop.to.cc)} ${escapeHtml(longestHop.to.name)} · ${Math.round(longestHop.km).toLocaleString('en-GB')} km</b></span>`
        : '',
    ].join('');
  }

  function timelineRow(stop) {
    return `<div class="timeline-row">
      <span class="timeline-index">${String(stop.index + 1).padStart(3, '0')}</span>
      <strong>${flagOf(stop.cc)} ${escapeHtml(stop.name)}</strong>
      <span class="timeline-country">${escapeHtml(stop.country)}</span>
    </div>`;
  }

  function renderTimeline() {
    const element = get('travel-timeline');
    element.innerHTML = stops.length
      ? stops.map(timelineRow).join('')
      : '<p class="travel-empty">// no places published yet</p>';
  }

  const tabButtons = [...root.querySelectorAll('[data-travel-tab]')];
  const panels = [...root.querySelectorAll('[data-travel-panel]')];
  function selectPanel(name, moveFocus = false) {
    tabButtons.forEach((button) => {
      const selected = button.dataset.travelTab === name;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      if (selected && moveFocus) button.focus();
    });
    panels.forEach((panel) => {
      panel.hidden = panel.dataset.travelPanel !== name;
    });
    if (name === 'route') requestAnimationFrame(renderMap);
  }
  tabButtons.forEach((button, index) => {
    button.addEventListener('click', () => selectPanel(button.dataset.travelTab), { signal: abortController.signal });
    button.addEventListener('keydown', (event) => {
      let nextIndex = null;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabButtons.length;
      if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabButtons.length) % tabButtons.length;
      if (event.key === 'Home') nextIndex = 0;
      if (event.key === 'End') nextIndex = tabButtons.length - 1;
      if (nextIndex === null) return;
      event.preventDefault();
      selectPanel(tabButtons[nextIndex].dataset.travelTab, true);
    }, { signal: abortController.signal });
  });

  renderStats();
  renderMapStops();
  renderTimeline();
  selectPanel('stats');

  const themeObserver = new MutationObserver(() => {
    if (!get('travel-panel-route').hidden) renderMap();
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  cleanup = () => {
    abortController.abort();
    themeObserver.disconnect();
    map?.remove();
    map = null;
  };
}

document.addEventListener('astro:page-load', setupTravel);
document.addEventListener('astro:before-swap', () => cleanup?.());
