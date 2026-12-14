// Interactive travel map: every pinned trip, place, stay and restaurant, plus
// wishlist places (drawn hollow so they never read as visited). Markers carry a
// glyph and a white ring as well as a color, and the list beside the map
// shows the same places as text.
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import EmptyState from './EmptyState';
import { photoUrl, travelApi } from './travelApi';
import { SkeletonMap } from './TravelSkeleton';
import usePersistentState from './persistentState';
import { plural, shortDate, stars } from './travelFormat';
import { MapIcon } from './icons';

const TravelCountriesMap = lazy(() => import('./TravelCountriesMap'));

export const MARKER_TYPES = [
  { id: 'city', label: 'Destinations', single: 'Destination', glyph: '🏙' },
  { id: 'restaurant', label: 'Restaurants', single: 'Restaurant', glyph: '🍽' },
  { id: 'hotel', label: 'Hotels', single: 'Hotel', glyph: '🏨' },
  { id: 'attraction', label: 'Attractions', single: 'Attraction', glyph: '🎡' },
  { id: 'activity', label: 'Activities', single: 'Activity', glyph: '🎟' },
  { id: 'wishlist', label: 'Wishlist (not visited yet)', single: 'Wishlist', glyph: '♡' },
];
const GLYPHS = Object.fromEntries(MARKER_TYPES.map((type) => [type.id, type.glyph]));

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function markerIcon(type) {
  return L.divIcon({
    className: '',
    html: `<span class="tx-marker tx-marker-${type}" aria-hidden="true">${GLYPHS[type]}</span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -14],
  });
}

const CLUSTER_PX = 34;

function clusterIcon(count) {
  return L.divIcon({
    className: '',
    html: `<span class="tx-cluster" aria-hidden="true">${count}</span>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -16],
  });
}

// Greedy screen-space grouping: each marker joins the first group whose
// first marker is within CLUSTER_PX pixels at the current zoom.
function clusterMarkers(map, markers) {
  const groups = [];
  markers.forEach((marker) => {
    const point = map.latLngToLayerPoint([marker.lat, marker.lng]);
    const group = groups.find((item) => item.point.distanceTo(point) < CLUSTER_PX);
    if (group) group.markers.push(marker);
    else groups.push({ point, markers: [marker] });
  });
  return groups.map((group) => group.markers);
}

function markerMatches(marker, filters) {
  if (!filters.types[marker.type]) return false;
  if (marker.type === 'wishlist') return !filters.trip && !filters.year;
  if (filters.trip) {
    return String(marker.tripId) === filters.trip || (marker.tripIds || []).map(String).includes(filters.trip);
  }
  if (filters.year) {
    return String(marker.year) === filters.year || (marker.years || []).map(String).includes(filters.year);
  }
  return true;
}

function popupHtml(marker) {
  const typeLabel = MARKER_TYPES.find((type) => type.id === marker.type)?.single || '';
  const lines = [
    marker.photoId ? `<img class="tx-popup-photo" src="${photoUrl(marker.photoId, true)}" alt="" />` : '',
    `<strong>${escapeHtml(marker.title)}</strong>`,
    `<span>${escapeHtml([marker.type === 'wishlist' ? `Wishlist · ${marker.category || ''}` : marker.category || typeLabel, marker.location].filter(Boolean).join(' · '))}</span>`,
    marker.rating ? `<span aria-label="${marker.rating} out of 5">${stars(marker.rating)}</span>` : '',
    marker.date ? `<span>${escapeHtml(shortDate(marker.date))}${marker.visitCount > 1 ? ` · ${marker.visitCount} visits` : ''}</span>` : '',
    marker.tripName && marker.type !== 'city' ? `<span>Trip: ${escapeHtml(marker.tripName)}</span>` : '',
    marker.detail ? `<span class="tx-popup-detail">${escapeHtml(marker.detail.slice(0, 140))}${marker.detail.length > 140 ? '…' : ''}</span>` : '',
    marker.restaurantId || marker.tripId ? '<button type="button" class="tx-popup-open">Open details</button>' : '',
  ];
  return `<div class="tx-popup">${lines.filter(Boolean).join('')}</div>`;
}

export default function TravelMap({ refreshKey, onOpenTrip, onOpenRestaurant }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({
    year: '', trip: '', routes: true, types: Object.fromEntries(MARKER_TYPES.map((type) => [type.id, true])),
  });
  const [view, setView] = usePersistentState('travel.mapView', 'pins', (value) => ['pins', 'countries'].includes(value));
  const mapNode = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  const markerRefs = useRef(new Map());
  const openRef = useRef({ onOpenTrip, onOpenRestaurant });
  openRef.current = { onOpenTrip, onOpenRestaurant };

  useEffect(() => {
    let current = true;
    travelApi.map().then((result) => current && setData(result)).catch((err) => current && setError(err.message));
    return () => { current = false; };
  }, [refreshKey]);

  const visible = useMemo(() => (data ? data.markers.filter((marker) => markerMatches(marker, filters)) : []), [data, filters]);
  const routes = useMemo(() => (data && filters.routes ? data.routes.filter((route) => (
    (!filters.trip || String(route.tripId) === filters.trip) && (!filters.year || String(route.year) === filters.year)
  )) : []), [data, filters]);

  // Create the map once its container exists.
  const hasData = Boolean(data?.markers.length);
  const showPins = view === 'pins' || !data?.countries.length;
  useEffect(() => {
    if (!hasData || !showPins || !mapNode.current || map.current) return undefined;
    map.current = L.map(mapNode.current, { scrollWheelZoom: false, worldCopyJump: true }).setView([20, 0], 2);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => {
      map.current.remove();
      map.current = null;
      layer.current = null;
    };
  }, [hasData, showPins]);

  // Draw the routes and markers that match the filters. Markers closer than
  // CLUSTER_PX on screen are drawn as one numbered group; clicking a group
  // zooms in to it, and the groups are worked out again after each zoom.
  const pendingFocus = useRef(null);
  const drawRef = useRef(() => {});
  drawRef.current = () => {
    if (!map.current || !layer.current) return;
    layer.current.clearLayers();
    markerRefs.current = new Map();
    routes.forEach((route) => {
      L.polyline(route.points, { className: 'tx-route', weight: 2, dashArray: '5 6' })
        .bindTooltip(`Route: ${route.tripName}`, { sticky: true }).addTo(layer.current);
    });
    clusterMarkers(map.current, visible).forEach((group) => {
      if (group.length === 1) {
        const [marker] = group;
        const leafletMarker = L.marker([marker.lat, marker.lng], { icon: markerIcon(marker.type), title: marker.title, keyboard: true })
          .bindPopup(popupHtml(marker), { maxWidth: 240 })
          .on('popupopen', (event) => {
            event.popup.getElement()?.querySelector('.tx-popup-open')?.addEventListener('click', () => {
              if (marker.restaurantId) openRef.current.onOpenRestaurant(marker.restaurantId);
              else if (marker.tripId) openRef.current.onOpenTrip(marker.tripId);
            });
          })
          .addTo(layer.current);
        markerRefs.current.set(`${marker.type}-${marker.id}`, leafletMarker);
        return;
      }
      const bounds = L.latLngBounds(group.map((marker) => [marker.lat, marker.lng]));
      const names = group.slice(0, 4).map((marker) => marker.title).join(', ') + (group.length > 4 ? ` and ${group.length - 4} more` : '');
      const atMax = map.current.getZoom() >= map.current.getMaxZoom() - 1 || bounds.getNorthEast().equals(bounds.getSouthWest());
      const cluster = L.marker(bounds.getCenter(), { icon: clusterIcon(group.length), title: `${group.length} places: ${names}`, keyboard: true })
        .bindTooltip(`${group.length} places: ${names}`, { direction: 'top', offset: [0, -16] })
        .addTo(layer.current);
      if (atMax) {
        // Same spot (e.g. a hotel and its restaurant): list them instead of zooming.
        cluster.bindPopup(`<div class="tx-popup"><strong>${group.length} places here</strong>${group.map((marker, index) => (
          `<button type="button" class="tx-popup-pick" data-index="${index}">${GLYPHS[marker.type]} ${escapeHtml(marker.title)}</button>`
        )).join('')}</div>`, { maxWidth: 260 }).on('popupopen', (event) => {
          event.popup.getElement()?.querySelectorAll('.tx-popup-pick').forEach((button) => button.addEventListener('click', () => {
            const marker = group[Number(button.dataset.index)];
            if (marker.restaurantId) openRef.current.onOpenRestaurant(marker.restaurantId);
            else if (marker.tripId) openRef.current.onOpenTrip(marker.tripId);
          }));
        });
      } else {
        cluster.on('click', () => map.current.fitBounds(bounds, { padding: [40, 40], maxZoom: map.current.getMaxZoom() }));
      }
      group.forEach((marker) => markerRefs.current.set(`${marker.type}-${marker.id}`, cluster));
    });
    if (pendingFocus.current) {
      markerRefs.current.get(pendingFocus.current)?.openPopup();
      pendingFocus.current = null;
    }
  };

  useEffect(() => {
    if (!map.current) return undefined;
    const redraw = () => drawRef.current();
    map.current.on('zoomend', redraw);
    return () => map.current?.off('zoomend', redraw);
  }, [hasData, showPins]);

  const fitAll = useCallback(() => {
    if (!map.current) return;
    const points = [...visible.map((marker) => [marker.lat, marker.lng]), ...routes.flatMap((route) => route.points)];
    if (points.length === 1) map.current.setView(points[0], 11);
    else if (points.length > 1) map.current.fitBounds(points, { padding: [30, 30], maxZoom: 13 });
  }, [visible, routes]);

  useEffect(() => {
    drawRef.current();
    fitAll();
  }, [fitAll, hasData, showPins]);

  function focusMarker(marker) {
    if (!map.current) return;
    const key = `${marker.type}-${marker.id}`;
    const zoom = Math.max(map.current.getZoom(), 15);
    mapNode.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    if (zoom === map.current.getZoom()) {
      map.current.panTo([marker.lat, marker.lng]);
      markerRefs.current.get(key)?.openPopup();
    } else {
      pendingFocus.current = key;
      map.current.setView([marker.lat, marker.lng], zoom);
    }
  }

  if (error) return <p className="error-message" role="alert">Could not load the travel map. {error}</p>;
  if (!data) return <SkeletonMap label="Loading the map…" />;

  const setType = (id, checked) => setFilters((current) => ({ ...current, types: { ...current.types, [id]: checked } }));
  const counts = data.markers.reduce((result, marker) => ({ ...result, [marker.type]: (result[marker.type] || 0) + 1 }), {});

  return <div className="tx-map-page">
    <section className="card-panel" aria-labelledby="tx-map-summary">
      <h3 id="tx-map-summary">Your exploration so far</h3>
      <div className="tx-mini-stats">
        <div><strong>{data.countries.length}</strong><span>countries</span></div>
        <div><strong>{data.states.length}</strong><span>states / regions</span></div>
        <div><strong>{data.cities.length}</strong><span>cities</span></div>
        <div><strong>{data.markers.filter((marker) => marker.type !== 'wishlist').length}</strong><span>places on the map</span></div>
        <div><strong>{counts.wishlist || 0}</strong><span>wishlist pins</span></div>
      </div>
      {data.countries.length > 0 && <ul className="tx-chips" aria-label="Countries visited">
        {data.countries.map((item) => <li key={item.name} className="tx-chip">🌍 {item.name}</li>)}
      </ul>}
      {data.states.length > 0 && <ul className="tx-chips" aria-label="States and regions visited">
        {data.states.map((item) => <li key={item.name} className="tx-chip">{item.name}</li>)}
      </ul>}
      {data.unmappedCount > 0 && <p className="tx-help">{plural(data.unmappedCount, 'record')} {data.unmappedCount === 1 ? 'has' : 'have'} no map pin yet.
        Edit a trip, place, stay or restaurant and paste a Google Maps link to add it.</p>}
    </section>

    {data.countries.length > 0 && <div className="tx-segmented tx-map-view" role="group" aria-label="Map view">
      <button type="button" aria-pressed={showPins} onClick={() => setView('pins')}>📍 Places</button>
      <button type="button" aria-pressed={!showPins} onClick={() => setView('countries')}>🌍 Countries</button>
    </div>}

    {!showPins ? <Suspense fallback={<SkeletonMap label="Loading the world map…" />}>
      <TravelCountriesMap countries={data.countries} />
    </Suspense> : !data.markers.length ? <EmptyState icon="🗺" color="teal" title="Nothing pinned yet">
      Add a map pin to a trip, place, hotel or restaurant (paste a Google Maps link or coordinates) and it appears here.
    </EmptyState> : <>
      <div className="tx-toolbar tx-map-filters" role="group" aria-label="Map filters">
        <label className="tx-inline-select">Year<select value={filters.year}
          onChange={(event) => setFilters((current) => ({ ...current, year: event.target.value, trip: '' }))}>
          <option value="">All years</option>{data.years.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
        <label className="tx-inline-select">Trip<select value={filters.trip}
          onChange={(event) => setFilters((current) => ({ ...current, trip: event.target.value, year: '' }))}>
          <option value="">All trips</option>{data.trips.map((trip) => <option key={trip.id} value={trip.id}>{trip.name} ({trip.year})</option>)}</select></label>
        <label className="tx-check"><input type="checkbox" checked={filters.routes}
          onChange={(event) => setFilters((current) => ({ ...current, routes: event.target.checked }))} />Trip routes</label>
        <button type="button" className="secondary-button" onClick={fitAll}><MapIcon />Fit all on map</button>
      </div>
      <fieldset className="tx-legend">
        <legend className="visually-hidden">Show on the map</legend>
        {MARKER_TYPES.map((type) => <label key={type.id} className="tx-legend-item">
          <input type="checkbox" checked={filters.types[type.id]} onChange={(event) => setType(type.id, event.target.checked)} />
          <span className={`tx-marker tx-marker-${type.id} tx-marker-small`} aria-hidden="true">{type.glyph}</span>
          {type.label} ({counts[type.id] || 0})
        </label>)}
      </fieldset>
      <div className="tx-map-layout">
        <div ref={mapNode} className="tx-map" role="region" aria-label="Travel map. Use the list of places for a text version." />
        <section className="tx-map-list" aria-label="Places shown on the map">
          <p className="tx-help">{plural(visible.length, 'place')} shown{routes.length ? ` · ${plural(routes.length, 'route')}` : ''}.
            Map tiles load from OpenStreetMap.</p>
          <ul>
            {visible.map((marker) => <li key={`${marker.type}-${marker.id}`}>
              <button type="button" onClick={() => focusMarker(marker)}>
                <span className={`tx-marker tx-marker-${marker.type} tx-marker-small`} aria-hidden="true">{GLYPHS[marker.type]}</span>
                <span><strong>{marker.title}</strong>
                  <small>{[marker.type === 'wishlist' ? 'Wishlist' : marker.category, marker.location, marker.date && shortDate(marker.date)].filter(Boolean).join(' · ')}</small></span>
              </button>
            </li>)}
          </ul>
        </section>
      </div>
    </>}
  </div>;
}
