import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { data } from '../data/store';
import { addMonths, dayOf, longDate, monthNo, monthWeeks, WEEKDAYS } from '../lib/dates';
import type { Entry } from '../lib/types';
import { cx, Poster } from './parts';
import { openDay, ui, useLastMonth } from './state';

const Day = memo(function Day({ date, films, today, picked }: { date: string; films: Entry[] | undefined; today: string; picked: boolean }) {
  const n = films?.length ?? 0;
  const ahead = date > today;
  return (
    <button
      type="button"
      className={cx('day', n > 0 && 'has', date === today && 'today', ahead && 'ahead', picked && 'picked')}
      disabled={ahead && !n}
      aria-label={`${longDate(date, today)}, ${n ? `${ahead ? '예매한 영화 ' : ''}${films!.map((f) => f.movie.title).join(', ')}` : '기록 추가'}`}
      aria-current={date === today ? 'date' : undefined}
      onClick={() => openDay(date)}
    >
      {n ? (
        <span className="pics">
          <span className={cx('stack', n > 1 && 'many')}>
            {n > 1 && <Poster movie={films![1]!.movie} entry={films![1]} />}
            <span className="front">
              <Poster movie={films![0]!.movie} entry={films![0]} />
              <span className="num">{dayOf(date)}</span>
              {(n > 1 || ahead) && <span className="more">{!ahead ? `${n}편` : n > 1 ? `예매 ${n}` : '예매'}</span>}
            </span>
          </span>
        </span>
      ) : (
        <span className="num">{dayOf(date)}</span>
      )}
    </button>
  );
});

function MonthGrid({ ym, byDay }: { ym: string; byDay: Map<string, Entry[]> }) {
  const today = ui.use((s) => s.today);
  const sel = ui.use((s) => s.sel);
  return (
    <div className="month" role="group" aria-label={`${ym.slice(0, 4)}년 ${monthNo(ym)}월`}>
      {monthWeeks(ym).map((week, i) => (
        <div className="week" key={i}>
          {week.map((d, j) =>
            d ? <Day key={d} date={d} films={byDay.get(d)} today={today} picked={sel?.day === d} /> : <span key={j} className="day" />,
          )}
        </div>
      ))}
    </div>
  );
}

const STRIP = 'months';
/** Slides to the next or previous month, as a swipe would. */
export const turnMonth = (dir: 1 | -1) => {
  const el = document.getElementById(STRIP);
  if (!el) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollTo({ left: el.scrollLeft + dir * el.clientWidth, behavior: calm ? 'auto' : 'smooth' });
};

/** One month at a time, with its neighbours beside it so that a swipe pulls them in. */
export function Calendar() {
  const month = ui.use((s) => s.month);
  const last = useLastMonth();
  const entries = data.use((s) => s.entries);
  const byDay = useMemo(() => {
    const m = new Map<string, Entry[]>();
    for (const e of [...entries].sort((a, b) => a.createdAt - b.createdAt)) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    return m;
  }, [entries]);

  const months = [addMonths(month, -1), month, ...(month < last ? [addMonths(month, 1)] : [])];
  const strip = useRef<HTMLDivElement>(null);
  const centre = () => {
    const el = strip.current;
    if (el) el.scrollLeft = el.clientWidth;
  };
  useLayoutEffect(centre, [month]);
  useEffect(() => {
    // Folding and unfolding changes the width: stay on the same month.
    const o = new ResizeObserver(centre);
    o.observe(strip.current!);
    return () => o.disconnect();
  }, []);

  return (
    <div className="calendar">
      <div className="weekdays" aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div
        id={STRIP}
        className="months"
        ref={strip}
        onScrollEnd={() => {
          const el = strip.current!;
          const to = months[Math.round(el.scrollLeft / el.clientWidth)];
          if (to && to !== month) ui.set({ month: to });
        }}
      >
        {months.map((ym) => (
          <div key={ym} className="month-page" inert={ym !== month}>
            <MonthGrid ym={ym} byDay={byDay} />
          </div>
        ))}
      </div>
    </div>
  );
}
