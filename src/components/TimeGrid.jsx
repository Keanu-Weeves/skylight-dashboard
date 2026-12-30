import { useLayoutEffect, useRef, useState } from 'react';
import { dayBoard, inFamilyOrder, shownInHours } from '../lib/calendarBoard';
import { dateKey, formatTime, timedLayout, whoIn } from '../lib/calendarDays';
import { moveEvent } from '../lib/eventForm';
import { toneStyle } from '../lib/look';
import { useEventDrag } from '../lib/useEventDrag';
import Face from './Face';
import RoutineLine from './RoutineLine';

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const TOP_SPACE = 30; // minutes, matching the space above 12 AM in GridView.css
const rem = (minutes) => `${minutes / 16}rem`;
const minuteHeight = () => parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
const hourLabel = (h) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

/**
 * One day by the hour, in one column or in one for each person, with the all-day events and folded work and school above.
 * One minute is a sixteenth of a rem tall, so the hours grow with the text.
 * Tapping an empty time adds an event there, and events that `canMove` can be dragged. `onHold` runs as one is picked up.
 */
export default function TimeGrid({ day, layout, fold, members, people, events, now, onSelect, onAdd, canMove, onHold, onMove }) {
  const scrollRef = useRef(null);
  const hoursRef = useRef(null);
  const [open, setOpen] = useState([]); // ids of the people whose work and school is open
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const isOpen = (id) => open.includes(id);
  const memberOf = (id) => members.find((member) => member.id === id);

  const byPerson = layout === 'person';
  const columns = (byPerson ? [null, ...members.filter((member) => people.length === 0 || people.includes(member.id))] : [undefined]).map((person) => {
    const id = person?.id ?? null;
    const theirs = byPerson ? events.filter((event) => whoIn(event).includes(id)) : events;
    const board = dayBoard(theirs, day, fold, byPerson ? id : undefined);
    return {
      key: id ?? 'all', person, id, board,
      shown: shownInHours(theirs, board, isOpen),
      // Folded hours stay visible as a quiet block behind their other plans. In one shared column they would cover each other.
      behind: byPerson ? board.routines.filter(({ personId }) => !isOpen(personId)).flatMap(({ blocks }) => blocks) : [],
    };
  });
  const template = { gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` };
  const has = (list) => columns.some(({ board }) => board[list].length > 0);

  // Open with the current time about a third of the way down
  const openAt = useRef(nowMinutes);
  useLayoutEffect(() => {
    const box = scrollRef.current;
    box.scrollTop = (openAt.current + TOP_SPACE) * minuteHeight() - box.clientHeight / 3;
  }, []);

  const [drag, wasDragged] = useEventDrag({
    areaRef: hoursRef,
    scrollRef,
    locate: (x, y) => ({ day: 0, minutes: (y - hoursRef.current.getBoundingClientRect().top) / minuteHeight() - TOP_SPACE }),
    find: (id) => events.find((event) => event.id === id && canMove(event)),
    onHold,
    onMove,
    onTap: onSelect,
  });
  const held = drag && moveEvent(drag.event, 0, drag.minutes);

  const addAt = (e, id) => {
    if (wasDragged(e) || e.target.closest('button')) return;
    const box = e.currentTarget.getBoundingClientRect();
    onAdd(day, { minutes: Math.floor(((e.clientY - box.top) / box.height) * 48) * 30, ...(byPerson && { personId: id }) });
  };

  const place = ({ top, height, column, columns: count }) => ({
    top: rem(top), height: rem(height),
    left: `calc(${(column / count) * 100}% + 2px)`,
    width: `calc(${100 / count}% - 4px)`,
  });
  const block = (item) => ({
    style: { ...place(item), ...toneStyle(item.event.tone) },
    children: (
      <>
        <span className={`event-title ${item.height < (item.columns === 1 ? 60 : 75) ? 'one-line' : ''}`}>{item.event.title}</span>
        {item.height >= (item.columns === 1 ? 45 : 75) && <span className="event-start">{formatTime(item.event.start)}</span>}
      </>
    ),
  });

  return (
    <div className="time-grid" ref={scrollRef}>
      <div className="time-grid-header">
        {byPerson && (
          <div className="time-grid-row">
            <div className="time-gutter"></div>
            <div className="time-grid-days" style={template}>
              {columns.map(({ key, person }) => <div key={key} className="person-heading"><Face person={person} /><span>{person?.name ?? 'Family'}</span></div>)}
            </div>
          </div>
        )}
        {has('allDay') && (
          <div className="time-grid-row">
            <div className="time-gutter all-day-label">All day</div>
            <div className="time-grid-days all-day-events" style={template}>
              {columns.map(({ key, board }) => (
                <div key={key}>
                  {board.allDay.map((event) => <button key={event.id} className="all-day-event" style={toneStyle(event.tone)} onClick={() => onSelect(event)}>{event.title}</button>)}
                </div>
              ))}
            </div>
          </div>
        )}
        {has('routines') && (
          <div className="time-grid-row">
            <div className="time-gutter all-day-label">Work and school</div>
            <div className="time-grid-days day-routines" style={template}>
              {columns.map(({ key, board }) => (
                <div key={key}>
                  {inFamilyOrder(board.routines, members).map((routine) => (
                    <RoutineLine
                      key={routine.personId} routine={routine} day={day} member={memberOf(routine.personId)} showFace={!byPerson} open={isOpen(routine.personId)} onSelect={onSelect}
                      onToggle={() => setOpen((was) => (was.includes(routine.personId) ? was.filter((id) => id !== routine.personId) : [...was, routine.personId]))}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="time-grid-row">
        <div className="time-gutter time-column">
          {HOURS.map((h) => <div key={h} className="hour-slot"><span className="hour-text">{hourLabel(h)}</span></div>)}
        </div>
        <div className="time-grid-days" ref={hoursRef} style={template}>
          {columns.map(({ key, id, shown, behind }) => (
            <div key={key} className="day-column">
              <div className="day-column-grid" onClick={(e) => addAt(e, id)}>
                {HOURS.map((h) => <div key={h} className="grid-cell-line"></div>)}
                {behind.flatMap((event) => timedLayout([event], day)).map((item) => (
                  <button key={item.event.id} className="routine-hours" style={place(item)} onClick={() => onSelect(item.event)}>{item.event.title}</button>
                ))}
                {timedLayout(shown, day).map((item) => (
                  <button
                    key={item.event.id}
                    data-event={item.event.id}
                    className={`time-blocked-event ${drag?.event.id === item.event.id ? 'lifted' : ''}`}
                    onClick={(e) => { if (!wasDragged(e)) onSelect(item.event); }}
                    {...block(item)}
                  />
                ))}
                {held && (!byPerson || whoIn(held).includes(id)) && timedLayout([held], day).map((item) => <div key="held" className="time-blocked-event held" {...block(item)} />)}
                {dateKey(day) === dateKey(now) && <div className="now-line" style={{ top: rem(nowMinutes) }}></div>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
