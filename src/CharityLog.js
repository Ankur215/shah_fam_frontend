import { useEffect, useMemo, useState } from 'react';
import './CharityLog.css';
import './Giving.css';
import { API_URL, apiJson } from './api';
import useGivingFamilyMembers from './useGivingFamilyMembers';
import FormDialog from './FormDialog';
import { formatDate, localDateString as getLocalDateString } from './dates';
import { downloadCsv } from './csv';
import { WORK_TYPES, searchText, workType, yearsOf } from './giving';
import MemberChipPicker from './MemberChipPicker';
import { memberFullName } from './members';
import { CurrencyField, formatMoney, formatTotals, lastUsedCurrency, rememberCurrency } from './money';
import { AddIcon, DownloadIcon } from './icons';
import ShareDialog from './Sharing';
import { VisibilityField, VisibilityTag, visibilityFromForm } from './GivingSharing';

const CHARITY_ENDPOINT = `${API_URL}/api/charity-records`;

function sortRecords(records) {
  return [...records].sort(
    (first, second) => {
      const firstOrder = Number(first.sortOrder);
      const secondOrder = Number(second.sortOrder);
      const normalizedFirstOrder = Number.isFinite(firstOrder)
        ? firstOrder
        : Number.MAX_SAFE_INTEGER;
      const normalizedSecondOrder = Number.isFinite(secondOrder)
        ? secondOrder
        : Number.MAX_SAFE_INTEGER;
      return (
        normalizedFirstOrder - normalizedSecondOrder ||
        second.datePerformed.localeCompare(first.datePerformed) ||
        second.id - first.id
      );
    }
  );
}

function memberNames(ids, familyMembers) {
  return (ids || []).map((id) => {
    const member = familyMembers.find((item) => item.id === id);
    return member ? memberFullName(member) : 'Linked family member';
  });
}

function formatHours(hours) {
  const value = Number(hours);
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${value === 1 ? 'hour' : 'hours'}`;
}

function CharityRecordEntry({
  record,
  familyMembers,
  index,
  recordCount,
  onMoveUp,
  onMoveDown,
  onEdit,
  onDelete,
  onShare,
  canReorder,
  isBusy,
}) {
  const type = workType(record.workType);
  const members = memberNames(record.familyMemberIds, familyMembers);
  return (
    <article className="charity-record">
      <span className={`charity-record-icon icon-badge icon-badge-${type.color}`} aria-hidden="true">{type.icon}</span>
      <div className="charity-record-body">
        <header className="charity-record-top">
          <div>
            <h3 className="charity-record-organization">{record.organization}</h3>
            <div className="charity-record-meta">
              <time dateTime={record.datePerformed}>{formatDate(record.datePerformed)}</time>
              <span className="charity-record-type">{record.workType}</span>
              <VisibilityTag record={record} />
            </div>
          </div>
          <div className="charity-record-actions">
            <button
              className="member-move-button"
              type="button"
              disabled={isBusy || !canReorder || index === 0}
              aria-label={`Move ${record.activity} up`}
              title={canReorder ? 'Move record up' : 'Clear search and filters to reorder records'}
              onClick={onMoveUp}
            >
              ↑
            </button>
            <button
              className="member-move-button"
              type="button"
              disabled={isBusy || !canReorder || index === recordCount - 1}
              aria-label={`Move ${record.activity} down`}
              title={canReorder ? 'Move record down' : 'Clear search and filters to reorder records'}
              onClick={onMoveDown}
            >
              ↓
            </button>
            {record.isOwner && <button
              className="charity-edit-button"
              type="button"
              disabled={isBusy}
              aria-label={`Share ${record.activity} at ${record.organization}`}
              onClick={onShare}
            >
              Share
            </button>}
            {record.access === 'edit' && <>
            <button
              className="charity-edit-button"
              type="button"
              disabled={isBusy}
              aria-label={`Edit ${record.activity} at ${record.organization}`}
              onClick={onEdit}
            >
              Edit
            </button>
            <button
              className="charity-delete-button"
              type="button"
              disabled={isBusy}
              aria-label={`Delete ${record.activity} at ${record.organization}`}
              onClick={onDelete}
            >
              Delete
            </button>
            </>}
          </div>
        </header>
        <p className="charity-record-activity">{record.activity}</p>
        {(record.amount || record.volunteerHours || members.length > 0) && (
          <div className="charity-record-metrics">
            {record.amount && (
              <span><span className="charity-metric-icon" aria-hidden="true">💰</span>{formatMoney(record.amount, record.currency)}</span>
            )}
            {record.volunteerHours && (
              <span><span className="charity-metric-icon" aria-hidden="true">⏱</span>{formatHours(record.volunteerHours)}</span>
            )}
            {members.length > 0 && (
              <span><span className="charity-metric-icon" aria-hidden="true">👪</span>{members.join(', ')}</span>
            )}
          </div>
        )}
        {record.notes && <p className="charity-record-notes">{record.notes}</p>}
      </div>
    </article>
  );
}

function CharityLog({
  familyMembers = [], loadFamilyMembers = false, hidden = false, searchRequest = null,
}) {
  const [records, setRecords] = useState([]);
  const [assignedFamilyMembers, familyMemberError] = useGivingFamilyMembers(
    `${CHARITY_ENDPOINT}/family-members`, loadFamilyMembers, 'charity records'
  );
  const [editingRecord, setEditingRecord] = useState(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [sharingRecord, setSharingRecord] = useState(null);
  const [selectedFamilyMemberIds, setSelectedFamilyMemberIds] = useState([]);
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  // Opened from the search across sections: show that search, unfiltered.
  useEffect(() => {
    if (!searchRequest) return;
    setSearch(searchRequest.query);
    setYearFilter('All');
    setTypeFilter('All');
  }, [searchRequest]);
  const [isReordering, setIsReordering] = useState(false);
  const [deletingRecordId, setDeletingRecordId] = useState(null);
  const [error, setError] = useState('');
  const [isLoadError, setIsLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const charityFamilyMembers = loadFamilyMembers ? assignedFamilyMembers : familyMembers;

  function closeCharityForm() {
    setIsFormOpen(false);
    setEditingRecord(null);
    setSelectedFamilyMemberIds([]);
    if (!isLoadError) setError('');
  }

  useEffect(() => {
    let isCurrent = true;

    async function loadRecords() {
      setIsLoading(true);
      setError('');
      setIsLoadError(false);
      try {
        const data = await apiJson(CHARITY_ENDPOINT);
        if (!Array.isArray(data)) {
          throw new Error('The server returned an unexpected charity records response.');
        }
        if (isCurrent) setRecords(sortRecords(data));
      } catch (loadError) {
        console.error('Could not load charity records from the API.', loadError);
        if (isCurrent) {
          setError(
            `Could not load charity records. ${loadError.message || 'Check that the API is running.'}`
          );
          setIsLoadError(true);
        }
      } finally {
        if (isCurrent) setIsLoading(false);
      }
    }

    loadRecords();
    return () => {
      isCurrent = false;
    };
  }, [loadAttempt]);

  async function saveRecord(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const record = {
      organization: String(formData.get('organization') || '').trim(),
      workType: formData.get('workType'),
      activity: String(formData.get('activity') || '').trim(),
      datePerformed: formData.get('datePerformed'),
      amount: formData.get('amount') || '',
      currency: String(formData.get('currency') || '').trim().toUpperCase(),
      volunteerHours: formData.get('volunteerHours') || '',
      notes: String(formData.get('notes') || '').trim(),
      ...visibilityFromForm(formData),
    };
    rememberCurrency(record.currency);
    if (
      selectedFamilyMemberIds.length !== (editingRecord?.familyMemberIds || []).length ||
      selectedFamilyMemberIds.some((id) => !(editingRecord?.familyMemberIds || []).includes(id))
    ) {
      record.familyMemberIds = selectedFamilyMemberIds;
    }

    setIsSaving(true);
    setError('');
    try {
      const savedRecord = await apiJson(
        editingRecord
          ? `${CHARITY_ENDPOINT}/${editingRecord.id}`
          : CHARITY_ENDPOINT,
        {
          method: editingRecord ? 'PUT' : 'POST',
          body: JSON.stringify(record),
        }
      );
      setRecords((currentRecords) => {
        if (editingRecord) {
          return sortRecords(
            currentRecords.map((currentRecord) =>
              currentRecord.id === savedRecord.id ? savedRecord : currentRecord
            )
          );
        }
        return [savedRecord, ...currentRecords].map((record, sortOrder) => ({
          ...record,
          sortOrder,
        }));
      });
      if (!editingRecord) form.reset();
      setEditingRecord(null);
      setSelectedFamilyMemberIds([]);
      setIsFormOpen(false);
    } catch (saveError) {
      console.error('Could not save charity through the API.', saveError);
      setError(
        `Could not ${editingRecord ? 'update' : 'save'} charity. ${saveError.message || 'Check that the API and database are available.'}`
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteRecord(record) {
    if (
      !window.confirm(
        `Delete “${record.activity}” for ${record.organization}? This cannot be undone.`
      )
    ) {
      return;
    }

    setDeletingRecordId(record.id);
    setError('');
    try {
      await apiJson(`${CHARITY_ENDPOINT}/${record.id}`, {
        method: 'DELETE',
      });
      setRecords((currentRecords) =>
        currentRecords.filter((currentRecord) => currentRecord.id !== record.id)
      );
      if (editingRecord?.id === record.id) setEditingRecord(null);
    } catch (deleteError) {
      console.error('Could not delete charity through the API.', deleteError);
      setError(
        `Could not delete charity. ${deleteError.message || 'Check that the API and database are available.'}`
      );
    } finally {
      setDeletingRecordId(null);
    }
  }

  async function moveRecord(index, offset) {
    const targetIndex = index + offset;
    if (
      isReordering ||
      isFiltered ||
      targetIndex < 0 ||
      targetIndex >= records.length
    ) {
      return;
    }

    const previousRecords = records;
    const reorderedRecords = [...records];
    const [movedRecord] = reorderedRecords.splice(index, 1);
    reorderedRecords.splice(targetIndex, 0, movedRecord);
    setRecords(reorderedRecords);
    setIsReordering(true);
    setError('');

    try {
      const savedRecords = await apiJson(`${CHARITY_ENDPOINT}/order`, {
        method: 'PUT',
        body: JSON.stringify({ recordIds: reorderedRecords.map((record) => record.id) }),
      });
      if (!Array.isArray(savedRecords)) {
        throw new Error('The server returned an unexpected charity record order.');
      }
      setRecords(sortRecords(savedRecords));
    } catch (reorderError) {
      console.error('Could not reorder charity records through the API.', reorderError);
      setRecords(previousRecords);
      setError(
        `Could not reorder charity records. ${reorderError.message || 'Check that the API and database are available.'}`
      );
    } finally {
      setIsReordering(false);
    }
  }

  const normalizedSearch = search.trim().toLocaleLowerCase();
  const isFiltered = Boolean(normalizedSearch) || yearFilter !== 'All' || typeFilter !== 'All';
  const years = useMemo(() => yearsOf(records, 'datePerformed'), [records]);
  const visibleRecords = useMemo(() => records.filter((record) =>
    (yearFilter === 'All' || record.datePerformed?.startsWith(yearFilter))
    && (typeFilter === 'All' || record.workType === typeFilter)
    && (!normalizedSearch || searchText(
      record.organization, record.activity, record.workType, record.notes,
      ...memberNames(record.familyMemberIds, charityFamilyMembers)
    ).includes(normalizedSearch))
  ), [records, yearFilter, typeFilter, normalizedSearch, charityFamilyMembers]);
  const totalVolunteerHours = visibleRecords.reduce((total, record) => {
    const hours = Number(record.volunteerHours);
    return Number.isFinite(hours) && hours > 0 ? total + hours : total;
  }, 0);
  const busy = isSaving || isReordering || deletingRecordId !== null;
  const scope = yearFilter === 'All' ? '' : ` IN ${yearFilter}`;

  function exportRecords() {
    downloadCsv(`charity-${yearFilter === 'All' ? 'all' : yearFilter}-${getLocalDateString()}.csv`,
      ['Date', 'Organization', 'Activity', 'Work type', 'Amount', 'Currency', 'Volunteer hours', 'Family members', 'Notes'],
      visibleRecords.map((record) => [
        record.datePerformed, record.organization, record.activity, record.workType, record.amount,
        record.currency, record.volunteerHours,
        memberNames(record.familyMemberIds, charityFamilyMembers).join('; '), record.notes,
      ]));
  }

  return (
    <section className="charity-page" aria-label="Charity" hidden={hidden}>
      <div className="charity-summary">
        <div>
          <span className="charity-summary-icon icon-badge icon-badge-rose" aria-hidden="true">♡</span>
          <div>
            <span className="summary-label">{`RECORDS${scope || ' SAVED'}`}</span>
            <strong>{visibleRecords.length}</strong>
          </div>
        </div>
        <div>
          <span className="charity-summary-icon icon-badge icon-badge-amber" aria-hidden="true">✦</span>
          <div>
            <span className="summary-label">{`FINANCIAL SUPPORT${scope}`}</span>
            <strong>{formatTotals(visibleRecords) || 'No amounts recorded'}</strong>
          </div>
        </div>
        <div>
          <span className="charity-summary-icon icon-badge icon-badge-blue" aria-hidden="true">◷</span>
          <div>
            <span className="summary-label">{`VOLUNTEER HOURS${scope}`}</span>
            <strong>{totalVolunteerHours.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong>
          </div>
        </div>
      </div>

      {error && !isLoadError && !isFormOpen && (
        <div className="error-message" role="alert">{error}</div>
      )}
      <div className="charity-layout">
        {isFormOpen && (
        <FormDialog
          title={editingRecord ? 'Edit charity record' : 'Record charity'}
          description="Capture donations, goods, volunteering, and other contributions."
          onClose={closeCharityForm}
          isBusy={isSaving}
        >
        <form
          className="charity-form-card"
          key={editingRecord?.id || 'new-charity-record'}
          onSubmit={saveRecord}
        >
          {familyMemberError && (
            <p className="error-message" role="alert">{familyMemberError}</p>
          )}
          <div className="charity-form-grid">
            <h3 className="charity-form-section-heading charity-form-full">Contribution details</h3>
            <label className="charity-form-full">
              <span>Organization / charity <span className="required-mark">*</span></span>
              <input
                name="organization"
                required
                maxLength="150"
                placeholder="Who did your family support?"
                list={records.length ? 'charity-organizations' : undefined}
                defaultValue={editingRecord?.organization || ''}
              />
              {records.length > 0 && (
                <datalist id="charity-organizations">
                  {[...new Set(records.map((record) => record.organization))].map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              )}
            </label>
            <label className="charity-form-full">
              <span>Activity / work done <span className="required-mark">*</span></span>
              <input
                name="activity"
                required
                maxLength="200"
                placeholder="Describe the charity activity"
                defaultValue={editingRecord?.activity || ''}
              />
            </label>
            <label>
              <span>Work type <span className="required-mark">*</span></span>
              <select name="workType" required defaultValue={editingRecord?.workType || 'Donation'}>
                {WORK_TYPES.map((type) => <option key={type.value}>{type.value}</option>)}
              </select>
            </label>
            <label>
              <span>Date <span className="required-mark">*</span></span>
              <input
                name="datePerformed"
                type="date"
                required
                max={getLocalDateString()}
                defaultValue={editingRecord?.datePerformed || getLocalDateString()}
              />
            </label>
            <h3 className="charity-form-section-heading charity-form-full">
              Additional details <span>Optional</span>
            </h3>
            <label>
              <span>Amount</span>
              <input
                name="amount"
                type="number"
                min="0"
                max="99999999.99"
                step="0.01"
                placeholder="Optional"
                defaultValue={editingRecord?.amount || ''}
              />
            </label>
            <CurrencyField id="charity-currency"
              defaultValue={editingRecord ? editingRecord.currency || '' : lastUsedCurrency()} />
            <label>
              <span>Volunteer hours</span>
              <input
                name="volunteerHours"
                type="number"
                min="0"
                max="99999.99"
                step="0.25"
                placeholder="Optional"
                defaultValue={editingRecord?.volunteerHours || ''}
              />
            </label>
            <label className="charity-form-full">
              <span>Notes</span>
              <textarea
                name="notes"
                rows="3"
                maxLength="2000"
                placeholder="Add any details or a memory…"
                defaultValue={editingRecord?.notes || ''}
              />
            </label>
            <VisibilityField record={editingRecord} noun="record" className="charity-form-full" />
            <MemberChipPicker
              className="charity-form-full"
              legend="Family members for this charity record"
              help={`Who took part. When the record is shown to the whole family, only people who can see one of these members see it.${
                editingRecord?.hasOtherFamilyMembers ? ' Members you cannot access stay linked.' : ''}`}
              addLabel="Add a family member"
              members={charityFamilyMembers}
              value={selectedFamilyMemberIds}
              onChange={setSelectedFamilyMemberIds}
            />
          </div>

          {error && !isLoadError && (
            <div className="error-message" role="alert">{error}</div>
          )}

          <div className="charity-form-actions">
            <span>Fields marked * are required.</span>
            <div>
                <button
                  className="cancel-button"
                  type="button"
                  disabled={busy}
                  onClick={closeCharityForm}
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
                  : editingRecord
                    ? 'Save changes'
                    : 'Save record'}
              </button>
            </div>
          </div>
        </form>
        </FormDialog>
        )}

        <section className="giving-list-section charity-history-card" aria-labelledby="charity-history-heading">
          <h2 id="charity-history-heading" className="visually-hidden">All charity records</h2>
          <div className="members-panel nr-search-panel giving-list-toolbar">
            <div className="member-toolbar nr-search-toolbar giving-toolbar">
              <label className="search-box">
                <span className="search-icon" aria-hidden="true">⌕</span>
                <span className="visually-hidden">Search charity records</span>
                <input
                  type="search"
                  placeholder="Search organization, activity, notes…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <div className="giving-filters">
                <select className="giving-select" aria-label="Filter by year" value={yearFilter}
                  onChange={(event) => setYearFilter(event.target.value)}>
                  <option value="All">All years</option>
                  {years.map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
              </div>
              <div className="nr-search-actions">
                <span className="member-count">
                  {visibleRecords.length} {visibleRecords.length === 1 ? 'record' : 'records'}
                </span>
                <button className="secondary-button" type="button" aria-label="Export charity records as CSV"
                  disabled={!visibleRecords.length} onClick={exportRecords}>
                  <DownloadIcon />Export
                </button>
                <button aria-label="Record charity"
                  className="primary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    closeCharityForm();
                    setIsFormOpen(true);
                  }}
                >
                  <AddIcon />Charity
                </button>
              </div>
            </div>
            <div className="giving-chips giving-type-chips" role="group" aria-label="Filter by work type">
              {[{ value: 'All', icon: '' }, ...WORK_TYPES].map((type) => (
                <button type="button" key={type.value} aria-pressed={typeFilter === type.value}
                  className={`giving-chip${typeFilter === type.value ? ' giving-chip-active' : ''}`}
                  onClick={() => setTypeFilter(type.value)}>
                  {type.icon && <span aria-hidden="true">{type.icon} </span>}{type.value === 'All' ? 'All types' : type.value}
                </button>
              ))}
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
            <div className="charity-empty-state" role="status">Loading charity records…</div>
          ) : isLoadError ? (
            <div className="charity-empty-state">Charity records are unavailable right now.</div>
          ) : records.length === 0 ? (
            <div className="charity-empty-state">
              <span className="charity-empty-icon icon-badge icon-badge-rose" aria-hidden="true">♡</span>
              <h3>No charity recorded yet</h3>
              <p>Your family’s contributions will be saved here.</p>
            </div>
          ) : (
            <div className="charity-record-list">
              {visibleRecords.length > 0 ? (
                visibleRecords.map((record, index) => (
                  <CharityRecordEntry
                    key={record.id}
                    record={record}
                    familyMembers={charityFamilyMembers}
                    index={index}
                    recordCount={visibleRecords.length}
                    canReorder={!isFiltered}
                    isBusy={busy}
                    onMoveUp={() => moveRecord(index, -1)}
                    onMoveDown={() => moveRecord(index, 1)}
                    onEdit={() => {
                      setEditingRecord(record);
                      setSelectedFamilyMemberIds(record.familyMemberIds || []);
                      setError('');
                      setIsFormOpen(true);
                    }}
                    onDelete={() => deleteRecord(record)}
                    onShare={() => setSharingRecord(record)}
                  />
                ))
              ) : (
                <div className="charity-empty-state">
                  <span className="charity-empty-icon icon-badge icon-badge-gray" aria-hidden="true">⌕</span>
                  <h3>No matching records</h3>
                  <p>Try a different search, or clear the filters.</p>
                </div>
              )}
            </div>
          )}
          </div>
        </section>
      </div>
      {sharingRecord && <ShareDialog module="charity" itemType="item" item={sharingRecord}
        title={`Share ${sharingRecord.organization}`}
        onClose={() => { setSharingRecord(null); setLoadAttempt((attempt) => attempt + 1); }} />}
    </section>
  );
}

export default CharityLog;
