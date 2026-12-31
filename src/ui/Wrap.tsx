import { ChevronRight, Play } from 'lucide-react';
import { useMemo } from 'react';
import { monthNo, monthOf } from '../lib/dates';
import { hours, inYear, summarize } from '../lib/stats';
import type { Entry } from '../lib/types';
import { Empty, Poster } from './parts';
import { openSheet, ui, useSeen } from './state';
import { TopCard } from './Top';

export function Wrap() {
  const year = ui.use((s) => s.year);
  const entries = useSeen();
  const list = useMemo(() => inYear(entries, year), [entries, year]);
  const months = useMemo(() => {
    const m = new Map<string, Entry[]>();
    for (const e of list) m.set(monthOf(e.date), [...(m.get(monthOf(e.date)) ?? []), e]);
    return [...m].reverse();
  }, [list]);
  // The latest films, each once, as often as it takes to fill the wall.
  const films = [...new Map(list.map((e) => [e.movie.tmdbId ?? e.movie.title, e])).values()].slice(-24);

  return (
    <main className="view" id="wrap">
      {!list.length ? (
        <Empty title={`${year}년에 기록한 영화가 없어요`}>영화를 기록하면 월말과 연말에 모아서 보여 드려요.</Empty>
      ) : (
        <>
          <button type="button" className="year-card" onClick={() => openSheet({ kind: 'story', year })}>
            <span className="year-card-wall" aria-hidden="true">
              <span>
                {Array.from({ length: 24 }, (_, i) => films[i % films.length]!).map((e, i) => (
                  <Poster key={i} movie={e.movie} entry={e} />
                ))}
              </span>
            </span>
            <span className="year-card-text">
              연말 리캡
              <strong>{year}</strong>
              <span className="btn fill">
                <Play aria-hidden="true" />
                재생
              </span>
            </span>
          </button>

          <TopCard year={year} />

          <section className="months-list">
            <h2>월말 결산</h2>
            <div className="group-box">
              {months.map(([ym, films]) => {
                const s = summarize(films);
                return (
                  <button key={ym} type="button" className="month-row" onClick={() => openSheet({ kind: 'image', ym })}>
                    <span className="month-row-text">
                      <strong>{monthNo(ym)}월</strong>
                      <span>{[`${s.count}편`, s.minutes > 0 && hours(s.minutes)].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="month-row-pics" aria-hidden="true">
                      {films.slice(-4).map((e) => (
                        <Poster key={e.id} movie={e.movie} entry={e} />
                      ))}
                    </span>
                    <ChevronRight aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
