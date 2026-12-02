// Chooses whose point of view the automatic relationship labels use.
import { memberFullName } from './members';

export default function PerspectivePicker({ members, meId, onChange }) {
  const sorted = [...members].sort((first, second) => memberFullName(first).localeCompare(memberFullName(second)));
  return <label className="perspective-picker" title="Relationship labels describe everyone as related to this person">
    <span>Point of view</span>
    <select value={meId ?? ''} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}>
      <option value="">Nobody (show saved labels)</option>
      {sorted.map((member) => <option key={member.id} value={member.id}>{memberFullName(member)}</option>)}
    </select>
  </label>;
}
