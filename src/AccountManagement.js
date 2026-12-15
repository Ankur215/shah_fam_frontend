import { forwardRef, useCallback, useEffect, useImperativeHandle, useState } from 'react';
import './AccountManagement.css';
import { API_URL, apiJson, apiJsonMutation } from './api';
import FAMILY_THEMES from './familyThemes';
import FormDialog from './FormDialog';
import { ActionIconButton, AddIcon, SettingsIcon, TabIcon } from './icons';
import EmptyState from './EmptyState';
import { ACCOUNTS_ICON_COLOR, SECTIONS } from './sections';
import useConfirm from './useConfirm';

const ACCESS_MODULES = {
  family: 'Family members and family tree',
  medical: 'Medical reports',
  gifts: 'Gift',
  charity: 'Charity',
  notes: 'Daily Planner (Notes, Reminders, Habits)',
  travel: 'Travel & Experiences',
  ...Object.fromEntries(SECTIONS.filter((section) => section.standalone)
    .map((section) => [section.accessPages[0], section.label])),
};
const DEFAULT_ACCESS_PAGES = ['family', 'medical'];
const noThemePreview = () => {};

function ModuleAccessFieldset({ accessPages, onChange }) {
  return (
    <fieldset className="account-page-permissions">
      <legend>Module access</legend>
      {Object.entries(ACCESS_MODULES).map(([module, label]) => (
        <label key={module}>
          <input
            checked={accessPages.includes(module)}
            onChange={(event) => {
              const isSelected = event.target.checked;
              onChange((current) =>
                isSelected
                  ? [...current, module]
                  : current.filter((page) => page !== module)
              );
            }}
            type="checkbox"
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

function FamilyMemberAccessFieldset({ familyMembers, selectedIds, onChange }) {
  return (
    <fieldset className="account-page-permissions">
      <legend>Family member access</legend>
      {familyMembers.length ? (
        familyMembers.map((member) => {
          const label = `${member.firstName} ${member.lastName}`.trim();
          return (
            <label key={member.id}>
              <input
                checked={selectedIds.includes(member.id)}
                onChange={(event) => {
                  const isSelected = event.target.checked;
                  onChange((current) =>
                    isSelected
                      ? [...current, member.id]
                      : current.filter((id) => id !== member.id)
                  );
                }}
                type="checkbox"
              />
              {label}
              {member.workspaceName ? ` (${member.workspaceName})` : ''}
            </label>
          );
        })
      ) : (
        <p className="account-muted">No family members are available to assign.</p>
      )}
    </fieldset>
  );
}

// The value of a Promise.allSettled result, or its error thrown.
function settledValue(result) {
  if (result.status === 'rejected') throw result.reason;
  return result.value;
}

const AccountManagement = forwardRef(function AccountManagement({
  authUser = { role: 'admin' },
  onUserUpdated = () => {},
  onThemePreview = noThemePreview,
}, ref) {
  const [confirm, confirmDialog] = useConfirm();
  const isSuperAdmin = authUser.role === 'super_admin';
  const isPrimaryWorkspace = Boolean(authUser.workspaceId)
    && Number(authUser.workspaceId) === Number(authUser.currentWorkspaceId);
  const workspaceId = authUser.currentWorkspaceId || '';
  const [users, setUsers] = useState([]);
  const [workspaces, setWorkspaces] = useState([]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accountRole, setAccountRole] = useState('user');
  const [accountSection, setAccountSection] = useState('accounts');
  const [search, setSearch] = useState('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [familyName, setFamilyName] = useState(authUser.familyName || '');
  const [familyTheme, setFamilyTheme] = useState(authUser.theme || 'sage');
  const [familyMembers, setFamilyMembers] = useState([]);
  const [familyMemberIds, setFamilyMemberIds] = useState([]);
  const [accessPages, setAccessPages] = useState(DEFAULT_ACCESS_PAGES);
  const [editingUserId, setEditingUserId] = useState(null);
  const [editEmail, setEditEmail] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editAccessPages, setEditAccessPages] = useState([]);
  const [editFamilyMemberIds, setEditFamilyMemberIds] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [appearanceError, setAppearanceError] = useState('');
  const [appearanceNotice, setAppearanceNotice] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isPromoting, setIsPromoting] = useState(false);
  const [isSavingAppearance, setIsSavingAppearance] = useState(false);
  const [deletingUserId, setDeletingUserId] = useState(null);
  useImperativeHandle(ref, () => ({
    openFirstTab: () => setAccountSection('accounts'),
  }), []);

  // isCurrent is false once the page closed, so a late answer is ignored.
  const loadUsers = useCallback(async (isCurrent = () => true) => {
    setIsLoading(true);
    setError('');
    try {
      // The three lists load together. They are applied in order and the first
      // failure stops there, so the accounts still show if a later list fails.
      const [usersResult, workspacesResult, familyMembersResult] = await Promise.allSettled([
        apiJson(`${API_URL}/api/auth/users`),
        isSuperAdmin ? apiJson(`${API_URL}/api/super-admin/workspaces`) : null,
        apiJson(`${API_URL}/api/auth/family-members`),
      ]);
      if (!isCurrent()) return;
      const userRows = settledValue(usersResult);
      if (!Array.isArray(userRows)) {
        throw new Error('The server returned an invalid account list.');
      }
      setUsers(userRows);
      if (isSuperAdmin) setWorkspaces(settledValue(workspacesResult));
      const familyMemberRows = settledValue(familyMembersResult);
      if (!Array.isArray(familyMemberRows)) {
        throw new Error('The server returned an invalid family member list.');
      }
      setFamilyMembers(familyMemberRows);
      setFamilyMemberIds(
        familyMemberRows
          .filter((member) =>
            !isSuperAdmin
            || Number(member.workspaceId) === Number(authUser.currentWorkspaceId)
          )
          .map((member) => member.id)
      );
    } catch (loadError) {
      if (isCurrent()) setError(loadError.message || 'Could not load user accounts.');
    } finally {
      if (isCurrent()) setIsLoading(false);
    }
  }, [authUser.currentWorkspaceId, isSuperAdmin]);

  useEffect(() => {
    let isActive = true;
    loadUsers(() => isActive);
    return () => { isActive = false; };
  }, [loadUsers]);

  useEffect(() => {
    if (isSuperAdmin) {
      setFamilyName(authUser.familyName || '');
      setFamilyTheme(authUser.theme || 'sage');
    }
  }, [
    authUser.currentWorkspaceId,
    authUser.familyName,
    authUser.theme,
    isSuperAdmin,
  ]);

  useEffect(() => {
    setAppearanceError('');
    setAppearanceNotice('');
  }, [authUser.currentWorkspaceId]);

  useEffect(() => {
    onThemePreview(isSuperAdmin && isPrimaryWorkspace && accountSection === 'settings' ? familyTheme : null);
    return () => onThemePreview(null);
  }, [accountSection, familyTheme, isPrimaryWorkspace, isSuperAdmin, onThemePreview]);

  async function handleSubmit(event) {
    event.preventDefault();
    setIsSaving(true);
    setError('');
    setNotice('');
    try {
      const user = await apiJsonMutation(`${API_URL}/api/auth/users`, 'POST', {
        email,
        password,
        role: accountRole,
        accessPages,
        familyMemberIds,
      });
      setUsers((currentUsers) =>
        [...currentUsers, user].sort((first, second) =>
          first.email.localeCompare(second.email)
        )
      );
      setEmail('');
      setPassword('');
      setAccountRole('user');
      setAccessPages([...DEFAULT_ACCESS_PAGES]);
      setFamilyMemberIds(
        familyMembers
          .filter((member) =>
            !isSuperAdmin || Number(member.workspaceId) === Number(workspaceId)
          )
          .map((member) => member.id)
      );
      if (user.role === 'admin') {
        setWorkspaces(await apiJson(`${API_URL}/api/super-admin/workspaces`));
      }
      setNotice(
        `${user.role === 'admin' ? 'Admin' : 'Normal user'} account created for ${user.email}. Share the temporary password securely.`
      );
      setIsCreateOpen(false);
    } catch (createError) {
      setError(createError.message || 'Could not create the account.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleAppearanceSave(event) {
    event.preventDefault();
    setIsSavingAppearance(true);
    setAppearanceError('');
    setAppearanceNotice('');
    try {
      const workspace = await apiJsonMutation(
        `${API_URL}/api/super-admin/workspaces/${authUser.workspaceId}`,
        'PUT',
        { familyName, theme: familyTheme },
      );
      setFamilyName(workspace.familyName);
      setFamilyTheme(workspace.theme);
      setWorkspaces((current) =>
        current.map((item) =>
          item.id === workspace.id
            ? { ...item, name: workspace.familyName, theme: workspace.theme }
            : item
        )
      );
      onUserUpdated({
        ...authUser,
        familyName: workspace.familyName,
        theme: workspace.theme,
      });
      setAppearanceNotice('Family name and theme updated.');
    } catch (saveError) {
      setAppearanceError(saveError.message || 'Could not update family appearance.');
    } finally {
      setIsSavingAppearance(false);
    }
  }

  function startEditing(user) {
    setEditingUserId(user.id);
    setEditEmail(user.email);
    setEditPassword('');
    setEditAccessPages(user.accessPages || []);
    setEditFamilyMemberIds(user.familyMemberIds || []);
    setError('');
    setNotice('');
  }

  function closeCreateForm() {
    setIsCreateOpen(false);
    setEmail('');
    setPassword('');
    setAccountRole('user');
    setAccessPages([...DEFAULT_ACCESS_PAGES]);
    setFamilyMemberIds(
      familyMembers
        .filter((member) =>
          !isSuperAdmin || Number(member.workspaceId) === Number(workspaceId)
        )
        .map((member) => member.id)
    );
    setError('');
  }

  function cancelEditing() {
    setEditingUserId(null);
    setEditEmail('');
    setEditPassword('');
    setEditAccessPages([]);
    setEditFamilyMemberIds([]);
  }

  async function handleUpdate(event, user) {
    event.preventDefault();
    setIsUpdating(true);
    setError('');
    setNotice('');
    const updatedAccount = {
      email: editEmail,
      accessPages: editAccessPages,
      familyMemberIds: editFamilyMemberIds,
    };
    if (editPassword) updatedAccount.password = editPassword;

    try {
      const updatedUser = await apiJsonMutation(`${API_URL}/api/auth/users/${user.id}`, 'PUT', updatedAccount);
      setUsers((currentUsers) =>
        currentUsers
          .map((currentUser) =>
            currentUser.id === updatedUser.id ? updatedUser : currentUser
          )
          .sort((first, second) => first.email.localeCompare(second.email))
      );
      setNotice(`Account updated for ${updatedUser.email}.`);
      cancelEditing();
    } catch (updateError) {
      setError(updateError.message || 'Could not update the account.');
    } finally {
      setIsUpdating(false);
    }
  }

  async function handleDelete(user) {
    const accountType = user.role === 'user'
      ? 'normal user'
      : user.role === 'super_admin'
        ? 'super admin'
        : 'admin';
    if (!(await confirm({
      title: `Delete the ${accountType} account for ${user.email}?`,
      message: 'It will be deactivated and retained.',
      confirmLabel: 'Delete account',
    }))) {
      return;
    }
    setDeletingUserId(user.id);
    setError('');
    setNotice('');
    try {
      await apiJson(`${API_URL}/api/auth/users/${user.id}`, { method: 'DELETE' });
      setUsers((currentUsers) =>
        currentUsers.filter((currentUser) => currentUser.id !== user.id)
      );
      if (editingUserId === user.id) cancelEditing();
      setNotice(`Account deactivated for ${user.email}; its record was retained.`);
    } catch (deleteError) {
      setError(deleteError.message || 'Could not delete the account.');
    } finally {
      setDeletingUserId(null);
    }
  }

  async function handleSelfPromotion() {
    if (!(await confirm({
      title: 'Become a super admin?',
      message: 'Your family workspace will be copied into a separate tree, and the original workspace will remain unchanged.',
      confirmLabel: 'Become a super admin',
      danger: false,
    }))) return;
    setIsPromoting(true);
    setError('');
    setNotice('');
    try {
      const promotion = await apiJson(`${API_URL}/api/super-admin/users/${authUser.id}/promote`, { method: 'POST' });
      onUserUpdated(promotion.user);
      setNotice('You are now a super admin. Your family tree is an independent copy.');
    } catch (promoteError) {
      setError(promoteError.message || 'Could not promote your account.');
    } finally {
      setIsPromoting(false);
    }
  }

  const searchTerm = search.trim().toLowerCase();
  const filteredUsers = users.filter((user) =>
    [user.email, user.role.replace(/_/g, ' ')]
      .some((value) => value.toLowerCase().includes(searchTerm))
  );

  return (
    <section className="page-content account-page" aria-labelledby="accounts-heading">
      <h1 id="accounts-heading" className="visually-hidden">User accounts</h1>

      {isSuperAdmin && (
        <nav className="section-tabs" aria-label="Account management">
          <button
            aria-pressed={accountSection === 'accounts'}
            className={accountSection === 'accounts' ? 'active' : ''}
            onClick={() => setAccountSection('accounts')}
            type="button"
          >
            <TabIcon glyph="♙" color={ACCOUNTS_ICON_COLOR} />User accounts
          </button>
          <button
            aria-pressed={accountSection === 'settings'}
            className={accountSection === 'settings' ? 'active' : ''}
            onClick={() => setAccountSection('settings')}
            type="button"
          >
            <TabIcon icon={SettingsIcon} color="amber" />Settings
          </button>
        </nav>
      )}

      {error && !isCreateOpen && editingUserId === null && (
        <p className="account-error" role="alert">{error}</p>
      )}
      {notice && <p className="account-notice" role="status">{notice}</p>}

      {isSuperAdmin && accountSection === 'settings' && (
          <section
            className="content-panel account-settings"
            aria-labelledby="family-appearance-heading"
          >
            <div className="panel-heading">
              <div>
                <h2 id="family-appearance-heading">Family appearance</h2>
                <p>Changes apply only to your primary family workspace.</p>
              </div>
            </div>
            {!isPrimaryWorkspace && (
              <p className="account-muted">Refresh the page to access your primary family workspace.</p>
            )}
            <form className="account-form" onSubmit={handleAppearanceSave}>
              <label htmlFor="family-display-name">Family name</label>
              <input
                disabled={!isPrimaryWorkspace || isSavingAppearance}
                id="family-display-name"
                maxLength={100}
                onChange={(event) => {
                  setFamilyName(event.target.value);
                  setAppearanceNotice('');
                }}
                required
                value={familyName}
              />
              <fieldset
                className="account-theme-picker"
                disabled={!isPrimaryWorkspace || isSavingAppearance}
              >
                <legend>Color theme <span className="account-theme-name">· {FAMILY_THEMES.find((theme) => theme.id === familyTheme)?.label || ''}</span></legend>
                <div className="account-theme-options">
                  {FAMILY_THEMES.map((theme) => (
                    <label
                      key={theme.id}
                      className="account-theme-option"
                      title={theme.label}
                    >
                      <input
                        type="radio"
                        name="family-display-theme"
                        value={theme.id}
                        checked={familyTheme === theme.id}
                        onChange={(event) => {
                          setFamilyTheme(event.target.value);
                          setAppearanceNotice('');
                        }}
                        aria-label={theme.label}
                      />
                      <span
                        className="account-theme-swatch"
                        style={{ '--theme-swatch': theme.color }}
                        aria-hidden="true"
                      />
                      <span className="account-theme-label">{theme.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              {familyTheme !== (authUser.theme || 'sage') && (
                <p className="account-hint">Previewing this theme. Save to apply it to your family.</p>
              )}
              {appearanceError && (
                <p className="account-error" role="alert">{appearanceError}</p>
              )}
              {appearanceNotice && (
                <p className="account-notice" role="status">{appearanceNotice}</p>
              )}
              <button
                className="primary-button account-save"
                disabled={!isPrimaryWorkspace || isSavingAppearance}
                type="submit"
              >
                {isSavingAppearance ? 'Saving…' : 'Save family appearance'}
              </button>
            </form>
          </section>
      )}

      {(!isSuperAdmin || accountSection === 'accounts') && (
        <section className="account-list-section" aria-labelledby="existing-accounts-heading">
        <h2 id="existing-accounts-heading" className="visually-hidden">Existing accounts</h2>
        <div className="content-panel search-panel account-toolbar">
          <div className="panel-toolbar search-toolbar">
            <label className="search-box">
              <span className="search-icon" aria-hidden="true">⌕</span>
              <span className="visually-hidden">Search user accounts</span>
              <input
                type="search"
                placeholder="Search by email or role..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <div className="search-actions">
              <span className="item-count">
                {filteredUsers.length} {filteredUsers.length === 1 ? 'account' : 'accounts'}
              </span>
              {!isSuperAdmin && (
                <button
                  className="secondary-button"
                  disabled={isPromoting}
                  onClick={handleSelfPromotion}
                  type="button"
                >
                  {isPromoting ? 'Creating independent family copy…' : 'Become a super admin'}
                </button>
              )}
              <button aria-label="Create an account"
                className="primary-button"
                type="button"
                disabled={isLoading}
                onClick={() => {
                  setError('');
                  setNotice('');
                  setIsCreateOpen(true);
                }}
              >
                <AddIcon />Account
              </button>
            </div>
          </div>
        </div>
        <div className="content-panel account-panel">
        <p className="storage-note account-intro">
          <span className="storage-note-icon icon-badge icon-badge-indigo" aria-hidden="true">i</span>
          {isSuperAdmin
            ? 'Create admins and users within your family. Promoting an admin creates an independent copy of their family data.'
            : 'Manage users in your family workspace. Only super admins can change family information. Become a super admin to manage a separate copy of your family tree.'}
        </p>
        {isCreateOpen && (
        <FormDialog
          title="Create an account"
          onClose={closeCreateForm}
          isBusy={isSaving}
        >
        <form className="account-form" onSubmit={handleSubmit}>
          <label htmlFor="new-user-email">Email address</label>
          <input
            autoComplete="email"
            id="new-user-email"
            maxLength={255}
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
          {isSuperAdmin && (
            <>
              <label htmlFor="new-account-role">Account type</label>
              <select
                id="new-account-role"
                onChange={(event) => setAccountRole(event.target.value)}
                value={accountRole}
              >
                <option value="user">User</option>
                <option value="admin">Admin (new family workspace)</option>
              </select>
            </>
          )}
          <ModuleAccessFieldset
            accessPages={accessPages}
            onChange={setAccessPages}
          />
          <FamilyMemberAccessFieldset
            familyMembers={
              isSuperAdmin
                ? familyMembers.filter(
                  (member) => Number(member.workspaceId) === Number(workspaceId)
                )
                : familyMembers
            }
            onChange={setFamilyMemberIds}
            selectedIds={familyMemberIds}
          />
          <div className="account-hint">
            Accounts can view only selected family members. Module access does not grant family-editing permission.
          </div>
          <label htmlFor="new-user-password">Temporary password</label>
          <input
            autoComplete="new-password"
            id="new-user-password"
            maxLength={128}
            minLength={12}
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
          <p className="account-hint">Use at least 12 characters, then share it securely.</p>
          {error && <p className="account-error" role="alert">{error}</p>}
          <button
            className="account-submit"
            disabled={isSaving || isLoading}
            type="submit"
          >
            {isSaving
              ? 'Creating…'
              : accountRole === 'admin'
                ? 'Create admin account'
                : isSuperAdmin
                  ? 'Create user account'
                  : 'Create normal user account'}
          </button>
        </form>
        </FormDialog>
        )}
        {isLoading ? (
          <div role="status"><EmptyState icon="♙" color={ACCOUNTS_ICON_COLOR} title="Loading accounts…" /></div>
        ) : filteredUsers.length ? (
          <ul className="account-list">
            {filteredUsers.map((user) => (
              <li key={user.id}>
                {editingUserId === user.id && (
                  <FormDialog
                    title={`Edit ${user.email}`}
                    onClose={() => {
                      cancelEditing();
                      setError('');
                    }}
                    isBusy={isUpdating}
                  >
                  <form
                    className="account-edit-form"
                    aria-label={`Edit ${user.email}`}
                    onSubmit={(event) => handleUpdate(event, user)}
                  >
                    <label htmlFor={`edit-user-email-${user.id}`}>Email address</label>
                    <input
                      autoComplete="email"
                      id={`edit-user-email-${user.id}`}
                      maxLength={255}
                      onChange={(event) => setEditEmail(event.target.value)}
                      required
                      type="email"
                      value={editEmail}
                    />
                    <ModuleAccessFieldset
                      accessPages={editAccessPages}
                      onChange={setEditAccessPages}
                    />
                    <FamilyMemberAccessFieldset
                      familyMembers={familyMembers}
                      onChange={setEditFamilyMemberIds}
                      selectedIds={editFamilyMemberIds}
                    />
                    <label htmlFor={`edit-user-password-${user.id}`}>
                      New password (leave blank to keep current password)
                    </label>
                    <input
                      autoComplete="new-password"
                      id={`edit-user-password-${user.id}`}
                      maxLength={128}
                      minLength={12}
                      onChange={(event) => setEditPassword(event.target.value)}
                      type="password"
                      value={editPassword}
                    />
                    {error && <p className="account-error" role="alert">{error}</p>}
                    <div className="account-form-actions">
                      <button
                        className="cancel-button"
                        disabled={isUpdating}
                        onClick={cancelEditing}
                        type="button"
                      >
                        Cancel
                      </button>
                      <button className="primary-button" disabled={isUpdating} type="submit">
                        {isUpdating ? 'Saving…' : 'Save changes'}
                      </button>
                    </div>
                  </form>
                  </FormDialog>
                )}
                  <>
                    <div className="account-identity">
                    <span className={`account-avatar icon-badge icon-badge-${user.role === 'super_admin' ? 'rose' : user.role === 'admin' ? 'indigo' : 'teal'}`}
                      aria-hidden="true">{(user.email || '?').charAt(0).toUpperCase()}</span>
                    <span className={`account-role account-role-${user.role}`}>
                      {user.role === 'super_admin'
                        ? 'Super admin'
                        : user.role === 'admin'
                          ? 'Admin user'
                          : 'Normal user'}
                    </span>
                    <span className="account-email">{user.email}</span>
                    </div>
                    {isSuperAdmin && user.role !== 'super_admin' && (
                      <small className="account-access">
                        Workspace: {user.familyName || workspaces.find((item) => item.id === user.workspaceId)?.name || 'Unknown'}
                      </small>
                    )}
                    {(user.role === 'user' || user.role === 'admin') && (
                      <>
                        <small className="account-access">
                          <span className="account-access-label">Access</span>
                          <span>{(user.accessPages || [])
                            .map((page) => ACCESS_MODULES[page] || page)
                            .join(', ') || 'No page access'}</span>
                        </small>
                        <small className="account-access">
                          Family members: {familyMembers
                            .filter((member) => (user.familyMemberIds || []).includes(member.id))
                            .map((member) => `${member.firstName} ${member.lastName}`.trim())
                            .join(', ') || 'None'}
                        </small>
                        <div className="account-actions">
                          {(isSuperAdmin || user.role === 'user') && user.id !== authUser.id && (
                            <>
                              <ActionIconButton
                                action="edit"
                                label={`Edit ${user.email}`}
                                disabled={deletingUserId !== null}
                                onClick={() => startEditing(user)}
                              />
                              <ActionIconButton
                                action="delete"
                                label={`Delete ${user.email}`}
                                disabled={deletingUserId !== null}
                                status={deletingUserId === user.id ? 'Deleting…' : undefined}
                                onClick={() => handleDelete(user)}
                              />
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={searchTerm && users.length ? '⌕' : '♙'} color={searchTerm && users.length ? 'gray' : ACCOUNTS_ICON_COLOR}
            title={searchTerm && users.length ? 'No accounts match your search.' : 'No accounts found.'} />
        )}
        </div>
        </section>
      )}
      {confirmDialog}
    </section>
  );
});

export default AccountManagement;
