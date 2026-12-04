// A year in review: one page per year built only from the family's own
// records — how much they traveled, what was new, and the best of it.
// Printable, so it can be saved as a PDF keepsake.
import { useEffect, useState } from 'react';
import EmptyState from './EmptyState';
import { StarDisplay } from './TravelFields';
import { Thumb } from './TravelPhotos';
import { SkeletonDashboard } from './TravelSkeleton';
import { travelApi } from './travelApi';
import { dateRange, plural } from './travelFormat';
import { PrintIcon } from './icons';

function useYearData(year, refreshKey) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  useEffect(() => {
    let current = true;
    setState((value) => ({ ...value, loading: true }));
    travelApi.analytics(year).then((data) => current && setState({ data, error: '', loading: false }))
      .catch((error) => current && setState({ data: null, error: error.message, loading: false }));
    return () => { current = false; };
  }, [year, refreshKey]);
  return state;
}

function ChipList({ label, items, limit = 12 }) {
  if (!items.length) return null;
  return <div className="tx-review-firsts">
    <h4>{label}</h4>
    <ul className="tx-chips">
      {items.slice(0, limit).map((item) => <li key={item} className="tx-chip">{item}</li>)}
      {items.length > limit && <li className="tx-chip">+{items.length - limit} more</li>}
    </ul>
  </div>;
}

function printReview() {
  document.body.classList.add('tx-printing');
  const done = () => { document.body.classList.remove('tx-printing'); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
  setTimeout(done, 1000);
}

export default function TravelYearReview({ refreshKey, onOpenTrip, onOpenRestaurant }) {
  const all = useYearData(null, refreshKey);
  const years = all.data?.years || [];
  const [picked, setPicked] = useState(null);
  const thisYear = new Date().getFullYear();
  const year = picked ?? (years.includes(thisYear) ? thisYear : years[0]) ?? null;
  const review = useYearData(year, refreshKey);

  if (all.error) return <p className="error-message" role="alert">Could not load your year in review. {all.error}</p>;
  if (all.loading && !all.data) return <SkeletonDashboard label="Loading your year in review…" />;
  if (!years.length) {
    return <EmptyState icon="📅" color="blue" title="Your first year in review is waiting">
      Add trips and restaurant visits and each year gets its own look back here.</EmptyState>;
  }

  const data = review.data?.year === year ? review.data : null;
  const header = <div className="tx-toolbar tx-no-print">
    <div className="tx-segmented" role="group" aria-label="Year">
      {years.slice(0, 6).map((item) => <button type="button" key={item} aria-pressed={item === year}
        onClick={() => setPicked(item)}>{item}</button>)}
    </div>
    {years.length > 6 && <label className="tx-inline-select">Earlier
      <select value={years.slice(6).includes(year) ? year : ''} onChange={(event) => setPicked(Number(event.target.value))}>
        <option value="">Choose…</option>
        {years.slice(6).map((item) => <option key={item} value={item}>{item}</option>)}
      </select></label>}
    <button type="button" className="secondary-button" onClick={printReview} disabled={!data}><PrintIcon />Print / Save as PDF</button>
  </div>;

  if (review.error) return <div className="tx-section">{header}<p className="error-message" role="alert">{review.error}</p></div>;
  if (!data) return <div className="tx-section">{header}<SkeletonDashboard label={`Loading ${year}…`} /></div>;

  const { travel, restaurants, firsts } = data;
  const busiest = travel.byMonth.reduce((best, month) => (month.count > (best?.count || 0) ? month : best), null);
  const stats = [
    [travel.tripCount, 'trip'], [travel.totalDays, 'day away', 'days away'], [travel.countries.length, 'country', 'countries'],
    [travel.cities.length, 'city', 'cities'], [restaurants.restaurantCount, 'restaurant'], [restaurants.visitCount, 'meal out', 'meals out'],
  ].filter(([value]) => value > 0);
  const tripOfYear = travel.memorableTrips[0];
  const bestMeals = restaurants.topRated.slice(0, 3);
  const nothing = !stats.length;

  return <div className="tx-section tx-review">
    {header}
    <article className="tx-review-page" aria-labelledby="tx-review-title">
      <header className="tx-review-cover">
        <p className="tx-eyebrow">Year in review</p>
        <h2 id="tx-review-title">Our {year}</h2>
        {!nothing && <p>{[
          travel.tripCount ? `${plural(travel.tripCount, 'trip')} and ${plural(travel.totalDays, 'day')} away` : '',
          restaurants.visitCount ? `${plural(restaurants.visitCount, 'meal')} out at ${plural(restaurants.restaurantCount, 'restaurant')}` : '',
        ].filter(Boolean).join(' · ')}</p>}
      </header>

      {nothing ? <p className="tx-help">Nothing recorded for {year} yet.</p> : <>
        <ul className="tx-review-stats" aria-label={`${year} in numbers`}>
          {stats.map(([value, single, many]) => <li key={single}>
            <strong>{value}</strong><span>{value === 1 ? single : many || `${single}s`}</span></li>)}
        </ul>

        {firsts && (firsts.countries.length > 0 || firsts.cities.length > 0 || firsts.restaurants > 0) && <section className="tx-panel"
          aria-labelledby="tx-review-new">
          <h3 id="tx-review-new"><span aria-hidden="true">✨ </span>New this year</h3>
          <ChipList label={`First time in ${plural(firsts.countries.length, 'country', 'countries')}`} items={firsts.countries} />
          <ChipList label={`${plural(firsts.cities.length, 'new city', 'new cities')}`} items={firsts.cities} />
          {firsts.restaurants > 0 && <p className="tx-review-line">
            Tried <strong>{plural(firsts.restaurants, 'restaurant')}</strong> for the first time.</p>}
        </section>}

        <div className="tx-two-col">
          {tripOfYear && <section className="tx-panel" aria-labelledby="tx-review-trip">
            <h3 id="tx-review-trip">Trip of the year</h3>
            <button type="button" className="tx-review-feature" onClick={() => onOpenTrip(tripOfYear.id)}>
              <Thumb photoId={tripOfYear.coverPhotoId} className="tx-review-feature-image" fallback="🧳" />
              <span>
                <strong>{tripOfYear.name}</strong>
                <span className="tx-help">{[tripOfYear.destination || tripOfYear.location, dateRange(tripOfYear.startDate, tripOfYear.endDate)]
                  .filter(Boolean).join(' · ')}</span>
                <StarDisplay rating={tripOfYear.rating} label={tripOfYear.name} />
              </span>
            </button>
            {travel.memorableTrips.length > 1 && <p className="tx-help">Also loved: {travel.memorableTrips.slice(1, 4).map((trip) => trip.name).join(', ')}</p>}
          </section>}

          {bestMeals.length > 0 && <section className="tx-panel" aria-labelledby="tx-review-meals">
            <h3 id="tx-review-meals">Best meals</h3>
            <ol className="tx-review-rank">
              {bestMeals.map((item) => <li key={item.id}>
                <button type="button" className="tx-recent-row" onClick={() => onOpenRestaurant(item.id)}>
                  <Thumb photoId={item.coverPhotoId} className="tx-brief-thumb" fallback="🍽" />
                  <span className="tx-recent-text"><strong>{item.name}</strong>
                    <span className="tx-help">{[item.cuisine, item.city, plural(item.visitCount, 'visit')].filter(Boolean).join(' · ')}</span></span>
                  <StarDisplay rating={item.averageRating} label={item.name} />
                </button>
              </li>)}
            </ol>
          </section>}
        </div>

        <ul className="tx-insights" aria-label="Highlights">
          {busiest?.count > 0 && travel.tripCount > 1 && <li className="tx-insight"><span className="tx-insight-label">Busiest month for trips</span>
            <span className="tx-insight-value">{busiest.month}</span><span className="tx-help">{plural(busiest.count, 'trip')} started</span></li>}
          {travel.topDestinations[0] && <li className="tx-insight"><span className="tx-insight-label">Most visited destination</span>
            <span className="tx-insight-value">{travel.topDestinations[0].name}</span>
            <span className="tx-help">{plural(travel.topDestinations[0].count, 'trip')}</span></li>}
          {restaurants.cuisines[0] && <li className="tx-insight"><span className="tx-insight-label">Favorite cuisine</span>
            <span className="tx-insight-value">{restaurants.cuisines[0].name}</span>
            <span className="tx-help">{plural(restaurants.cuisines[0].count, 'meal')}</span></li>}
          {restaurants.mostVisited[0]?.visitCount > 1 && <li className="tx-insight"><span className="tx-insight-label">Kept going back to</span>
            <span className="tx-insight-value">{restaurants.mostVisited[0].name}</span>
            <span className="tx-help">{plural(restaurants.mostVisited[0].visitCount, 'visit')}</span></li>}
          {travel.averageDuration && <li className="tx-insight"><span className="tx-insight-label">Average trip</span>
            <span className="tx-insight-value">{travel.averageDuration} days</span></li>}
        </ul>

        {restaurants.lovedDishes.length > 0 && <section className="tx-panel" aria-labelledby="tx-review-dishes">
          <h3 id="tx-review-dishes">Dishes we loved</h3>
          <ul className="tx-chips">{restaurants.lovedDishes.slice(0, 10).map((dish) => <li key={dish.name} className="tx-chip">
            🍴 {dish.name}{dish.count > 1 ? ` ×${dish.count}` : ''}</li>)}</ul>
        </section>}
      </>}
    </article>
  </div>;
}
