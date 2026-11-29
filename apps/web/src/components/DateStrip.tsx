import { WEEKDAY_SHORT, weekdayOf, type DateKey } from '@lob/shared';
import { useEffect, useRef } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from './icons';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A horizontal row of days. The selected day scrolls into view. */
export function DateStrip({
  dates,
  value,
  onChange,
  today,
  label = 'Choose a date',
}: {
  dates: DateKey[];
  value: DateKey;
  onChange: (date: DateKey) => void;
  today: DateKey;
  label?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scroller.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [value]);

  const scrollBy = (dir: 1 | -1) => {
    const el = scroller.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  };

  return (
    <div className="date-strip">
      <button type="button" className="date-strip__nav" onClick={() => scrollBy(-1)} aria-label="Earlier dates">
        <ChevronLeftIcon />
      </button>
      <div className="date-strip__days" ref={scroller} role="group" aria-label={label}>
        {dates.map((d) => {
          const day = Number(d.slice(8, 10));
          const month = MONTHS[Number(d.slice(5, 7)) - 1] ?? '';
          const isToday = d === today;
          const weekday = WEEKDAY_SHORT[weekdayOf(d)] ?? '';
          return (
            <button
              key={d}
              type="button"
              className="date-strip__day"
              aria-pressed={d === value}
              aria-label={`${isToday ? 'Today, ' : ''}${weekday} ${day} ${month}`}
              onClick={() => onChange(d)}
            >
              <span className="date-strip__weekday">{isToday ? 'Today' : weekday}</span>
              <span className="date-strip__num">{day}</span>
              <span className="date-strip__month">{month}</span>
            </button>
          );
        })}
      </div>
      <button type="button" className="date-strip__nav" onClick={() => scrollBy(1)} aria-label="Later dates">
        <ChevronRightIcon />
      </button>
    </div>
  );
}
