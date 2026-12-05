// Help: how the family space works, in plain language. Shows which sections
// this account can open, how to get around, and who sees what.
import { useRef } from 'react';
import { REMINDERS_ICON_COLOR } from './sections';

const SECTIONS = [
  { id: 'family', access: 'family', title: 'Family', icon: '⌂', color: 'teal',
    text: 'Everyone in the family, their birthdays and anniversaries, and the family hierarchy. Only the super admin adds or changes family members.' },
  { id: 'milestones', access: 'milestones', title: 'Milestones', icon: '⚑', color: 'purple',
    text: 'Keep important dates private or share them with selected family accounts for viewing or editing. Only the creator can delete or share a milestone. Older milestones retain their previous family visibility until their owner turns it off.' },
  { id: 'Notes', access: 'notes', title: 'Notes', icon: '✎', color: 'blue',
    text: 'Write things to keep: ideas, recipes, plans and family information. Start from a template, pin the important ones, and lock a note with a password.' },
  { id: 'Reminders', access: 'notes', title: 'Reminders', icon: '◷', color: REMINDERS_ICON_COLOR,
    text: 'Tasks to get done, in lists, with due dates and repeats. Type “tomorrow 6pm” and the date fills in. The calendar shows what is due when.' },
  { id: 'Habits', access: 'notes', title: 'Habits', icon: '✓', color: 'green',
    text: 'Routines you want to keep up, ticked off day by day to build streaks. Add vacations so missed days don’t break a streak.' },
  { id: 'giving', access: ['gifts', 'charity'], title: 'Gifts & Giving', icon: '▤', color: 'orange',
    text: 'Gifts given to and received from family and friends, grouped by person, and charity: donations, volunteering and fundraising.' },
  { id: 'medical', access: 'medical', title: 'Medical', icon: '✚', color: 'red',
    text: 'Upload lab reports and other records, or type in readings. See results over time and print a visit summary. Medical records are always private unless you share them.' },
  { id: 'travel', access: 'travel', title: 'Travel & Experiences', icon: '✈', color: 'indigo',
    text: 'Trips day by day, restaurants and dishes you loved, a map of everywhere you’ve been, a year in review, and a wishlist of places to go.' },
];

const QUESTIONS = [
  ['I can’t see a section.',
    'Open Your access (under your name at the bottom of the menu) to see which sections your account can open. Only the super admin can turn on more sections.'],
  ['Someone shared something with me. Where is it?',
    'It appears in its own section, marked “Shared with you”. Whole sections shared with you are listed in Sharing, under “Shared with you”.'],
  ['Why can’t I edit something?',
    'It may have been shared with you to view only. Ask the person who shared it for Can Edit. Medical records are view-only.'],
  ['How do I stop sharing?',
    'Open Share on the entry, or Sharing for a whole section, and click × next to the person.'],
  ['Who can see my medical records?',
    'Only you, and the people you choose in Medical › Sharing. Not even the super admin sees them otherwise.'],
  ['How do I find something quickly?',
    'Use Search everything at the top of the page. It looks through every section you can open, and choosing a result takes you straight there.'],
  ['How do I change the family name or colors?',
    'The super admin can change them in User accounts › Settings.'],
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

    <section ref={refs.around} className="members-panel help-panel" aria-labelledby="help-around">
      <h2 id="help-around">Finding your way</h2>
      <dl className="help-list">
        <div><dt>Today</dt><dd>The home page. What needs attention today: birthdays and milestones coming up, reminders due, habits to do, and more. Click the family name at the top of the menu to come back to it.</dd></div>
        <div><dt>The menu</dt><dd>Every section you can open, on the left. On a phone it is the bar at the bottom of the screen.</dd></div>
        <div><dt>Search everything</dt><dd>At the top right. Finds people, notes, reminders, gifts, reports and trips across every section you can open.</dd></div>
        <div><dt>The path at the top</dt><dd>Shows where you are, like Home › Milestones. Click an earlier step to go back.</dd></div>
        <div><dt>Your name</dt><dd>At the bottom of the menu (at the top on a phone). Open Your access to see which sections you can open, Sharing to share whole sections, or sign out.</dd></div>
        <div><dt>Tabs</dt><dd>Some sections have tabs along the top, like Family members and Family hierarchy.</dd></div>
      </dl>
    </section>

    <section ref={refs.sections} className="help-sections" aria-labelledby="help-sections">
      <h2 id="help-sections">The sections</h2>
      <div className="help-grid">
        {SECTIONS.map((section) => {
          const open = canOpen(section, accessPages);
          return <article key={section.id} className={`help-card${open ? '' : ' help-card-locked'}`}>
            <header>
              <span className={`help-card-icon icon-badge icon-badge-${open ? section.color : 'gray'}`} aria-hidden="true">{section.icon}</span>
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

    <section ref={refs.sharing} className="members-panel help-panel" aria-labelledby="help-sharing">
      <h2 id="help-sharing">Who sees what</h2>
      <ol className="help-steps">
        <li><strong>The super admin decides which sections each person can open.</strong> A section that is off doesn’t appear for you.</li>
        <li><strong>Whatever you add is yours.</strong> You can always see, change and delete it, and only you decide who else sees it.</li>
        <li><strong>New entries start as “Only me”.</strong> In Gifts, Charity and Travel you can choose “Everyone in the family” instead.</li>
        <li><strong>Share one entry</strong> with the Share button on it: pick people and choose Can View or Can Edit.</li>
        <li><strong>Share a whole section</strong> from Sharing under your name. People see everything you have in it, including what you add later.</li>
      </ol>
      <dl className="help-list">
        <div><dt>Can View</dt><dd>They can see it but not change it.</dd></div>
        <div><dt>Can Edit</dt><dd>They can change it, and delete most entries. Only the person who added a trip or restaurant can delete it.</dd></div>
        <div><dt>Medical</dt><dd>Always private. Share everything about one person, one report or one test in Medical › Sharing.</dd></div>
        <div><dt>Super admin</dt><dd>Manages Family and who can open each section, but doesn’t see your private entries unless you share them.</dd></div>
      </dl>
      <div className="help-actions">
        <button type="button" className="primary-button" onClick={onOpenSharing}>Open Sharing</button>
        <button type="button" className="secondary-button" onClick={onOpenAccess}>See Your access</button>
      </div>
    </section>

    <section ref={refs.questions} className="members-panel help-panel" aria-labelledby="help-questions">
      <h2 id="help-questions">Common questions</h2>
      <div className="help-questions">
        {QUESTIONS.map(([question, answer]) => <details key={question}>
          <summary>{question}</summary>
          <p>{answer}</p>
        </details>)}
      </div>
    </section>
  </section>;
}
