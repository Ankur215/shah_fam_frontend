import { useEffect, useState } from 'react';
import { API_URL, apiJson } from './api';
import FormDialog from './FormDialog';
import './Sharing.css';

const MEMBERS_ENDPOINT = `${API_URL}/api/workspace-members`;
const SHARES_ENDPOINT = `${API_URL}/api/shares`;
const ACCESS_OPTIONS = [
  { value: 'view', label: 'Can View' },
  { value: 'edit', label: 'Can Edit' },
];

function initials(name = '') {
  return name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?';
}

// Share sheet for one note, habit, reminder list or habit: people you add can
// view or edit it, and you can change or stop each person's access.
function ShareDialog({ module, itemType, item, title, onClose }) {
  const [people, setPeople] = useState([]);
  const [shares, setShares] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [permission, setPermission] = useState('view');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const query = `module=${module}&item_type=${itemType}&item_id=${item.id}`;

  async function load() {
    try {
      const [nextPeople, nextShares] = await Promise.all([
        apiJson(MEMBERS_ENDPOINT),
        apiJson(`${SHARES_ENDPOINT}?${query}`),
      ]);
      setPeople(nextPeople);
      setShares(nextShares);
      setError('');
    } catch (err) {
      setError(`Could not load sharing. ${err.message}`);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  async function run(action, failure) {
    setBusy(true);
    setError('');
    try {
      await action();
      await load();
    } catch (err) {
      setError(`${failure} ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  function grant(userId, nextPermission) {
    return apiJson(SHARES_ENDPOINT, {
      method: 'POST',
      body: JSON.stringify({ module, item_type: itemType, item_id: item.id, user_id: userId, permission: nextPermission }),
    });
  }

  function addSelected() {
    if (!selectedIds.length) return;
    run(async () => {
      await Promise.all(selectedIds.map((userId) => grant(userId, permission)));
      setSelectedIds([]);
    }, 'Could not share.');
  }

  function stopSharing(share) {
    run(() => apiJson(`${SHARES_ENDPOINT}/${share.id}`, { method: 'DELETE' }), 'Could not remove access.');
  }

  const sharedIds = new Set(shares.map((share) => share.user_id));
  const available = people.filter((person) => !sharedIds.has(person.id));

  return <FormDialog title={title} description={shares.length ? `Shared with ${shares.length} ${shares.length === 1 ? 'person' : 'people'}` : 'Only you can see this.'}
    onClose={onClose} isBusy={busy}>
    <div className="share-sheet">
      <section className="share-section" aria-label="Shared with">
        <h3>Shared with</h3>
        {shares.length === 0 && <p className="nr-help">Add people below to share.</p>}
        <ul className="share-list">
          {shares.map((share) => <li className="share-person" key={share.id}>
            <span className="share-avatar" aria-hidden="true">{initials(share.name)}</span>
            <span className="share-name">{share.name}<small>{share.email}</small></span>
            <div className="share-access" role="group" aria-label={`Access for ${share.name}`}>
              {ACCESS_OPTIONS.map((option) => <button type="button" key={option.value} disabled={busy}
                aria-pressed={share.permission === option.value}
                className={share.permission === option.value ? 'share-access-active' : ''}
                onClick={() => run(() => grant(share.user_id, option.value), 'Could not change access.')}>
                {option.label}
              </button>)}
            </div>
            <button type="button" className="share-remove" disabled={busy} aria-label={`Stop sharing with ${share.name}`}
              onClick={() => stopSharing(share)}>×</button>
          </li>)}
        </ul>
      </section>

      <section className="share-section" aria-label="Add people">
        <h3>Add people</h3>
        {people.length === 0
          ? <p className="nr-help">No family members have a login account yet. Link a family member to an account to share with them.</p>
          : available.length === 0
            ? <p className="nr-help">Everyone in the family tree with an account already has access.</p>
            : <>
              <label className="share-field">Family members
                <select multiple size={Math.min(available.length, 5)} value={selectedIds.map(String)}
                  onChange={(event) => setSelectedIds([...event.target.selectedOptions].map((option) => Number(option.value)))}>
                  {available.map((person) => <option key={person.id} value={person.id}>{person.name} ({person.email})</option>)}
                </select>
              </label>
              <div className="share-access" role="group" aria-label="Access for new people">
                {ACCESS_OPTIONS.map((option) => <button type="button" key={option.value}
                  aria-pressed={permission === option.value}
                  className={permission === option.value ? 'share-access-active' : ''}
                  onClick={() => setPermission(option.value)}>{option.label}</button>)}
              </div>
              <div className="nr-form-footer">
                <button type="button" className="nr-button nr-button-primary" disabled={busy || !selectedIds.length}
                  onClick={addSelected}>
                  Add{selectedIds.length > 1 ? ` ${selectedIds.length} people` : ''}
                </button>
              </div>
            </>}
      </section>
      {error && <p className="nr-error" role="alert">{error}</p>}
    </div>
  </FormDialog>;
}

export default ShareDialog;
