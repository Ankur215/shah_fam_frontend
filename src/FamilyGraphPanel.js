// The family graph's side panel for the selected person (details, links, quick
// actions) and the dialog that asks how two people are related.
import { useEffect, useRef, useState } from 'react';
import FormDialog from './FormDialog';
import { ActionIconButton } from './icons';
import { relationshipText } from './kinship';
import { daysUntilBirthday, memberFullName, memberInitials, memberYears } from './members';

export const MAX_PARENTS = 2;
const PANEL_BIRTHDAY_DAYS = 30;

export function birthdayText(days) {
  if (days === null) return '';
  if (days === 0) return 'Birthday today';
  if (days === 1) return 'Birthday tomorrow';
  return `Birthday in ${days} days`;
}

// "Asha is Ravi's …" choices. `type` is what the API expects.
export const RELATION_CHOICES = [
  { type: 'parent', label: 'Parent', describe: (a, b) => `${a} is ${b}’s parent` },
  { type: 'child', label: 'Child', describe: (a, b) => `${a} is ${b}’s child` },
  { type: 'spouse', label: 'Spouse', describe: (a, b) => `${a} and ${b} are married` },
  { type: 'sibling', label: 'Sibling', describe: (a, b) => `${a} and ${b} share the same parents` },
];

export function RelationPicker({ member, related, onSave, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const memberName = memberFullName(member);
  const relatedName = memberFullName(related);
  async function choose(type) {
    setBusy(true);
    setError('');
    try {
      await onSave(type);
      onClose();
    } catch (saveError) {
      setError(saveError.message || 'Could not save the connection.');
      setBusy(false);
    }
  }
  return <FormDialog title="How are they related?" description={`Choose how ${memberName} is related to ${relatedName}.`}
    onClose={onClose} isBusy={busy}>
    <div className="family-relation-choices">
      {RELATION_CHOICES.map((choice) => (
        <button type="button" key={choice.type} disabled={busy} onClick={() => choose(choice.type)}>
          <strong>{choice.label}</strong>
          <span>{choice.describe(memberName, relatedName)}</span>
        </button>
      ))}
    </div>
    {error && <p className="family-graph-error" role="alert">{error}</p>}
    <div className="family-relation-footer">
      <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Cancel</button>
    </div>
  </FormDialog>;
}

function RelativeChips({ title, ids, membersById, onSelect, onRemove, removeLabel }) {
  if (!ids.length) return null;
  return <div className="family-panel-group">
    <h4>{title}</h4>
    <ul>
      {ids.map((id) => {
        const relative = membersById.get(id);
        if (!relative) return null;
        const name = memberFullName(relative);
        return <li key={id}>
          <button type="button" className="family-panel-chip" onClick={() => onSelect(id)}>{name}</button>
          {onRemove && <button type="button" className="family-panel-remove" aria-label={removeLabel(name)}
            title="Remove this link" onClick={() => onRemove(id)}>×</button>}
        </li>;
      })}
    </ul>
  </div>;
}

export function FamilyGraphPanel({
  member, relatives, membersById, labels, meId, canEdit, busy,
  onSelect, onClose, onConnect, onUnlink, onAddRelative, onEdit, onChangeMe,
}) {
  const name = memberFullName(member);
  const years = memberYears(member);
  const birthdayDays = daysUntilBirthday(member);
  const birthday = birthdayDays !== null && birthdayDays <= PANEL_BIRTHDAY_DAYS ? birthdayText(birthdayDays) : '';
  const panelRef = useRef(null);
  // On narrow screens the panel sits above the graph: bring it into view.
  useEffect(() => {
    if (window.matchMedia?.('(max-width: 900px)').matches) panelRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }, [member.id]);
  const deceased = member.isDeceased || Boolean(member.dateOfDeath);
  const hasLinks = relatives.parents.length || relatives.spouses.length || relatives.children.length;
  return <aside className="family-graph-side" ref={panelRef} aria-label={`${name} details`}>
    <div className="family-panel-head">
      <span className={`family-avatar${deceased ? ' family-avatar-memory' : ''}`} aria-hidden="true">
        {memberInitials(member)}
      </span>
      <div>
        <h3>{name}</h3>
        <p>{relationshipText(member, labels)}</p>
      </div>
      <button type="button" className="close-button" aria-label="Close details" onClick={onClose}>×</button>
    </div>
    {(years || birthday || deceased) && <p className="family-panel-facts">
      {years && <span>{years}</span>}
      {deceased && years !== 'In memory' && <span>In memory</span>}
      {birthday && <span className="family-panel-birthday">🎂 {birthday}</span>}
    </p>}
    {onChangeMe && member.id !== meId && (
      <button type="button" className="family-panel-link" onClick={() => onChangeMe(member.id)}>
        See relationships from {member.firstName}’s point of view
      </button>
    )}
    <RelativeChips title="Parents" ids={relatives.parents} membersById={membersById} onSelect={onSelect}
      onRemove={canEdit && !busy ? (id) => onUnlink({ type: 'parent', memberId: member.id, relatedId: id }) : null}
      removeLabel={(other) => `Remove ${other} as ${name}’s parent`} />
    <RelativeChips title={relatives.spouses.length > 1 ? 'Spouses' : 'Spouse'} ids={relatives.spouses}
      membersById={membersById} onSelect={onSelect}
      onRemove={canEdit && !busy ? (id) => onUnlink({ type: 'spouse', memberId: member.id, relatedId: id }) : null}
      removeLabel={(other) => `Remove the spouse link between ${name} and ${other}`} />
    <RelativeChips title="Children" ids={relatives.children} membersById={membersById} onSelect={onSelect}
      onRemove={canEdit && !busy ? (id) => onUnlink({ type: 'parent', memberId: id, relatedId: member.id }) : null}
      removeLabel={(other) => `Remove ${other} as ${name}’s child`} />
    <RelativeChips title="Siblings" ids={relatives.siblings} membersById={membersById} onSelect={onSelect} />
    {!hasLinks && <p className="family-panel-empty">
      {canEdit ? 'Not connected to anyone yet. Use Connect, or drag this person onto someone.' : 'Not connected to anyone yet.'}
    </p>}
    {canEdit && <div className="family-panel-actions">
      <button type="button" className="primary-button" disabled={busy} onClick={onConnect}>Connect to…</button>
      <div className="family-panel-add" role="group" aria-label={`Add a relative of ${name}`}>
        <button type="button" disabled={busy || relatives.parents.length >= MAX_PARENTS}
          title={relatives.parents.length >= MAX_PARENTS ? 'Already has two parents' : undefined}
          aria-label={`Add a parent of ${name}`} onClick={() => onAddRelative('parent')}>+ Parent</button>
        <button type="button" disabled={busy} aria-label={`Add a spouse of ${name}`}
          onClick={() => onAddRelative('spouse')}>+ Spouse</button>
        <button type="button" disabled={busy} aria-label={`Add a child of ${name}`}
          onClick={() => onAddRelative('child')}>+ Child</button>
        <button type="button" disabled={busy || !relatives.parents.length}
          title={!relatives.parents.length ? 'Add a parent first' : undefined}
          aria-label={`Add a sibling of ${name}`} onClick={() => onAddRelative('sibling')}>+ Sibling</button>
      </div>
      <ActionIconButton action="edit" label={`Edit details for ${name}`} disabled={busy} onClick={onEdit} />
    </div>}
  </aside>;
}
