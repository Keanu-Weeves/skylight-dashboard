// Decides what of a Google event a family's screens may see and change. The server uses it, and so does the demo.

const isText = (value, most) => typeof value === 'string' && value.length <= most;
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const onlyHas = (value, names) => isObject(value) && Object.keys(value).every((name) => names.includes(name));

// Marked private in Google, so it isn't for a screen the whole family sees
const isPrivate = (item) => item.visibility === 'private' || item.visibility === 'confidential';

const isHidden = (item, calendar) => calendar.detail !== 'full' || isPrivate(item);

/** Whether an event belongs on the family's calendar: not an invitation its owner declined, nor free time that would show as "Busy". */
export const isShown = (item, calendar) => !item.attendees?.some((guest) => guest.self && guest.responseStatus === 'declined')
  && !(isHidden(item, calendar) && item.transparency === 'transparent');

/**
 * The parts of a Google event that screens get. On a calendar shared as "busy", or for a private event, that is only when it is.
 * `disguise` turns Google's id into one that says nothing.
 */
export function shareEvent(item, calendar, disguise) {
  const when = { calendar: calendar.id, start: item.start, end: item.end };
  if (isHidden(item, calendar)) return { ...when, id: disguise(item.id), summary: 'Busy', hidden: true };
  return {
    ...when,
    id: item.id,
    summary: item.summary,
    location: item.location,
    recurrence: item.recurrence,
    recurringEventId: item.recurringEventId,
    uid: item.iCalUID,
    eventType: item.eventType,
    status: item.status,
    guestsCanModify: item.guestsCanModify,
    organizer: item.organizer && { self: item.organizer.self === true },
    hasGuests: Boolean(item.attendees?.some((guest) => !guest.self && !guest.resource)),
    extendedProperties: item.extendedProperties?.private && { private: item.extendedProperties.private },
  };
}

export const isEventId = (id) => isText(id, 1024) && /^[\w-]+$/.test(id);

function isTime(time) {
  if (!onlyHas(time, ['date', 'dateTime', 'timeZone'])) return false;
  return Object.values(time).every((value) => value === null || isText(value, 64)) && Boolean(time.date || time.dateTime);
}

const CHECKS = {
  id: isEventId,
  summary: (value) => isText(value, 1024),
  location: (value) => isText(value, 1024),
  start: isTime,
  end: isTime,
  recurrence: (value) => Array.isArray(value) && value.length <= 5 && value.every((line) => isText(line, 500)),
  extendedProperties: (value) => onlyHas(value, ['private']) && isObject(value.private) && Object.values(value.private).every((text) => isText(text, 1024)),
};

/** Whether a change is made only of things the event form can send, such as no guests to email. */
export const isEventChange = (body) => isObject(body) && Object.keys(body).length > 0
  && Object.entries(body).every(([name, value]) => Object.hasOwn(CHECKS, name) && CHECKS[name](value));
