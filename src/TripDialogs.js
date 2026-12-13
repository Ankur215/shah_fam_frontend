// Dialogs for the travel journal: a trip, a day of its timeline, a place
// visited and a hotel stay.
import { useState } from 'react';
import FormDialog from './FormDialog';
import {
  DialogActions, DraftNotice, LocationFields, NamesField, PhotoPicker, PrivacyField, SelectField, StarInput, TextArea, TextField,
  TriStateField, useDraft,
} from './TravelFields';
import { travelApi } from './travelApi';
import { uploadAll, uploadSummary } from './TravelPhotos';
import { fileableFolders, folderLabel, suggestedFolder, useRestaurantFolders } from './restaurantFolders';
import {
  PLACE_CATEGORIES, TRANSPORTATION, TRIP_TYPES, fromTriState, toPayload, triState,
} from './travelFormat';

function useForm(initial) {
  const [form, setForm] = useState(initial);
  return [
    form,
    (key) => (value) => setForm((current) => ({ ...current, [key]: value })),
    (changes) => setForm((current) => ({ ...current, ...changes })),
    setForm,
    initial,
  ];
}

function useSubmit(onClose) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return { busy, error, run, onClose };
}

const location = (item = {}) => ({
  address: item.address || '', city: item.city || '', state: item.state || '', country: item.country || '',
  latitude: item.latitude ?? null, longitude: item.longitude ?? null,
});

function tripForm(trip = {}) {
  return {
    name: trip.name || '', destination: trip.destination || '', ...location(trip),
    startDate: trip.startDate || '', endDate: trip.endDate || '', tripType: trip.tripType || '',
    transportation: trip.transportation || '', companions: trip.companions || [],
    // The number of travelers comes from the companions now; a trip saved
    // with a number before keeps it, editable, until it is cleared.
    ...(trip.travelerCount ? { travelerCount: trip.travelerCount } : {}),
    budget: trip.budget || '', actualCost: trip.actualCost || '', currency: trip.currency || '',
    summary: trip.summary || '',
    // "Highlights" was merged into favorite moments: older trips' highlights
    // move there, and are stored there when the trip is saved.
    highlights: '', memories: [trip.highlights, trip.memories].filter(Boolean).join('\n\n'),
    couldBeBetter: trip.couldBeBetter || '', notes: trip.notes || '', rating: trip.rating ?? null,
    wouldRecommend: triState(trip.wouldRecommend), wouldVisitAgain: triState(trip.wouldVisitAgain),
    isFavorite: Boolean(trip.isFavorite), isPrivate: trip.isPrivate ?? true,
    restaurantFolderId: trip.restaurantFolderId ? String(trip.restaurantFolderId) : '',
  };
}

// The restaurant folder for the trip's destination, with a one-tap
// suggestion when a folder is named after the destination, city or state.
function RestaurantFolderField({ form, onChange }) {
  const { folders, error } = useRestaurantFolders();
  const suggestion = form.restaurantFolderId ? null : suggestedFolder(folders, form);
  return <>
    <SelectField label="Restaurant folder" value={form.restaurantFolderId} onChange={onChange} placeholder="None"
      options={fileableFolders(folders).map((folder) => [String(folder.id), folderLabel(folder, folders)])}
      hint={error ? `Could not load folders: ${error}` : 'The trip page lists the restaurants saved in this folder.'} />
    {suggestion && <p className="tx-help" role="status">
      <button type="button" className="tx-link-button" onClick={() => onChange(String(suggestion.id))}>
        Use the “{suggestion.name}” folder</button> for this trip’s restaurants?</p>}
  </>;
}

// New trip (quick: name, destination, dates) or edit every detail.
export function TripDialog({ trip, preset, companions, onSaved, onClose }) {
  const [form, set, setMany, replace, start] = useForm(tripForm(trip || preset));
  const draft = useDraft(trip ? `trip-${trip.id}` : preset ? null : 'trip-new', form, replace, start);
  const [showAll, setShowAll] = useState(Boolean(trip));
  const [cover, setCover] = useState([]);
  const submit = useSubmit(onClose);
  const canChangePrivacy = !trip || trip.isOwner;

  function save(event) {
    event.preventDefault();
    submit.run(async () => {
      const payload = {
        ...toPayload(form, ['travelerCount', 'restaurantFolderId']),
        budget: form.budget === '' ? null : String(form.budget).trim(),
        actualCost: form.actualCost === '' ? null : String(form.actualCost).trim(),
        currency: form.currency.trim().toUpperCase(),
        wouldRecommend: fromTriState(form.wouldRecommend), wouldVisitAgain: fromTriState(form.wouldVisitAgain),
        endDate: form.endDate || null,
      };
      if (!canChangePrivacy) delete payload.isPrivate;
      const saved = trip ? await travelApi.updateTrip(trip.id, payload) : await travelApi.createTrip(payload);
      draft.clear();
      const upload = cover.length ? await uploadAll(cover, 'trip', saved.id) : null;
      onSaved(saved, upload ? uploadSummary(upload) : trip ? 'Trip updated.' : `Created “${saved.name}”. Add days, places and photos next.`);
    });
  }

  return <FormDialog title={trip ? `Edit ${trip.name}` : 'Add a trip'} onClose={onClose} isBusy={submit.busy}
    description={trip ? '' : 'Start with the basics — you can fill in days, places, stays and memories as you go.'}>
    <form className="tx-form" onSubmit={save}>
      <DraftNotice drafts={draft} />
      <TextField label="Trip name" value={form.name} onChange={set('name')} required maxLength={150} wide
        placeholder="Thanksgiving in the Smokies" />
      <TextField label="Main destination" value={form.destination} onChange={set('destination')} maxLength={150} placeholder="Gatlinburg" />
      <TextField label="Start date" type="date" value={form.startDate} onChange={set('startDate')} required />
      <TextField label="End date" type="date" value={form.endDate} onChange={set('endDate')} min={form.startDate || undefined} />
      <RestaurantFolderField form={form} onChange={set('restaurantFolderId')} />
      {showAll ? <>
        <LocationFields values={form} onChange={setMany} showAddress={false} />
        <SelectField label="Trip type" value={form.tripType} onChange={set('tripType')} options={TRIP_TYPES} />
        <SelectField label="Getting there" value={form.transportation}
          onChange={set('transportation')} options={TRANSPORTATION.includes(form.transportation) || !form.transportation
            ? TRANSPORTATION : [...TRANSPORTATION, form.transportation]} />
        {trip?.travelerCount && <TextField label="Number of travelers" type="number" min="1" max="500"
          value={form.travelerCount} onChange={set('travelerCount')} hint="Leave empty to count the companions instead." />}
        <NamesField label="Travel companions" value={form.companions} onChange={set('companions')} suggestions={companions} />
        <TextField label="Budget" inputMode="decimal" value={form.budget} onChange={set('budget')} />
        <TextField label="Actual expenses" inputMode="decimal" value={form.actualCost} onChange={set('actualCost')} />
        <TextField label="Currency" value={form.currency} onChange={set('currency')} placeholder="USD" maxLength={3} />
        <StarInput label="Overall trip rating" value={form.rating} onChange={set('rating')} />
        <TextArea label="Trip summary" value={form.summary} onChange={set('summary')} rows={4} />
        <TextArea label="Highlights & favorite moments" value={form.memories} onChange={set('memories')} />
        <TextArea label="What could have been better" value={form.couldBeBetter} onChange={set('couldBeBetter')} rows={2} />
        <TextArea label="Personal notes" value={form.notes} onChange={set('notes')} rows={2} />
        <TriStateField label="Would recommend this destination" value={form.wouldRecommend} onChange={set('wouldRecommend')} />
        <TriStateField label="Would visit again" value={form.wouldVisitAgain} onChange={set('wouldVisitAgain')} />
        <label className="tx-check tx-field-wide"><input type="checkbox" checked={form.isFavorite}
          onChange={(event) => set('isFavorite')(event.target.checked)} />Mark as a favorite trip</label>
        {canChangePrivacy && <PrivacyField value={form.isPrivate} onChange={set('isPrivate')} noun="trip" />}
        {!trip && <PhotoPicker files={cover} onChange={setCover} label="Photos (the first becomes the cover)" />}
      </> : <TextField label="Country" value={form.country} onChange={set('country')} maxLength={100} />}
      {!trip && <button type="button" className="tx-link-button tx-field-wide tx-more-toggle" aria-expanded={showAll}
        onClick={() => setShowAll((value) => !value)}>
        {showAll ? 'Show fewer fields' : 'More details: companions, budget, ratings, memories, photos…'}
      </button>}
      <DialogActions busy={submit.busy} onCancel={onClose} submitLabel={trip ? 'Save changes' : 'Create trip'} error={submit.error} />
    </form>
  </FormDialog>;
}

export function DayDialog({ tripId, day, suggestedDate, dayNumber, onSaved, onClose }) {
  const [form, set, , replace, start] = useForm({ dayDate: day?.dayDate || suggestedDate || '', title: day?.title || '', journal: day?.journal || '' });
  const draft = useDraft(`day-${tripId}-${day?.id || 'new'}`, form, replace, start);
  const submit = useSubmit(onClose);
  function save(event) {
    event.preventDefault();
    submit.run(async () => {
      const payload = { ...toPayload(form), dayDate: form.dayDate || null };
      const saved = day ? await travelApi.updatePart('days', day.id, payload) : await travelApi.createPart(tripId, 'days', payload);
      draft.clear();
      onSaved(saved, day ? 'Day updated.' : `Day ${dayNumber} added.`);
    });
  }
  return <FormDialog title={day ? `Edit day ${dayNumber}` : `Add day ${dayNumber}`} onClose={onClose} isBusy={submit.busy}
    description="Give the day a title and write what happened — places and meals can be added to it after.">
    <form className="tx-form" onSubmit={save}>
      <DraftNotice drafts={draft} />
      <TextField label="Date" type="date" value={form.dayDate} onChange={set('dayDate')} />
      <TextField label="Title" value={form.title} onChange={set('title')} maxLength={150} placeholder="Great Smoky Mountains" />
      <TextArea label="Journal entry" value={form.journal} onChange={set('journal')} rows={7}
        placeholder="What did you do? What will you remember?" />
      <DialogActions busy={submit.busy} onCancel={onClose} submitLabel={day ? 'Save day' : 'Add day'} error={submit.error} />
    </form>
  </FormDialog>;
}

export function PlaceDialog({ trip, place, presetDayId, onSaved, onClose }) {
  const presetDay = trip.days.find((day) => day.id === presetDayId);
  const [form, set, setMany] = useForm({
    name: place?.name || '', category: place?.category || '', ...location(place),
    visitDate: place?.visitDate || presetDay?.dayDate || '', visitTime: place?.visitTime || '',
    dayId: place ? (place.dayId ? String(place.dayId) : '') : (presetDayId ? String(presetDayId) : ''),
    rating: place?.rating ?? null, description: place?.description || '', special: place?.special || '',
    tips: place?.tips || '', wouldVisitAgain: triState(place?.wouldVisitAgain),
  });
  const [photos, setPhotos] = useState([]);
  const submit = useSubmit(onClose);
  function save(event) {
    event.preventDefault();
    submit.run(async () => {
      const payload = {
        ...toPayload(form, ['dayId']), wouldVisitAgain: fromTriState(form.wouldVisitAgain),
        visitDate: form.visitDate || null, visitTime: form.visitTime || null,
      };
      const saved = place ? await travelApi.updatePart('places', place.id, payload) : await travelApi.createPart(trip.id, 'places', payload);
      const upload = photos.length ? await uploadAll(photos, 'place', saved.id) : null;
      onSaved(saved, upload ? uploadSummary(upload) : place ? 'Place updated.' : `Added ${saved.name}.`);
    });
  }
  return <FormDialog title={place ? `Edit ${place.name}` : 'Add a place or activity'} onClose={onClose} isBusy={submit.busy}>
    <form className="tx-form" onSubmit={save}>
      <TextField label="Name" value={form.name} onChange={set('name')} required maxLength={150} placeholder="Newfound Gap" />
      <SelectField label="Category" value={form.category} onChange={set('category')} options={PLACE_CATEGORIES} />
      {trip.days.length > 0 && <SelectField label="Day" value={form.dayId} onChange={(value) => {
        const day = trip.days.find((item) => String(item.id) === value);
        setMany({ dayId: value, ...(day?.dayDate && !form.visitDate ? { visitDate: day.dayDate } : {}) });
      }} placeholder="No particular day"
        options={trip.days.map((day, index) => [String(day.id), `Day ${index + 1}${day.title ? ` – ${day.title}` : ''}`])} />}
      <TextField label="Date" type="date" value={form.visitDate} onChange={set('visitDate')} />
      <TextField label="Time" type="time" value={form.visitTime} onChange={set('visitTime')} />
      <StarInput label="Your rating" value={form.rating} onChange={set('rating')} />
      <TriStateField label="Would visit again" value={form.wouldVisitAgain} onChange={set('wouldVisitAgain')} />
      <TextArea label="Description" value={form.description} onChange={set('description')} />
      <TextArea label="What made it special" value={form.special} onChange={set('special')} rows={2} />
      <TextArea label="Tips & recommendations" value={form.tips} onChange={set('tips')} rows={2} />
      <LocationFields values={form} onChange={setMany} />
      {!place && <PhotoPicker files={photos} onChange={setPhotos} />}
      <DialogActions busy={submit.busy} onCancel={onClose} submitLabel={place ? 'Save place' : 'Add place'} error={submit.error} />
    </form>
  </FormDialog>;
}

export function HotelDialog({ trip, hotel, onSaved, onClose }) {
  const [form, set, setMany] = useForm({
    name: hotel?.name || '', ...location(hotel), checkIn: hotel?.checkIn || trip.startDate || '',
    checkOut: hotel?.checkOut || trip.endDate || '', roomType: hotel?.roomType || '', rating: hotel?.rating ?? null,
    // Booking references are no longer asked for; a stay saved with one
    // keeps it, editable, until it is cleared.
    ...(hotel?.bookingReference ? { bookingReference: hotel.bookingReference } : {}), cost: hotel?.cost || '', currency: hotel?.currency || trip.currency || '',
    review: hotel?.review || '',
  });
  const [photos, setPhotos] = useState([]);
  const submit = useSubmit(onClose);
  function save(event) {
    event.preventDefault();
    submit.run(async () => {
      const payload = {
        ...toPayload(form), checkIn: form.checkIn || null, checkOut: form.checkOut || null,
        cost: form.cost === '' ? null : String(form.cost).trim(), currency: form.currency.trim().toUpperCase(),
      };
      const saved = hotel ? await travelApi.updatePart('hotels', hotel.id, payload) : await travelApi.createPart(trip.id, 'hotels', payload);
      const upload = photos.length ? await uploadAll(photos, 'hotel', saved.id) : null;
      onSaved(saved, upload ? uploadSummary(upload) : hotel ? 'Stay updated.' : `Added your stay at ${saved.name}.`);
    });
  }
  return <FormDialog title={hotel ? `Edit ${hotel.name}` : 'Add a hotel stay'} onClose={onClose} isBusy={submit.busy}>
    <form className="tx-form" onSubmit={save}>
      <TextField label="Hotel or resort" value={form.name} onChange={set('name')} required maxLength={150} wide />
      <TextField label="Check-in" type="date" value={form.checkIn} onChange={set('checkIn')} />
      <TextField label="Check-out" type="date" value={form.checkOut} onChange={set('checkOut')} min={form.checkIn || undefined} />
      <TextField label="Room type" value={form.roomType} onChange={set('roomType')} maxLength={100} />
      <StarInput label="Your rating" value={form.rating} onChange={set('rating')} />
      <TextField label="Cost" inputMode="decimal" value={form.cost} onChange={set('cost')} />
      <TextField label="Currency" value={form.currency} onChange={set('currency')} placeholder="USD" maxLength={3} />
      {hotel?.bookingReference && <TextField label="Booking reference" value={form.bookingReference} onChange={set('bookingReference')} maxLength={100}
        hint="Visible to anyone who can see this trip." />}
      <TextArea label="Your review" value={form.review} onChange={set('review')} />
      <LocationFields values={form} onChange={setMany} />
      {!hotel && <PhotoPicker files={photos} onChange={setPhotos} />}
      <DialogActions busy={submit.busy} onCancel={onClose} submitLabel={hotel ? 'Save stay' : 'Add stay'} error={submit.error} />
    </form>
  </FormDialog>;
}
