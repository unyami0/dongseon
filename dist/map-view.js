// Map of selected places on OpenStreetMap tiles (Leaflet, vendored in ./vendor/leaflet).
// Lines connect visit order in straight segments only; they are not routed travel paths.
import * as L from './vendor/leaflet/leaflet-src.esm.js';

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let map = null, layer = null, lastSignature = '';

function ensureMap(el) {
  if (map) return map;
  map = L.map(el, {scrollWheelZoom: false, zoomSnap: 0.5});
  L.tileLayer(TILE_URL, {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'
  }).addTo(map);
  layer = L.layerGroup().addTo(map);
  return map;
}

// entries: [{badge, kind:'start'|'via'|'end', name, place:{lat,lon}|null}] in visit order.
export function renderMap({card, container, caption, note, entries, connected, routeName}) {
  const located = entries.filter(e => e.place);
  const missing = entries.filter(e => !e.place && String(e.name).trim()).length;
  if (!located.length) { card.hidden = true; lastSignature = ''; return; }

  const signature = JSON.stringify([connected, entries.map(e => [e.badge, e.kind, e.place && [e.place.lat, e.place.lon]])]);
  card.hidden = false;
  caption.textContent = connected ? (routeName ? routeName + ' ' : '') + '방문 순서 · 직선 연결이며 실제 이동 경로가 아니에요' : '선택한 장소 위치';
  note.textContent = missing ? '후보에서 고르지 않은 장소 ' + missing + '곳은 좌표가 없어 지도에서 빠졌어요.' : '';
  const m = ensureMap(container);
  m.invalidateSize();
  if (signature === lastSignature) return;
  lastSignature = signature;

  layer.clearLayers();
  // Draw a segment only between neighbours that both have coordinates, so a missing place is never skipped silently.
  if (connected) {
    for (let i = 1; i < entries.length; i++) {
      const a = entries[i - 1].place, b = entries[i].place;
      if (a && b) L.polyline([[a.lat, a.lon], [b.lat, b.lon]], {className: 'map-line', weight: 3, dashArray: '6 7', interactive: false}).addTo(layer);
    }
  }
  for (const e of located) {
    L.marker([e.place.lat, e.place.lon], {
      icon: L.divIcon({className: 'map-pin ' + e.kind, html: '<span role="img" aria-label="' + esc(e.badge + ' ' + e.name) + '">' + esc(e.badge) + '</span>', iconSize: [28, 28], iconAnchor: [14, 14]}),
      keyboard: false
    }).bindTooltip(esc(e.name), {direction: 'top', offset: [0, -14]}).addTo(layer);
  }
  if (located.length === 1) m.setView([located[0].place.lat, located[0].place.lon], 15);
  else m.fitBounds(L.latLngBounds(located.map(e => [e.place.lat, e.place.lon])), {padding: [36, 36], maxZoom: 16});
}
