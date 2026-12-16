// Dialogs for notebook reminders: a new reminder in any notebook (Quick Add)
// and moving a reminder to another notebook or section. Both pick a place: a
// notebook the person can edit, and one of its reminders sections.
import { useState } from 'react';
import EmptyState from './EmptyState';
import FormDialog from './FormDialog';
import { notebookReminderSections } from './notebookDocument';
import { describeReminderQuickAdd, parseReminderText } from './quickAdd';

// Where reminders can go: [{ notebook, sections }] for the notebooks the person
// can edit that have at least one reminders section.
export function reminderPlaces(notebooks) {
  return notebooks.filter((notebook) => notebook.access !== 'view')
    .map((notebook) => ({ notebook, sections: notebookReminderSections(notebook.content) }))
    .filter((place) => place.sections.length);
}

// The places a reminder can move to: every section except its own.
export function movePlaces(places, item) {
  return places.map((place) => ({
    ...place,
    sections: place.sections.filter((section) =>
      !(place.notebook.id === item.notebook_id && section.blockId === item.block_id)),
  })).filter((place) => place.sections.length);
}

function firstPlace(places, notebookId) {
  const place = places.find((entry) => entry.notebook.id === notebookId) || places[0];
  return place ? { notebookId: place.notebook.id, blockId: place.sections[0].blockId } : null;
}

// Notebook, then section (only when the notebook has more than one).
function PlacePicker({ places, place, onChange }) {
  const current = places.find((entry) => entry.notebook.id === place.notebookId);
  return <>
    <label>Notebook<select value={place.notebookId}
      onChange={(event) => onChange(firstPlace(places, Number(event.target.value)))}>
      {places.map((entry) => <option key={entry.notebook.id} value={entry.notebook.id}>{entry.notebook.title}</option>)}
    </select></label>
    {current.sections.length > 1 && <label>Section<select value={place.blockId}
      onChange={(event) => onChange({ ...place, blockId: event.target.value })}>
      {current.sections.map((section) => <option key={section.blockId} value={section.blockId}>{section.label}</option>)}
    </select></label>}
  </>;
}

function Footer({ busy, submitLabel, onClose }) {
  return <div className="form-footer">
    <button type="button" className="form-button form-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
    <button type="submit" className="form-button form-button-primary" disabled={busy}>{submitLabel}</button>
  </div>;
}

// `places` comes from movePlaces, so it is never empty when this opens.
export function MoveNotebookReminderDialog({ item, places, busy, onSave, onClose }) {
  const [place, setPlace] = useState(() => firstPlace(places, item.notebook_id));
  return <FormDialog title="Move reminder" description={`Choose where “${item.title}” should go.`}
    onClose={onClose} isBusy={busy}>
    <form className="nr-form" onSubmit={(event) => { event.preventDefault(); onSave(place); }}>
      <PlacePicker places={places} place={place} onChange={setPlace} />
      <Footer busy={busy} submitLabel="Move" onClose={onClose} />
    </form>
  </FormDialog>;
}

// A new reminder typed like the reminder lines ("Friday 9am every month #home"),
// in the chosen notebook. With nowhere to put it, offers a new notebook.
export function NewNotebookReminderDialog({ places, now, busy, notebookId, onAdd, onNewNotebook, onClose }) {
  const [text, setText] = useState('');
  const [place, setPlace] = useState(() => firstPlace(places, notebookId));
  const [error, setError] = useState('');
  const fields = parseReminderText(text, now);
  const preview = text.trim() ? describeReminderQuickAdd(fields, now) : '';

  if (!place) {
    return <FormDialog title="New reminder" onClose={onClose} isBusy={busy}>
      <EmptyState icon="◷" title="No notebook has a reminders section yet.">
        Start a notebook with a Reminders section, then add reminders to it.
      </EmptyState>
      <div className="form-footer">
        <button type="button" className="form-button form-button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="button" className="form-button form-button-primary" disabled={busy} onClick={onNewNotebook}>New notebook</button>
      </div>
    </FormDialog>;
  }
  return <FormDialog title="New reminder" onClose={onClose} isBusy={busy}>
    <form className="nr-form" onSubmit={(event) => {
      event.preventDefault();
      if (!fields.title) {
        setError('Enter what to be reminded about.');
        return;
      }
      onAdd(fields, place);
    }}>
      <label>Reminder<input autoFocus maxLength={255} value={text} placeholder="Call the dentist Friday 9am"
        onChange={(event) => { setText(event.target.value); setError(''); }} /></label>
      {preview && <p className="help-text" role="status">{fields.due_date ? 'Due ' : ''}{preview}</p>}
      <PlacePicker places={places} place={place} onChange={setPlace} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <Footer busy={busy} submitLabel="Add" onClose={onClose} />
    </form>
  </FormDialog>;
}
