// Help: how the family space works, in plain language. Shows which sections
// this account can open, how to get around, and who sees what.
import { useRef } from 'react';
import { REMINDERS_ICON_COLOR } from './sections';
import { BadgeGlyph } from './icons';
import { plannerTabOn } from './plannerTabs';

const SECTIONS = [
  { id: 'family', access: 'family', title: 'Family', icon: '⌂', color: 'teal',
    text: 'Everyone in the family, their birthdays and anniversaries, and Generations, which shows how everyone is related. Only the super admin adds or changes family members.' },
  { id: 'milestones', access: 'milestones', title: 'Milestones, contacts & subscriptions', icon: '⚑', color: 'purple',
    text: 'Tabs of Family, open to every account. Keep important dates private or share them with selected family accounts for viewing or editing. Only the creator can delete or share a milestone. Older milestones retain their previous family visibility until their owner turns it off. The Go-to Contacts tab keeps the phone numbers your home relies on, like the plumber, electrician or family doctor. They work the same way, and you can tap a number to call it. The Subscriptions tab tracks the services the family pays for, what each costs, when it renews and which login to use. Share one, or the whole tab, so family members can use it too. Keep passwords in a password manager, not here.' },
  { id: 'Notebook', access: 'notes', title: 'Notebook', icon: '❏', color: 'indigo',
    text: 'Keep one notebook per person or topic, made of sections. Use Sections to add a notes section for text or a reminders section for tasks with due dates, repeats and notifications; fold a section with the arrow beside its heading. A new notebook starts with a Notes and a Reminders section; Template starts one for a person, a trip or a project. Reminders lists every notebook’s reminders to tick off or open their notebook: Today (due or overdue, with what you finished today), Scheduled, All, Flagged or Completed; All notebooks, Starred and Trash help you find notebooks, sorted as you choose. Use ⋯ beside a notebook in the list to star or duplicate it, and More › Lock notebook to give it a password. Share a notebook with the people you choose: they see its reminders too.' },
  { id: 'Notes', access: 'notes', title: 'Notes', icon: '✎', color: 'blue',
    text: 'Write ideas, recipes and plans. Use All notes, Starred and Trash to find them; group notes, use templates or lock a note with a password.' },
  { id: 'Reminders', access: 'notes', title: 'Reminders', icon: '◷', color: REMINDERS_ICON_COLOR,
    text: 'Keep tasks in lists, with due dates and repeats. Today, Flagged and the other tiles collect reminders from your lists; Reminder Calendar shows them by date.' },
  { id: 'Habits', access: 'notes', title: 'Habits', icon: '✓', color: 'green',
    text: 'Routines you want to keep up, ticked off day by day to build streaks. Add vacations so missed days don’t break a streak, or use Skip today in a habit’s details (or swipe it left on Today) for a single day off. Mark a habit as finished when you are done with it: it moves to Finished with its history. A habit’s details show its month or its whole year, and Export in All Habits or Insights saves the history as a CSV file.' },
  { id: 'medical', access: 'medical', title: 'Medical', icon: '✚', color: 'red',
    text: 'Upload lab reports and other records, or type in readings. See results over time and print a visit summary. Medical records are always private unless you share them.' },
  { id: 'travel', access: 'travel', title: 'Travel & Experiences', icon: '✈', color: 'indigo',
    text: 'Trips day by day, a map of everywhere you’ve been, insights for any year (printable as a keepsake), and a wishlist of places to go. A trip can link to a restaurant folder, and its page then lists the restaurants saved there.' },
  { id: 'restaurants', access: 'travel', title: 'Restaurants', icon: '🍽', color: 'orange',
    text: 'Every restaurant you’ve been to or want to try, with each visit, the dishes you ordered and your ratings. Save restaurants in your own folders, such as “NC”, and share a folder with the people you choose: they see every restaurant in it. Tag them (coffee, brunch, date night) to find them later: tap a tag to see every restaurant with it. Opens with the same access as Travel.' },
  { id: 'expenses', access: 'expenses', title: 'FinTrack', icon: '👛', color: 'yellow',
    text: 'Your family’s money. Earnings, Savings and Expenses each have their own tab. Record each with a category, who paid or received it, and a receipt. Savings (an emergency fund, a deposit, investments) are money set aside and are never counted as spending. The Overview shows a month (or any dates) for everything you can see: earnings, expenses, savings, what is left over, pending bills and where the money went. Each tab can be searched, filtered and seen as a list, a calendar or by category, and exported as CSV. Each entry is private unless it belongs to the family or to chosen members, or you share it. Administrators manage the categories and can give each one a monthly budget, which the Overview compares with what was spent. Monthly entries marked as repeating (rent, a salary) are offered again on the Overview each month, on their usual day, to add in one click. The summary cards show how each figure changed since the month before.' },
  { id: 'giving', access: ['gifts', 'charity'], title: 'Gifts & Charity', icon: '🎁', color: 'fuchsia',
    text: 'In FinTrack, under the Expenses tab. Gifts keeps what you gave to and received from family and friends, grouped by person; Charity keeps donations, volunteering and fundraising. Each has its own access, so an account can have them without the rest of FinTrack.' },
];

// A question about the Notes or Reminders tab is asked only while that tab is on
// (plannerTabs.js); one with `whenOff` only while it is off.
const QUESTIONS = [
  ['I can’t see a section.',
    'Open Your access (under your name at the bottom of the menu) to see which sections your account can open. Only the super admin can turn on more sections.'],
  ['Someone shared something with me. Where is it?',
    'It appears in its own section, marked “Shared with you”. Whole sections shared with you are listed in Sharing, under “Shared with you”.'],
  ['How do I add a reminder?',
    'Open Reminders and choose + Reminder List to create a list. Open the list and type in the new reminder line, then press Enter. In Today, All or Flagged, choose a list in Add a reminder first. Today defaults to today’s date unless you enter another; Flagged adds a flag.', 'Reminders'],
  ['How do I add a reminder?',
    'Open Notebook and choose a notebook, or + Notebook for a new one (it has a Reminders section). To add another, choose Sections › Reminders section. Type in the new reminder line, then press Enter; Enter on a reminder opens a line right below it. Open a reminder to give it a due date or a repeat, or use ⇄ to move it to another notebook. The Reminders tab in Notebook lists every notebook’s reminders, starting with today’s.', 'Reminders', { whenOff: true }],
  ['Can I type a date or tag into a reminder?',
    'Yes. For example, type “Call home tomorrow 6pm #family”. Check the preview below the line, then press Enter to add it.'],
  ['How do I star or copy a notebook?',
    'Use ⋯ beside the notebook in the list. Star notebook keeps it at the top and in Starred. Duplicate makes a new notebook with the same text and copies of its reminders that are not done yet.'],
  ['Can I lock a notebook with a password?',
    'Yes: open it, then choose More › Lock notebook. Its text is encrypted in your browser, and you get a recovery key for when you forget the password. Its reminders are not locked: they still show in the Reminders tab and still notify. Use Lock now to close it again; it also locks itself after 10 minutes without use.'],
  ['Who sees the reminders in a shared notebook?',
    'Everyone you share the notebook with, who can view or edit them just as they can the notebook. A notebook’s reminders are never shared on their own, and they stay out of your reminder lists.'],
  ['Where did a deleted note or reminder go?',
    'Open Trash in Notes or Reminders. Select Restore to bring an item back, or use the trash button there to delete it permanently. A deleted reminder list appears together with its items.', 'Reminders'],
  ['Where did a deleted notebook or reminder go?',
    'Open Trash in Notebook. Select Restore to bring a notebook or reminder back, or use the trash button there to delete it permanently. While a notebook is in Trash, its reminders are hidden and do not notify; restoring the notebook brings them back.'],
  ['What if I forget a note password?',
    'On the locked note, choose “Forgot password? Use recovery key” if available. Use the key saved when you locked the note, then choose a new password. Keep the new recovery key safe: it replaces the old one.', 'Notes'],
  ['Why can’t I edit something?',
    'It may have been shared with you to view only. Ask the person who shared it for Can Edit. Medical records are view-only.'],
  ['Why can’t I find someone when sharing?',
    'For most sections, the other person needs their own account and access to that section. Ask the super admin to check User accounts.'],
  ['How do I stop sharing?',
    'Open Share on the entry, or Sharing for a whole section, and click × next to the person. Check for other ways the item is shared, such as a whole-section share or existing family visibility. For medical records, use Medical › Sharing, or Sharing for all of them.'],
  ['Who can see my medical records?',
    'Only you, and the people you choose: in Sharing for all your medical records, or in Medical › Sharing for one person, report or test. They can only view them. Not even the super admin sees them otherwise.'],
  ['How do I find something quickly?',
    'Use Search everything at the top of the page and enter at least two characters. Choose a result to open its section. For locked notes, only the title is searchable.'],
  ['How do I change the family name or colors?',
    'The super admin can open User accounts › Settings in the primary family workspace. Choose a color to preview it, then select Save family appearance to apply the name and color. Leaving Settings without saving cancels the preview.'],
];

function canOpen(section, accessPages) {
  const pages = Array.isArray(section.access) ? section.access : [section.access];
  return pages.some((page) => accessPages.includes(page));
}

export default function HelpPage({ accessPages, onOpenSection, onOpenAccess, onOpenSharing }) {
  const refs = { around: useRef(null), sections: useRef(null), sharing: useRef(null), questions: useRef(null) };
  const jump = (key) => refs[key].current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });

  return <section className="page-content help-page" aria-labelledby="help-heading">
    <header className="section-header introduction-hero help-hero">
      <div>
        <p className="today-date">Help</p>
        <h1 id="help-heading">How this site works</h1>
        <p>A private space for your family. Each person keeps their own notes, reminders, gifts, trips and records, and decides who else sees them.</p>
      </div>
    </header>

    <nav className="help-contents" aria-label="On this page">
      {[['around', 'Finding your way'], ['sections', 'The sections'], ['sharing', 'Who sees what'], ['questions', 'Common questions']]
        .map(([key, label]) => <button type="button" key={key} onClick={() => jump(key)}>{label}</button>)}
    </nav>

    <section ref={refs.around} className="content-panel help-panel" aria-labelledby="help-around">
      <h2 id="help-around">Finding your way</h2>
      <dl className="help-list">
        <div><dt>Today</dt><dd>The home page. What needs attention today: birthdays and milestones coming up, reminders due, habits to do, and more. Click the family name at the top of the menu to come back to it.</dd></div>
        <div><dt>The menu</dt><dd>Every section you can open, on the left. On a phone it is the bar at the bottom of the screen.</dd></div>
        <div><dt>Search everything</dt><dd>At the top right. Enter at least two characters to find items in sections you can open, then choose a result.</dd></div>
        <div><dt>The path at the top</dt><dd>Shows where you are, like Home › Family › Milestones. Click an earlier step to go back.</dd></div>
        <div><dt>Your name</dt><dd>At the bottom of the menu (at the top on a phone). Open Your access to see which sections you can open, Sharing to share whole sections, or sign out.</dd></div>
        <div><dt>Tabs</dt><dd>Some sections have tabs along the top, like Generations and Members.</dd></div>
      </dl>
    </section>

    <section ref={refs.sections} className="help-sections" aria-labelledby="help-sections">
      <h2 id="help-sections">The sections</h2>
      <div className="help-grid">
        {SECTIONS.filter((section) => plannerTabOn(section.id)).map((section) => {
          const open = canOpen(section, accessPages);
          return <article key={section.id} className={`help-card${open ? '' : ' help-card-locked'}`}>
            <header>
              <span className={`help-card-icon icon-badge icon-badge-${open ? section.color : 'gray'}`} aria-hidden="true"><BadgeGlyph glyph={section.icon} /></span>
              <h3>{section.title}</h3>
              <span className={`help-status${open ? '' : ' help-status-locked'}`}>{open ? 'You can open' : 'Ask your super admin'}</span>
            </header>
            <p>{section.text}</p>
            {open && <button type="button" className="secondary-button" onClick={() => onOpenSection(section.id)}
              aria-label={`Open ${section.title}`}>Open</button>}
          </article>;
        })}
      </div>
    </section>

    <section ref={refs.sharing} className="content-panel help-panel" aria-labelledby="help-sharing">
      <h2 id="help-sharing">Who sees what</h2>
      <ol className="help-steps">
        <li><strong>The super admin decides which sections each person can open.</strong> A section that is off doesn’t appear for you.</li>
        <li><strong>Check who can see your entries.</strong> New notebooks, notes, reminder lists, milestones, gifts and charity records are private unless shared individually or through a whole-section share. Older milestones, gifts and charity records may still have existing family visibility.</li>
        <li><strong>Travel lets you choose visibility.</strong> Select “Only me” or “Everyone in the family” when creating an entry. Medical records are always private until you share them.</li>
        <li><strong>Share one entry</strong> with its share icon (three connected dots): pick people, choose Can View or Can Edit, and select Add.</li>
        <li><strong>Share a whole section, or one of its tabs,</strong> with Share at the top of the page (or Sharing under your name). “Everything in…” shares every tab at once. This includes entries you add later, until you stop sharing, and people who already see a whole tab aren’t offered its single entries.</li>
      </ol>
      <dl className="help-list">
        <div><dt>Can View</dt><dd>They can see it but not change it.</dd></div>
        <div><dt>Can Edit</dt><dd>They can change shared entries. Deletion and further sharing depend on the type of entry; for example, only the owner can delete a milestone, trip or restaurant.</dd></div>
        <div><dt>Medical</dt><dd>Always private. Share all your medical records from Sharing, or one person, one report or one test in Medical › Sharing. People you share with can view, never change.</dd></div>
        <div><dt>Super admin</dt><dd>Manages Family and who can open each section, but doesn’t see your private entries unless you share them.</dd></div>
      </dl>
      <div className="help-actions">
        <button type="button" className="primary-button" onClick={onOpenSharing}>Open Sharing</button>
        <button type="button" className="secondary-button" onClick={onOpenAccess}>See Your access</button>
      </div>
    </section>

    <section ref={refs.questions} className="content-panel help-panel" aria-labelledby="help-questions">
      <h2 id="help-questions">Common questions</h2>
      <div className="help-questions">
        {QUESTIONS.filter(([, , tab, { whenOff = false } = {}]) => !tab || plannerTabOn(tab) !== whenOff)
          .map(([question, answer]) => <details key={question}>
          <summary>{question}</summary>
          <p>{answer}</p>
        </details>)}
      </div>
    </section>
  </section>;
}
