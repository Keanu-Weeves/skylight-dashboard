import { startOfDay, toEvent } from '../lib/calendarDays';

const EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

async function fetchEvents(providerToken, params, members) {
  const query = new URLSearchParams({ ...params, singleEvents: 'true', orderBy: 'startTime' });
  const response = await fetch(`${EVENTS_URL}?${query}`, { headers: { Authorization: `Bearer ${providerToken}` } });
  if (!response.ok) throw new Error(`Google Calendar answered ${response.status}`);

  const data = await response.json();
  return (data.items || []).map((item) => toEvent(item, members)).filter(Boolean);
}

// Used by App.jsx to feed Home: everything today, and what's next even if that's days away
export async function fetchHomeEvents(providerToken, members = []) {
  if (!providerToken) return [];
  return fetchEvents(providerToken, { timeMin: startOfDay(new Date()).toISOString(), maxResults: 100 }, members);
}

// Used by GridView.jsx to pull the full calendar blocks
export async function fetchGridEvents(providerToken, timeMin, timeMax, members = []) {
  if (!providerToken) return [];
  // Google sends only 250 events unless asked for more, and 2500 is its limit
  return fetchEvents(providerToken, { timeMin: timeMin.toISOString(), timeMax: timeMax.toISOString(), maxResults: 2500 }, members);
}

// Used by GridView.jsx to POST new events back to Google
export async function createGoogleEvent(providerToken, eventDetails) {
  const response = await fetch(EVENTS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${providerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      summary: eventDetails.title,
      start: {
        dateTime: eventDetails.start.toISOString(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
      },
      end: {
        dateTime: eventDetails.end.toISOString(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
      }
    })
  });

  if (!response.ok) {
    throw new Error("Failed to create event in Google Calendar");
  }
  
  return await response.json();
}
