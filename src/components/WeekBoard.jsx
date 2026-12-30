import { Fragment, useRef, useState } from 'react';
import { PARTS, dayBoard, inFamilyOrder } from '../lib/calendarBoard';
import { agendaLabel, dateKey, whoIn } from '../lib/calendarDays';
import { toneStyle } from '../lib/look';
import { useEventDrag } from '../lib/useEventDrag';
import Face from './Face';
import Faces from './Faces';
import RoutineLine from './RoutineLine';

/**
 * Days side by side with every event at full width: a row for each person, or a row for each part of the day.
 * `week` is the days in the heading and `days` the ones shown below it, which on a phone is just the one picked.
 * Tapping an empty space adds an event there, and events that `canMove` can be dragged to another day.
 */
export default function WeekBoard({ week, days, layout, fold, members, people, events, now, onSelect, onAdd, onPickDay, canMove, onHold, onMove }) {
  const scrollRef = useRef(null);
  const bodyRef = useRef(null);
  const [open, setOpen] = useState([]); // work and school lines that are open, as "person day"
  const today = dateKey(now);
  const boards = days.map((day) => dayBoard(events, day, fold));
  const memberOf = (id) => members.find((member) => member.id === id);

  const [drag, wasDragged] = useEventDrag({
    areaRef: bodyRef,
    scrollRef,
    locate: (x) => {
      const cells = [...bodyRef.current.querySelectorAll('.board-cell')].slice(0, days.length);
      const after = cells.findIndex((cell) => x < cell.getBoundingClientRect().right);
      return { day: after < 0 ? days.length - 1 : after, minutes: 0 };
    },
    find: (id) => (days.length > 1 ? events.find((event) => event.id === id && canMove(event)) : undefined),
    onHold,
    onMove,
    onTap: onSelect,
  });

  const card = (event, day, plain) => {
    const times = agendaLabel(event, day);
    const allDay = times === 'All day';
    return (
      <button
        key={event.id}
        data-event={event.id}
        className={`board-card ${plain && !allDay ? 'plain' : ''} ${allDay ? 'all-day' : ''} ${drag?.event.id === event.id ? 'lifted' : ''}`}
        style={{ '--fill': toneStyle(event.tone).background, '--mark': event.tone === null ? 'var(--accent)' : `var(--person-${event.tone}-mark)` }}
        onClick={(e) => { if (!wasDragged(e)) onSelect(event); }}
      >
        <small>{times}</small>
        <b>{event.title}</b>
        {!plain && <Faces event={event} members={members} />}
      </button>
    );
  };

  const line = (routine, day, showFace) => {
    const key = `${routine.personId} ${dateKey(day)}`;
    const isOpen = open.includes(key);
    return (
      <Fragment key={key}>
        <RoutineLine
          routine={routine} day={day} member={memberOf(routine.personId)} showFace={showFace} open={isOpen} onSelect={onSelect}
          onToggle={() => setOpen((was) => (isOpen ? was.filter((k) => k !== key) : [...was, key]))}
        />
        {isOpen && <div className="routine-events">{routine.events.map((event) => card(event, day, !showFace))}</div>}
      </Fragment>
    );
  };

  const personRow = (person) => ({
    key: person?.id ?? 'family',
    name: <><Face person={person} /><span>{person?.name ?? 'Family'}</span></>,
    add: (day) => onAdd(day, { personId: person?.id ?? null }),
    cells: days.map((day, i) => {
      const mine = (event) => whoIn(event).includes(person?.id ?? null);
      const { allDay, routines, plans } = boards[i];
      const routine = routines.find(({ personId }) => personId === (person?.id ?? null));
      const start = routine?.events[0].start;
      const [before, after] = [plans.filter((e) => mine(e) && !(e.start >= start)), plans.filter((e) => mine(e) && e.start >= start)];
      return [...[...allDay.filter(mine), ...before].map((e) => card(e, day, true)), ...(routine ? [line(routine, day, false)] : []), ...after.map((e) => card(e, day, true))];
    }),
  });

  const rows = layout === 'person'
    ? [null, ...members.filter((member) => people.length === 0 || people.includes(member.id))].map(personRow)
    : [
      { key: 'all-day', name: 'All day', optional: true, add: (day) => onAdd(day, { allDay: true }), cells: boards.map(({ allDay }, i) => allDay.map((event) => card(event, days[i]))) },
      {
        key: 'routines', name: 'Work and school', optional: true, add: (day) => onAdd(day),
        cells: boards.map(({ routines }, i) => inFamilyOrder(routines, members).map((routine) => line(routine, days[i], true))),
      },
      ...PARTS.map(({ name, minutes }, part) => ({
        key: name, name, optional: days.length === 1, add: (day) => onAdd(day, { minutes }), cells: boards.map(({ parts }, i) => parts[part].map((event) => card(event, days[i]))),
      })),
    ].filter((row) => !row.optional || row.cells.some((cell) => cell.length > 0));

  const columns = { gridTemplateColumns: `var(--names) repeat(${days.length}, minmax(0, 1fr))` };
  return (
    <div className={`week-board ${days.length === 1 ? 'one-day' : ''}`} ref={scrollRef}>
      <div className="board-header" style={days.length === 1 ? undefined : columns}>
        {days.length > 1 && <span></span>}
        {week.map((day) => (
          <button
            key={dateKey(day)}
            className="day-column-header"
            aria-label={day.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
            aria-pressed={days.length === 1 ? dateKey(day) === dateKey(days[0]) : undefined}
            onClick={() => onPickDay(day)}
          >
            <span className="weekday-label">{day.toLocaleDateString('en-US', { weekday: 'short' })}</span>
            <span className={`date-number ${dateKey(day) === today ? 'is-today' : ''}`}>{day.getDate()}</span>
          </button>
        ))}
      </div>
      {rows.length === 0 && <p className="board-empty">Nothing planned</p>}
      <div className="board-body" ref={bodyRef} style={columns}>
        {rows.map(({ key, name, add, cells }, row) => (
          <Fragment key={key}>
            <div className="board-name">{name}</div>
            {cells.map((cell, i) => (
              <div
                key={dateKey(days[i])}
                className={`board-cell ${days.length > 1 && dateKey(days[i]) === today ? 'is-today' : ''} ${drag && drag.from + drag.days === i ? 'target' : ''} ${row === rows.length - 1 ? 'last' : ''}`}
                onClick={(e) => { if (!wasDragged(e) && !e.target.closest('button')) add(days[i]); }}
              >
                {cell}
              </div>
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
