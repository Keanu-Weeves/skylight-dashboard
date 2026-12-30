// The Riveras, who live in the demo. Everything is dated from today, so it always looks lived in.
import { PERSON_COLORS } from '../lib/look.js';

const uuid = (kind, n) => `${String(kind).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const pad = (n) => String(n).padStart(2, '0');
const key = (day) => `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
const HUB = uuid(1, 1);
const PEOPLE = [['Maya', 0], ['Leo', 7], ['Ava', 9], ['Theo', 5]];
const person = (name) => { const n = PEOPLE.findIndex(([who]) => who === name); return n < 0 ? null : uuid(2, n + 1); };

/** The demo's tables. */
export function demoTables(now) {
  const day = (n) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 9);
  const weekday = now.getDay();
  const rows = (kind, list) => list.map((row, i) => ({ id: uuid(kind, i + 1), hub_id: HUB, created_at: new Date(+now - 30 * 864e5 + i * 1000).toISOString(), ...row }));
  const task = (title, who, frequency, more) => ({ title, assigned_to: person(who), frequency, repeat_days: null, due_on: null, is_completed: false, completed_at: null, ...more });
  const done = { is_completed: true, completed_at: now.toISOString() };
  const tasks = rows(3, [
    task("Sign Ava's field trip form", 'Maya', 'one-off', { due_on: key(day(0)) }),
    task('Pack lunches', 'Maya', 'daily', done),
    task('Take the bins out', 'Leo', 'weekly', { repeat_days: [weekday], due_on: key(day(-28)) }),
    task('Fix the porch light', 'Leo', 'one-off', { due_on: key(day(3)) }),
    task('Read for 20 minutes', 'Ava', 'daily'),
    task('Practice piano', 'Ava', 'weekly', { repeat_days: [...new Set([weekday, (weekday + 2) % 7])], due_on: key(day(-28)) }),
    task('Feed Biscuit', 'Theo', 'daily', done),
    task('Tidy the toy corner', 'Theo', 'daily'),
    task('Water the plants', null, 'weekly'),
  ]);
  const meal = (n, title, cook, ingredients) => ({ title, planned_on: key(day(n)), day_of_week: day(n).toLocaleDateString('en-US', { weekday: 'short' }), cook_id: person(cook), ingredients, on_list: false, emoji: '' });
  const grocery = (item_name, category, is_checked = false) => ({ item_name, category, is_checked });
  return {
    hubs: [{ id: HUB, owner_id: 'demo', family_name: 'Rivera', weather_location: 'Asheville, NC', week_starts_on: 0, created_at: day(-60).toISOString() }],
    hub_accounts: [{ user_id: 'demo', hub_id: HUB, role: 'owner', created_at: day(-60).toISOString() }],
    hub_members: PEOPLE.map(([name, tone], i) => ({ id: uuid(2, i + 1), hub_id: HUB, name, color: PERSON_COLORS[tone].color, avatar: '👤', created_at: new Date(+day(-60) + i).toISOString() })),
    tasks,
    task_history: [
      ...rows(4, tasks.filter((t) => t.is_completed).map((t) => ({ task_id: t.id, title: t.title, assigned_to: t.assigned_to, completed_at: t.completed_at }))),
      ...rows(5, [['Feed Biscuit', 'Theo', -1], ['Pack lunches', 'Maya', -1], ['Return the library books', 'Ava', -2], ['Feed Biscuit', 'Theo', -2]]
        .map(([title, who, n], i) => ({ task_id: uuid(6, i + 1), title, assigned_to: person(who), completed_at: day(n).toISOString() }))),
    ],
    meals: rows(7, [
      meal(0, 'Lemon chicken and rice', 'Leo', ['Chicken thighs', '2 lemons', 'Rice', 'Green beans']),
      meal(1, 'Taco night', 'Maya', ['Tortillas', 'Ground beef', '2 avocados', 'Salsa']),
      meal(2, 'Tomato soup and grilled cheese', null, ['Tomatoes', 'Cheddar', 'Bread']),
      meal(4, 'Homemade pizza', 'Theo', ['Pizza dough', 'Mozzarella', 'Basil']),
      meal(5, 'Veggie stir-fry', 'Maya', ['Broccoli', 'Peppers', 'Noodles']),
    ]),
    saved_meals: rows(8, [
      { title: 'Taco night', ingredients: ['Tortillas', 'Ground beef', '2 avocados', 'Salsa'] },
      { title: 'Homemade pizza', ingredients: ['Pizza dough', 'Mozzarella', 'Basil'] },
      { title: 'Breakfast for dinner', ingredients: ['Eggs', 'Bacon', 'Pancake mix'] },
    ]),
    groceries: rows(9, [
      grocery('Honeycrisp apples', 'Produce'), grocery('Spinach', 'Produce', true), grocery('Whole milk', 'Dairy & Fridge'), grocery('Greek yogurt', 'Dairy & Fridge'),
      grocery('Chicken thighs', 'Meat'), grocery('Rice', 'Pantry'), grocery('Dish soap', 'Household', true),
    ]),
  };
}

/** The demo's calendar, in the form Google sends. */
export function demoEvents(now) {
  const at = (n, hour, minute = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, hour, minute);
  const event = (title, who, n, hour, minute, minutes, more) => ({
    summary: who ? `${title} - ${who}` : title,
    extendedProperties: { private: { hearthosPerson: person(who) ?? 'family' } },
    start: { dateTime: at(n, hour, minute).toISOString() },
    end: { dateTime: at(n, hour, minute + minutes).toISOString() },
    ...more,
  });
  const allDay = (title, from, days) => ({ summary: title, extendedProperties: { private: { hearthosPerson: 'family' } }, start: { date: key(at(from, 9)) }, end: { date: key(at(from + days, 9)) } });
  const weekdays = { recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'] };
  // Meetings, which fold into the person's work hours
  const meeting = (title, who, hour, minute, minutes, days) => ({
    ...event(title, who, -28, hour, minute, minutes, { recurrence: [`RRULE:FREQ=WEEKLY;BYDAY=${days}`] }),
    extendedProperties: { private: { hearthosPerson: person(who), hearthosKind: 'routine' } },
  });
  const weekly = { recurrence: ['RRULE:FREQ=WEEKLY'] };
  return [
    event('Morning run', 'Maya', -28, 6, 30, 45, weekly),
    event('Swim class', 'Ava', -28, 16, 0, 60, { ...weekly, location: 'Riverside Pool' }),
    event('Soccer practice', 'Theo', -28, 17, 30, 75, weekly),
    event('Movie night', null, -28, 19, 30, 120, weekly),
    event('School drop-off', 'Maya', -28, 7, 45, 30, weekdays),
    event('Art club', 'Ava', -26, 15, 30, 60, weekly),
    event('Yoga', 'Maya', -22, 8, 0, 60, weekly),
    event('Dentist', 'Theo', 1, 15, 15, 45, { location: 'Maple Street Dental' }),
    event('Piano lesson', 'Ava', -27, 17, 0, 45, weekly),
    event('Book club', 'Maya', 1, 19, 0, 90),
    event('Date night', null, 2, 19, 0, 150),
    event('Vet for Biscuit', 'Leo', 3, 11, 0, 30),
    event('Science fair', 'Ava', 4, 13, 0, 120, { location: 'School gym' }),
    event('Birthday party', 'Theo', 5, 14, 0, 150),
    event('Guitar', 'Leo', -25, 18, 15, 45, weekly),
    event('Farmers market', null, -24, 9, 0, 90, weekly),
    allDay('Grandma visiting', 2, 3),
    allDay('Recycling day', 6, 1),
    event('Work', 'Maya', -28, 9, 0, 480, weekdays),
    event('Work', 'Leo', -28, 8, 30, 480, weekdays),
    event('School', 'Ava', -28, 8, 15, 405, weekdays),
    event('School', 'Theo', -28, 8, 15, 405, weekdays),
    meeting('Team standup', 'Maya', 9, 15, 30, 'MO,TU,WE,TH,FR'),
    meeting('Design review', 'Maya', 13, 0, 60, 'TU,TH'),
    meeting('Team call', 'Leo', 10, 0, 60, 'MO,WE,FR'),
  ].map((item, i) => ({ id: `demo${i}`, organizer: { self: true }, ...item }));
}

/** The demo's connected Google accounts and their calendars, each with its events. */
export function demoCalendars(now) {
  const events = demoEvents(now);
  const forPerson = (name) => events.filter((event) => event.extendedProperties.private.hearthosPerson === person(name) && event.summary !== 'Team call - Leo');
  const calendar = (id, name, who, list, more) => ({ id: uuid(10, id), google_calendar_id: `demo-${id}`, name, person_id: person(who), detail: 'full', writable: true, routine: false, default_since: null, main: false, events: list, ...more });
  return [
    {
      id: uuid(11, 1), email: 'maya@example.com', calendars: [
        calendar(1, 'Maya', 'Maya', forPerson('Maya'), { main: true }),
        calendar(2, 'Family', null, events.filter((event) => ![person('Maya'), person('Leo')].includes(event.extendedProperties.private.hearthosPerson))),
      ],
    },
    {
      id: uuid(11, 2), email: 'leo@example.com', calendars: [
        calendar(3, 'Leo', 'Leo', forPerson('Leo'), { main: true }),
        calendar(4, 'Leo at work', 'Leo', events.filter((event) => event.summary === 'Team call - Leo'), { detail: 'busy', writable: false, routine: true }),
      ],
    },
  ];
}
