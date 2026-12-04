import UpcomingEventCard, { useCurrentTime } from './UpcomingEventCard';
import { localDateString } from './dates';
import { memberFullName } from './members';

function getNextCelebration(members) {
  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const celebrations = members.flatMap((member) =>
    [
      { date: member.dateOfBirth, type: 'Birthday' },
      { date: member.anniversaryDate, type: 'Wedding anniversary' },
    ]
      .filter(({ date }) => date)
      .map(({ date, type }) => {
        const eventDate = new Date(`${date}T00:00:00`);
        let year = today.getFullYear();
        let upcomingDate = new Date(year, eventDate.getMonth(), eventDate.getDate());
        if (upcomingDate < todayStart) {
          year += 1;
          upcomingDate = new Date(year, eventDate.getMonth(), eventDate.getDate());
        }

        return {
          date: localDateString(upcomingDate),
          type,
          memberName: memberFullName(member),
        };
      })
  );
  celebrations.sort(
    (first, second) =>
      first.date.localeCompare(second.date) ||
      first.type.localeCompare(second.type) ||
      first.memberName.localeCompare(second.memberName)
  );
  if (celebrations.length === 0) return null;

  const date = celebrations[0].date;
  const eventsForDate = celebrations.filter((celebration) => celebration.date === date);
  const events = eventsForDate.reduce((groupedEvents, celebration) => {
    let eventGroup = groupedEvents.find(({ type }) => type === celebration.type);
    if (!eventGroup) {
      eventGroup = { type: celebration.type, memberNames: [] };
      groupedEvents.push(eventGroup);
    }
    eventGroup.memberNames.push(celebration.memberName);
    return groupedEvents;
  }, []);

  return { date, events };
}

function formatCelebrationEvents(events) {
  return events
    .map(({ type, memberNames }) => {
      const names =
        memberNames.length < 3
          ? memberNames.join(' & ')
          : `${memberNames.slice(0, -1).join(', ')} & ${memberNames[memberNames.length - 1]}`;
      return `${type}: ${names}`;
    })
    .join(' · ');
}

export default function UpcomingCelebration({ members }) {
  const now = useCurrentTime();
  const nextCelebration = getNextCelebration(members);

  return (
    <UpcomingEventCard
      date={nextCelebration?.date}
      description={nextCelebration && formatCelebrationEvents(nextCelebration.events)}
      now={now}
      emptyMessage="Add a birthday or wedding anniversary"
    />
  );
}
