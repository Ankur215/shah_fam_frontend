// Go-to Contacts: phone numbers the household relies on (plumber, electrician,
// doctor, school). Works like Milestones: private to whoever adds them,
// shareable, searchable and kept in the owner's own order.
import { useEffect, useState } from 'react';
import FormDialog from './FormDialog';
import { API_URL, apiJson } from './api';
import { ActionIconButton, AddIcon } from './icons';
import EmptyState from './EmptyState';
import ShareDialog from './Sharing';
import useConfirm from './useConfirm';
import { CONTACTS_TAB } from './sections';

const endpoint = `${API_URL}/api/household-contacts`;


// The usual categories. "Custom category…" lets the person name their own;
// categories they have used before are offered again after these.
export const CONTACT_CATEGORIES = [
  'Emergency', 'Doctor', 'Hospital', 'Pharmacy', 'Plumber', 'Electrician', 'Carpenter', 'Painter',
  'Appliance repair', 'Cleaning', 'Cook', 'Driver', 'Gardener', 'Laundry', 'Gas', 'Water', 'Electricity',
  'Internet', 'Security', 'Building office', 'Landlord', 'Neighbour', 'School', 'Delivery',
];
const CUSTOM = '__custom';

// The category choice in the contact form: a dropdown of the usual and
// previously used categories, plus a box to type a custom one.
function CategoryField({ initial, used }) {
  const options = [...CONTACT_CATEGORIES, ...used.filter((name) => !CONTACT_CATEGORIES.includes(name))];
  const [choice, setChoice] = useState(!initial ? '' : options.includes(initial) ? initial : CUSTOM);
  const [custom, setCustom] = useState(options.includes(initial) ? '' : initial || '');
  return <>
    <label>Category <span className="field-optional">(optional)</span>
      <select name="categoryChoice" value={choice} onChange={(event) => setChoice(event.target.value)}>
        <option value="">No category</option>
        {options.map((name) => <option key={name} value={name}>{name}</option>)}
        <option value={CUSTOM}>Custom category…</option>
      </select>
    </label>
    {choice === CUSTOM && <label>Custom category
      <input name="customCategory" value={custom} maxLength={50} required autoFocus
        placeholder="e.g. Tailor" onChange={(event) => setCustom(event.target.value)} />
    </label>}
  </>;
}

// A number for a tel: link: digits and a leading +, with any extension after a comma.
export function dialable(phone) {
  const [main, extension] = phone.split(/\s*(?:x|ext\.?)\s*/i);
  const digits = main.replace(/(?!^\+)[^0-9]/g, '');
  return extension ? `${digits},${extension}` : digits;
}

function PhoneLink({ phone, name, label }) {
  return <a className="contact-phone" href={`tel:${dialable(phone)}`} aria-label={`Call ${name}${label ? ` (${label})` : ''}: ${phone}`}>
    <span aria-hidden="true">☎</span> {phone}
  </a>;
}

export default function HouseholdContacts({ canEdit = true, searchRequest }) {
  const [confirm, confirmDialog] = useConfirm();
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(null);
  const [sharing, setSharing] = useState(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (searchRequest) setSearch(searchRequest.query);
  }, [searchRequest]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setLoadError(false);
    setError('');
    apiJson(endpoint).then((data) => {
      if (!Array.isArray(data)) throw new Error('Unexpected response from the server.');
      if (current) setContacts(data);
    }).catch((failure) => {
      if (current) {
        setLoadError(true);
        setError(`Could not load contacts. ${failure.message}`);
      }
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [attempt]);

  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key) => (form.get(key) || '').trim();
    const category = form.get('categoryChoice') === CUSTOM ? value('customCategory') : value('categoryChoice');
    if (!value('name')) return setFormError('Enter a name.');
    if (!value('phone')) return setFormError('Enter a phone number.');
    if (form.get('categoryChoice') === CUSTOM && !category) return setFormError('Enter a custom category, or choose one from the list.');
    setBusy(true);
    setFormError('');
    try {
      const saved = await apiJson(editing.id ? `${endpoint}/${editing.id}` : endpoint, {
        method: editing.id ? 'PUT' : 'POST',
        body: JSON.stringify({
          name: value('name'), phone: value('phone'), alternatePhone: value('alternatePhone'),
          category, notes: value('notes'),
        }),
      });
      setContacts((previous) => (editing.id
        ? previous.map((item) => (item.id === saved.id ? saved : item))
        : [...previous, saved]));
      setEditing(null);
    } catch (saveError) {
      setFormError(`Could not save contact. ${saveError.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function remove(item) {
    if (!(await confirm({ title: `Delete "${item.name}"?`, confirmLabel: 'Delete' }))) return;
    setBusy(true);
    setError('');
    try {
      await apiJson(`${endpoint}/${item.id}`, { method: 'DELETE' });
      setContacts((previous) => previous.filter((contact) => contact.id !== item.id));
    } catch (deleteError) {
      setError(`Could not delete contact. ${deleteError.message}`);
    } finally {
      setBusy(false);
    }
  }

  // Saved order first, then new contacts by name (the server's order).
  const ordered = [...contacts].sort((a, b) => {
    if (a.sortOrder == null && b.sortOrder == null) return a.name.localeCompare(b.name);
    if (a.sortOrder == null) return 1;
    if (b.sortOrder == null) return -1;
    return a.sortOrder - b.sortOrder;
  });
  const owned = ordered.filter((item) => item.isOwner);
  const usedCategories = [...new Set(contacts.map((item) => item.category).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));

  async function move(index, offset) {
    const destination = index + offset;
    if (busy || search.trim() || destination < 0 || destination >= owned.length) return;
    const reordered = [...owned];
    [reordered[index], reordered[destination]] = [reordered[destination], reordered[index]];
    const previous = contacts;
    const optimistic = new Map(reordered.map((item, sortOrder) => [item.id, { ...item, sortOrder }]));
    setContacts((items) => items.map((item) => optimistic.get(item.id) || item));
    setBusy(true);
    setError('');
    try {
      const saved = await apiJson(`${endpoint}/order`, {
        method: 'PUT',
        body: JSON.stringify({ contactIds: reordered.map((item) => item.id) }),
      });
      if (!Array.isArray(saved)) throw new Error('Unexpected response from the server.');
      const savedById = new Map(saved.map((item) => [item.id, item]));
      setContacts((items) => items.map((item) => savedById.get(item.id) || item));
    } catch (reorderError) {
      setContacts(previous);
      setError(`Could not reorder contacts. ${reorderError.message}`);
    } finally {
      setBusy(false);
    }
  }

  const query = search.trim().toLowerCase();
  // Numbers match with or without spaces and dashes.
  const queryDigits = query.replace(/[^0-9]/g, '');
  const shown = query ? ordered.filter((item) => {
    const words = [item.name, item.category, item.notes, item.phone, item.alternatePhone].filter(Boolean).join(' ').toLowerCase();
    const digits = [item.phone, item.alternatePhone].filter(Boolean).join(' ').replace(/[^0-9 ]/g, '').replace(/ /g, '');
    return words.includes(query) || (queryDigits.length >= 3 && digits.includes(queryDigits));
  }) : ordered;

  return <section className="list-section important-dates household-contacts" aria-labelledby="household-contacts-heading">
    <h2 id="household-contacts-heading" className="visually-hidden">{CONTACTS_TAB.label}</h2>
    <div className="content-panel search-panel list-toolbar">
      <div className="panel-toolbar search-toolbar">
        <label className="search-box">
          <span className="search-icon" aria-hidden="true">⌕</span>
          <span className="visually-hidden">Search contacts</span>
          <input type="search" placeholder="Search by name, category, or number..." value={search}
            onChange={(event) => setSearch(event.target.value)} />
        </label>
        <div className="search-actions">
          <span className="item-count">{shown.length} {shown.length === 1 ? 'contact' : 'contacts'}</span>
          {canEdit && <button aria-label="Add contact" className="primary-button" type="button" disabled={busy} onClick={() => {
            setFormError('');
            setEditing({});
          }}><AddIcon />Contact</button>}
        </div>
      </div>
    </div>
    <div className="content-panel">
      {!canEdit && <p className="readonly-note">Contacts are read-only.</p>}
      {error && <div className="error-message" role="alert">
        <span>{error}</span>
        <button className="retry-button" type="button" onClick={() => setAttempt((value) => value + 1)}>Reload</button>
      </div>}
      {loading ? <div role="status"><EmptyState icon={CONTACTS_TAB.icon} color={CONTACTS_TAB.color} title="Loading contacts…" /></div>
        : shown.length ? <div className="household-list">
          {shown.map((item) => {
            const ownerIndex = owned.findIndex((contact) => contact.id === item.id);
            return <article className="household-row contact-row" key={item.id}>
              <span className={`household-row-icon icon-badge icon-badge-${CONTACTS_TAB.color}`} aria-hidden="true">{CONTACTS_TAB.icon}</span>
              <div className="household-row-details">
                <div className="household-row-label">
                  <strong className="important-date-title">{item.name}</strong>
                  <span>{[item.category, !item.isOwner && 'Shared with you'].filter(Boolean).join(' · ')}</span>
                  {item.notes && <span className="household-row-notes">{item.notes}</span>}
                </div>
                <div className="household-row-when contact-numbers">
                  <PhoneLink phone={item.phone} name={item.name} />
                  {item.alternatePhone && <PhoneLink phone={item.alternatePhone} name={item.name} label="other number" />}
                </div>
              </div>
              {canEdit && (item.isOwner || item.access === 'edit') && <div className="row-actions">
                {item.isOwner && <>
                  <button className="move-button" type="button" disabled={busy || loadError || Boolean(query) || ownerIndex === 0}
                    title={query ? 'Clear search to reorder your contacts' : 'Move up'} aria-label={`Move ${item.name} up`}
                    onClick={() => move(ownerIndex, -1)}>↑</button>
                  <button className="move-button" type="button" disabled={busy || loadError || Boolean(query) || ownerIndex === owned.length - 1}
                    title={query ? 'Clear search to reorder your contacts' : 'Move down'} aria-label={`Move ${item.name} down`}
                    onClick={() => move(ownerIndex, 1)}>↓</button>
                  <ActionIconButton action="share" label={`Share ${item.name}`} disabled={busy} onClick={() => setSharing(item)} />
                </>}
                <ActionIconButton action="edit" label={`Edit ${item.name}`} disabled={busy} onClick={() => { setFormError(''); setEditing(item); }} />
                {item.isOwner && <ActionIconButton action="delete" label={`Delete ${item.name}`} disabled={busy} onClick={() => remove(item)} />}
              </div>}
            </article>;
          })}
        </div> : !error && <EmptyState icon={query ? '⌕' : CONTACTS_TAB.icon} color={query ? 'gray' : CONTACTS_TAB.color}
          title={query ? 'No contacts found' : 'No contacts yet'}>
          {query ? 'Try another name, category, or number.'
            : 'Save the numbers your home runs on, like the plumber, electrician, family doctor or school office.'}
        </EmptyState>}
      <p className="storage-note">Tap a number to call it from your phone.</p>
    </div>
    {editing && <FormDialog title={editing.id ? 'Edit contact' : 'Add contact'} onClose={() => setEditing(null)} isBusy={busy}>
      <form onSubmit={save}>
        <div className="form-grid">
          <label className="form-full-width">Name<input name="name" defaultValue={editing.name || ''} maxLength={120} required
            placeholder="e.g. Sunil (plumber)" /></label>
          <label>Phone<input name="phone" type="tel" defaultValue={editing.phone || ''} maxLength={40} required
            placeholder="e.g. +91 98765 43210" autoComplete="off" /></label>
          <label>Other phone <span className="field-optional">(optional)</span>
            <input name="alternatePhone" type="tel" defaultValue={editing.alternatePhone || ''} maxLength={40} autoComplete="off" /></label>
          <CategoryField initial={editing.category || ''} used={usedCategories} />
          <label className="form-full-width">Notes <span className="field-optional">(optional)</span>
            <textarea name="notes" defaultValue={editing.notes || ''} maxLength={1000} rows={3}
              placeholder="e.g. best time to call, account number, address" /></label>
        </div>
        {formError && <p className="error-message" role="alert">{formError}</p>}
        <div className="form-actions">
          <button type="button" className="secondary-button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save contact'}</button>
        </div>
      </form>
    </FormDialog>}
    {sharing && <ShareDialog module="contact" itemType="item" item={sharing}
      title={`Share ${sharing.name}`} onClose={() => setSharing(null)}
      privateText="Only you can see this." notice="Only you can delete or share this contact." />}
    {confirmDialog}
  </section>;
}
