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
// Who sees an item through its folder, list or section. Only the owner may
// see it; for anyone else (or if it fails) the dialog just shows the item's
// own sharing, since this list is extra information.
async function inheritedShares(module, itemType, itemId) {
  try {
    const rows = await apiJson(`${SHARES_ENDPOINT}/inherited?module=${module}&item_type=${itemType}&item_id=${itemId}`);
    return Array.isArray(rows) ? rows : [];
  } catch (error) {
    // This list only explains who else already sees the item; the sheet can
    // still add and remove shares without it.
    console.error('Could not load inherited shares.', error);
    return [];
  }
}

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

// Who has a whole sidebar section (every tab in `sectionIds`) shared, from
// GET /api/section-shares' `given`. `tabsFor(userId)` names the tabs that person
// can open; they count once they have all of those. Each entry keeps the tab
// share ids so the whole section can be stopped in one step. Mixed access
// reads as "view", the most they have everywhere.
export function wholeSectionShares(given, sectionIds, tabsFor) {
  const byPerson = new Map();
  for (const share of given) {
    if (!sectionIds.includes(share.section)) continue;
    if (!byPerson.has(share.userId)) byPerson.set(share.userId, []);
    byPerson.get(share.userId).push(share);
  }
  return [...byPerson.entries()].flatMap(([userId, shares]) => {
    const tabs = tabsFor(userId);
    if (!tabs.length || !tabs.every((tab) => shares.some((share) => share.section === tab))) return [];
    return [{
      id: `whole:${userId}`, user_id: userId, name: shares[0].name, ids: shares.map((share) => share.id),
      permission: shares.every((share) => share.permission === 'edit') ? 'edit' : 'view',
    }];
  });
}

// Sharing a whole sidebar section (FinTrack: expenses, gifts and charity) in one
// step: each person gets every tab of it they can open.
export function wholeSectionShareApi(sectionIds) {
  const peopleByTab = () => Promise.all(sectionIds.map((id) => apiJson(`${MEMBERS_ENDPOINT}?section=${id}`)));
  const tabsFor = (lists) => (userId) => sectionIds.filter((_, index) => lists[index].some((person) => person.id === userId));
  return {
    key: `sections:${sectionIds.join(',')}`,
    people: async () => {
      const byId = new Map((await peopleByTab()).flat().map((person) => [person.id, person]));
      return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
    },
    list: async () => {
      const [lists, shares] = await Promise.all([peopleByTab(), apiJson(SECTION_SHARES_ENDPOINT)]);
      return wholeSectionShares(shares.given, sectionIds, tabsFor(lists));
    },
    grant: async (userId, permission) => {
      const tabs = tabsFor(await peopleByTab())(userId);
      await Promise.all(tabs.map((section) => apiJson(SECTION_SHARES_ENDPOINT, {
        method: 'POST', body: JSON.stringify({ section, userId, permission }),
      })));
    },
    revoke: (share) => Promise.all(share.ids.map((id) => apiJson(`${SECTION_SHARES_ENDPOINT}/${id}`, { method: 'DELETE' }))),
  };
}

// Share sheet: people you add can view or edit, and you can change or stop each
// person's access. Pass `api` to share something other than a single item.
// For a single item it also lists everyone who sees it without its own share:
// through the folder or list it is in, or the owner's whole section. People
// who see the owner's whole section are not offered a share of their own:
// they already see everything in it.
function ShareDialog({
  module, itemType, item, api: customApi, title, onClose, privateText = 'Only you can see this.', viewOnly = false, notice,
}) {
  const [people, setPeople] = useState([]);
  const [shares, setShares] = useState([]);
  const [folderShares, setFolderShares] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [permission, setPermission] = useState('view');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const api = customApi || itemShareApi(module, itemType, item.id);
  const accessOptions = viewOnly ? ACCESS_OPTIONS.filter((option) => option.value === 'view') : ACCESS_OPTIONS;

  // isCurrent is false once the sheet closed, so a late answer is ignored.
  async function load(isCurrent = () => true) {
    try {
      const [nextPeople, nextShares, nextFolderShares] = await Promise.all([
        // Only people who can open this section are offered.
        api.people ? api.people()
          : apiJson(api.peopleUrl || (module ? `${MEMBERS_ENDPOINT}?module=${module}` : MEMBERS_ENDPOINT)),
        api.list(),
        customApi ? [] : inheritedShares(module, itemType, item.id),
      ]);
      if (!isCurrent()) return;
      setPeople(nextPeople);
      setShares(nextShares);
      setFolderShares(nextFolderShares);
      setLoaded(true);
      setError('');
    } catch (loadError) {
      if (isCurrent()) setError(`Could not load sharing. ${loadError.message}`);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }

  useEffect(() => {
    let isActive = true;
    load(() => isActive);
    return () => { isActive = false; };
    // `api` is rebuilt on every render; api.key names what is shared, so it
    // reloads only when the sheet is for something else.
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
  const wholeSectionIds = new Set(folderShares.filter((share) => share.whole_section).map((share) => share.user_id));
  const available = people.filter((person) => !sharedIds.has(person.id) && !wholeSectionIds.has(person.id));
  const everyone = new Set([...sharedIds, ...folderShares.map((share) => share.user_id)]);

  return <FormDialog title={title} description={loaded
    ? (everyone.size ? `Shared with ${everyone.size} ${everyone.size === 1 ? 'person' : 'people'}` : privateText)
    : undefined}
    onClose={onClose} isBusy={busy}>
    <div className="share-sheet">
      {notice && <p className="help-text">{notice}</p>}
      {!loaded && loading && <p className="help-text" role="status">Loading sharing…</p>}
      {loaded && <>
      <section className="share-section" aria-label="Shared with">
        <h3>Shared with</h3>
        {shares.length === 0 && <p className="help-text">Add people below to share.</p>}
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

      {folderShares.length > 0 && <section className="share-section" aria-label="Also shared through">
        <h3>Also shared through</h3>
        <ul className="share-list">
          {folderShares.map((share) => <li className="share-person" key={`${share.via}-${share.user_id}`}>
            <span className="share-avatar" aria-hidden="true">{initials(share.name)}</span>
            <span className="share-name">{share.name}
              <small>{share.permission === 'edit' ? 'Can edit' : 'Can view'} · through {share.via}</small></span>
          </li>)}
        </ul>
        <p className="help-text">Change these where they were shared: the folder, the list, or Sharing.</p>
      </section>}
      <section className="share-section" aria-label="Add people">
        <h3>Add people</h3>
        {people.length === 0
          ? <p className="help-text">{viewOnly ? 'No other family accounts are available yet.' : 'No one else in your family can open this section yet. Your super admin can turn it on for them in User accounts.'}</p>
          : available.length === 0
            ? <p className="help-text">{wholeSectionIds.size
              ? 'Everyone else already sees all of these through your whole-section sharing.'
              : 'All available accounts already have access.'}</p>
            : <>
              <fieldset className="share-field" disabled={busy}>
                <legend>Available accounts</legend>
                <div className="share-choices">
                  {available.map((person) => <label className="share-choice" key={person.id}>
                    <input type="checkbox" checked={selectedIds.includes(person.id)} onChange={(event) => {
                      const checked = event.target.checked;
                      setSelectedIds((previous) => checked
                        ? [...previous, person.id] : previous.filter((id) => id !== person.id));
                    }} />
                    <span className="share-name">{person.name}<small>{person.email}</small></span>
                  </label>)}
                </div>
              </fieldset>
              <div className="share-access" role="group" aria-label="Access for new people">
                {accessOptions.map((option) => <button type="button" key={option.value} disabled={busy}
                  aria-pressed={permission === option.value}
                  className={permission === option.value ? 'share-access-active' : ''}
                  onClick={() => setPermission(option.value)}>{option.label}</button>)}
              </div>
              <div className="form-footer">
                <button type="button" className="form-button form-button-primary" disabled={busy || !selectedIds.length}
                  onClick={addSelected}>
                  Add{selectedIds.length > 1 ? ` ${selectedIds.length} people` : ''}
                </button>
              </div>
            </>}
      </section>
      </>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  </FormDialog>;
}

export default ShareDialog;
