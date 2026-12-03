// A world map with the countries the family has been to filled in. The
// country outlines (about 100 kB) load only when this view is opened. The
// chips list on the map page is the text version of the same countries.
import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { plural } from './travelFormat';

// Different ways people write a country, mapped to the outline data's name
// (all after normalizeCountry).
const ALIASES = {
  usa: 'united states of america', us: 'united states of america', 'united states': 'united states of america',
  america: 'united states of america', uk: 'united kingdom', 'great britain': 'united kingdom', britain: 'united kingdom',
  england: 'united kingdom', scotland: 'united kingdom', wales: 'united kingdom', 'northern ireland': 'united kingdom',
  uae: 'united arab emirates', 'czech republic': 'czechia', korea: 'south korea', 'republic of korea': 'south korea',
  'bosnia and herzegovina': 'bosnia and herz', bosnia: 'bosnia and herz', 'dominican republic': 'dominican rep',
  'central african republic': 'central african rep', 'democratic republic of the congo': 'dem rep congo',
  'dr congo': 'dem rep congo', drc: 'dem rep congo', 'south sudan': 's sudan', 'north macedonia': 'macedonia',
  swaziland: 'eswatini', 'ivory coast': 'cote divoire', burma: 'myanmar', holland: 'netherlands', turkiye: 'turkey',
  'russian federation': 'russia', 'viet nam': 'vietnam', 'solomon islands': 'solomon is', 'equatorial guinea': 'eq guinea',
  'east timor': 'timor-leste', 'western sahara': 'w sahara', 'falkland islands': 'falkland is',
  'republic of ireland': 'ireland', 'people\'s republic of china': 'china', prc: 'china',
};

export function normalizeCountry(name) {
  const plain = String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[.'’]/g, '').replace(/&/g, 'and').replace(/\s+/g, ' ').trim().replace(/^the /, '');
  return ALIASES[plain] || plain;
}

// Outlines that cross the 180° line (Russia, Fiji) would otherwise be drawn
// as bands across the whole map: keep each ring on one side by moving its
// western points past 180°.
function unwrapRing(ring) {
  const crosses = ring.some(([lng], index) => index > 0 && Math.abs(lng - ring[index - 1][0]) > 180);
  return crosses ? ring.map(([lng, lat]) => [lng < 0 ? lng + 360 : lng, lat]) : ring;
}

function unwrap(geometry) {
  if (geometry.type === 'Polygon') return { ...geometry, coordinates: geometry.coordinates.map(unwrapRing) };
  if (geometry.type === 'MultiPolygon') {
    return { ...geometry, coordinates: geometry.coordinates.map((polygon) => polygon.map(unwrapRing)) };
  }
  return geometry;
}

async function loadCountries() {
  const [{ feature }, world] = await Promise.all([
    import('topojson-client'),
    import('world-atlas/countries-110m.json'),
  ]);
  const topology = world.default || world;
  return feature(topology, topology.objects.countries).features
    .filter((item) => item.properties.name !== 'Antarctica')
    .map((item) => ({ ...item, geometry: unwrap(item.geometry) }));
}

export default function TravelCountriesMap({ countries }) {
  const node = useRef(null);
  const [features, setFeatures] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    loadCountries().then((rows) => current && setFeatures(rows)).catch(() => current && setError('The world map could not be loaded.'));
    return () => { current = false; };
  }, []);

  const visited = useMemo(() => new Map(countries.map((item) => [normalizeCountry(item.name), item])), [countries]);
  const known = useMemo(() => new Set((features || []).map((item) => normalizeCountry(item.properties.name))), [features]);
  const notDrawn = features ? countries.filter((item) => !known.has(normalizeCountry(item.name))) : [];

  useEffect(() => {
    if (!features || !node.current) return undefined;
    const map = L.map(node.current, {
      scrollWheelZoom: false, attributionControl: false, minZoom: 1, maxZoom: 6, zoomSnap: 0.5, worldCopyJump: false,
      maxBounds: [[-75, -200], [88, 215]],
    });
    const layer = L.geoJSON({ type: 'FeatureCollection', features }, {
      style: (item) => {
        const isVisited = visited.has(normalizeCountry(item.properties.name));
        return { className: `tx-country${isVisited ? ' tx-country-visited' : ''}`, weight: 0.6, fillOpacity: 1, color: '#fff' };
      },
      onEachFeature: (item, path) => {
        const entry = visited.get(normalizeCountry(item.properties.name));
        path.bindTooltip(entry ? `${entry.name} — visited` : item.properties.name, { sticky: true });
      },
    }).addTo(map);
    const visitedLayers = layer.getLayers().filter((path) => visited.has(normalizeCountry(path.feature.properties.name)));
    const bounds = visitedLayers.length ? L.featureGroup(visitedLayers).getBounds() : null;
    if (bounds?.isValid()) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 4 });
    else map.setView([25, 10], 1.5);
    return () => map.remove();
  }, [features, visited]);

  if (error) return <p className="tx-error" role="alert">{error}</p>;
  return <div className="tx-countries">
    {!features && <p className="tx-help" role="status">Loading the world map…</p>}
    <div ref={node} className="tx-countries-map" role="img"
      aria-label={`World map with ${plural(countries.length, 'country', 'countries')} visited: ${countries.map((item) => item.name).join(', ')}`} />
    <p className="tx-help">
      <span className="tx-country-key" aria-hidden="true" /> Visited · {plural(countries.length - notDrawn.length, 'country', 'countries')} shaded
      {notDrawn.length > 0 && <> · Too small or not on this map: {notDrawn.map((item) => item.name).join(', ')}</>}
    </p>
  </div>;
}
