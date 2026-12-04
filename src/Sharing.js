import { useEffect, useState } from 'react';
import { API_URL, apiJson } from './api';
import FormDialog from './FormDialog';
import './Sharing.css';

const MEMBERS_ENDPOINT = `${API_URL}/api/workspace-members`;
const SHARES_ENDPOINT = `${API_URL}/api/shares`;
const HABIT_GROUP_SHARES_ENDPOINT = `${API_URL}/api/habit-group-shares`;
const SECTION_SHARES_ENDPOINT = `${API_URL}/api/section-shares`;
const ACCESS_OPTIONS = [
  { value: 'view', label: 'Can View' },
  { value: 'edit', label: 'Can Edit' },
];

function initials(name = '') {
  return name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?';
}

// How the share sheet reads and changes sharing for one item or reminder list.
function itemShareApi(module, itemType, itemId) {
  const query = `module=${module}&item_type=${itemType}&item_id=${itemId}`;
  return {
    key: query,
    list: () => apiJson(`${SHARES_ENDPOINT}?${query}`),
    grant: (userId, permission) => apiJson(SHARES_ENDPOINT, {
      method: 'POST',
      body: JSON.stringify({ module, item_type: itemType, item_id: itemId, user_id: userId, permission }),
    }),
    revoke: (share) => apiJson(`${SHARES_ENDPOINT}/${share.id}`, { method: 'DELETE' }),
  };
}

// Sharing for every habit you own in one habit group.
export function habitGroupShareApi(groupName) {
  const group = encodeURIComponent(groupName);
  return {
    key: `habit-group:${groupName}`,
    list: () => apiJson(`${HABIT_GROUP_SHARES_ENDPOINT}?group=${group}`),
    grant: (userId, permission) => apiJson(HABIT_GROUP_SHARES_ENDPOINT, {
      method: 'POST',
      body: JSON.stringify({ group_name: groupName, user_id: userId, permission }),
    }),
    revoke: (share) => apiJson(`${HABIT_GROUP_SHARES_ENDPOINT}?group=${group}&user_id=${share.user_id}`, { method: 'DELETE' }),
  };
}

// Sharing everything you have in one section, including entries you add later.
export function sectionShareApi(section) {
  return {
    key: `section:${section}`,
    peopleUrl: `${MEMBERS_ENDPOINT}?section=${section}`,
    list: async () => (await apiJson(SECTION_SHARES_ENDPOINT)).given
      .filter((share) => share.section === section)
      .map((share) => ({ id: share.id, user_id: share.userId, name: share.name, permission: share.permission })),
    grant: (userId, permission) => apiJson(SECTION_SHARES_ENDPOINT, {
      method: 'POST',
      body: JSON.stringify({ section, userId, permission }),
    }),
    revoke: (share) => apiJson(`${SECTION_SHARES_ENDPOINT}/${share.id}`, { method: 'DELETE' }),
  };
}

// Share sheet: people you add can view or edit, and you can change or stop each
// person's access. Pass `api` to share something other than a single item.
function ShareDialog({ module, itemType, item, api: customApi, title, onClose, privateText = 'Only you can see this.', viewOnly = false, notice }) {
  const [people, setPeople] = useState([]);
  const [shares, setShares] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [permission, setPermission] = useState('view');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const api = customApi || itemShareApi(module, itemType, item.id);
  const accessOptions = viewOnly ? ACCESS_OPTIONS.filter((option) => option.value === 'view') : ACCESS_OPTIONS;

  async function load() {
    try {
      const [nextPeople, nextShares] = await Promise.all([
        // Only people who can open this section are offered.
        apiJson(api.peopleUrl || (module ? `${MEMBERS_ENDPOINT}?module=${module}` : MEMBERS_ENDPOINT)),
        api.list(),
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
  }, [api.key]);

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
    return api.grant(userId, nextPermission);
  }

  function addSelected() {
    if (!selectedIds.length) return;
    run(async () => {
      await Promise.all(selectedIds.map((userId) => grant(userId, permission)));
      setSelectedIds([]);
    }, 'Could not share.');
  }

  function stopSharing(share) {
    run(() => api.revoke(share), 'Could not remove access.');
  }

  const sharedIds = new Set(shares.map((share) => share.user_id));
  const available = people.filter((person) => !sharedIds.has(person.id));

  return <FormDialog title={title} description={shares.length ? `Shared with ${shares.length} ${shares.length === 1 ? 'person' : 'people'}` : privateText}
    onClose={onClose} isBusy={busy}>
    <div className="share-sheet">
      {notice && <p className="nr-help">{notice}</p>}
      <section className="share-section" aria-label="Shared with">
        <h3>Shared with</h3>
        {shares.length === 0 && <p className="nr-help">Add people below to share.</p>}
        <ul className="share-list">
          {shares.map((share) => <li className="share-person" key={share.id}>
            <span className="share-avatar" aria-hidden="true">{initials(share.name)}</span>
            <span className="share-name">{share.name}<small>{share.email}</small></span>
            <div className="share-access" role="group" aria-label={`Access for ${share.name}`}>
              {accessOptions.map((option) => <button type="button" key={option.value} disabled={busy}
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
          ? <p className="nr-help">{viewOnly ? 'No other family accounts are available yet.' : 'No one else in your family can open this section yet. Your super admin can turn it on for them in User accounts.'}</p>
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
                {accessOptions.map((option) => <button type="button" key={option.value}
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
