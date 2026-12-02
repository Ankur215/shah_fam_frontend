import { useState } from 'react';
import { localDateString as getLocalDateString } from './dates';
import { memberFullName } from './members';
import {
  COUNTRIES,
  DEFAULT_COUNTRY,
  GUJARATI_BIRTHDAY_MONTHS,
  GUJARATI_TITHI_NAMES,
  getPhoneParts,
} from './memberForm';

// Tithis offered for a paksha: Poonam ends Sud (bright half), Amas ends Vad.
function tithisForPaksha(paksha) {
  return paksha ? [...GUJARATI_TITHI_NAMES, paksha === 'Sud' ? 'Poonam' : 'Amas'] : [];
}

export const MAX_PARENTS = 2;

// Chosen people as removable chips plus an "Add…" menu. Each choice is sent
// as a hidden `name` field, so the form reads it like the old checkboxes.
function MemberLinkPicker({ name, legend, help, addLabel, candidates, initialIds, max }) {
  const [selectedIds, setSelectedIds] = useState(
    () => initialIds.filter((id) => candidates.some((member) => member.id === id))
  );
  const byId = new Map(candidates.map((member) => [member.id, member]));
  const available = candidates.filter((member) => !selectedIds.includes(member.id));
  const full = max !== undefined && selectedIds.length >= max;
  return (
    <fieldset className="member-link-picker form-full-width">
      <legend>{legend}</legend>
      <p>{help}</p>
      <div className="member-link-chosen">
        {selectedIds.map((id) => (
          <span className="member-link-chip" key={id}>
            <input type="hidden" name={name} value={id} />
            {memberFullName(byId.get(id))}
            <button type="button" aria-label={`Remove ${memberFullName(byId.get(id))} from ${legend.toLowerCase()}`}
              onClick={() => setSelectedIds((current) => current.filter((item) => item !== id))}>×</button>
          </span>
        ))}
        {!selectedIds.length && <span className="member-link-none">None chosen</span>}
        <select
          aria-label={addLabel}
          value=""
          disabled={full || !available.length}
          onChange={(event) => {
            const id = Number(event.target.value);
            if (id) setSelectedIds((current) => [...current, id]);
          }}
        >
          <option value="">{full ? `Up to ${max} chosen` : `${addLabel}…`}</option>
          {available.map((member) => (
            <option key={member.id} value={member.id}>{memberFullName(member)}</option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}

// Add/edit dialog for a family member. Render it with a `key` per member so the
// selections below reset whenever a different member is opened.
function MemberFormDialog({
  member: editingMember, draft, members, computedRelationship, isSaving, validationErrors, onSave, onClose,
}) {
  const [selectedCountry, setSelectedCountry] = useState(
    editingMember ? getPhoneParts(editingMember.phone).country : DEFAULT_COUNTRY
  );
  const [selectedPaksha, setSelectedPaksha] = useState(editingMember?.gujaratiBirthdayPaksha || '');
  const [selectedTithi, setSelectedTithi] = useState(editingMember?.gujaratiBirthdayTithi || '');
  const [isDeceased, setIsDeceased] = useState(
    Boolean(editingMember?.isDeceased || editingMember?.dateOfDeath)
  );
  const [selectedDeathPaksha, setSelectedDeathPaksha] = useState(editingMember?.gujaratiDeathPaksha || '');
  const [selectedDeathTithi, setSelectedDeathTithi] = useState(editingMember?.gujaratiDeathTithi || '');
  const [selectedAnniversaryPaksha, setSelectedAnniversaryPaksha] = useState(
    editingMember?.gujaratiAnniversaryPaksha || ''
  );
  const [selectedAnniversaryTithi, setSelectedAnniversaryTithi] = useState(
    editingMember?.gujaratiAnniversaryTithi || ''
  );
  // Gujarati calendar (tithi) dates are optional and stay hidden until asked for.
  const [showGujarati, setShowGujarati] = useState(() => Boolean(
    editingMember?.gujaratiBirthdayMonth || editingMember?.gujaratiAnniversaryMonth || editingMember?.gujaratiDeathMonth
  ));
  const hadGujarati = Boolean(
    editingMember?.gujaratiBirthdayMonth || editingMember?.gujaratiAnniversaryMonth || editingMember?.gujaratiDeathMonth
  );
  const editingPhone = getPhoneParts(editingMember?.phone);
  const availableTithis = tithisForPaksha(selectedPaksha);
  const availableAnniversaryTithis = tithisForPaksha(selectedAnniversaryPaksha);
  const relationshipCandidates = members
    .filter((member) => member.id !== editingMember?.id)
    .sort((first, second) =>
      `${first.lastName || ''}${first.firstName}`.localeCompare(
        `${second.lastName || ''}${second.firstName}`
      )
    );

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="member-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="form-heading"
      >
        <div className="modal-heading">
          <div>
            <span className="eyebrow">
              {editingMember ? 'KEEP FAMILY DETAILS UP TO DATE' : 'GROW YOUR FAMILY SPACE'}
            </span>
            <h2 id="form-heading">
              {editingMember ? 'Edit family member' : 'Add a family member'}
            </h2>
            <p>
              {editingMember
                ? 'Update this person’s information and save your changes.'
                : draft?.relativeName
                  ? `Adding ${draft.kind === 'sibling' ? 'a sibling' : `a ${draft.kind}`} of ${draft.relativeName}. Their link is already filled in.`
                  : 'Start with the basics. You can add more details later.'}
            </p>
          </div>
          <button
            className="close-button"
            type="button"
            aria-label="Close form"
            onClick={() => onClose()}
          >
            ×
          </button>
        </div>

        <form noValidate onSubmit={(event) => onSave(event, isDeceased)}>
          <div className="form-grid">
            <label>
              First name <span className="required-mark">*</span>
              <input
                name="firstName"
                autoFocus
                required
                maxLength="100"
                defaultValue={editingMember?.firstName || ''}
                aria-invalid={Boolean(validationErrors.firstName)}
                aria-describedby={validationErrors.firstName ? 'firstName-error' : undefined}
              />
              {validationErrors.firstName && (
                <span className="field-error" id="firstName-error">
                  {validationErrors.firstName}
                </span>
              )}
            </label>
            <label>
              Last name
              <input
                name="lastName"
                maxLength="100"
                defaultValue={editingMember?.lastName || ''}
                aria-invalid={Boolean(validationErrors.lastName)}
                aria-describedby={validationErrors.lastName ? 'lastName-error' : undefined}
              />
              {validationErrors.lastName && (
                <span className="field-error" id="lastName-error">
                  {validationErrors.lastName}
                </span>
              )}
            </label>
            {computedRelationship ? (
              <div className="computed-relationship">
                <span>Relationship</span>
                <strong>{computedRelationship}</strong>
                <span className="field-hint">Worked out from the family tree</span>
                <input type="hidden" name="relationship" value={editingMember?.relationship || ''} />
              </div>
            ) : (
            <label>
              Relationship
              <select
                name="relationship"
                defaultValue={editingMember?.relationship || ''}
                aria-invalid={Boolean(validationErrors.relationship)}
                aria-describedby={validationErrors.relationship ? 'relationship-error' : undefined}
              >
                <option value="">Choose relationship</option>
                <option>Self</option>
                <option>Parent</option>
                <option>Father</option>
                <option>Mother</option>
                <option>Spouse</option>
                <option>Child</option>
                <option>Son</option>
                <option>Daughter</option>
                <option>Sibling</option>
                <option>Brother</option>
                <option>Sister</option>
                <option>Father-in-law</option>
                <option>Mother-in-law</option>
                <option>Brother-in-law</option>
                <option>Sister-in-law</option>
                <option>Son-in-law</option>
                <option>Daughter-in-law</option>
                <option>Grandparent</option>
                <option>Grandfather</option>
                <option>Grandmother</option>
                <option>Grandchild</option>
                <option>Grandson</option>
                <option>Granddaughter</option>
                <option>Aunt / Uncle</option>
                <option>Aunt</option>
                <option>Uncle</option>
                <option>Niece</option>
                <option>Nephew</option>
                <option>Cousin</option>
                <option>Other</option>
              </select>
              {validationErrors.relationship && (
                <span className="field-error" id="relationship-error">
                  {validationErrors.relationship}
                </span>
              )}
            </label>
            )}
            <label>
              Gender
              <select
                name="gender"
                defaultValue={editingMember?.gender || ''}
                aria-invalid={Boolean(validationErrors.gender)}
                aria-describedby={validationErrors.gender ? 'gender-error' : undefined}
              >
                <option value="">Prefer not to say</option>
                <option>Female</option>
                <option>Male</option>
                <option>Non-binary</option>
                <option>Self-describe</option>
              </select>
              {validationErrors.gender && (
                <span className="field-error" id="gender-error">
                  {validationErrors.gender}
                </span>
              )}
            </label>
            {relationshipCandidates.length > 0 && (
              <>
                <MemberLinkPicker
                  name="parentIds"
                  legend="Parents"
                  help="This person’s parents. You can also connect people in the Family graph."
                  addLabel="Add a parent"
                  candidates={relationshipCandidates}
                  initialIds={(editingMember || draft)?.parentIds || []}
                  max={MAX_PARENTS}
                />
                <MemberLinkPicker
                  name="spouseIds"
                  legend="Spouses"
                  help="This person’s husband, wife, or partner."
                  addLabel="Add a spouse"
                  candidates={relationshipCandidates}
                  initialIds={(editingMember || draft)?.spouseIds || []}
                />
              </>
            )}
            <div className="gujarati-toggle form-full-width">
              <label>
                <input type="checkbox" checked={showGujarati}
                  onChange={(event) => setShowGujarati(event.target.checked)} />
                Add Gujarati calendar (tithi) dates
              </label>
              {hadGujarati && !showGujarati && (
                <span className="field-hint">This person’s Gujarati dates will be removed when you save.</span>
              )}
            </div>
            <label>
              Birthday
              <input
                name="dateOfBirth"
                type="date"
                max={getLocalDateString()}
                defaultValue={editingMember?.dateOfBirth || ''}
                aria-invalid={Boolean(validationErrors.dateOfBirth)}
                aria-describedby={validationErrors.dateOfBirth ? 'dateOfBirth-error' : undefined}
              />
              {validationErrors.dateOfBirth && (
                <span className="field-error" id="dateOfBirth-error">
                  {validationErrors.dateOfBirth}
                </span>
              )}
            </label>
            {showGujarati && <>
            <label>
              Gujarati birthday month
              <select
                name="gujaratiBirthdayMonth"
                defaultValue={editingMember?.gujaratiBirthdayMonth || ''}
                aria-invalid={Boolean(validationErrors.gujaratiBirthdayMonth)}
                aria-describedby={
                  validationErrors.gujaratiBirthdayMonth
                    ? 'gujaratiBirthdayMonth-error'
                    : undefined
                }
              >
                <option value="">Choose month</option>
                {GUJARATI_BIRTHDAY_MONTHS.map((month) => (
                  <option key={month}>{month}</option>
                ))}
              </select>
              {validationErrors.gujaratiBirthdayMonth && (
                <span className="field-error" id="gujaratiBirthdayMonth-error">
                  {validationErrors.gujaratiBirthdayMonth}
                </span>
              )}
            </label>
            <label>
              Gujarati birthday paksha
              <select
                name="gujaratiBirthdayPaksha"
                value={selectedPaksha}
                onChange={(event) => {
                  const paksha = event.target.value;
                  setSelectedPaksha(paksha);
                  setSelectedTithi((tithi) =>
                    (tithi === 'Poonam' && paksha !== 'Sud') ||
                    (tithi === 'Amas' && paksha !== 'Vad')
                      ? ''
                      : tithi
                  );
                }}
                aria-invalid={Boolean(validationErrors.gujaratiBirthdayPaksha)}
                aria-describedby={
                  validationErrors.gujaratiBirthdayPaksha
                    ? 'gujaratiBirthdayPaksha-error'
                    : undefined
                }
              >
                <option value="">Choose paksha</option>
                <option value="Sud">Sud</option>
                <option value="Vad">Vad</option>
              </select>
              {validationErrors.gujaratiBirthdayPaksha && (
                <span className="field-error" id="gujaratiBirthdayPaksha-error">
                  {validationErrors.gujaratiBirthdayPaksha}
                </span>
              )}
            </label>
            <label>
              Gujarati birthday tithi
              <select
                name="gujaratiBirthdayTithi"
                value={selectedTithi}
                onChange={(event) => setSelectedTithi(event.target.value)}
                aria-invalid={Boolean(validationErrors.gujaratiBirthdayTithi)}
                aria-describedby={
                  validationErrors.gujaratiBirthdayTithi
                    ? 'gujaratiBirthdayTithi-error'
                    : undefined
                }
              >
                <option value="">Choose tithi</option>
                {availableTithis.map((tithi) => (
                  <option key={tithi}>{tithi}</option>
                ))}
              </select>
              {validationErrors.gujaratiBirthdayTithi && (
                <span className="field-error" id="gujaratiBirthdayTithi-error">
                  {validationErrors.gujaratiBirthdayTithi}
                </span>
              )}
            </label>
            </>}
            <label>
              Wedding Anniversary
              <input
                name="anniversaryDate"
                type="date"
                defaultValue={editingMember?.anniversaryDate || ''}
                aria-invalid={Boolean(validationErrors.anniversaryDate)}
                aria-describedby={validationErrors.anniversaryDate ? 'anniversaryDate-error' : undefined}
              />
              {validationErrors.anniversaryDate && (
                <span className="field-error" id="anniversaryDate-error">
                  {validationErrors.anniversaryDate}
                </span>
              )}
            </label>
            {showGujarati && <>
            <label>
              Gujarati wedding anniversary month
              <select
                name="gujaratiAnniversaryMonth"
                defaultValue={editingMember?.gujaratiAnniversaryMonth || ''}
                aria-invalid={Boolean(validationErrors.gujaratiAnniversaryMonth)}
                aria-describedby={
                  validationErrors.gujaratiAnniversaryMonth
                    ? 'gujaratiAnniversaryMonth-error'
                    : undefined
                }
              >
                <option value="">Choose month</option>
                {GUJARATI_BIRTHDAY_MONTHS.map((month) => (
                  <option key={month}>{month}</option>
                ))}
              </select>
              {validationErrors.gujaratiAnniversaryMonth && (
                <span
                  className="field-error"
                  id="gujaratiAnniversaryMonth-error"
                >
                  {validationErrors.gujaratiAnniversaryMonth}
                </span>
              )}
            </label>
            <label>
              Gujarati wedding anniversary paksha
              <select
                name="gujaratiAnniversaryPaksha"
                value={selectedAnniversaryPaksha}
                onChange={(event) => {
                  const paksha = event.target.value;
                  setSelectedAnniversaryPaksha(paksha);
                  setSelectedAnniversaryTithi((tithi) =>
                    (tithi === 'Poonam' && paksha !== 'Sud') ||
                    (tithi === 'Amas' && paksha !== 'Vad')
                      ? ''
                      : tithi
                  );
                }}
                aria-invalid={Boolean(validationErrors.gujaratiAnniversaryPaksha)}
                aria-describedby={
                  validationErrors.gujaratiAnniversaryPaksha
                    ? 'gujaratiAnniversaryPaksha-error'
                    : undefined
                }
              >
                <option value="">Choose paksha</option>
                <option value="Sud">Sud</option>
                <option value="Vad">Vad</option>
              </select>
              {validationErrors.gujaratiAnniversaryPaksha && (
                <span
                  className="field-error"
                  id="gujaratiAnniversaryPaksha-error"
                >
                  {validationErrors.gujaratiAnniversaryPaksha}
                </span>
              )}
            </label>
            <label>
              Gujarati wedding anniversary tithi
              <select
                name="gujaratiAnniversaryTithi"
                value={selectedAnniversaryTithi}
                onChange={(event) =>
                  setSelectedAnniversaryTithi(event.target.value)
                }
                aria-invalid={Boolean(validationErrors.gujaratiAnniversaryTithi)}
                aria-describedby={
                  validationErrors.gujaratiAnniversaryTithi
                    ? 'gujaratiAnniversaryTithi-error'
                    : undefined
                }
              >
                <option value="">Choose tithi</option>
                {availableAnniversaryTithis.map((tithi) => (
                  <option key={tithi}>{tithi}</option>
                ))}
              </select>
              {validationErrors.gujaratiAnniversaryTithi && (
                <span
                  className="field-error"
                  id="gujaratiAnniversaryTithi-error"
                >
                  {validationErrors.gujaratiAnniversaryTithi}
                </span>
              )}
            </label>
            </>}
            <label className="deceased-toggle form-full-width">
              <input
                name="isDeceased"
                type="checkbox"
                checked={isDeceased}
                onChange={(event) => setIsDeceased(event.target.checked)}
              />
              This person has passed away
            </label>
            <fieldset
              className="death-details form-full-width"
              hidden={!isDeceased}
            >
                <legend>Death details</legend>
                <div className="death-fields">
                  <label>
                    Date of death
                    <input
                      name="dateOfDeath"
                      type="date"
                      max={getLocalDateString()}
                      defaultValue={editingMember?.dateOfDeath || ''}
                      aria-invalid={Boolean(validationErrors.dateOfDeath)}
                      aria-describedby={
                        validationErrors.dateOfDeath ? 'dateOfDeath-error' : undefined
                      }
                    />
                    {validationErrors.dateOfDeath && (
                      <span className="field-error" id="dateOfDeath-error">
                        {validationErrors.dateOfDeath}
                      </span>
                    )}
                  </label>
                  {showGujarati && <>
                  <label>
                    Gujarati death month
                    <select
                      name="gujaratiDeathMonth"
                      defaultValue={editingMember?.gujaratiDeathMonth || ''}
                      aria-invalid={Boolean(validationErrors.gujaratiDeathMonth)}
                      aria-describedby={
                        validationErrors.gujaratiDeathMonth
                          ? 'gujaratiDeathMonth-error'
                          : undefined
                      }
                    >
                      <option value="">Choose month</option>
                      {GUJARATI_BIRTHDAY_MONTHS.map((month) => (
                        <option key={month}>{month}</option>
                      ))}
                    </select>
                    {validationErrors.gujaratiDeathMonth && (
                      <span className="field-error" id="gujaratiDeathMonth-error">
                        {validationErrors.gujaratiDeathMonth}
                      </span>
                    )}
                  </label>
                  <label>
                    Gujarati death paksha
                    <select
                      name="gujaratiDeathPaksha"
                      value={selectedDeathPaksha}
                      onChange={(event) => {
                        const paksha = event.target.value;
                        setSelectedDeathPaksha(paksha);
                        setSelectedDeathTithi((tithi) =>
                          (tithi === 'Poonam' && paksha !== 'Sud') ||
                          (tithi === 'Amas' && paksha !== 'Vad')
                            ? ''
                            : tithi
                        );
                      }}
                      aria-invalid={Boolean(validationErrors.gujaratiDeathPaksha)}
                      aria-describedby={
                        validationErrors.gujaratiDeathPaksha
                          ? 'gujaratiDeathPaksha-error'
                          : undefined
                      }
                    >
                      <option value="">Choose paksha</option>
                      <option value="Sud">Sud</option>
                      <option value="Vad">Vad</option>
                    </select>
                    {validationErrors.gujaratiDeathPaksha && (
                      <span className="field-error" id="gujaratiDeathPaksha-error">
                        {validationErrors.gujaratiDeathPaksha}
                      </span>
                    )}
                  </label>
                  <label>
                    Gujarati death tithi
                    <select
                      name="gujaratiDeathTithi"
                      value={selectedDeathTithi}
                      onChange={(event) => setSelectedDeathTithi(event.target.value)}
                      aria-invalid={Boolean(validationErrors.gujaratiDeathTithi)}
                      aria-describedby={
                        validationErrors.gujaratiDeathTithi
                          ? 'gujaratiDeathTithi-error'
                          : undefined
                      }
                    >
                      <option value="">Choose tithi</option>
                      {(selectedDeathPaksha
                        ? [
                            ...GUJARATI_TITHI_NAMES,
                            selectedDeathPaksha === 'Sud' ? 'Poonam' : 'Amas',
                          ]
                        : []
                      ).map((tithi) => (
                        <option key={tithi}>{tithi}</option>
                      ))}
                    </select>
                    {validationErrors.gujaratiDeathTithi && (
                      <span className="field-error" id="gujaratiDeathTithi-error">
                        {validationErrors.gujaratiDeathTithi}
                      </span>
                    )}
                  </label>
                  </>}
                </div>
            </fieldset>
            <label>
              Country
              <select
                name="country"
                value={selectedCountry}
                onChange={(event) => setSelectedCountry(event.target.value)}
                aria-invalid={Boolean(validationErrors.country)}
                aria-describedby={validationErrors.country ? 'country-error' : undefined}
              >
                <option value="">Choose country</option>
                {COUNTRIES.map((country) => (
                  <option key={country.value} value={country.value}>
                    {country.name}
                  </option>
                ))}
              </select>
              {validationErrors.country && (
                <span className="field-error" id="country-error">
                  {validationErrors.country}
                </span>
              )}
            </label>
            <div className="phone-field">
              <span className="phone-field-title">Phone</span>
              <div className="phone-inputs">
                <label>
                  Country code
                  <input
                    type="text"
                    aria-label="Country code"
                    readOnly
                    value={
                      COUNTRIES.find(({ value }) => value === selectedCountry)
                        ?.dialingCode || ''
                    }
                    placeholder="Code"
                  />
                </label>
                <label>
                  Phone number
                  <input
                    name="phoneNumber"
                    type="tel"
                    autoComplete="tel-national"
                    maxLength="30"
                    defaultValue={editingPhone.phoneNumber}
                    aria-invalid={Boolean(validationErrors.phone)}
                    aria-describedby={validationErrors.phone ? 'phone-error' : undefined}
                  />
                </label>
              </div>
              {validationErrors.phone && (
                <span className="field-error" id="phone-error">
                  {validationErrors.phone}
                </span>
              )}
            </div>
            <label>
              Email
              <input
                name="email"
                type="email"
                autoComplete="email"
                maxLength="255"
                defaultValue={editingMember?.email || ''}
                aria-invalid={Boolean(validationErrors.email)}
                aria-describedby={validationErrors.email ? 'email-error' : undefined}
              />
              {validationErrors.email && (
                <span className="field-error" id="email-error">
                  {validationErrors.email}
                </span>
              )}
            </label>
            <label className="form-full-width">
              Address
              <input
                name="address"
                autoComplete="street-address"
                maxLength="255"
                defaultValue={editingMember?.address || ''}
                aria-invalid={Boolean(validationErrors.address)}
                aria-describedby={validationErrors.address ? 'address-error' : undefined}
              />
              {validationErrors.address && (
                <span className="field-error" id="address-error">
                  {validationErrors.address}
                </span>
              )}
            </label>
          </div>
          <div className="form-actions">
            <button
              className="cancel-button"
              type="button"
              onClick={() => onClose()}
            >
              Cancel
            </button>
            <button className="primary-button" type="submit" disabled={isSaving}>
              {isSaving
                ? 'Saving…'
                : editingMember ? 'Save changes' : 'Save family member'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default MemberFormDialog;
