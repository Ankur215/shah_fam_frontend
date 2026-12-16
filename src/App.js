import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import './App.css';
import { STANDALONE_MODULES, standaloneModule } from './modules';
import FamilyGraph from './FamilyGraph';
import UpcomingCelebration from './UpcomingCelebration';
import { FIRST_MAIN_VIEW, MAIN_VIEWS, plannerTabOn } from './plannerTabs';
import AuthPage from './AuthPage';
import { API_URL, apiFetch, apiJson, apiJsonMutation, readApiResponse } from './api';
import { formatElapsedYears } from './elapsedYears';
import MemberFormDialog from './MemberFormDialog';
import { COUNTRIES, validateMember } from './memberForm';
import { memberFullName } from './members';
import { relationshipText } from './kinship';
import PerspectivePicker from './PerspectivePicker';
import useRelationshipLabels from './useRelationshipLabels';
import useReminderNotifications from './reminderNotifications';
import UndoToast from './UndoToast';
import { formatDate as formatUtcDate } from './dates';
import { ActionIconButton, AddIcon, BadgeGlyph, FamilyTreeIcon, HomeIcon, TabIcon } from './icons';
import EmptyState from './EmptyState';
import GlobalSearch from './GlobalSearch';
import YourAccess from './YourAccess';
import TodayPage from './TodayPage';
import HelpPage from './HelpPage';
import SectionSharing from './SectionSharing';
import {
  ACCOUNTS_ICON_COLOR, CONTACTS_TAB, REMINDERS_ICON_COLOR, SECTIONS, SUBSCRIPTIONS_TAB, hasSectionAccess,
} from './sections';
import usePersistentState, { forgetPersistentStates } from './persistentState';
import { isFavoritesByUser, splitFavorites, toggleFavorite } from './favoriteSections';
import MoreMenu from './MoreMenu';
import NavigationDrawer from './NavigationDrawer';
import useConfirm from './useConfirm';

// Loaded on first visit: it carries the map library, which other pages don't need.
// How many sections the phone's bottom bar shows; the ☰ menu has them all.
const PHONE_BAR_SECTIONS = 4;

// Feature pages load the first time they are opened, so signing in only
// downloads the shell, Today and the family pages.
const AccountManagement = lazy(() => import('./AccountManagement'));
const CharityLog = lazy(() => import('./CharityLog'));
const Expenses = lazy(() => import('./Expenses'));
const GiftLog = lazy(() => import('./GiftLog'));
const HouseholdContacts = lazy(() => import('./HouseholdContacts'));
const ImportantDates = lazy(() => import('./ImportantDates'));
const MedicalReports = lazy(() => import('./MedicalReports'));
const NotesReminders = lazy(() => import('./NotesReminders'));
const RestaurantsPage = lazy(() => import('./RestaurantsPage'));
const Subscriptions = lazy(() => import('./Subscriptions'));
const TravelExperiences = lazy(() => import('./TravelExperiences'));

// Shown while a lazily loaded tab arrives. Pages with tabs wrap only the tab's
// content in Suspense, so their tabs stay on screen meanwhile.
const TAB_LOADING = <p className="tab-loading" role="status">Loading…</p>;

const FAMILY_MEMBERS_ENDPOINT = `${API_URL}/api/family-members`;

// The Family page's tabs. The members and the hierarchy need Family access;
// the household tabs (milestones, contacts, subscriptions) are for everyone.
const FAMILY_TABS = [
  { id: 'graph', label: 'Family hierarchy', icon: FamilyTreeIcon, color: 'blue', needsFamilyAccess: true },
  { id: 'members', label: 'Family members', icon: HomeIcon, color: 'teal', needsFamilyAccess: true },
  { id: 'milestones', label: 'Milestones', glyph: '⚑', color: 'purple' },
  { id: 'contacts', label: CONTACTS_TAB.label, glyph: CONTACTS_TAB.icon, color: CONTACTS_TAB.color },
  { id: 'subscriptions', label: SUBSCRIPTIONS_TAB.label, glyph: SUBSCRIPTIONS_TAB.icon, color: SUBSCRIPTIONS_TAB.color },
];
// The household tabs were once their own page at /milestones; old links open
// the Milestones tab of Family.
const LEGACY_HOUSEHOLD_PAGE = 'milestones';

// The page named by the address, such as /documents.
function pageFromPath() {
  const page = window.location.pathname.substring(1).split('/')[0] || 'intro';
  return page === LEGACY_HOUSEHOLD_PAGE ? 'members' : page;
}

function getInitials(firstName, lastName) {
  return `${firstName?.[0] || ''}${lastName?.[0] || ''}`.toUpperCase();
}

function formatDate(date) {
  if (!date) return '—';
  return formatUtcDate(date);
}

function App() {
  const [confirm, confirmDialog] = useConfirm();
  const [members, setMembers] = useState([]);
  const [authUser, setAuthUser] = useState(null);
  const [previewTheme, setPreviewTheme] = useState(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [logoutError, setLogoutError] = useState('');
  const [activePage, setActivePage] = useState('intro');
  const [familyTab, setFamilyTab] = useState(
    () => (window.location.pathname.startsWith(`/${LEGACY_HOUSEHOLD_PAGE}`) ? 'milestones' : FAMILY_TABS[0].id),
  );
  const notesModuleRef = useRef(null);
  const medicalModuleRef = useRef(null);
  const travelModuleRef = useRef(null);
  // Which Notes tab is showing (for the sidebar), and which to open next.
  const [moduleVisit, setModuleVisit] = useState(0);
  const [notesView, setNotesView] = useState('Notes');
  const [notesStartView, setNotesStartView] = useState(FIRST_MAIN_VIEW);
  // A search handed to a section from the search across sections:
  // { section, view?, query, at } (a new object each time, so it re-applies).
  const [searchRequest, setSearchRequest] = useState(null);
  // "New notebook / note / reminder / expense" from Quick Add or the command palette: the
  // section opens its own form for it once its data has loaded.
  const [createRequest, setCreateRequest] = useState(null);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = usePersistentState('sidebarCollapsed', false,
    (value) => typeof value === 'boolean');
  const [favoritesByUser, setFavoritesByUser] = usePersistentState('favoriteSections', {}, isFavoritesByUser);
  const [showAccess, setShowAccess] = useState(false);
  const [showSharing, setShowSharing] = useState(false);
  // The section the top bar's Share button opened Sharing for.
  const [sharingSectionId, setSharingSectionId] = useState(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  // The ☰ or More button that opened the menu gets focus back when it closes.
  const menuTriggerRef = useRef(null);
  // An in-app reminder alert, shown when browser notifications are off.
  const [reminderAlert, setReminderAlert] = useState(null);
  const accountModuleRef = useRef(null);
  const [search, setSearch] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [apiError, setApiError] = useState('');
  const [apiNotice, setApiNotice] = useState('');
  const [isLoadError, setIsLoadError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isReorderingMembers, setIsReorderingMembers] = useState(false);
  const [deletingMemberId, setDeletingMemberId] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [validationErrors, setValidationErrors] = useState({});
  // Pre-filled links for a new member added from the graph, e.g. "+ Child".
  const [newMemberDraft, setNewMemberDraft] = useState(null);
  const [familyNotice, setFamilyNotice] = useState(null);
  // "Show in tree" from the members list: { id } (a new object per request).
  const [graphFocus, setGraphFocus] = useState(null);
  
  // Parse the requested page from the URL path on initial load
  const [requestedPage] = useState(pageFromPath);
  
  const configuredAccessPages = authUser?.role === 'super_admin'
    ? ['family', 'medical', 'gifts', 'charity', 'notes', 'travel', ...STANDALONE_MODULES.map((module) => module.page)]
    : authUser?.accessPages || ['family', 'medical'];
  const accessPages = [...configuredAccessPages, 'milestones'];
  const hasFamilyPageAccess = accessPages.includes('family');
  const familyTabs = FAMILY_TABS.filter((tab) => hasFamilyPageAccess || !tab.needsFamilyAccess);
  const shownFamilyTab = familyTabs.some((tab) => tab.id === familyTab) ? familyTab : familyTabs[0].id;
  const hasMedicalPageAccess = accessPages.includes('medical');
  const hasGiftsPageAccess = accessPages.includes('gifts');
  const hasCharityPageAccess = accessPages.includes('charity');
  const hasExpensesPageAccess = accessPages.includes('expenses');
  const hasNotesPageAccess = accessPages.includes('notes');
  const hasTravelPageAccess = accessPages.includes('travel');
  const standaloneAccess = STANDALONE_MODULES.filter((module) => accessPages.includes(module.page))
    .map((module) => module.page).join(',');
  const hasAnyModuleAccess = accessPages.length > 0;
  // Reminder notifications work on every page, not only Notes, Reminders, Habits.
  useReminderNotifications(Boolean(authUser) && hasNotesPageAccess,
    ({ title, body }) => setReminderAlert({ id: Date.now(), message: `⏰ ${title}${body ? ` — ${body}` : ''}`, duration: 12000 }),
    (tab) => openNotesView(tab));
  const firstAccessiblePage = hasFamilyPageAccess
    ? 'members'
    : hasMedicalPageAccess
      ? 'medical'
      : hasGiftsPageAccess
        ? 'gifts'
        : hasCharityPageAccess
          ? 'charity'
          : hasNotesPageAccess
            ? 'notes'
            : hasTravelPageAccess
              ? 'travel'
              : STANDALONE_MODULES.find((module) => accessPages.includes(module.page))?.page || 'members';

  useEffect(() => {
    let isCurrent = true;

    async function restoreSession() {
      try {
        const response = await apiFetch(`${API_URL}/api/auth/me`);
        if (response.status === 401) return;
        const session = await readApiResponse(response);
        if (!session.user) return;
        if (!['super_admin', 'admin', 'user'].includes(session.user.role)) {
          throw new Error('The server returned an invalid session response.');
        }
        if (isCurrent) {
          setAuthUser(session.user);
        }
      } catch (error) {
        console.error('Could not restore the signed-in session.', error);
        if (isCurrent) {
          setAuthError(
            `Could not connect to the account service. ${error.message || 'Check that the API is running.'}`
          );
        }
      } finally {
        if (isCurrent) setIsAuthLoading(false);
      }
    }

    restoreSession();
    return () => {
      isCurrent = false;
    };
  }, []);

  useEffect(() => {
    function handleExpiredSession() {
      setAuthUser(null);
      setMembers([]);
      setActivePage('intro');
    }

    window.addEventListener('shah-family-session-expired', handleExpiredSession);
    return () =>
      window.removeEventListener('shah-family-session-expired', handleExpiredSession);
  }, []);

  useEffect(() => {
    if (!authUser) return;
    const pageAccess = {
      // Everyone can open Family: its household tabs need no access.
      members: true,
      medical: hasMedicalPageAccess,
      gifts: hasGiftsPageAccess,
      charity: hasCharityPageAccess,
      notes: hasNotesPageAccess,
      travel: hasTravelPageAccess,
      restaurants: hasTravelPageAccess,
      ...Object.fromEntries(STANDALONE_MODULES.map((module) => [module.page, standaloneAccess.split(',').includes(module.page)])),
      intro: true,
      help: true,
      accounts: ['admin', 'super_admin'].includes(authUser.role),
      'no-access': !hasAnyModuleAccess,
    };
    
    // If we're at the intro page and the user requested a specific page via URL, try to honor that
    if (activePage === 'intro' && requestedPage !== 'intro' && pageAccess[requestedPage]) {
      setActivePage(requestedPage);
    }
    // Otherwise, enforce access control
    else if (
      pageAccess[activePage] === false ||
      (activePage === 'no-access' && hasAnyModuleAccess)
    ) {
      setActivePage(firstAccessiblePage);
    }
  }, [
    activePage,
    authUser,
    firstAccessiblePage,
    hasAnyModuleAccess,
    hasCharityPageAccess,
    hasFamilyPageAccess,
    hasGiftsPageAccess,
    hasMedicalPageAccess,
    hasNotesPageAccess,
    hasTravelPageAccess,
    standaloneAccess,
    requestedPage,
  ]);

  function openMemberForm(member = null, draft = null) {
    setEditingMember(member);
    setNewMemberDraft(draft);
    setValidationErrors({});
    setApiError('');
    setIsFormOpen(true);
  }

  useEffect(() => {
    let isCurrent = true;

    async function loadMembers() {
      if (!authUser || !hasFamilyPageAccess) {
        setMembers([]);
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      setApiError('');
      setIsLoadError(false);
      try {
        const memberRows = await apiJson(FAMILY_MEMBERS_ENDPOINT);
        if (!Array.isArray(memberRows)) {
          throw new Error('The server returned an unexpected family-members response.');
        }
        if (isCurrent) setMembers(memberRows);
      } catch (error) {
        console.error('Could not load family members from the API.', error);
        if (isCurrent) {
          setApiError(
            `Could not load family members. ${error.message || 'Check that the API is running.'}`
          );
          setIsLoadError(true);
        }
      } finally {
        if (isCurrent) setIsLoading(false);
      }
    }

    loadMembers();
    return () => {
      isCurrent = false;
    };
  }, [authUser, hasFamilyPageAccess, loadAttempt]);

  const { meId, setMeId, labels: relationshipLabels } = useRelationshipLabels(members, authUser?.id, authUser?.email);
  const filteredMembers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return members.filter((member) => {
      const searchableText = [
        member.firstName,
        member.lastName,
        member.relationship,
        relationshipLabels.get(member.id),
        member.email,
        member.city,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return searchableText.includes(query);
    });
  }, [members, relationshipLabels, search]);
  // One parent/spouse link change through the API. The response holds every
  // member, so both sides of the link update at once.
  async function changeFamilyLink(method, link) {
    const linkResult = await apiJsonMutation(`${FAMILY_MEMBERS_ENDPOINT}/links`, method, link);
    if (Array.isArray(linkResult?.members)) setMembers(linkResult.members);
    return linkResult?.links || [];
  }

  function memberName(id) {
    const member = members.find((item) => item.id === id);
    return member ? memberFullName(member) : 'Someone';
  }

  function showFamilyNotice(message, undo) {
    setFamilyNotice({
      id: Date.now(),
      message,
      onUndo: undo && (async () => {
        try {
          await undo();
        } catch (error) {
          setFamilyNotice({ id: Date.now(), message: `Could not undo. ${error.message || ''}`.trim() });
        }
      }),
    });
  }

  // Make `memberId` the parent / child / spouse / sibling of `relatedId`.
  async function linkFamilyMembers(type, memberId, relatedId) {
    const added = await changeFamilyLink('POST', { type, memberId, relatedId });
    const first = memberName(memberId);
    const second = memberName(relatedId);
    showFamilyNotice(
      type === 'spouse' ? `${first} and ${second} are now connected as spouses.`
        : type === 'sibling' ? `${first} and ${second} are now siblings.`
          : `${first} is now ${second}’s ${type}.`,
      async () => {
        for (const link of added) await changeFamilyLink('DELETE', link);
      }
    );
  }

  // `link` is { type: 'parent' | 'spouse', memberId, relatedId }; for 'parent',
  // relatedId is memberId's parent.
  async function unlinkFamilyMembers(link) {
    await changeFamilyLink('DELETE', link);
    showFamilyNotice(
      link.type === 'spouse'
        ? `Removed the spouse link between ${memberName(link.memberId)} and ${memberName(link.relatedId)}.`
        : `${memberName(link.relatedId)} is no longer ${memberName(link.memberId)}’s parent.`,
      () => changeFamilyLink('POST', link.type === 'parent' ? { ...link, type: 'child' } : link)
    );
  }

  // Open the add-member form already linked to `member` as their new relative.
  function addRelative(kind, member) {
    const spouseIds = member.spouseIds || [];
    const parentIds = member.parentIds || [];
    const draft = kind === 'child'
      ? { parentIds: [member.id, ...(spouseIds.length === 1 ? spouseIds : [])] }
      : kind === 'spouse' ? { spouseIds: [member.id] }
        : kind === 'sibling' ? { parentIds }
          : { spouseIds: parentIds.length === 1 ? parentIds : [], parentOf: member.id };
    openMemberForm(null, { ...draft, key: Date.now(), kind, relativeName: memberFullName(member) });
  }

  // `isDeceased` comes from the form, where the "deceased" toggle state lives.
  async function saveMember(event, isDeceased) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const country = COUNTRIES.find(({ value }) => value === formData.get('country'));
    const countryCode = country?.dialingCode || '';
    const phoneNumber = String(formData.get('phoneNumber') || '').trim();
    const member = {
      firstName: String(formData.get('firstName') || '').trim(),
      lastName: String(formData.get('lastName') || '').trim(),
      relationship: formData.get('relationship'),
      parentIds: formData.getAll('parentIds').map(Number),
      spouseIds: formData.getAll('spouseIds').map(Number),
      gender: formData.get('gender'),
      dateOfBirth: formData.get('dateOfBirth'),
      gujaratiBirthdayMonth: formData.get('gujaratiBirthdayMonth') || '',
      gujaratiBirthdayPaksha: formData.get('gujaratiBirthdayPaksha') || '',
      gujaratiBirthdayTithi: formData.get('gujaratiBirthdayTithi') || '',
      isDeceased,
      dateOfDeath: isDeceased ? formData.get('dateOfDeath') : '',
      gujaratiDeathMonth: (isDeceased && formData.get('gujaratiDeathMonth')) || '',
      gujaratiDeathPaksha: (isDeceased && formData.get('gujaratiDeathPaksha')) || '',
      gujaratiDeathTithi: (isDeceased && formData.get('gujaratiDeathTithi')) || '',
      anniversaryDate: formData.get('anniversaryDate'),
      gujaratiAnniversaryMonth: formData.get('gujaratiAnniversaryMonth') || '',
      gujaratiAnniversaryPaksha: formData.get('gujaratiAnniversaryPaksha') || '',
      gujaratiAnniversaryTithi: formData.get('gujaratiAnniversaryTithi') || '',
      phone: phoneNumber ? [countryCode, phoneNumber].join(' ') : '',
      email: String(formData.get('email') || '').trim(),
      address: String(formData.get('address') || '').trim(),
    };
    const errors = validateMember(member, countryCode, phoneNumber);
    setValidationErrors(errors);
    if (Object.keys(errors).length > 0) {
      const firstInvalidField = Object.keys(errors)[0];
      event.currentTarget.elements.namedItem(firstInvalidField)?.focus();
      return;
    }

    setIsSaving(true);
    setApiError('');
    try {
      const savedMember = await apiJsonMutation(
        editingMember ? `${FAMILY_MEMBERS_ENDPOINT}/${editingMember.id}` : FAMILY_MEMBERS_ENDPOINT,
        editingMember ? 'PUT' : 'POST',
        member,
      );
      const previousSpouseIds = new Set(editingMember?.spouseIds || []);
      const nextSpouseIds = new Set(savedMember.spouseIds || []);
      setMembers((currentMembers) => {
        const updatedMembers = editingMember
          ? currentMembers.map((currentMember) => {
              if (currentMember.id === savedMember.id) return savedMember;
              if (
                previousSpouseIds.has(currentMember.id) ||
                nextSpouseIds.has(currentMember.id)
              ) {
                const spouseIds = new Set(currentMember.spouseIds || []);
                if (previousSpouseIds.has(currentMember.id)) {
                  spouseIds.delete(savedMember.id);
                }
                if (nextSpouseIds.has(currentMember.id)) {
                  spouseIds.add(savedMember.id);
                }
                return { ...currentMember, spouseIds: [...spouseIds].sort() };
              }
              return currentMember;
            })
          : currentMembers.map((currentMember) =>
              nextSpouseIds.has(currentMember.id)
                ? {
                    ...currentMember,
                    spouseIds: [...new Set([...(currentMember.spouseIds || []), savedMember.id])].sort(),
                  }
                : currentMember
            );
        return editingMember ? updatedMembers : [...updatedMembers, savedMember];
      });
      setIsFormOpen(false);
      if (!editingMember && newMemberDraft?.parentOf) {
        try {
          await changeFamilyLink('POST', { type: 'parent', memberId: savedMember.id, relatedId: newMemberDraft.parentOf });
        } catch (linkError) {
          showFamilyNotice(`${memberFullName(savedMember)} was added, but could not be linked as a parent. ${linkError.message || ''}`.trim());
        }
      }
    } catch (error) {
      console.error('Could not save family member through the API.', error);
      setApiError(
        `Could not ${editingMember ? 'update' : 'save'} family member. ${error.message || 'Check that the API and database are available.'}`
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function moveMember(index, offset) {
    if (search.trim() || isReorderingMembers) return;
    const destination = index + offset;
    if (destination < 0 || destination >= members.length) return;

    const previousMembers = members;
    const reorderedMembers = [...members];
    [reorderedMembers[index], reorderedMembers[destination]] = [
      reorderedMembers[destination],
      reorderedMembers[index],
    ];
    setMembers(reorderedMembers);
    setIsReorderingMembers(true);
    setApiError('');

    try {
      const savedMembers = await apiJsonMutation(`${FAMILY_MEMBERS_ENDPOINT}/order`, 'PUT', {
        memberIds: reorderedMembers.map((member) => member.id),
      });
      if (!Array.isArray(savedMembers)) {
        throw new Error('The server returned an unexpected family-members order response.');
      }
      setMembers(savedMembers);
    } catch (error) {
      console.error('Could not reorder family members through the API.', error);
      setMembers(previousMembers);
      setApiError(
        `Could not reorder family members. ${error.message || 'Check that the API and database are available.'}`
      );
    } finally {
      setIsReorderingMembers(false);
    }
  }

  async function deleteMember(member) {
    const fullName = memberFullName(member);
    if (!(await confirm({ title: `Move ${fullName} to Trash?`, message: 'They will be removed from the family list.',
      confirmLabel: 'Move to Trash' }))) {
      return;
    }

    setDeletingMemberId(member.id);
    setApiError('');
    setApiNotice('');
    try {
      await apiJson(`${FAMILY_MEMBERS_ENDPOINT}/${member.id}`, { method: 'DELETE' });
      setMembers((currentMembers) =>
        currentMembers
          .filter((currentMember) => currentMember.id !== member.id)
          .map((currentMember) => ({
            ...currentMember,
            parentIds: (currentMember.parentIds || []).filter(
              (id) => id !== member.id
            ),
            spouseIds: (currentMember.spouseIds || []).filter(
              (id) => id !== member.id
            ),
          }))
      );
      setApiNotice(`${fullName} was moved to Trash.`);
    } catch (error) {
      console.error('Could not move family member to Trash through the API.', error);
      setApiError(
        `Could not move family member to Trash. ${error.message || 'Check that the API and database are available.'}`
      );
    } finally {
      setDeletingMemberId(null);
    }
  }

  // Opens Notebook, Notes, Reminders or Habits from the sidebar.
  // A tab that is switched off (plannerTabs.js) opens the first tab instead.
  function openNotesView(requested) {
    const view = plannerTabOn(requested) ? requested : FIRST_MAIN_VIEW;
    if (activePage === 'notes') {
      setSearchRequest(null);
      notesModuleRef.current?.openMainView(view);
      return;
    }
    setNotesStartView(view);
    navigateTo('notes');
  }

  function openFamilyTab(tab) {
    setFamilyTab(tab);
    navigateTo('members');
  }

  // Opens a section from the sidebar at its first tab.
  function openSection(section) {
    if (section.id === 'family') navigateTo('members', { resetFamily: true });
    // Opened from the sidebar, the Daily Planner always starts at its first tab.
    else if (section.id === 'notes') openNotesView(FIRST_MAIN_VIEW);
    else if (section.id === 'expenses') {
      // Gifts and Charity are tabs of Expenses; an account without Expenses
      // access opens the first of them. Opened again, it starts over.
      if (section.pages.includes(activePage)) setModuleVisit((value) => value + 1);
      navigateTo(hasExpensesPageAccess ? 'expenses' : hasGiftsPageAccess ? 'gifts' : 'charity');
    }
    else if (standaloneModule(section.pages[0])) {
      // Opened again from the sidebar, a module starts over at its first tab.
      if (activePage === section.pages[0]) setModuleVisit((value) => value + 1);
      navigateTo(section.pages[0]);
    }
    else if (section.id === 'medical' || section.id === 'travel') {
      if (activePage === section.id) {
        setSearchRequest(null);
        const moduleRef = section.id === 'medical' ? medicalModuleRef : travelModuleRef;
        moduleRef.current?.openFirstTab();
      } else navigateTo(section.id);
    }
    else navigateTo(section.id);
  }

  // Opens a result from the search across sections, with that section's own
  // search filled in.
  function openSearchResult({ section, query, profileKey, habitId, habitInTrash }) {
    const request = { section, query, profileKey, habitId, habitInTrash, at: Date.now() };
    if (section === 'members') {
      setFamilyTab('members');
      setSearch(query);
      navigateTo('members');
    } else if (['milestones', 'contacts', 'subscriptions'].includes(section)) {
      // Milestones, contacts and subscriptions are tabs of the Family page.
      setFamilyTab(section);
      navigateTo('members', { searchRequest: request });
    } else if (['notebook', 'notes', 'reminders', 'habits'].includes(section)) {
      const view = section.charAt(0).toUpperCase() + section.slice(1);
      if (activePage !== 'notes') setNotesStartView(view);
      navigateTo('notes', { searchRequest: { ...request, section: 'notes', view } });
    } else {
      navigateTo(section, { searchRequest: request });
    }
  }

  // Opens the place an item on the Today page lives.
  function openFromToday(target, query) {
    // Birthdays and other member items open the members list.
    if (target === 'members') openFamilyTab('members');
    else if (target === 'milestones') openFamilyTab('milestones');
    else if (['Notebook', 'Notes', 'Reminders', 'Habits'].includes(target)) {
      if (query) openSearchResult({ section: target.toLowerCase(), query });
      else openNotesView(target);
    } else if (target === 'medical' || target === 'travel') {
      openSection({ id: target });
    } else navigateTo(target);
  }

  // Opens the section where a new notebook, note, reminder or expense is written.
  function startCreate(kind) {
    const request = { kind, at: Date.now() };
    if (kind === 'expense') {
      navigateTo('expenses', { createRequest: request });
      return;
    }
    if (activePage !== 'notes') {
      setNotesStartView({ notebook: 'Notebook', note: 'Notes', reminder: plannerTabOn('Reminders') ? 'Reminders' : 'Notebook' }[kind]);
    }
    navigateTo('notes', { createRequest: request });
  }

  function toggleSectionFavorite(sectionId) {
    const userKey = String(authUser.id);
    setFavoritesByUser((current) => ({ ...current, [userKey]: toggleFavorite(current[userKey] || [], sectionId) }));
  }

  async function navigateTo(page, {
    resetFamily = false, searchRequest: nextSearchRequest = null, createRequest: nextCreateRequest = null,
  } = {}) {
    if (activePage === 'notes' && page !== 'notes' &&
        notesModuleRef.current && !(await notesModuleRef.current.flush())) return;
    // Family opens at its first tab, Family hierarchy.
    if (resetFamily) setFamilyTab(FAMILY_TABS[0].id);
    setSearchRequest(nextSearchRequest);
    setCreateRequest(nextCreateRequest);
    setActivePage(page);
  }

  async function signOut() {
    if (activePage === 'notes' && notesModuleRef.current &&
        !(await notesModuleRef.current.flush())) return;
    setLogoutError('');
    try {
      await apiJson(`${API_URL}/api/auth/logout`, { method: 'POST' });
      // Recently viewed lists record titles: they leave with the person.
      forgetPersistentStates('recentlyViewed.');
      setAuthUser(null);
      setMembers([]);
      setActivePage('intro');
    } catch (error) {
      console.error('Could not sign out.', error);
      setLogoutError(`Could not sign out. ${error.message || 'Please try again.'}`);
    }
  }

  if (isAuthLoading) {
    return (
      <main className="auth-page" aria-live="polite">
        <p>Loading your family space…</p>
      </main>
    );
  }

  if (!authUser) {
    return (
      <AuthPage
        initialError={authError}
        onAuthenticated={(user) => {
          setAuthError('');
          setAuthUser(user);
        }}
      />
    );
  }

  const familyName = authUser.familyName?.trim() || 'Family Tree';
  // Where the person is, for the breadcrumb: the section, and its tab when the
  // section has tabs that the app keeps track of.
  const currentSection = activePage === 'accounts'
    ? { id: 'accounts', label: 'User accounts' }
    : activePage === 'help' ? { id: 'help', label: 'Help' }
    : SECTIONS.find((section) => section.pages.includes(activePage)) || null;
  const currentTab = activePage === 'members'
    ? FAMILY_TABS.find((tab) => tab.id === shownFamilyTab).label
    : activePage === 'notes' ? notesView
    : activePage === 'gifts' ? 'Gifts'
      : activePage === 'charity' ? 'Charity'
        : null;

  const navSections = SECTIONS.filter((section) => hasSectionAccess(section, accessPages));
  const { favorites, others } = splitFavorites(navSections, favoritesByUser[String(authUser.id)] || []);
  const favoriteCandidate = navSections.find((section) => section.id === currentSection?.id) || null;
  const isCurrentFavorite = Boolean(favoriteCandidate && favorites.includes(favoriteCandidate));
  const expensesSection = SECTIONS.find((section) => section.id === 'expenses');
  const createActions = [
    hasNotesPageAccess && plannerTabOn('Notebook') && { kind: 'notebook', label: 'New notebook', icon: '❏', color: 'indigo' },
    hasNotesPageAccess && plannerTabOn('Notes') && { kind: 'note', label: 'New note', icon: '✎', color: 'blue' },
    // Without the Reminders tab, a new reminder goes into a notebook.
    hasNotesPageAccess && { kind: 'reminder', label: plannerTabOn('Reminders') ? 'New reminder or task' : 'New reminder',
      icon: '◷', color: REMINDERS_ICON_COLOR },
    hasExpensesPageAccess && { kind: 'expense', label: 'New expense', icon: expensesSection.icon, color: expensesSection.color },
  ].filter(Boolean);
  const isAdmin = ['admin', 'super_admin'].includes(authUser.role);
  // What the command palette (Ctrl+K) offers besides search results.
  const paletteCommands = [
    ...createActions.map((action) => ({
      key: `new-${action.kind}`, group: 'Create', label: action.label, icon: action.icon, color: action.color,
      keywords: ['add', 'new', 'create'], run: () => startCreate(action.kind),
    })),
    { key: 'go-home', group: 'Go to', label: 'Home', icon: '☀', color: 'amber', keywords: ['today'],
      run: () => navigateTo('intro') },
    ...navSections.map((section) => ({
      key: `go-${section.id}`, group: 'Go to', label: section.label, icon: section.icon, color: section.color,
      keywords: [section.title, ...(section.parts || []).map((part) => part.label)], run: () => openSection(section),
    })),
    isAdmin && { key: 'go-accounts', group: 'Go to', label: 'User accounts', icon: '♙', color: ACCOUNTS_ICON_COLOR,
      run: () => navigateTo('accounts') },
    { key: 'go-help', group: 'Go to', label: 'Help', icon: '?', color: 'slate', run: () => navigateTo('help') },
    { key: 'open-access', group: 'Go to', label: 'Your access', icon: '✓', color: 'teal', run: () => setShowAccess(true) },
    { key: 'open-sharing', group: 'Go to', label: 'Sharing', icon: '⇄', color: 'teal', run: () => setShowSharing(true) },
    favoriteCandidate && {
      key: 'toggle-favorite', group: 'Layout', icon: '★', color: 'amber', keywords: ['star', 'favorite', 'favourite'],
      label: isCurrentFavorite ? `Remove ${favoriteCandidate.label} from favorites` : `Add ${favoriteCandidate.label} to favorites`,
      run: () => toggleSectionFavorite(favoriteCandidate.id),
    },
    { key: 'toggle-sidebar', group: 'Layout', icon: '◧', color: 'slate', keywords: ['sidebar', 'menu'],
      label: isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar', run: () => setIsSidebarCollapsed((value) => !value) },
    { key: 'sign-out', group: 'Account', label: 'Sign out', icon: '⎋', color: 'gray', keywords: ['log out'], run: signOut },
  ].filter(Boolean);
  // Phones show only a few sections in the bottom bar (favorites, or the first
  // ones, plus the open one); the rest are in the ☰ menu.
  const phoneBarSections = (favorites.length ? favorites : navSections).slice(0, PHONE_BAR_SECTIONS);
  const isInPhoneBar = (section) => phoneBarSections.includes(section) || section.pages.includes(activePage);
  const openMenu = (event) => {
    menuTriggerRef.current = event.currentTarget;
    setIsMenuOpen(true);
  };
  const roleLabel = authUser.role === 'super_admin' ? 'Super admin' : authUser.role === 'admin' ? 'Admin' : 'Normal user';
  const openAccounts = () => {
    if (activePage === 'accounts') accountModuleRef.current?.openFirstTab();
    else navigateTo('accounts');
  };
  const renderSectionButton = (section) => (
    <button
      key={section.id}
      title={section.label}
      className={`nav-item ${section.pages.includes(activePage) ? 'nav-item-active' : ''}${isInPhoneBar(section) ? '' : ' nav-item-overflow'}`}
      type="button"
      aria-current={section.pages.includes(activePage) ? 'page' : undefined}
      onClick={() => openSection(section)}
    >
      <span className={`nav-icon icon-badge icon-badge-${section.color}`} aria-hidden="true"><BadgeGlyph glyph={section.icon} /></span>
      <span className="nav-label">{section.label}</span>
      {section.shortLabel !== section.label && <span className="nav-short-label" aria-hidden="true">{section.shortLabel}</span>}
    </button>
  );

  return (
    <div className={`app-shell${isSidebarCollapsed ? ' sidebar-collapsed' : ''}`}
      data-theme={(activePage === 'accounts' && previewTheme) || authUser.theme || 'sage'}>
      <aside className="sidebar">
        <button type="button" className="menu-button" aria-haspopup="dialog" aria-expanded={isMenuOpen}
          onClick={openMenu}>
          <span aria-hidden="true">☰</span>
          <span className="visually-hidden">Menu</span>
        </button>
        <a
          className="brand"
          href="/"
          aria-label={`${familyName} introduction`}
          onClick={(event) => {
            event.preventDefault();
            navigateTo('intro');
          }}
        >
          <span className="brand-mark" aria-hidden="true">
            {familyName.charAt(0).toUpperCase()}
          </span>
          <span className="brand-name">
            <strong>{familyName}</strong>
            <small>Our family space</small>
          </span>
        </a>
        <button type="button" className="sidebar-toggle" aria-controls="main-navigation" aria-pressed={isSidebarCollapsed}
          title={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setIsSidebarCollapsed((value) => !value)}>
          <span aria-hidden="true">☰</span>
          <span className="visually-hidden">Collapse sidebar</span>
        </button>
        <nav id="main-navigation" aria-label="Main navigation">
          {/* Favorite sections come first; the rest keep the usual order. */}
          {favorites.length > 0 && <div className="sidebar-label">FAVORITES</div>}
          {favorites.map(renderSectionButton)}
          {favorites.length > 0 && others.length > 0 && <div className="sidebar-label">SECTIONS</div>}
          {others.map(renderSectionButton)}
          {isAdmin && <>
            <div className="sidebar-label">ADMIN</div>
            <button
              title="User accounts"
              className={`nav-item ${activePage === 'accounts' ? 'nav-item-active' : ' nav-item-overflow'}`}
              type="button"
              aria-current={activePage === 'accounts' ? 'page' : undefined}
              onClick={openAccounts}
            >
              <span className={`nav-icon icon-badge icon-badge-${ACCOUNTS_ICON_COLOR}`} aria-hidden="true">♙</span>
              <span className="nav-label">User accounts</span>
              <span className="nav-short-label" aria-hidden="true">Accounts</span>
            </button>
          </>}
        </nav>
        <button type="button" className="nav-more" aria-haspopup="dialog" aria-expanded={isMenuOpen}
          onClick={openMenu}>
          <span className="nav-more-icon" aria-hidden="true">☰</span>
          <span>More</span>
        </button>

        {/* Who is signed in, at the foot of the sidebar (on phones, at the end
            of the top row). */}
        <section className="account-session" aria-label="Signed in">
          <button type="button" className="account-session-identity" onClick={() => setShowAccess(true)}
            title="See which sections you can open">
          <span className={`account-session-avatar icon-badge icon-badge-${authUser.role === 'super_admin' ? 'rose' : authUser.role === 'admin' ? 'indigo' : 'teal'}`} aria-hidden="true">
            {(authUser.email || '?').charAt(0).toUpperCase()}
          </span>
          <span className="account-session-details">
            <span className="privacy-label" title={authUser.email}>{authUser.email}</span>
            <span className={`account-role-label account-role-label-${authUser.role}`}>{roleLabel}</span>
            <span className="account-session-link">Your access ›</span>
          </span>
          </button>
          <span className="account-session-links">
            <button type="button" className="account-session-sharing" onClick={() => setShowSharing(true)}>
              Sharing ›
            </button>
            <button type="button" className="account-session-sharing" onClick={() => navigateTo('help')}>
              Help ›
            </button>
            <button className="sign-out-button" type="button" onClick={signOut}>
              Sign out
            </button>
          </span>
        </section>
      </aside>
      {showAccess && <YourAccess role={authUser.role} accessPages={accessPages} onClose={() => setShowAccess(false)}
        onOpenSharing={() => { setShowAccess(false); setShowSharing(true); }}
        onOpenHelp={() => { setShowAccess(false); navigateTo('help'); }} />}
      {showSharing && <SectionSharing onClose={() => setShowSharing(false)} />}
      {sharingSectionId && <SectionSharing sectionId={sharingSectionId} onClose={() => setSharingSectionId(null)}
        onShowAll={() => { setSharingSectionId(null); setShowSharing(true); }} />}
      {isMenuOpen && <NavigationDrawer favorites={favorites} others={others} activePage={activePage}
        adminItem={isAdmin ? { label: 'User accounts', icon: '♙', color: ACCOUNTS_ICON_COLOR, page: 'accounts', open: openAccounts } : null}
        account={{ email: authUser.email, roleLabel }}
        onOpenSection={openSection} onOpenAccess={() => setShowAccess(true)} onOpenSharing={() => setShowSharing(true)}
        onOpenHelp={() => navigateTo('help')} onSignOut={signOut} onClose={() => setIsMenuOpen(false)}
        returnFocus={() => menuTriggerRef.current} />}

      <main className="main-content" id={activePage}>
        <header className="topbar">
          <nav className="breadcrumb" aria-label="You are here">
            <ol>
              <li>{activePage === 'intro'
                ? <span aria-current="page">Home</span>
                : <button type="button" onClick={() => navigateTo('intro')}>Home</button>}</li>
              {currentSection && <li>{currentTab
                ? <button type="button" onClick={() => openSection(currentSection)}>{currentSection.label}</button>
                : <span aria-current="page">{currentSection.label}</span>}</li>}
              {currentTab && <li><span aria-current="page">{currentTab}</span></li>}
            </ol>
          </nav>
          {favoriteCandidate && <button type="button" className="favorite-toggle" aria-pressed={isCurrentFavorite}
            title={isCurrentFavorite ? `Remove ${favoriteCandidate.label} from favorites` : `Add ${favoriteCandidate.label} to favorites`}
            onClick={() => toggleSectionFavorite(favoriteCandidate.id)}>
            <span aria-hidden="true">{isCurrentFavorite ? '★' : '☆'}</span>
            <span className="favorite-toggle-text">Favorite</span>
          </button>}
          {currentSection?.shares && <button type="button" className="favorite-toggle"
            aria-label={`Share ${currentSection.label}`} title={`Share ${currentSection.label} or one of its tabs`}
            onClick={() => setSharingSectionId(currentSection.id)}>
            <span aria-hidden="true">⇄</span>
            <span className="favorite-toggle-text">Share</span>
          </button>}
          <MoreMenu className="quick-add" label="Quick add" items={createActions.map((action) => [action.label, () => startCreate(action.kind)])}
            summary={<><AddIcon /><span className="quick-add-text">New</span></>} />
          <GlobalSearch
            commands={paletteCommands}
            recentKey={`recentlyViewed.${authUser.id}.${authUser.currentWorkspaceId || authUser.workspaceId}`}
            access={{
              family: hasFamilyPageAccess, milestones: true, notes: hasNotesPageAccess, gifts: hasGiftsPageAccess,
              charity: hasCharityPageAccess, medical: hasMedicalPageAccess, travel: hasTravelPageAccess,
              ...Object.fromEntries(STANDALONE_MODULES.map((module) => [module.page, accessPages.includes(module.page)])),
            }}
            members={hasFamilyPageAccess ? members.map((member) => ({
              ...member, relationship: relationshipText(member, relationshipLabels),
            })) : []}
            onOpen={openSearchResult}
          />
        </header>
        {logoutError && (
          <p className="session-error" role="alert">
            {logoutError}
          </p>
        )}

        <Suspense fallback={<p className="page-content" role="status">Loading…</p>}>
        {activePage === 'intro' ? (
          <TodayPage
            familyName={familyName}
            access={{
              family: hasFamilyPageAccess, milestones: true, notes: hasNotesPageAccess, medical: hasMedicalPageAccess,
              travel: hasTravelPageAccess,
            }}
            members={hasFamilyPageAccess ? members : []}
            onOpenAccess={() => setShowAccess(true)}
            onOpenHelp={() => navigateTo('help')}
            onOpen={openFromToday}
          />
        ) : activePage === 'help' ? (
          <HelpPage
            accessPages={accessPages}
            onOpenSection={(id) => {
              if (id === 'family') navigateTo('members', { resetFamily: true });
              else if (id === 'milestones') openFamilyTab('milestones');
              else if (id === 'giving') navigateTo(hasGiftsPageAccess ? 'gifts' : 'charity');
              else if (MAIN_VIEWS.includes(id)) openNotesView(id);
              else if (id === 'medical' || id === 'travel') openSection({ id });
              else navigateTo(id);
            }}
            onOpenAccess={() => setShowAccess(true)}
            onOpenSharing={() => setShowSharing(true)}
          />
        ) : activePage === 'accounts' && ['admin', 'super_admin'].includes(authUser.role) ? (
          <AccountManagement
            ref={accountModuleRef}
            authUser={authUser}
            onThemePreview={setPreviewTheme}
            onUserUpdated={(user) => {
              setAuthUser(user);
              setLoadAttempt((attempt) => attempt + 1);
            }}
          />
        ) : activePage === 'medical' && hasMedicalPageAccess ? (
          <MedicalReports
            key={authUser.currentWorkspaceId || authUser.workspaceId}
            ref={medicalModuleRef}
            startOnFirstTab
            canUseReminders={hasNotesPageAccess}
            searchRequest={searchRequest?.section === 'medical' ? searchRequest : null}
          />
        ) : activePage === 'travel' && hasTravelPageAccess ? (
          <Suspense fallback={<p className="page-content" role="status">Loading Travel & Experiences…</p>}>
            <TravelExperiences key={authUser.currentWorkspaceId || authUser.workspaceId} ref={travelModuleRef} startOnFirstTab
              searchRequest={searchRequest?.section === 'travel' ? searchRequest : null}
              onOpenRestaurants={() => navigateTo('restaurants')} />
          </Suspense>
        ) : activePage === 'restaurants' && hasTravelPageAccess ? (
          <Suspense fallback={<p className="page-content" role="status">Loading Restaurants…</p>}>
            <RestaurantsPage key={authUser.currentWorkspaceId || authUser.workspaceId}
              onOpenTrip={(tripId) => navigateTo('travel', { searchRequest: { section: 'travel', tripId, at: Date.now() } })} />
          </Suspense>
        ) : activePage === 'no-access' || !hasAnyModuleAccess ? (
          <section className="page-content">
            <h1>No pages are enabled for this account</h1>
            <p>Ask your family administrator to grant access.</p>
          </section>
        ) : activePage === 'members' ? (
        <section className="page-content">
          <h1 className="visually-hidden">Family</h1>
          <nav className="section-tabs family-tabs" aria-label="Family sections">
            {familyTabs.map((tab) => <button key={tab.id} type="button" className={shownFamilyTab === tab.id ? 'active' : ''}
              aria-pressed={shownFamilyTab === tab.id}
              onClick={() => {
                if (tab.id === 'graph') setGraphFocus(null);
                // A search from "Search everything" fills its tab once; changing tab ends it.
                setSearchRequest(null);
                setFamilyTab(tab.id);
              }}><TabIcon icon={tab.icon} glyph={tab.glyph} color={tab.color} />{tab.label}</button>)}
          </nav>
          {shownFamilyTab === 'contacts' ? (
            <Suspense fallback={TAB_LOADING}>
              <HouseholdContacts
                key={authUser.currentWorkspaceId || authUser.workspaceId}
                searchRequest={searchRequest?.section === 'contacts' ? searchRequest : null}
              />
            </Suspense>
          ) : shownFamilyTab === 'subscriptions' ? (
            <Suspense fallback={TAB_LOADING}>
              <Subscriptions
                key={authUser.currentWorkspaceId || authUser.workspaceId}
                searchRequest={searchRequest?.section === 'subscriptions' ? searchRequest : null}
              />
            </Suspense>
          ) : shownFamilyTab === 'milestones' ? (
            <Suspense fallback={TAB_LOADING}>
              <ImportantDates
                key={authUser.currentWorkspaceId || authUser.workspaceId}
                members={members}
                searchRequest={searchRequest?.section === 'milestones' ? searchRequest : null}
                canEdit
              />
            </Suspense>
          ) : shownFamilyTab === 'graph' ? (
            <FamilyGraph
              members={members}
              isLoading={isLoading}
              isLoadError={isLoadError}
              onRetry={() => setLoadAttempt((attempt) => attempt + 1)}
              onManageMembers={() => setFamilyTab('members')}
              labels={relationshipLabels}
              meId={meId}
              onChangeMe={setMeId}
              canEdit={authUser.role === 'super_admin'}
              onLink={linkFamilyMembers}
              onUnlink={unlinkFamilyMembers}
              onEditMember={(member) => openMemberForm(member)}
              onAddRelative={addRelative}
              focus={graphFocus}
            />
          ) : <>
          <div className="summary-row family-summary">
            <UpcomingCelebration members={members} />
          </div>

          <section className="list-section" aria-labelledby="members-heading">
            <h2 id="members-heading" className="visually-hidden">Your people</h2>
            <div className="content-panel search-panel list-toolbar">
              <div className="panel-toolbar search-toolbar">
                <label className="search-box">
                  <span className="search-icon" aria-hidden="true">⌕</span>
                  <span className="visually-hidden">Search family members</span>
                  <input
                    type="search"
                    placeholder="Search by name or relationship..."
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                  <kbd>⌘ K</kbd>
                </label>
                <div className="search-actions">
                  {members.length > 1 && <PerspectivePicker members={members} meId={meId} onChange={setMeId} />}
                  <span className="item-count">
                    {filteredMembers.length} {filteredMembers.length === 1 ? 'person' : 'people'}
                  </span>
                  {authUser.role === 'super_admin' && <button aria-label="Add family member"
                    className="primary-button"
                    type="button"
                    disabled={isReorderingMembers}
                    onClick={() => openMemberForm()}
                  >
                    <AddIcon />Family member
                  </button>}
                </div>
              </div>
            </div>

            <div className="content-panel">
            {authUser.role !== 'super_admin' && (
              <p className="readonly-note">
                Only a super administrator can change family information.
              </p>
            )}

            {apiError && (
              <div className="error-message" role="alert">
                <span>{apiError}</span>
                {isLoadError && !isLoading && (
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
            {apiNotice && <p className="api-notice" role="status">{apiNotice}</p>}

            {isLoading ? (
              <div role="status"><EmptyState icon="⌂" color="teal" title="Loading your family">
                Connecting to your family database…</EmptyState></div>
            ) : isLoadError ? (
              <EmptyState icon="!" color="red" title="Family members are unavailable">
                Fix the connection and try again to load your family information.</EmptyState>
            ) : filteredMembers.length > 0 ? (
              <div className="members-list">
                {filteredMembers.map((member, index) => (
                  <article className="member-row" key={member.id}>
                    <div className={`avatar avatar-${index % 5}`} aria-hidden="true">
                      {getInitials(member.firstName, member.lastName)}
                    </div>
                    <div className="member-name">
                      <strong>{member.firstName} {member.lastName}</strong>
                      <span>{relationshipText(member, relationshipLabels)}</span>
                      <button type="button" className="member-tree-link"
                        aria-label={`Show ${memberFullName(member)} in the tree`}
                        onClick={() => {
                          setGraphFocus({ id: member.id });
                          setFamilyTab('graph');
                        }}>Show in tree</button>
                    </div>
                    <div className="member-detail">
                      {(member.dateOfBirth ||
                        (member.gujaratiBirthdayMonth && member.gujaratiBirthdayTithi)) && (
                        <>
                          <span className="detail-label">BIRTHDAY</span>
                          {member.gujaratiBirthdayMonth && member.gujaratiBirthdayTithi && (
                            <span className="gujarati-birthday">
                              {member.gujaratiBirthdayMonth} · {member.gujaratiBirthdayPaksha}{' '}
                              {member.gujaratiBirthdayTithi}
                            </span>
                          )}
                          {member.dateOfBirth && (
                            <>
                              <span>{formatDate(member.dateOfBirth)}</span>
                              <span className="elapsed-years">
                                {formatElapsedYears(member.dateOfBirth, 'old')}
                              </span>
                            </>
                          )}
                        </>
                      )}
                    </div>
                    <div className="member-detail">
                      {member.isDeceased &&
                        (member.dateOfDeath ||
                          (member.gujaratiDeathMonth && member.gujaratiDeathTithi)) && (
                          <>
                            <span className="detail-label">DEATH DATE</span>
                            {member.gujaratiDeathMonth && member.gujaratiDeathTithi && (
                              <span className="gujarati-birthday">
                                {member.gujaratiDeathMonth} · {member.gujaratiDeathPaksha}{' '}
                                {member.gujaratiDeathTithi}
                              </span>
                            )}
                            {member.dateOfDeath && (
                              <>
                                <span>{formatDate(member.dateOfDeath)}</span>
                                <span className="elapsed-years">
                                  {formatElapsedYears(member.dateOfDeath, 'ago')}
                                </span>
                              </>
                            )}
                          </>
                        )}
                    </div>
                    <div className="member-detail">
                      {(member.anniversaryDate ||
                        (member.gujaratiAnniversaryMonth &&
                          member.gujaratiAnniversaryTithi)) && (
                        <>
                          <span className="detail-label">WEDDING ANNIVERSARY</span>
                          {member.gujaratiAnniversaryMonth &&
                            member.gujaratiAnniversaryTithi && (
                              <span className="gujarati-birthday">
                                {member.gujaratiAnniversaryMonth} ·{' '}
                                {member.gujaratiAnniversaryPaksha}{' '}
                                {member.gujaratiAnniversaryTithi}
                              </span>
                            )}
                          {member.anniversaryDate && (
                            <>
                              <span>{formatDate(member.anniversaryDate)}</span>
                              <span className="elapsed-years">
                                {formatElapsedYears(member.anniversaryDate, 'married')}
                              </span>
                            </>
                          )}
                        </>
                      )}
                    </div>
                    <div className="member-detail member-contact">
                      <span className="detail-label">CONTACT</span>
                      <span>{member.phone || member.email || '—'}</span>
                    </div>
                    {authUser.role === 'super_admin' && <div className="row-actions">
                      <button
                        className="move-button"
                        type="button"
                        aria-label={`Move ${memberFullName(member)} up`}
                        title={search.trim() ? 'Clear search to reorder the full list' : 'Move up'}
                        disabled={
                          isReorderingMembers || Boolean(search.trim()) || index === 0
                        }
                        onClick={() => moveMember(index, -1)}
                      >
                        ↑
                      </button>
                      <button
                        className="move-button"
                        type="button"
                        aria-label={`Move ${memberFullName(member)} down`}
                        title={
                          search.trim()
                            ? 'Clear search to reorder the full list'
                            : 'Move down'
                        }
                        disabled={
                          isReorderingMembers ||
                          Boolean(search.trim()) ||
                          index === filteredMembers.length - 1
                        }
                        onClick={() => moveMember(index, 1)}
                      >
                        ↓
                      </button>
                      <ActionIconButton
                        action="edit"
                        label={`Edit ${memberFullName(member)}`}
                        disabled={isReorderingMembers || deletingMemberId !== null}
                        onClick={() => openMemberForm(member)}
                      />
                      <ActionIconButton
                        action="delete"
                        label={`Delete ${memberFullName(member)}`}
                        disabled={isReorderingMembers || deletingMemberId !== null}
                        status={deletingMemberId === member.id ? 'Moving to Trash…' : undefined}
                        onClick={() => deleteMember(member)}
                      />
                    </div>}
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState icon={search ? '⌕' : '⌂'} color={search ? 'gray' : 'teal'}
                title={search ? 'No family members found' : 'Your family story starts here'}
                action={!search && authUser.role === 'super_admin' && (
                  <button
                    className="primary-button"
                    type="button"
                    onClick={() => openMemberForm()}
                  >
                    <AddIcon />Add your first member
                  </button>
                )}>
                {search
                  ? 'Try another name or relationship.'
                  : 'Add someone special to start building your family space.'}
              </EmptyState>
            )}

            <p className="storage-note">
              <span className="storage-note-icon icon-badge icon-badge-indigo" aria-hidden="true">i</span>
              Family information is saved to your connected database.
            </p>
            </div>
          </section>
          </>}
        </section>
        ) : (activePage === 'expenses' && hasExpensesPageAccess) || (activePage === 'gifts' && hasGiftsPageAccess) ||
            (activePage === 'charity' && hasCharityPageAccess) ? (
          // Expenses, with Gifts and Charity as two more tabs.
          <Expenses
            key={`expenses-${authUser.currentWorkspaceId || authUser.workspaceId}-${moduleVisit}`}
            canUseExpenses={hasExpensesPageAccess}
            searchRequest={searchRequest?.section === 'expenses' ? searchRequest : null}
            createRequest={createRequest?.kind === 'expense' ? createRequest : null}
            activeExtra={activePage === 'expenses' ? null : activePage}
            onExtraTab={(id) => navigateTo(id || 'expenses')}
            extraTabs={[
              hasGiftsPageAccess && { id: 'gifts', label: 'Gifts', glyph: '🎁', color: 'fuchsia', content: (
                // Both tabs stay mounted; only the one on screen says it is loading.
                <Suspense fallback={activePage === 'gifts' ? TAB_LOADING : null}>
                <GiftLog
                  familyMembers={members}
                  searchRequest={searchRequest?.section === 'gifts' ? searchRequest : null}
                  key={`gifts-${authUser.currentWorkspaceId || authUser.workspaceId}`}
                  loadFamilyMembers={!hasFamilyPageAccess}
                  hidden={activePage !== 'gifts'}
                />
                </Suspense>
              ) },
              hasCharityPageAccess && { id: 'charity', label: 'Charity', glyph: '🤲', color: 'rose', content: (
                <Suspense fallback={activePage === 'charity' ? TAB_LOADING : null}>
                <CharityLog
                  familyMembers={members}
                  searchRequest={searchRequest?.section === 'charity' ? searchRequest : null}
                  key={`charity-${authUser.currentWorkspaceId || authUser.workspaceId}`}
                  loadFamilyMembers={!hasFamilyPageAccess}
                  hidden={activePage !== 'charity'}
                />
                </Suspense>
              ) },
            ].filter(Boolean)}
          />
        ) : activePage === 'notes' && hasNotesPageAccess ? (
          <NotesReminders
            ref={notesModuleRef}
            startView={notesStartView}
            onMainViewChange={setNotesView}
            searchRequest={searchRequest?.section === 'notes' ? searchRequest : null}
            createRequest={['notebook', 'note', 'reminder'].includes(createRequest?.kind) ? createRequest : null}
            key={authUser.currentWorkspaceId || authUser.workspaceId}
          />
        ) : standaloneModule(activePage) && accessPages.includes(activePage) ? (
          (() => {
            const { Component } = standaloneModule(activePage);
            return <Component key={`${authUser.currentWorkspaceId || authUser.workspaceId}-${moduleVisit}`}
              searchRequest={searchRequest?.section === activePage ? searchRequest : null} />;
          })()
        ) : (
          <section className="page-content">
            <h1>This page is not available</h1>
          </section>
        )}
        </Suspense>
      </main>

      {reminderAlert && (
        <UndoToast key={reminderAlert.id} message={reminderAlert.message} duration={reminderAlert.duration}
          onDismiss={() => setReminderAlert(null)} />
      )}
      {familyNotice && (
        <UndoToast key={familyNotice.id} message={familyNotice.message} onUndo={familyNotice.onUndo}
          onDismiss={() => setFamilyNotice(null)} />
      )}
      {isFormOpen && authUser.role === 'super_admin' && (
        <MemberFormDialog
          key={editingMember?.id ?? `new-member-${newMemberDraft?.key ?? ''}`}
          member={editingMember}
          draft={editingMember ? null : newMemberDraft}
          members={members}
          computedRelationship={editingMember && editingMember.id !== meId ? relationshipLabels.get(editingMember.id) : ''}
          isSaving={isSaving}
          validationErrors={validationErrors}
          onSave={saveMember}
          onClose={() => setIsFormOpen(false)}
        />
      )}
      {confirmDialog}
    </div>
  );
}

export default App;
