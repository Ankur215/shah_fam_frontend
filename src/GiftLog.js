import { useEffect, useMemo, useState } from 'react';
import './GiftLog.css';
import './Giving.css';
import { API_URL, apiJson } from './api';
import useGivingFamilyMembers from './useGivingFamilyMembers';
import FormDialog from './FormDialog';
import { formatDate as formatGiftDate, localDateString as getLocalDateString } from './dates';
import { downloadCsv } from './csv';
import { RECIPIENT_TYPES, currentYear, occasionIcon, recipientColor, searchText } from './giving';
import MemberChipPicker from './MemberChipPicker';
import { memberFullName } from './members';
import { CurrencyField, formatMoney, formatTotals, lastUsedCurrency, rememberCurrency } from './money';
import { AddIcon, DownloadIcon } from './icons';
import ShareDialog from './Sharing';
import { VisibilityField, VisibilityTag, visibilityFromForm } from './GivingSharing';

const GIFTS_ENDPOINT = `${API_URL}/api/gifts`;

const DIRECTIONS = ['Given', 'Received'];

function categoryTotal(gifts) {
  const totals = formatTotals(gifts);
  return totals ? `Total: ${totals}` : 'No amounts recorded';
}

function memberNames(ids, familyMembers) {
  return (ids || []).map((id) => familyMembers.find((member) => member.id === id))
    .filter(Boolean).map(memberFullName);
}

function GiftEntry({
  gift,
  familyMembers,
  onEdit,
  onDelete,
  onShare,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
  canReorder,
  isBusy,
}) {
  const label = gift.occasion || gift.giftName;
  const moveLabel = gift.occasion ? `${gift.occasion} gift` : gift.giftName;
  const members = memberNames(gift.familyMemberIds, familyMembers);
  const reorderHint = canReorder ? undefined : 'Clear search and filters to reorder';

  return (
    <article className="gift-record">
      <span className="gift-record-icon" aria-hidden="true">{occasionIcon(gift.occasion, gift.giftName)}</span>
      <div className="gift-record-body">
        <div className="gift-record-top">
          <div className="gift-record-heading">
            <h4>{gift.giftName}</h4>
            <time dateTime={gift.dateGiven}>{formatGiftDate(gift.dateGiven)}</time>
            <VisibilityTag record={gift} />
          </div>
          <div className="gift-record-actions">
            <button
              className="member-move-button"
              type="button"
              disabled={isBusy || !canReorder || !canMoveUp}
              title={reorderHint}
              aria-label={`Move ${moveLabel} for ${gift.recipientName} up`}
              onClick={onMoveUp}
            >
              ↑
            </button>
            <button
              className="member-move-button"
              type="button"
              disabled={isBusy || !canReorder || !canMoveDown}
              title={reorderHint}
              aria-label={`Move ${moveLabel} for ${gift.recipientName} down`}
              onClick={onMoveDown}
            >
              ↓
            </button>
            {gift.isOwner && <button
              className="gift-edit-button"
              type="button"
              disabled={isBusy}
              aria-label={`Share ${label} gift for ${gift.recipientName}`}
              onClick={onShare}
            >
              Share
            </button>}
            {gift.access === 'edit' && <>
            <button
              className="gift-edit-button"
              type="button"
              disabled={isBusy}
              aria-label={`Edit ${label} gift for ${gift.recipientName}`}
              onClick={onEdit}
            >
              Edit
            </button>
            <button
              className="gift-delete-button"
              type="button"
              disabled={isBusy}
              aria-label={`Delete ${label} gift for ${gift.recipientName}`}
              onClick={onDelete}
            >
              Delete
            </button>
            </>}
          </div>
        </div>
        {(gift.occasion || gift.amount || members.length > 0) && <div className="gift-record-details">
          {gift.occasion && <span className="gift-record-occasion">{gift.occasion}</span>}
          {gift.amount && (
            <span className="gift-record-amount">{formatMoney(gift.amount, gift.currency)}</span>
          )}
          {members.length > 0 && <span className="gift-record-members">With {members.join(', ')}</span>}
        </div>}
        {gift.notes && <p className="gift-notes">{gift.notes}</p>}
      </div>
    </article>
  );
}

function GiftLog({
  familyMembers = [], loadFamilyMembers = false, hidden = false, searchRequest = null,
}) {
  const [gifts, setGifts] = useState([]);
  const [assignedFamilyMembers, familyMemberError] = useGivingFamilyMembers(
    `${GIFTS_ENDPOINT}/family-members`, loadFamilyMembers, 'gift records'
  );
  const [editingGift, setEditingGift] = useState(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [sharingGift, setSharingGift] = useState(null);
  const [selectedFamilyMemberIds, setSelectedFamilyMemberIds] = useState([]);
  const [giftDirection, setGiftDirection] = useState('Given');
  const [expandedGroups, setExpandedGroups] = useState({});
  const [expandedCategories, setExpandedCategories] = useState({});
  const [groupSearch, setGroupSearch] = useState('');
  const [directionFilter, setDirectionFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [isLoading, setIsLoading] = useState(true);
  // Opened from the search across sections: show that search, unfiltered.
  useEffect(() => {
    if (!searchRequest) return;
    setGroupSearch(searchRequest.query);
    setDirectionFilter('All');
    setTypeFilter('All');
  }, [searchRequest]);
  const [isSaving, setIsSaving] = useState(false);
  const [isReordering, setIsReordering] = useState(false);
  const [deletingGiftId, setDeletingGiftId] = useState(null);
  const [error, setError] = useState('');
  const [isLoadError, setIsLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const giftFamilyMembers = loadFamilyMembers
    ? assignedFamilyMembers
    : familyMembers;

  function closeGiftForm() {
    setIsFormOpen(false);
    setEditingGift(null);
    setSelectedFamilyMemberIds([]);
    setGiftDirection('Given');
    if (!isLoadError) setError('');
  }

  useEffect(() => {
    let isCurrent = true;

    async function loadGifts() {
      setIsLoading(true);
      setError('');
      setIsLoadError(false);
      try {
        const data = await apiJson(GIFTS_ENDPOINT);
        if (!Array.isArray(data)) {
          throw new Error('The server returned an unexpected gifts response.');
        }
        if (isCurrent) setGifts(data);
      } catch (loadError) {
        console.error('Could not load gifts from the API.', loadError);
        if (isCurrent) {
          setError(
            `Could not load gifts. ${loadError.message || 'Check that the API is running.'}`
          );
          setIsLoadError(true);
        }
      } finally {
        if (isCurrent) setIsLoading(false);
      }
    }

    loadGifts();
    return () => {
      isCurrent = false;
    };
  }, [loadAttempt]);

  async function saveGift(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const gift = {
      recipientName: String(formData.get('recipientName') || '').trim(),
      recipientType: formData.get('recipientType'),
      direction: formData.get('direction'),
      giftName: String(formData.get('giftName') || '').trim(),
      occasion: String(formData.get('occasion') || '').trim(),
      dateGiven: formData.get('dateGiven'),
      amount: formData.get('amount') || '',
      currency: String(formData.get('currency') || '').trim().toUpperCase(),
      notes: String(formData.get('notes') || '').trim(),
      familyMemberIds: selectedFamilyMemberIds,
      ...visibilityFromForm(formData),
    };
    rememberCurrency(gift.currency);

    setIsSaving(true);
    setError('');
    try {
      const savedGift = await apiJson(
        editingGift ? `${GIFTS_ENDPOINT}/${editingGift.id}` : GIFTS_ENDPOINT,
        {
          method: editingGift ? 'PUT' : 'POST',
          body: JSON.stringify(gift),
        }
      );
      const savedRecipientKey = savedGift.recipientName.trim().toLocaleLowerCase();
      setExpandedGroups((currentGroups) => ({
        ...currentGroups,
        [savedRecipientKey]: true,
      }));
      setGifts((currentGifts) =>
        editingGift
          ? currentGifts.map((currentGift) =>
              currentGift.id === savedGift.id ? savedGift : currentGift
            )
          : [savedGift, ...currentGifts]
      );
      if (!editingGift) form.reset();
      setEditingGift(null);
      setSelectedFamilyMemberIds([]);
      setGiftDirection('Given');
      setIsFormOpen(false);
    } catch (saveError) {
      console.error(
        `Could not ${editingGift ? 'update' : 'save'} a gift through the API.`,
        saveError
      );
      setError(
        `Could not ${editingGift ? 'update' : 'save'} gift. ${saveError.message || 'Check that the API and database are available.'}`
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteGift(gift) {
    const description = [gift.occasion, gift.giftName].filter(Boolean).join(' — ');
    if (!window.confirm(`Delete “${description}” for ${gift.recipientName}? This cannot be undone.`)) {
      return;
    }

    setDeletingGiftId(gift.id);
    setError('');
    try {
      await apiJson(`${GIFTS_ENDPOINT}/${gift.id}`, {
        method: 'DELETE',
      });
      setGifts((currentGifts) =>
        currentGifts.filter((currentGift) => currentGift.id !== gift.id)
      );
      if (editingGift?.id === gift.id) {
        setEditingGift(null);
        setSelectedFamilyMemberIds([]);
        setGiftDirection('Given');
      }
    } catch (deleteError) {
      console.error('Could not delete a gift through the API.', deleteError);
      setError(
        `Could not delete gift. ${deleteError.message || 'Check that the API and database are available.'}`
      );
    } finally {
      setDeletingGiftId(null);
    }
  }

  async function moveGift(categoryGifts, index, offset) {
    if (isReordering) return;
    const destination = index + offset;
    if (destination < 0 || destination >= categoryGifts.length) return;

    const previousGifts = gifts;
    const reorderedCategory = [...categoryGifts];
    [reorderedCategory[index], reorderedCategory[destination]] = [
      reorderedCategory[destination],
      reorderedCategory[index],
    ];
    const categoryIds = new Set(categoryGifts.map((gift) => gift.id));
    let categoryIndex = 0;
    const reorderedGifts = gifts.map((gift) =>
      categoryIds.has(gift.id) ? reorderedCategory[categoryIndex++] : gift
    );
    setGifts(reorderedGifts);
    setIsReordering(true);
    setError('');

    try {
      const savedGifts = await apiJson(`${GIFTS_ENDPOINT}/order`, {
        method: 'PUT',
        body: JSON.stringify({ giftIds: reorderedGifts.map((gift) => gift.id) }),
      });
      if (!Array.isArray(savedGifts)) {
        throw new Error('The server returned an unexpected gifts order response.');
      }
      setGifts(savedGifts);
    } catch (reorderError) {
      console.error('Could not reorder gifts through the API.', reorderError);
      setGifts(previousGifts);
      setError(
        `Could not reorder gifts. ${reorderError.message || 'Check that the API and database are available.'}`
      );
    } finally {
      setIsReordering(false);
    }
  }

  const normalizedSearch = groupSearch.trim().toLocaleLowerCase();
  const isFiltered = Boolean(normalizedSearch) || directionFilter !== 'All' || typeFilter !== 'All';
  const filteredGifts = useMemo(() => gifts.filter((gift) =>
    (directionFilter === 'All' || (gift.direction || 'Given') === directionFilter)
    && (typeFilter === 'All' || gift.recipientType === typeFilter)
    && (!normalizedSearch || searchText(
      gift.recipientName, gift.giftName, gift.occasion, gift.notes,
      ...memberNames(gift.familyMemberIds, giftFamilyMembers)
    ).includes(normalizedSearch))
  ), [gifts, directionFilter, typeFilter, normalizedSearch, giftFamilyMembers]);
  const recipientGroups = useMemo(() => {
    const groups = new Map();
    filteredGifts.forEach((gift) => {
      const key = gift.recipientName.trim().toLocaleLowerCase();
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          name: gift.recipientName,
          recipientType: gift.recipientType,
          gifts: [],
        });
      }
      groups.get(key).gifts.push(gift);
    });
    return [...groups.values()].sort((first, second) =>
      first.name.localeCompare(second.name)
    );
  }, [filteredGifts]);
  const givenGifts = gifts.filter((gift) => (gift.direction || 'Given') === 'Given');
  const receivedGifts = gifts.filter((gift) => gift.direction === 'Received');
  const thisYearCount = gifts.filter((gift) => gift.dateGiven?.startsWith(currentYear())).length;
  const busy = isSaving || isReordering || deletingGiftId !== null;

  function exportGifts() {
    downloadCsv(`gifts-${getLocalDateString()}.csv`,
      ['Date', 'Direction', 'Person', 'They are my', 'Gift', 'Occasion', 'Amount', 'Currency', 'Family members', 'Notes'],
      filteredGifts.map((gift) => [
        gift.dateGiven, gift.direction || 'Given', gift.recipientName, gift.recipientType, gift.giftName,
        gift.occasion, gift.amount, gift.currency,
        memberNames(gift.familyMemberIds, giftFamilyMembers).join('; '), gift.notes,
      ]));
  }

  const stats = [
    { label: 'GIVEN', icon: '↗', color: 'orange', count: givenGifts.length, detail: formatTotals(givenGifts) },
    { label: 'RECEIVED', icon: '↙', color: 'teal', count: receivedGifts.length, detail: formatTotals(receivedGifts) },
    { label: `THIS YEAR (${currentYear()})`, icon: '✦', color: 'rose', count: thisYearCount, detail: '' },
  ];

  return (
    <section className="gift-page" aria-label="Gifts" hidden={hidden}>
      <div className="gift-stats">
        {stats.map((stat) => (
          <div className="gift-stat-card" key={stat.label}>
            <span className={`gift-stat-icon icon-badge icon-badge-${stat.color}`} aria-hidden="true">{stat.icon}</span>
            <div>
              <span className="summary-label">{stat.label}</span>
              <strong>{stat.count}</strong>
              <small>{stat.detail || (stat.count === 1 ? 'gift' : 'gifts')}</small>
            </div>
          </div>
        ))}
      </div>

      {error && !isLoadError && !isFormOpen && (
        <div className="error-message" role="alert">{error}</div>
      )}
      <div className="gift-layout">
        {isFormOpen && (
        <FormDialog
          title={editingGift ? 'Edit gift' : 'Record a gift'}
          description={editingGift
            ? 'Update the details and save your changes.'
            : 'Capture who it was for and the occasion.'}
          onClose={closeGiftForm}
          isBusy={isSaving}
        >
        <form
          className="gift-form-card"
          key={editingGift?.id || 'new-gift'}
          onSubmit={saveGift}
        >
          {familyMemberError && (
            <p className="gift-error" role="alert">{familyMemberError}</p>
          )}
          <div className="gift-form-grid">
            <h3 className="gift-form-section-heading gift-form-full">Gift details</h3>
            <label>
              <span>Direction</span>
              <select
                name="direction"
                value={giftDirection}
                onChange={(event) => setGiftDirection(event.target.value)}
              >
                <option value="Given">Given (we gave)</option>
                <option value="Received">Received (we got)</option>
              </select>
            </label>
            <label>
              <span>They’re my</span>
              <select
                name="recipientType"
                defaultValue={editingGift?.recipientType || 'Family'}
              >
                {RECIPIENT_TYPES.map((type) => <option key={type.value}>{type.value}</option>)}
              </select>
            </label>
            <label className="gift-form-full">
              <span>{giftDirection === 'Received' ? 'From' : 'To'} <span className="required-mark">*</span></span>
              <input
                name="recipientName"
                required
                maxLength="100"
                autoComplete="name"
                placeholder="Person’s name"
                list={giftFamilyMembers.length ? 'gift-family-members' : undefined}
                defaultValue={editingGift?.recipientName || ''}
              />
              {giftFamilyMembers.length > 0 && (
                <datalist id="gift-family-members">
                  {giftFamilyMembers.map((member) => (
                    <option
                      key={member.id}
                      value={memberFullName(member)}
                    />
                  ))}
                </datalist>
              )}
            </label>
            <label>
              <span>Gift <span className="required-mark">*</span></span>
              <input
                name="giftName"
                required
                maxLength="150"
                placeholder="What was given?"
                defaultValue={editingGift?.giftName || ''}
              />
            </label>
            <label>
              <span>Gift date <span className="required-mark">*</span></span>
              <input
                name="dateGiven"
                type="date"
                required
                max={getLocalDateString()}
                defaultValue={editingGift?.dateGiven || getLocalDateString()}
              />
            </label>
            <h3 className="gift-form-section-heading gift-form-full">
              Additional details <span>Optional</span>
            </h3>
            <label className="gift-form-full">
              <span>Occasion</span>
              <input
                name="occasion"
                maxLength="100"
                placeholder="Birthday, wedding, just because…"
                defaultValue={editingGift?.occasion || ''}
              />
            </label>
            <label>
              <span>Amount</span>
              <input
                name="amount"
                type="number"
                min="0"
                max="99999999.99"
                step="0.01"
                placeholder="Optional"
                defaultValue={editingGift?.amount || ''}
              />
            </label>
            <CurrencyField id="gift-currency"
              defaultValue={editingGift ? editingGift.currency || '' : lastUsedCurrency()} />
            <label className="gift-form-full">
              <span>Details or note</span>
              <textarea
                name="notes"
                rows="3"
                maxLength="2000"
                placeholder="Add a memory, message, or any other details…"
                defaultValue={editingGift?.notes || ''}
              />
            </label>
            <VisibilityField record={editingGift} noun="gift" className="gift-form-full" />
            <MemberChipPicker
              className="gift-form-full"
              legend="Family members for this gift"
              help={`Who this gift is for or from. When it is shown to the whole family, only people who can see one of these members see it.${
                editingGift?.hasOtherFamilyMembers ? ' Members you cannot access stay linked.' : ''}`}
              addLabel="Add a family member"
              members={giftFamilyMembers}
              value={selectedFamilyMemberIds}
              onChange={setSelectedFamilyMemberIds}
            />
          </div>

          {error && !isLoadError && (
            <div className="error-message" role="alert">{error}</div>
          )}

          <div className="gift-form-actions">
            <span>
              {editingGift ? 'Editing a saved entry.' : 'Fields marked * are required.'}
            </span>
            <div className="gift-form-buttons">
                <button
                  className="cancel-button"
                  type="button"
                  disabled={busy}
                  onClick={closeGiftForm}
                >
                  Cancel
                </button>
              <button
                className="primary-button"
                type="submit"
                disabled={busy}
              >
                {isSaving
                  ? 'Saving…'
                  : editingGift
                    ? 'Save changes'
                    : 'Save gift'}
              </button>
            </div>
          </div>
        </form>
        </FormDialog>
        )}

        <section className="giving-list-section gift-history-card" aria-labelledby="gift-history-heading">
          <h2 id="gift-history-heading" className="visually-hidden">Gifts by person</h2>
          <div className="members-panel nr-search-panel giving-list-toolbar">
            <div className="member-toolbar nr-search-toolbar giving-toolbar">
              <label className="search-box">
                <span className="search-icon" aria-hidden="true">⌕</span>
                <span className="visually-hidden">Search gifts</span>
                <input
                  type="search"
                  placeholder="Search people, gifts, occasions…"
                  value={groupSearch}
                  onChange={(event) => setGroupSearch(event.target.value)}
                />
              </label>
              <div className="giving-filters">
                <div className="giving-chips" role="group" aria-label="Show gifts">
                  {['All', ...DIRECTIONS].map((value) => (
                    <button type="button" key={value} aria-pressed={directionFilter === value}
                      className={`giving-chip${directionFilter === value ? ' giving-chip-active' : ''}`}
                      onClick={() => setDirectionFilter(value)}>
                      {value === 'Given' ? '↗ ' : value === 'Received' ? '↙ ' : ''}{value}
                    </button>
                  ))}
                </div>
                <select className="giving-select" aria-label="Filter by who they are" value={typeFilter}
                  onChange={(event) => setTypeFilter(event.target.value)}>
                  <option value="All">Everyone</option>
                  {RECIPIENT_TYPES.map((type) => <option key={type.value} value={type.value}>{type.plural}</option>)}
                </select>
              </div>
              <div className="nr-search-actions">
                <span className="member-count">
                  {recipientGroups.length} {recipientGroups.length === 1 ? 'person' : 'people'}
                </span>
                <button className="secondary-button" type="button" aria-label="Export gifts as CSV"
                  disabled={!filteredGifts.length} onClick={exportGifts}>
                  <DownloadIcon />Export
                </button>
                <button aria-label="Record a gift"
                  className="primary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    closeGiftForm();
                    setIsFormOpen(true);
                  }}
                >
                  <AddIcon />Gift
                </button>
              </div>
            </div>
          </div>

          <div className="members-panel giving-list-panel">

          {error && isLoadError && (
            <div className="error-message" role="alert">
              <span>{error}</span>
              {!isLoading && (
                <button
                  className="retry-button"
                  type="button"
                  onClick={() => setLoadAttempt((attempt) => attempt + 1)}
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {isLoading ? (
            <div className="gift-empty-state" role="status">Loading your gift journal…</div>
          ) : isLoadError ? (
            <div className="gift-empty-state">Your gift journal is unavailable right now.</div>
          ) : gifts.length > 0 ? (
            <>
              {recipientGroups.length > 0 ? (
                <div className="gift-groups">
                  {recipientGroups.map((group) => {
                    // Searching or filtering opens the matching people.
                    const isExpanded = expandedGroups[group.key] ?? isFiltered;
                    const panelId = `gift-group-${group.gifts[0].id}`;
                    const categories = DIRECTIONS
                      .filter((direction) => directionFilter === 'All' || direction === directionFilter)
                      .map((direction) => ({
                        direction,
                        gifts: group.gifts.filter(
                          (gift) => (gift.direction || 'Given') === direction
                        ),
                      }));
                    const directionSummary = categories
                      .filter((category) => category.gifts.length > 0)
                      .map((category) =>
                        `${category.gifts.length} ${category.direction.toLowerCase()}`
                      )
                      .join(' · ');
                    return (
                      <section className="gift-group" key={group.key}>
                        <button
                          className="gift-group-toggle"
                          type="button"
                          aria-expanded={isExpanded}
                          aria-controls={panelId}
                          onClick={() =>
                            setExpandedGroups((currentGroups) => ({
                              ...currentGroups,
                              [group.key]: !isExpanded,
                            }))
                          }
                        >
                          <span className={`gift-group-avatar icon-badge icon-badge-${recipientColor(group.recipientType)}`}
                            aria-hidden="true">
                            {group.name.slice(0, 1).toLocaleUpperCase()}
                          </span>
                          <span className="gift-group-summary">
                            <strong>{group.name}</strong>
                            <span>
                              {group.recipientType} · {directionSummary}
                            </span>
                          </span>
                          <span className="gift-group-action">
                            {isExpanded ? 'Hide gifts' : 'View gifts'}
                            <span aria-hidden="true">{isExpanded ? '−' : '+'}</span>
                          </span>
                        </button>
                        <div
                          className={`gift-group-records${categories.length === 1 ? ' gift-group-records-single' : ''}`}
                          id={panelId}
                          hidden={!isExpanded}
                        >
                          {categories.map((category) => {
                            const categoryKey = `${group.key}:${category.direction}`;
                            const categoryPanelId = `${panelId}-${category.direction.toLowerCase()}-records`;
                            const isCategoryExpanded =
                              expandedCategories[categoryKey] !== false;

                            return (
                              <section
                                className="gift-direction-group"
                                key={category.direction}
                                aria-labelledby={`${panelId}-${category.direction.toLowerCase()}`}
                              >
                                <button
                                  className="gift-direction-toggle"
                                  type="button"
                                  aria-expanded={isCategoryExpanded}
                                  aria-controls={categoryPanelId}
                                  onClick={() =>
                                    setExpandedCategories((currentCategories) => ({
                                      ...currentCategories,
                                      [categoryKey]: !isCategoryExpanded,
                                    }))
                                  }
                                >
                                  <span
                                    className="gift-direction-title"
                                    id={`${panelId}-${category.direction.toLowerCase()}`}
                                    role="heading"
                                    aria-level="3"
                                  >
                                    {category.direction}
                                  </span>
                                  <span className="gift-direction-metrics">
                                    <span className="gift-direction-count">
                                      {category.gifts.length}{' '}
                                      {category.gifts.length === 1 ? 'gift' : 'gifts'}
                                    </span>
                                    <span className="gift-direction-total">
                                      {categoryTotal(category.gifts)}
                                    </span>
                                    <span className="gift-direction-chevron" aria-hidden="true">
                                      {isCategoryExpanded ? '−' : '+'}
                                    </span>
                                  </span>
                                </button>
                                <div id={categoryPanelId} hidden={!isCategoryExpanded}>
                                  {category.gifts.length > 0 ? (
                                    category.gifts.map((gift, index) => (
                                      <GiftEntry
                                        key={gift.id}
                                        gift={gift}
                                        familyMembers={giftFamilyMembers}
                                        isBusy={busy}
                                        canReorder={!isFiltered}
                                        canMoveUp={index > 0}
                                        canMoveDown={index < category.gifts.length - 1}
                                        onMoveUp={() => moveGift(category.gifts, index, -1)}
                                        onMoveDown={() => moveGift(category.gifts, index, 1)}
                                        onShare={() => setSharingGift(gift)}
                                        onEdit={() => {
                                          setEditingGift(gift);
                                          setSelectedFamilyMemberIds(gift.familyMemberIds || []);
                                          setGiftDirection(gift.direction || 'Given');
                                          setError('');
                                          setIsFormOpen(true);
                                        }}
                                        onDelete={() => deleteGift(gift)}
                                      />
                                    ))
                                  ) : (
                                    <p className="gift-direction-empty">
                                      {category.direction === 'Given'
                                        ? 'No gifts given to this person yet.'
                                        : 'No gifts received from this person yet.'}
                                    </p>
                                  )}
                                </div>
                              </section>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>
              ) : (
                <div className="gift-empty-state">
                  <span className="gift-empty-icon icon-badge icon-badge-gray" aria-hidden="true">⌕</span>
                  <h3>No gifts found</h3>
                  <p>Try another name, gift, or occasion, or clear the filters.</p>
                </div>
              )}
            </>
          ) : (
            <div className="gift-empty-state">
              <span className="gift-empty-icon icon-badge icon-badge-orange" aria-hidden="true">🎁</span>
              <h3>No gifts logged yet</h3>
              <p>Your thoughtful moments will be kept here.</p>
            </div>
          )}
          </div>
        </section>
      </div>
      {sharingGift && <ShareDialog module="gift" itemType="item" item={sharingGift}
        title={`Share ${sharingGift.giftName}`}
        onClose={() => { setSharingGift(null); setLoadAttempt((attempt) => attempt + 1); }} />}
    </section>
  );
}

export default GiftLog;
