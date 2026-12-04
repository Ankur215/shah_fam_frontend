// Places the family wants to go, and restaurants it wants to try.
import { useState } from 'react';
import EmptyState from './EmptyState';
import FormDialog from './FormDialog';
import { ConfirmDialog } from './MedicalDialogs';
import ShareDialog from './Sharing';
import { ActionIconButton, AddIcon } from './icons';
import { DialogActions, LocationFields, PrivacyField, SelectField, TextArea, TextField } from './TravelFields';
import { travelApi } from './travelApi';
import { WISHLIST_CATEGORIES, locationText, mapsLink, toPayload } from './travelFormat';

const ICONS = { Destination: '🌍', Attraction: '🎡', Activity: '🎟', Hotel: '🏨', Other: '📍' };

export function WishlistDialog({ item, onSaved, onClose }) {
  const [form, setForm] = useState({
    name: item?.name || '', category: item?.category || 'Destination', address: item?.address || '', city: item?.city || '',
    state: item?.state || '', country: item?.country || '', latitude: item?.latitude ?? null, longitude: item?.longitude ?? null,
    notes: item?.notes || '', isPrivate: item?.isPrivate ?? true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (value) => setForm((current) => ({ ...current, [key]: value }));
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = toPayload(form);
      if (item && !item.isOwner) delete payload.isPrivate;
      const saved = item ? await travelApi.updateWishlist(item.id, payload) : await travelApi.createWishlist(payload);
      onSaved(saved, item ? 'Wishlist updated.' : `Added ${saved.name} to your wishlist.`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return <FormDialog title={item ? `Edit ${item.name}` : 'Add to your travel wishlist'} onClose={onClose} isBusy={busy}
    description="Somewhere you’d love to go or something you want to do.">
    <form className="tx-form" onSubmit={submit}>
      <TextField label="Name" value={form.name} onChange={set('name')} required maxLength={150} placeholder="Kyoto in cherry blossom season" />
      <SelectField label="Kind" value={form.category} onChange={set('category')} options={WISHLIST_CATEGORIES} placeholder="Choose…" />
      <LocationFields values={form} onChange={(changes) => setForm((current) => ({ ...current, ...changes }))} />
      <TextArea label="Notes" value={form.notes} onChange={set('notes')} placeholder="Why, when, who recommended it…" />
      {(!item || item.isOwner) && <PrivacyField value={form.isPrivate} onChange={set('isPrivate')} noun="wishlist item" />}
      <DialogActions busy={busy} onCancel={onClose} submitLabel={item ? 'Save' : 'Add to wishlist'} error={error} />
    </form>
  </FormDialog>;
}

export default function TravelWishlist({ items, restaurants, onChanged, onPlanTrip, onOpenRestaurant, onAddRestaurant, notify }) {
  const [dialog, setDialog] = useState(null);
  const toTry = restaurants.filter((restaurant) => restaurant.isWishlist && !restaurant.visitCount);

  function saved(_, message) {
    setDialog(null);
    notify(message);
    onChanged();
  }

  return <div className="tx-two-col tx-wishlist">
    <section className="tx-panel" aria-labelledby="tx-wish-places">
      <div className="tx-panel-head">
        <h3 id="tx-wish-places">Places to go ({items.length})</h3>
        <button type="button" className="primary-button" onClick={() => setDialog({ type: 'edit' })}><AddIcon />Add a place</button>
      </div>
      {items.length === 0 ? <EmptyState compact icon="🌍" color="teal" title="Dream a little">
        Add destinations, attractions and experiences you want to have. Pin them to see them on your map.</EmptyState>
        : <ul className="tx-wish-list">{items.map((item) => <li key={item.id}>
          <span className="tx-wish-icon" aria-hidden="true">{ICONS[item.category] || '📍'}</span>
          <div>
            <strong>{item.name}{!item.isOwner && <span className="tx-tag tx-wish-shared">Shared with you</span>}</strong>
            <span className="tx-help">{[item.category, locationText(item)].filter(Boolean).join(' · ')}</span>
            {item.notes && <p>{item.notes}</p>}
          </div>
          <div className="tx-row-actions">
            {item.access === 'edit' && <button type="button" className="secondary-button" onClick={() => onPlanTrip(item)}><AddIcon />Plan a trip</button>}
            {mapsLink(item) && <a className="tx-link-button" href={mapsLink(item)} target="_blank" rel="noreferrer">Map ↗</a>}
            {item.isOwner && <button type="button" className="tx-link-button" onClick={() => setDialog({ type: 'share', item })}
              aria-label={`Share ${item.name}`}>Share</button>}
            {item.access === 'edit' && <ActionIconButton action="edit" label={`Edit ${item.name}`} onClick={() => setDialog({ type: 'edit', item })} />}
            {item.access === 'edit' && <ActionIconButton action="delete" label={`Remove ${item.name} from wishlist`}
              onClick={() => setDialog({ type: 'delete', item })} />}
          </div>
        </li>)}</ul>}
    </section>

    <section className="tx-panel" aria-labelledby="tx-wish-food">
      <div className="tx-panel-head">
        <h3 id="tx-wish-food">Restaurants to try ({toTry.length})</h3>
        <button type="button" className="secondary-button" onClick={onAddRestaurant}><AddIcon />Add a restaurant</button>
      </div>
      {toTry.length === 0 ? <p className="tx-help">Heard about a great place? Add it here — it moves to your journal when you visit.</p>
        : <ul className="tx-wish-list">{toTry.map((restaurant) => <li key={restaurant.id}>
          <span className="tx-wish-icon" aria-hidden="true">🍽</span>
          <div>
            <button type="button" className="tx-title-button" onClick={() => onOpenRestaurant(restaurant.id)}>{restaurant.name}</button>
            <span className="tx-help">{[restaurant.cuisine, locationText(restaurant)].filter(Boolean).join(' · ')}</span>
            {restaurant.notes && <p>{restaurant.notes}</p>}
          </div>
        </li>)}</ul>}
    </section>

    {dialog?.type === 'share' && <ShareDialog module="wishlist" itemType="item" item={dialog.item}
      title={`Share ${dialog.item.name}`} onClose={() => { setDialog(null); onChanged(); }} />}
    {dialog?.type === 'edit' && <WishlistDialog item={dialog.item} onSaved={saved} onClose={() => setDialog(null)} />}
    {dialog?.type === 'delete' && <ConfirmDialog title={`Remove ${dialog.item.name}?`} confirmLabel="Remove" danger
      onClose={() => setDialog(null)} onConfirm={async () => { await travelApi.deleteWishlist(dialog.item.id); saved(null, 'Removed from your wishlist.'); }}>
      <p>{dialog.item.name} will be removed from your wishlist.</p>
    </ConfirmDialog>}
  </div>;
}
