// Dialogs for the restaurant journal: add a visit (quickly, or with every
// detail), edit a visit, and edit a restaurant's details.
import { useEffect, useMemo, useState } from 'react';
import FormDialog from './FormDialog';
import {
  DialogActions, DraftNotice, Field, LocationFields, NamesField, PhotoPicker, PrivacyField, SelectField, StarInput, TextArea,
  TextField, TriStateField, useDraft,
} from './TravelFields';
import { travelApi } from './travelApi';
import { uploadAll, uploadSummary } from './TravelPhotos';
import { localDateString } from './dates';
import { restaurantTags, useRestaurantFolders } from './restaurantFolders';
import {
  OCCASIONS, PRICE_LABELS, RATING_PARTS, RESTAURANT_CATEGORIES, dateRange, fromTriState, locationText, parsePlaceLink, shortDate, toPayload, triState,
} from './travelFormat';

const PRICE_OPTIONS = Object.entries(PRICE_LABELS).map(([value, label]) => [value, label]);

function restaurantForm(restaurant = {}) {
  return {
    name: restaurant.name || '',
    address: restaurant.address || '', city: restaurant.city || '', state: restaurant.state || '',
    country: restaurant.country || '', latitude: restaurant.latitude ?? null, longitude: restaurant.longitude ?? null,
    website: restaurant.website || '', cuisine: restaurant.cuisine || '',
    priceRange: restaurant.priceRange ? String(restaurant.priceRange) : '', category: restaurant.category || '',
    isVegetarianFriendly: triState(restaurant.isVegetarianFriendly), isFavorite: Boolean(restaurant.isFavorite),
    isWishlist: Boolean(restaurant.isWishlist), notes: restaurant.notes || '', isPrivate: restaurant.isPrivate ?? true,
    folderId: restaurant.folderId ? String(restaurant.folderId) : '', tags: restaurant.tags || [],
  };
}

function restaurantPayload(form) {
  return {
    ...toPayload(form, ['priceRange', 'folderId']),
    isVegetarianFriendly: fromTriState(form.isVegetarianFriendly),
  };
}

function visitForm(visit = {}) {
  return {
    visitDate: visit.visitDate || localDateString(), visitTime: visit.visitTime || '', occasion: visit.occasion || '',
    companions: visit.companions || [], ratingOverall: visit.ratingOverall ?? null,
    ...Object.fromEntries(RATING_PARTS.map(([key]) => [key, visit[key] ?? null])),
    wouldRecommend: triState(visit.wouldRecommend), review: visit.review || '',
    amountSpent: visit.amountSpent || '', currency: visit.currency || '',
    tripId: visit.tripId ? String(visit.tripId) : '', dayId: visit.dayId ? String(visit.dayId) : '',
    dishes: (visit.dishes || []).map((dish) => ({ ...dish })),
  };
}

function visitPayload(form) {
  return {
    ...toPayload(form, ['tripId', 'dayId']),
    wouldRecommend: fromTriState(form.wouldRecommend),
    amountSpent: form.amountSpent === '' ? null : String(form.amountSpent).trim(),
    currency: form.currency.trim().toUpperCase(),
    dishes: form.dishes.filter((dish) => dish.name.trim()).map((dish) => ({
      name: dish.name.trim(), rating: dish.rating ?? null, isFavorite: Boolean(dish.isFavorite), notes: (dish.notes || '').trim(),
    })),
  };
}

function DishesEditor({ dishes, onChange }) {
  const update = (index, changes) => onChange(dishes.map((dish, i) => (i === index ? { ...dish, ...changes } : dish)));
  return <fieldset className="tx-field-wide tx-dishes">
    <legend>Dishes ordered</legend>
    {dishes.length === 0 && <p className="tx-help">What did you eat? Rate each dish and mark the favorites.</p>}
    {dishes.map((dish, index) => <div className="tx-dish-row" key={dish.id || `new-${index}`}>
      <input aria-label={`Dish ${index + 1} name`} placeholder="Dish name" value={dish.name} maxLength={150}
        onChange={(event) => update(index, { name: event.target.value })} />
      <StarInput compact label={`Rating for ${dish.name || `dish ${index + 1}`}`} value={dish.rating}
        onChange={(rating) => update(index, { rating })} />
      <label className="tx-check"><input type="checkbox" checked={Boolean(dish.isFavorite)}
        onChange={(event) => update(index, { isFavorite: event.target.checked })} />Favorite</label>
      <input aria-label={`Notes for ${dish.name || `dish ${index + 1}`}`} placeholder="Notes (optional)" value={dish.notes || ''}
        maxLength={300} onChange={(event) => update(index, { notes: event.target.value })} />
      <button type="button" className="tx-link-button" onClick={() => onChange(dishes.filter((_, i) => i !== index))}
        aria-label={`Remove ${dish.name || `dish ${index + 1}`}`}>Remove</button>
    </div>)}
    <button type="button" className="secondary-button" onClick={() => onChange([...dishes, { name: '', rating: null, isFavorite: false, notes: '' }])}>
      + Add a dish
    </button>
  </fieldset>;
}

function TripLink({ trips, tripId, dayId, onChange }) {
  const [days, setDays] = useState([]);
  useEffect(() => {
    let current = true;
    if (!tripId) { setDays([]); return undefined; }
    travelApi.trip(tripId).then((trip) => current && setDays(trip.days || [])).catch(() => current && setDays([]));
    return () => { current = false; };
  }, [tripId]);
  const editable = trips.filter((trip) => trip.access === 'edit');
  if (!editable.length) return null;
  return <>
    <SelectField label="Part of a trip" value={tripId} placeholder="Not on a trip"
      onChange={(value) => onChange({ tripId: value, dayId: '' })}
      options={editable.map((trip) => [String(trip.id), `${trip.name} (${dateRange(trip.startDate, trip.endDate)})`])} />
    {tripId && days.length > 0 && <SelectField label="Day of the trip" value={dayId} placeholder="No particular day"
      onChange={(value) => onChange({ dayId: value })}
      options={days.map((day, index) => [String(day.id), `Day ${index + 1}${day.title ? ` – ${day.title}` : ''}`])} />}
  </>;
}

// part: "essentials" (date and overall rating), "details" (everything else) or "all".
function VisitFields({ form, set, trips, companions, part = 'all' }) {
  const essentials = part !== 'details';
  const details = part !== 'essentials';
  return <>
    {essentials && <>
      <TextField label="Visit date" type="date" value={form.visitDate} onChange={set('visitDate')} required />
      <StarInput label="Overall experience" value={form.ratingOverall} onChange={set('ratingOverall')} />
    </>}
    {details && <>
      <TextField label="Visit time" type="time" value={form.visitTime} onChange={set('visitTime')} />
      <SelectField label="Occasion" value={form.occasion} onChange={set('occasion')} options={OCCASIONS} />
      <NamesField label="Who came along" value={form.companions} onChange={set('companions')} suggestions={companions} />
      <TripLink trips={trips} tripId={form.tripId} dayId={form.dayId} onChange={(changes) => Object.entries(changes).forEach(([key, value]) => set(key)(value))} />
      <fieldset className="tx-field-wide tx-rating-grid">
        <legend>Rate each part</legend>
        {RATING_PARTS.map(([key, label]) => <StarInput key={key} label={label} value={form[key]} onChange={set(key)} />)}
      </fieldset>
      <DishesEditor dishes={form.dishes} onChange={set('dishes')} />
      <TextArea label="Your review" value={form.review} onChange={set('review')} rows={4} maxLength={20000} />
      <TriStateField label="Would you recommend it?" value={form.wouldRecommend} onChange={set('wouldRecommend')} />
      <TextField label="Amount spent" inputMode="decimal" value={form.amountSpent} onChange={set('amountSpent')} placeholder="e.g. 84.50" />
      <TextField label="Currency" value={form.currency} onChange={set('currency')} placeholder="USD" maxLength={3} />
    </>}
  </>;
}

// Which family folder the restaurant is saved in, such as "NC".
function FolderField({ value, onChange }) {
  const { folders, error } = useRestaurantFolders();
  const options = folders.map((folder) => [String(folder.id), folder.name]);
  // Keep a saved folder selectable while the list is loading.
  if (value && !options.some(([id]) => id === value)) options.push([value, 'Current folder']);
  return <SelectField label="Folder" value={value} onChange={onChange} placeholder="No folder" options={options}
    hint={error ? `Could not load folders: ${error}` : 'Group restaurants by place, such as “NC”.'} />;
}

function RestaurantFields({ form, set, setMany, showAll, canChangePrivacy = true, tagSuggestions = [] }) {
  return <>
    <TextField label="Cuisine" value={form.cuisine} onChange={set('cuisine')} placeholder="Italian, Indian, Thai…" maxLength={60} />
    <FolderField value={form.folderId} onChange={set('folderId')} />
    <NamesField label="Tags" value={form.tags} onChange={set('tags')} suggestions={tagSuggestions}
      placeholder="Type a tag, such as coffee, and press Enter" />
    {!showAll && <TextField label="City" value={form.city} onChange={set('city')} maxLength={100} />}
    {showAll && <>
      <SelectField label="Type of restaurant" value={form.category} onChange={set('category')} options={RESTAURANT_CATEGORIES} />
      <SelectField label="Price range" value={form.priceRange} onChange={set('priceRange')} options={PRICE_OPTIONS} />
      <TriStateField label="Vegetarian-friendly" value={form.isVegetarianFriendly} onChange={set('isVegetarianFriendly')} />
      <TextField label="Website" type="url" value={form.website} onChange={set('website')} placeholder="https://…" maxLength={500} />
      <LocationFields values={form} onChange={setMany} />
      <TextArea label="Notes about the restaurant" value={form.notes} onChange={set('notes')} rows={2} />
      <label className="tx-check tx-field-wide"><input type="checkbox" checked={form.isFavorite}
        onChange={(event) => set('isFavorite')(event.target.checked)} />Mark as a favorite</label>
      {canChangePrivacy && <PrivacyField value={form.isPrivate} onChange={set('isPrivate')} noun="restaurant" />}
    </>}
  </>;
}

function useForm(initial) {
  const [form, setForm] = useState(initial);
  const set = (key) => (value) => setForm((current) => ({ ...current, [key]: value }));
  const setMany = (changes) => setForm((current) => ({ ...current, ...changes }));
  return [form, set, setMany, setForm, initial];
}

// A reminder of the last visit when going back: when it was, how it was, and
// the dishes loved before — tap one to add it to this visit.
function LastTime({ restaurant, dishes, onAddDish }) {
  if (!restaurant.visitCount) return null;
  const ordered = new Set(dishes.map((dish) => dish.name.trim().toLowerCase()));
  return <div className="tx-field-wide tx-last-time" role="note">
    <p><strong>Last time:</strong> {[shortDate(restaurant.lastVisit),
      restaurant.averageRating !== null && restaurant.averageRating !== undefined ? `${Number(restaurant.averageRating).toFixed(1)}★ on average` : '',
      `${restaurant.visitCount} ${restaurant.visitCount === 1 ? 'visit' : 'visits'} so far`].filter(Boolean).join(' · ')}</p>
    {restaurant.favoriteDishes?.length > 0 && <div className="tx-matches" role="group" aria-label="Dishes you loved before">
      <span className="tx-help">You loved:</span>
      {restaurant.favoriteDishes.slice(0, 6).map((name) => {
        const added = ordered.has(name.toLowerCase());
        return <button type="button" key={name} className={`tx-chip tx-chip-button${added ? ' tx-chip-on' : ''}`} aria-pressed={added}
          disabled={added} onClick={() => onAddDish(name)}>{added ? '✓' : '+'} {name}</button>;
      })}
    </div>}
    {dishes.length > 0 && <p className="tx-help">Ordering: {dishes.map((dish) => dish.name).filter(Boolean).join(', ')}. Rate them under “More details”.</p>}
  </div>;
}

// Add a restaurant visit. Picks an existing restaurant when the name matches,
// so repeat visits stay together.
export function AddVisitDialog({
  restaurants, trips, companions, presetRestaurant, presetTripId, presetFolderId, onSaved, onClose,
}) {
  const [restaurantForm_, setRestaurant, setRestaurantMany, replaceRestaurant, restaurantStart] = useForm(
    restaurantForm(presetRestaurant || { folderId: presetFolderId }),
  );
  const tagSuggestions = useMemo(() => restaurantTags(restaurants).map((item) => item.tag), [restaurants]);
  const [visit, setVisit, , replaceVisit, visitStart] = useForm({ ...visitForm(), tripId: presetTripId ? String(presetTripId) : '' });
  const draftKey = `visit-${presetRestaurant?.id || 'new'}-${presetTripId || 'any'}`;
  const drafts = [
    useDraft(`${draftKey}-visit`, visit, replaceVisit, visitStart),
    useDraft(presetRestaurant ? null : `${draftKey}-restaurant`, restaurantForm_, replaceRestaurant, restaurantStart),
  ];
  const [existingId, setExistingId] = useState(presetRestaurant?.id || null);
  const [fromLink, setFromLink] = useState(false);
  const [showAll, setShowAll] = useState(Boolean(presetTripId));
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const matches = useMemo(() => {
    const query = restaurantForm_.name.trim().toLowerCase();
    if (existingId || query.length < 2) return [];
    return restaurants.filter((item) => item.name.toLowerCase().includes(query)).slice(0, 5);
  }, [restaurants, restaurantForm_.name, existingId]);
  const existing = restaurants.find((item) => item.id === existingId) || presetRestaurant;

  async function submit(event) {
    event.preventDefault();
    if (!existingId && !restaurantForm_.name.trim()) { setError('Restaurant name is required.'); return; }
    setBusy(true);
    setError('');
    try {
      const payload = visitPayload(visit);
      const saved = existingId
        ? await travelApi.createVisit(existingId, payload)
        : await travelApi.createRestaurant({ ...restaurantPayload(restaurantForm_), isWishlist: false, visit: payload });
      // Visits are listed by date; the one just added has the highest id.
      const newVisit = saved.visits.reduce((latest, item) => (item.id > latest.id ? item : latest));
      drafts.forEach((draft) => draft.clear());
      const upload = photos.length ? await uploadAll(photos, 'visit', newVisit.id) : null;
      onSaved(saved, upload ? uploadSummary(upload) : `Saved your visit to ${saved.name}.`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return <FormDialog title={existing ? `New visit to ${existing.name}` : 'Add a restaurant visit'}
    description="Only the name and date are needed — add the rest now or later." onClose={onClose} isBusy={busy}>
    <form className="tx-form" onSubmit={submit}>
      <DraftNotice drafts={drafts} />
      {!presetRestaurant && <Field label="Restaurant" wide hint={existingId ? 'Adding a repeat visit to a restaurant already in your journal.' : ''}>
        {existingId ? <div className="tx-picked">
          <strong>{existing.name}</strong> <span className="tx-help">{locationText(existing)}</span>
          <button type="button" className="tx-link-button" onClick={() => setExistingId(null)}>Change</button>
        </div> : <input value={restaurantForm_.name} maxLength={1000} required autoComplete="off"
          onChange={(event) => {
            // A pasted Google / Apple Maps link fills the name, address and pin.
            const place = parsePlaceLink(event.target.value);
            if (place?.name) {
              setRestaurantMany({ name: place.name, ...(place.address ? { address: place.address } : {}),
                ...(place.latitude !== undefined ? { latitude: place.latitude, longitude: place.longitude } : {}) });
              setFromLink(true);
            } else {
              setRestaurant('name')(event.target.value.slice(0, 150));
            }
          }} placeholder="Restaurant name — or paste a Google Maps link" />}
      </Field>}
      {fromLink && !existingId && <p className="tx-help tx-field-wide" role="status">Filled in from the map link
        {restaurantForm_.address ? `: ${restaurantForm_.address}` : ''}{restaurantForm_.latitude !== null ? ' · pinned on your map' : ''}.</p>}
      {matches.length > 0 && <div className="tx-field-wide tx-matches" role="group" aria-label="Restaurants already in your journal">
        <span className="tx-help">Already in your journal:</span>
        {matches.map((item) => <button type="button" key={item.id} className="tx-chip tx-chip-button" onClick={() => setExistingId(item.id)}>
          {item.name}{item.city ? ` · ${item.city}` : ''}
        </button>)}
      </div>}
      {existing && <LastTime restaurant={existing} dishes={visit.dishes} onAddDish={(name) => {
        setVisit('dishes')([...visit.dishes, { name, rating: null, isFavorite: false, notes: '' }]);
      }} />}
      <VisitFields form={visit} set={setVisit} part="essentials" />
      {!existingId && <RestaurantFields form={restaurantForm_} set={setRestaurant} setMany={setRestaurantMany} showAll={showAll}
        tagSuggestions={tagSuggestions} />}
      {showAll && <VisitFields form={visit} set={setVisit} trips={trips} companions={companions} part="details" />}
      {showAll && <PhotoPicker files={photos} onChange={setPhotos} label="Food & restaurant photos" />}
      <button type="button" className="tx-link-button tx-field-wide tx-more-toggle" aria-expanded={showAll}
        onClick={() => setShowAll((value) => !value)}>
        {showAll ? 'Show fewer fields' : 'More details: ratings, dishes, review, photos, location…'}
      </button>
      <DialogActions busy={busy} onCancel={onClose} submitLabel="Save visit" error={error} />
    </form>
  </FormDialog>;
}

export function EditVisitDialog({ visit, restaurantName, trips, companions, onSaved, onClose }) {
  const [form, set] = useForm(visitForm(visit));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSaved(await travelApi.updateVisit(visit.id, visitPayload(form)), 'Visit updated.');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return <FormDialog title={`Edit visit to ${restaurantName}`} onClose={onClose} isBusy={busy}>
    <form className="tx-form" onSubmit={submit}>
      <VisitFields form={form} set={set} trips={trips} companions={companions} />
      <DialogActions busy={busy} onCancel={onClose} submitLabel="Save changes" error={error} />
    </form>
  </FormDialog>;
}

// Edit a restaurant's details, or add one to the wishlist (no visit yet).
export function RestaurantDialog({ restaurant, wishlist = false, restaurants = [], presetFolderId, onSaved, onClose }) {
  const [form, set, setMany] = useForm(restaurantForm(restaurant || { isWishlist: wishlist, folderId: presetFolderId }));
  const tagSuggestions = useMemo(() => restaurantTags(restaurants).map((item) => item.tag), [restaurants]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = restaurantPayload(form);
      if (restaurant && !restaurant.isOwner) delete payload.isPrivate;
      const saved = restaurant
        ? await travelApi.updateRestaurant(restaurant.id, payload)
        : await travelApi.createRestaurant(payload);
      onSaved(saved, restaurant ? 'Restaurant updated.' : `Added ${saved.name} to restaurants to try.`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return <FormDialog title={restaurant ? `Edit ${restaurant.name}` : 'Add a restaurant to try'}
    description={restaurant ? '' : 'It moves to your journal when you add your first visit.'} onClose={onClose} isBusy={busy}>
    <form className="tx-form" onSubmit={submit}>
      <TextField label="Restaurant name" value={form.name} onChange={set('name')} required maxLength={150} wide />
      <RestaurantFields form={form} set={set} setMany={setMany} showAll canChangePrivacy={!restaurant || restaurant.isOwner}
        tagSuggestions={tagSuggestions} />
      {restaurant && !restaurant.isOwner && <p className="tx-help tx-field-wide">Only the person who added it can change who sees it.</p>}
      <DialogActions busy={busy} onCancel={onClose} submitLabel={restaurant ? 'Save changes' : 'Add to wishlist'} error={error} />
    </form>
  </FormDialog>;
}
