// A small map of one trip: its pinned stops numbered in the order they
// happened, joined by a dashed route. The numbered list beside it is the
// text version and moves the map to a stop.
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

function stopIcon(stop, active) {
  return L.divIcon({
    className: '',
    html: `<span class="tx-stop-marker${stop.kind === 'hotel' ? ' tx-stop-hotel' : ''}${active ? ' tx-stop-active' : ''}" aria-hidden="true">${stop.number}</span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });
}

export default function TripRouteMap({ stops }) {
  const node = useRef(null);
  const map = useRef(null);
  const markers = useRef([]);
  const [active, setActive] = useState(null);

  useEffect(() => {
    if (!node.current || !stops.length) return undefined;
    const instance = L.map(node.current, { scrollWheelZoom: false, zoomControl: true, attributionControl: true });
    map.current = instance;
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(instance);
    const points = stops.map((stop) => [stop.lat, stop.lng]);
    if (points.length > 1) L.polyline(points, { className: 'tx-route', weight: 2, dashArray: '5 6' }).addTo(instance);
    markers.current = stops.map((stop) => L.marker([stop.lat, stop.lng], { icon: stopIcon(stop, false), title: `${stop.number}. ${stop.title}` })
      .bindTooltip(`${stop.number}. ${stop.title}`, { direction: 'top', offset: [0, -12] })
      .on('click', () => setActive(stop.key))
      .addTo(instance));
    if (points.length === 1) instance.setView(points[0], 13);
    else instance.fitBounds(points, { padding: [24, 24], maxZoom: 14 });
    return () => {
      instance.remove();
      map.current = null;
      markers.current = [];
    };
  }, [stops]);

  useEffect(() => {
    stops.forEach((stop, index) => markers.current[index]?.setIcon(stopIcon(stop, stop.key === active)));
  }, [active, stops]);

  function show(stop) {
    setActive(stop.key);
    map.current?.setView([stop.lat, stop.lng], Math.max(map.current.getZoom(), 13));
  }

  return <div className="tx-route-layout">
    <div ref={node} className="tx-route-map" role="region" aria-label="Map of this trip’s route. The numbered list has the same stops." />
    <ol className="tx-route-stops" aria-label="Stops in order">
      {stops.map((stop) => <li key={stop.key}>
        <button type="button" aria-current={stop.key === active ? 'true' : undefined} onClick={() => show(stop)}>
          <span className={`tx-stop-marker tx-stop-small${stop.kind === 'hotel' ? ' tx-stop-hotel' : ''}`} aria-hidden="true">{stop.number}</span>
          <span><strong>{stop.title}</strong>
            <small>{[stop.dayNumber ? `Day ${stop.dayNumber}` : '', stop.kind === 'hotel' ? 'Stay' : stop.kind === 'meal' ? 'Meal' : 'Place']
              .filter(Boolean).join(' · ')}</small></span>
        </button>
      </li>)}
    </ol>
  </div>;
}
