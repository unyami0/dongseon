// 지도: 카카오 키가 있으면 카카오맵, 없거나 실패하면 Leaflet + OpenStreetMap.
// 점선은 방문 순서를 잇는 직선이며 실제 이동 경로가 아니다.
import {kakaoReady} from './kakao-loader.js';

const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
let engine = null, lastArgs = null, lastSignature = '';

function pinElement(e) {
  const el = document.createElement('div');
  el.className = 'map-pin ' + e.kind;
  el.title = e.name;
  const label = document.createElement('span');
  label.setAttribute('role', 'img');
  label.setAttribute('aria-label', e.badge + ' ' + e.name);
  label.textContent = e.badge;
  el.append(label);
  return el;
}

function kakaoEngine(kakao) {
  const {maps} = kakao;
  const ll = p => new maps.LatLng(p.lat, p.lon);
  let map = null, items = [];
  return {
    name: 'kakao',
    mount(el) {
      if (map) return;
      map = new maps.Map(el, {center: new maps.LatLng(37.56, 126.98), level: 8, scrollwheel: false});
      map.addControl(new maps.ZoomControl(), maps.ControlPosition.RIGHT);
    },
    relayout() { map.relayout(); },
    clear() { items.forEach(item => item.setMap(null)); items = []; },
    line(a, b) {
      const line = new maps.Polyline({path: [ll(a), ll(b)], strokeWeight: 3, strokeColor: '#0071e3', strokeOpacity: 0.9, strokeStyle: 'dash'});
      line.setMap(map); items.push(line);
    },
    pin(e) {
      const overlay = new maps.CustomOverlay({position: ll(e.place), content: pinElement(e), xAnchor: 0.5, yAnchor: 0.5, zIndex: 3});
      overlay.setMap(map); items.push(overlay);
    },
    fit(list) {
      if (list.length === 1) { map.setLevel(4); map.setCenter(ll(list[0].place)); return; }
      const bounds = new maps.LatLngBounds();
      list.forEach(e => bounds.extend(ll(e.place)));
      map.setBounds(bounds, 40, 40, 40, 40);
    }
  };
}

async function leafletEngine() {
  const L = await import('./vendor/leaflet/leaflet-src.esm.js');
  let map = null, layer = null;
  return {
    name: 'osm',
    mount(el) {
      if (map) return;
      map = L.map(el, {scrollWheelZoom: false, zoomSnap: 0.5});
      L.tileLayer(OSM_TILES, {maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'}).addTo(map);
      layer = L.layerGroup().addTo(map);
    },
    relayout() { map.invalidateSize(); },
    clear() { layer.clearLayers(); },
    line(a, b) { L.polyline([[a.lat, a.lon], [b.lat, b.lon]], {className: 'map-line', weight: 3, dashArray: '6 7', interactive: false}).addTo(layer); },
    pin(e) {
      const html = pinElement(e).innerHTML;
      L.marker([e.place.lat, e.place.lon], {icon: L.divIcon({className: 'map-pin ' + e.kind, html, iconSize: [28, 28], iconAnchor: [14, 14]}), keyboard: false, title: e.name}).addTo(layer);
    },
    fit(list) {
      if (list.length === 1) map.setView([list[0].place.lat, list[0].place.lon], 15);
      else map.fitBounds(L.latLngBounds(list.map(e => [e.place.lat, e.place.lon])), {padding: [36, 36], maxZoom: 16});
    }
  };
}

export const mapSource = kakaoReady.then(kakaoEngine, () => leafletEngine()).catch(() => leafletEngine()).then(e => {
  engine = e;
  if (lastArgs) draw(lastArgs);
  return e.name;
});

function draw({card, container, entries, connected}) {
  if (card.hidden) return;
  engine.mount(container);
  engine.relayout();
  const located = entries.filter(e => e.place);
  const signature = JSON.stringify([engine.name, connected, entries.map(e => [e.badge, e.kind, e.place && [e.place.lat, e.place.lon]])]);
  if (signature === lastSignature) return;
  lastSignature = signature;
  engine.clear();
  // 둘 다 좌표가 있는 이웃끼리만 잇는다. 좌표 없는 장소를 건너뛰어 잇지 않는다.
  if (connected) for (let i = 1; i < entries.length; i++) {
    const a = entries[i - 1].place, b = entries[i].place;
    if (a && b) engine.line(a, b);
  }
  located.forEach(e => engine.pin(e));
  engine.fit(located);
}

// entries: [{badge, kind:'start'|'via'|'end', name, place:{lat,lon}|null}] in visit order.
export function renderMap(args) {
  const {card, caption, note, entries, connected, routeName} = args;
  const located = entries.filter(e => e.place);
  const missing = entries.filter(e => !e.place && String(e.name).trim()).length;
  lastArgs = args;
  if (!located.length) { card.hidden = true; lastSignature = ''; return; }
  card.hidden = false;
  caption.textContent = connected ? (routeName ? routeName + ' ' : '') + '방문 순서 · 직선 연결이며 실제 이동 경로가 아니에요' : '선택한 장소 위치';
  note.textContent = missing ? '후보에서 고르지 않은 장소 ' + missing + '곳은 좌표가 없어 지도에서 빠졌어요.' : '';
  if (engine) draw(args);
}
