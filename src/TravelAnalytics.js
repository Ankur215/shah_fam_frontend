// The Travel & Experiences dashboard and the analytics page. Every number
// comes from /api/travel/analytics, which counts the family's own records.
import { useEffect, useState } from 'react';
import EmptyState from './EmptyState';
import { AddIcon } from './icons';
import { ColumnChart, RankBars, SplitBar } from './TravelCharts';
import { StarDisplay } from './TravelFields';
import { Lightbox, Thumb } from './TravelPhotos';
import { photoUrl, travelApi } from './travelApi';
import { SkeletonDashboard } from './TravelSkeleton';
import { money, plural, shortDate } from './travelFormat';
import { localDateString } from './dates';

// [key, label, glyph, icon color, tab]. Glyphs are plain text so they show
// white on the round colored badge used across the site.
const SUMMARY_TILES = [
  ['trips', 'Trips taken', '✈\uFE0E', 'indigo', 'trips'],
  ['countries', 'Countries', '◎', 'teal', 'map'],
  ['cities', 'Cities explored', '⌂', 'blue', 'map'],
  ['restaurants', 'Restaurants', 'Ψ', 'orange', 'restaurants'],
  ['attractions', 'Places & activities', '★', 'amber', 'trips'],
  ['hotels', 'Hotel stays', 'H', 'green', 'trips'],
  ['photos', 'Photos', '▣', 'rose', 'dashboard'],
  ['journalEntries', 'Journal entries', '✎', 'purple', 'trips'],
];

const TYPE_ICONS = { trip: '🧳', place: '📍', hotel: '🏨', restaurant: '🍽' };

export function SummaryTiles({ summary, onTab }) {
  return <div className="tx-stat-grid" role="list" aria-label="Summary">
    {SUMMARY_TILES.map(([key, label, icon, color, tab]) => <button type="button" role="listitem" key={key} className="tx-stat"
      onClick={() => onTab(tab)}>
      <span className={`tx-stat-icon icon-badge icon-badge-${color}`} aria-hidden="true">{icon}</span>
      <span className="tx-stat-text">
        <span className="tx-stat-label">{label}</span>
        <strong className="tx-stat-value">{summary[key].toLocaleString()}</strong>
      </span>
    </button>)}
  </div>;
}

export function InsightCards({ insights }) {
  if (!insights.length) return null;
  return <ul className="tx-insights" aria-label="Personal insights">
    {insights.map((item) => <li key={item.key} className="tx-insight">
      <span className="tx-insight-label">{item.label}</span>
      <strong className="tx-insight-value">{item.value}</strong>
      <span className="tx-help">{item.detail}</span>
    </li>)}
  </ul>;
}

function BriefList({ items, onOpen, empty, metric }) {
  if (!items.length) return <p className="tx-help">{empty}</p>;
  return <ol className="tx-brief-list">
    {items.map((item) => <li key={item.id}>
      <Thumb photoId={item.coverPhotoId} className="tx-brief-thumb" fallback={item.cuisine !== undefined ? '🍽' : '🧳'} />
      <div>
        <button type="button" className="tx-title-button" onClick={() => onOpen(item)}>{item.name}</button>
        <span className="tx-help">{metric(item)}</span>
      </div>
    </li>)}
  </ol>;
}

function useAnalytics(year, refreshKey) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  useEffect(() => {
    let current = true;
    setState((previous) => ({ ...previous, loading: true }));
    travelApi.analytics(year).then((data) => current && setState({ data, error: '', loading: false }))
      .catch((error) => current && setState({ data: null, error: error.message, loading: false }));
    return () => { current = false; };
  }, [year, refreshKey]);
  return state;
}

const restaurantMetric = (item) => [item.averageRating !== null ? `${item.averageRating}★` : 'Not rated',
  plural(item.visitCount, 'visit'), item.location].filter(Boolean).join(' · ');

// Trips and meals from this calendar day in earlier years. Shows nothing on
// days without any.
function OnThisDay({ refreshKey, onOpen }) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    let current = true;
    travelApi.onThisDay(localDateString()).then((result) => current && setItems(result.items)).catch(() => current && setItems([]));
    return () => { current = false; };
  }, [refreshKey]);
  if (!items.length) return null;
  return <section className="tx-panel tx-on-this-day" aria-labelledby="tx-otd-heading">
    <h3 id="tx-otd-heading"><span aria-hidden="true">🕰 </span>On this day</h3>
    <ul className="tx-otd-list">
      {items.map((item) => <li key={`${item.type}-${item.id}`}>
        <button type="button" onClick={() => onOpen(item)}>
          <Thumb photoId={item.photoId} className="tx-otd-thumb" fallback={TYPE_ICONS[item.type]} />
          <span className="tx-otd-text">
            <span className="tx-otd-when">{item.yearsAgo === 1 ? '1 year ago' : `${item.yearsAgo} years ago`}</span>
            <strong>{item.title}</strong>
            <span className="tx-help">{[item.type === 'restaurant' ? 'Ate here' : '', item.subtitle, shortDate(item.date)].filter(Boolean).join(' · ')}</span>
            {item.rating !== null && <StarDisplay rating={item.rating} label={item.title} />}
          </span>
        </button>
      </li>)}
    </ul>
  </section>;
}

export function TravelDashboard({ refreshKey, onTab, onOpenTrip, onOpenRestaurant, onAddVisit, onAddTrip, hidden }) {
  const { data, error, loading } = useAnalytics(null, refreshKey);
  const [photos, setPhotos] = useState([]);
  const [open, setOpen] = useState(null);
  useEffect(() => {
    let current = true;
    travelApi.photos().then((rows) => current && setPhotos(rows)).catch(() => current && setPhotos([]));
    return () => { current = false; };
  }, [refreshKey]);

  if (hidden) return null;
  if (error) return <p className="error-message" role="alert">Could not load your travel dashboard. {error}</p>;
  if (loading && !data) return <SkeletonDashboard label="Loading your travels…" />;
  const { summary, travel, restaurants, insights, recent } = data;
  const isEmpty = !summary.trips && !summary.restaurants && !data.recent.length;

  if (isEmpty) {
    return <section className="tx-welcome" aria-labelledby="tx-welcome-heading">
      <h2 id="tx-welcome-heading">Your family’s memory book for travel and food</h2>
      <p>Keep every trip, restaurant, dish and favorite place in one private place — then look back on where you’ve been,
        what you loved, and what to do again.</p>
      <div className="tx-welcome-actions">
        <button type="button" className="primary-button" onClick={onAddVisit}><AddIcon />Add a restaurant visit</button>
        <button type="button" className="secondary-button" onClick={onAddTrip}><AddIcon />Add a trip</button>
      </div>
    </section>;
  }

  const openRecent = (item) => (item.restaurantId ? onOpenRestaurant(item.restaurantId) : onOpenTrip(item.tripId));
  return <div className="tx-dashboard">
    <SummaryTiles summary={summary} onTab={onTab} />
    <OnThisDay refreshKey={refreshKey} onOpen={openRecent} />

    <div className="tx-two-col">
      <section className="tx-panel" aria-labelledby="tx-recent-heading">
        <h3 id="tx-recent-heading">Recent experiences</h3>
        <ul className="tx-recent">
          {recent.map((item) => <li key={`${item.type}-${item.id}`}>
            <button type="button" className="tx-recent-row" onClick={() => openRecent(item)}>
              <Thumb photoId={item.photoId} className="tx-brief-thumb" fallback={TYPE_ICONS[item.type]} />
              <span className="tx-recent-text">
                <strong>{item.title}</strong>
                <span className="tx-help">{[item.subtitle, shortDate(item.date)].filter(Boolean).join(' · ')}</span>
              </span>
              {item.rating !== null && <StarDisplay rating={item.rating} label={item.title} />}
            </button>
          </li>)}
        </ul>
      </section>
      <InsightPanel insights={insights} />
    </div>

    {photos.length > 0 && <section className="tx-panel" aria-labelledby="tx-memories-heading">
      <div className="tx-panel-head">
        <h3 id="tx-memories-heading">Memories</h3>
        <span className="tx-help">{plural(photos.length, 'photo')}</span>
      </div>
      <ul className="tx-mosaic">
        {photos.slice(0, 12).map((photo, index) => <li key={photo.id}>
          <button type="button" onClick={() => setOpen(index)} aria-label={`Open photo from ${photo.context.name}`}>
            <img src={photoUrl(photo.id, true)} alt="" loading="lazy" />
            <span className="tx-mosaic-label">{photo.context.name}</span>
          </button>
        </li>)}
      </ul>
      {open !== null && <Lightbox photos={photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)}
        contextLabel={(photo) => photo.context.name} />}
    </section>}

    <div className="tx-two-col">
      <section className="tx-panel" aria-labelledby="tx-travel-stats">
        <h3 id="tx-travel-stats">Travel statistics</h3>
        {travel.byYear.length > 0 && <ColumnChart title="Trips by year" valueLabel="trips"
          data={travel.byYear.map((row) => ({ label: String(row.year), value: row.trips, detail: plural(row.days, 'travel day') }))} />}
        {travel.domesticInternational ? <>
          <h4 className="tx-subhead">Domestic vs international</h4>
          <SplitBar title="Domestic vs international trips" parts={[
            { label: 'Domestic', value: travel.domesticInternational.domestic },
            { label: 'International', value: travel.domesticInternational.international },
          ]} />
          {travel.domesticInternational.unknown > 0 && <p className="tx-help">{plural(travel.domesticInternational.unknown, 'trip')} without a country.</p>}
        </> : <p className="tx-help">Set your home country (Settings, top right of this page) to see domestic vs international trips.</p>}
        {travel.topDestinations.length > 0 && <RankBars title="Most visited destinations" valueLabel="trips" limit={5}
          items={travel.topDestinations.map((item) => ({ label: item.name, value: item.count, detail: item.years.join(', ') }))} />}
        {travel.countries.length > 0 && <p className="tx-help">Countries: {travel.countries.map((item) => item.name).join(', ')}</p>}
      </section>

      <section className="tx-panel" aria-labelledby="tx-restaurant-stats">
        <h3 id="tx-restaurant-stats">Restaurant statistics</h3>
        <div className="tx-mini-stats">
          <div><strong>{restaurants.restaurantCount}</strong><span>restaurants</span></div>
          <div><strong>{restaurants.visitCount}</strong><span>visits</span></div>
          <div><strong>{restaurants.averageRating ?? '—'}{restaurants.averageRating !== null && '★'}</strong><span>average rating</span></div>
        </div>
        {restaurants.cuisines.length > 0 && <RankBars title="Favorite cuisines" valueLabel="visits" limit={5}
          items={restaurants.cuisines.map((item) => ({ label: item.name, value: item.count, detail: plural(item.restaurants, 'restaurant') }))} />}
        <h4 className="tx-subhead">Best rated</h4>
        <BriefList items={restaurants.topRated.slice(0, 3)} onOpen={(item) => onOpenRestaurant(item.id)}
          empty="Rate your visits to see your best restaurants." metric={restaurantMetric} />
        <h4 className="tx-subhead">Most visited</h4>
        <BriefList items={restaurants.mostVisited.slice(0, 3)} onOpen={(item) => onOpenRestaurant(item.id)}
          empty="No visits yet." metric={restaurantMetric} />
      </section>
    </div>
  </div>;
}

function InsightPanel({ insights }) {
  return <section className="tx-panel" aria-labelledby="tx-insights-heading">
    <h3 id="tx-insights-heading">Personal insights</h3>
    {insights.length ? <InsightCards insights={insights} />
      : <p className="tx-help">Insights appear as you add trips, ratings and restaurant visits.</p>}
  </section>;
}

export default function TravelAnalytics({ refreshKey, onOpenTrip, onOpenRestaurant, hidden }) {
  const [year, setYear] = useState('');
  const { data, error, loading } = useAnalytics(year, refreshKey);
  if (hidden) return null;
  if (error) return <p className="error-message" role="alert">Could not load analytics. {error}</p>;
  if (!data) return <p className="tx-help" role="status">Calculating…</p>;
  const { travel, restaurants, summary, insights } = data;
  const nothing = !summary.trips && !summary.restaurants;

  return <div className="tx-analytics" aria-busy={loading}>
    <div className="tx-toolbar">
      <label className="tx-inline-select">Period
        <select value={year} onChange={(event) => setYear(event.target.value)}>
          <option value="">All time</option>
          {data.years.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      <span className="tx-help">Calculated from {plural(summary.trips, 'trip')} and {plural(restaurants.visitCount, 'restaurant visit')}
        {year ? ` in ${year}` : ''}.</span>
    </div>
    {nothing ? <EmptyState icon="📊" title={year ? `Nothing recorded in ${year}` : 'No data yet'}>
      Analytics are calculated from the trips and restaurant visits you add.</EmptyState> : <>
      <InsightPanel insights={insights} />

      <section className="tx-panel" aria-labelledby="tx-a-travel">
        <h3 id="tx-a-travel">Travel</h3>
        <div className="tx-mini-stats">
          <div><strong>{travel.tripCount}</strong><span>trips</span></div>
          <div><strong>{travel.totalDays}</strong><span>days traveling</span></div>
          <div><strong>{travel.averageDuration ?? '—'}</strong><span>average days per trip</span></div>
          <div><strong>{summary.countries}</strong><span>countries</span></div>
          <div><strong>{travel.states.length}</strong><span>states / regions</span></div>
          <div><strong>{summary.cities}</strong><span>cities</span></div>
        </div>
        <div className="tx-chart-grid">
          {!year && travel.byYear.length > 0 && <ColumnChart title="Trips per year" valueLabel="trips"
            data={travel.byYear.map((row) => ({ label: String(row.year), value: row.trips, detail: plural(row.days, 'travel day') }))} />}
          <ColumnChart title="Travel frequency by month" valueLabel="trips started" description="When trips began."
            data={travel.byMonth.map((row) => ({ label: row.month, short: row.month.slice(0, 3), value: row.count }))} />
          {travel.countries.length > 0 && <RankBars title="Countries visited" valueLabel="records"
            description="Trips, places, stays and meals in each country." items={travel.countries.map((item) => ({ label: item.name, value: item.count }))} />}
          {travel.states.length > 0 && <RankBars title="States & regions" valueLabel="records" items={travel.states.map((item) => ({ label: item.name, value: item.count }))} />}
          {travel.cities.length > 0 && <RankBars title="Cities" valueLabel="records" items={travel.cities.map((item) => ({ label: item.name, value: item.count }))} />}
          {travel.topDestinations.length > 0 && <RankBars title="Most visited destinations" valueLabel="trips"
            items={travel.topDestinations.map((item) => ({ label: item.name, value: item.count, detail: item.years.join(', ') }))} />}
        </div>
        <div className="tx-two-col">
          <div>
            <h4 className="tx-subhead">Most memorable trips</h4>
            <BriefList items={travel.memorableTrips} onOpen={(item) => onOpenTrip(item.id)} empty="Rate your trips to see the most memorable."
              metric={(item) => [`${item.rating}★`, shortDate(item.startDate), item.location].filter(Boolean).join(' · ')} />
          </div>
          <div>
            <h4 className="tx-subhead">Domestic vs international</h4>
            {travel.domesticInternational ? <SplitBar title="Domestic vs international trips" parts={[
              { label: 'Domestic', value: travel.domesticInternational.domestic },
              { label: 'International', value: travel.domesticInternational.international },
            ]} /> : <p className="tx-help">Set your home country in Settings to see this.</p>}
            <h4 className="tx-subhead">Trip spending</h4>
            {travel.expenses.length ? <ul className="tx-plain-list">{travel.expenses.map((row) => <li key={row.currency}>
              Average {money(row.average, row.currency)} per trip · {money(row.total, row.currency)} over {plural(row.count, 'trip')}
            </li>)}</ul> : <p className="tx-help">Add actual expenses to trips to see spending.</p>}
            {travel.tripTypes.length > 0 && <p className="tx-help">Trip types: {travel.tripTypes.map((item) => `${item.name} (${item.count})`).join(', ')}</p>}
          </div>
        </div>
      </section>

      <section className="tx-panel" aria-labelledby="tx-a-restaurants">
        <h3 id="tx-a-restaurants">Restaurants</h3>
        <div className="tx-mini-stats">
          <div><strong>{restaurants.restaurantCount}</strong><span>restaurants</span></div>
          <div><strong>{restaurants.visitCount}</strong><span>visits</span></div>
          <div><strong>{restaurants.averageRating ?? '—'}{restaurants.averageRating !== null && '★'}</strong><span>average rating ({restaurants.ratedVisitCount} rated)</span></div>
          <div><strong>{restaurants.favoriteCount}</strong><span>favorites</span></div>
          <div><strong>{restaurants.vegetarianFriendlyCount}</strong><span>vegetarian-friendly</span></div>
        </div>
        <div className="tx-chart-grid">
          {restaurants.cuisines.length > 0 && <RankBars title="Cuisine distribution" valueLabel="visits"
            items={restaurants.cuisines.map((item) => ({ label: item.name, value: item.count,
              detail: [plural(item.restaurants, 'restaurant'), item.averageRating !== null && `${item.averageRating}★ avg`].filter(Boolean).join(' · ') }))} />}
          {restaurants.ratingsByCity.length > 0 && <RankBars title="Average rating by city" valueLabel="stars" formatValue={(value) => `${value}★`}
            items={restaurants.ratingsByCity.map((item) => ({ label: item.city, value: item.averageRating, detail: plural(item.ratedVisits, 'rated visit') }))} />}
          {restaurants.lovedDishes.length > 0 && <RankBars title="Most loved dishes" valueLabel="times rated 4★+ or favorited"
            items={restaurants.lovedDishes.map((item) => ({ label: item.name, value: item.count }))} />}
        </div>
        <div className="tx-three-col">
          <div><h4 className="tx-subhead">Top 10 rated</h4>
            <BriefList items={restaurants.topRated} onOpen={(item) => onOpenRestaurant(item.id)} empty="No rated visits yet." metric={restaurantMetric} /></div>
          <div><h4 className="tx-subhead">Most visited</h4>
            <BriefList items={restaurants.mostVisited} onOpen={(item) => onOpenRestaurant(item.id)} empty="No visits yet." metric={restaurantMetric} /></div>
          <div><h4 className="tx-subhead">Most recommended</h4>
            <BriefList items={restaurants.mostRecommended} onOpen={(item) => onOpenRestaurant(item.id)}
              empty="Answer “Would you recommend it?” on visits to see this."
              metric={(item) => `Recommended on ${plural(item.recommendCount, 'visit')}`} /></div>
        </div>
        <div className="tx-two-col">
          <div><h4 className="tx-subhead">Best by type</h4>
            {restaurants.bestByCategory.length ? <ul className="tx-plain-list">{restaurants.bestByCategory.map((item) => <li key={item.category}>
              <strong>{item.category}:</strong> <button type="button" className="tx-link-button" onClick={() => onOpenRestaurant(item.id)}>{item.name}</button> ({item.averageRating}★)
            </li>)}</ul> : <p className="tx-help">Set the type of restaurant to compare the best of each.</p>}</div>
          <div><h4 className="tx-subhead">Spending per visit</h4>
            {restaurants.spending.length ? <ul className="tx-plain-list">{restaurants.spending.map((row) => <li key={row.currency}>
              Average {money(row.average, row.currency)} per visit · {money(row.total, row.currency)} over {plural(row.count, 'visit')}
            </li>)}</ul> : <p className="tx-help">Add the amount spent on visits to see this.</p>}</div>
        </div>
      </section>
    </>}
  </div>;
}
