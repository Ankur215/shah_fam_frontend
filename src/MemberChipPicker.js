// Chosen family members as removable chips plus an "Add…" menu. Controlled:
// `value` is the list of chosen ids. Ids not in `members` (people the viewer
// cannot see) stay chosen but are not shown. With `hiddenName`, each choice is
// also a hidden form field so a plain form submit includes it.
import { memberFullName } from './members';

export default function MemberChipPicker({
  members, value, onChange, legend, help, addLabel, max, className = '', hiddenName,
}) {
  const byId = new Map(members.map((member) => [member.id, member]));
  const shown = value.filter((id) => byId.has(id));
  const available = members.filter((member) => !value.includes(member.id));
  const full = max !== undefined && value.length >= max;
  return (
    <fieldset className={`member-link-picker ${className}`.trim()}>
      <legend>{legend}</legend>
      {help && <p>{help}</p>}
      <div className="member-link-chosen">
        {shown.map((id) => (
          <span className="member-link-chip" key={id}>
            {hiddenName && <input type="hidden" name={hiddenName} value={id} />}
            {memberFullName(byId.get(id))}
            <button type="button" aria-label={`Remove ${memberFullName(byId.get(id))} from ${legend.toLowerCase()}`}
              onClick={() => onChange(value.filter((item) => item !== id))}>×</button>
          </span>
        ))}
        {!shown.length && <span className="member-link-none">None chosen</span>}
        {members.length > 0 ? (
          <select
            aria-label={addLabel}
            value=""
            disabled={full || !available.length}
            onChange={(event) => {
              const id = Number(event.target.value);
              if (id) onChange([...value, id]);
            }}
          >
            <option value="">{full ? `Up to ${max} chosen` : `${addLabel}…`}</option>
            {available.map((member) => (
              <option key={member.id} value={member.id}>{memberFullName(member)}</option>
            ))}
          </select>
        ) : <span className="member-link-none">No family members available to select.</span>}
      </div>
    </fieldset>
  );
}
