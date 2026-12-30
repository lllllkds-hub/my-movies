import { useMemo, useState } from 'react';
import { directors } from '../data/people';
import { data } from '../data/store';
import { createStore } from '../lib/create-store';
import { byStars, directed, directorNames } from '../lib/directors';
import { inYear, score } from '../lib/stats';
import { starsGiven } from '../lib/suggest';
import type { Actor, Entry, Movie } from '../lib/types';
import { Face, Faces, mostMet } from './Cast';
import { LinkRow, Poster, Row, Segments, Stars } from './parts';
import { Close, SheetHead } from './Sheet';
import { openEntry, openSheet, ui, useSeen } from './state';

/** Whether the card counts every film seen so far, or those of the year on the page. It stays that way from year to year. */
const card = createStore({ whole: true });

const open = (director: Actor) => openSheet({ kind: 'director', director });

/** Who directed the films seen so far, those that are not in the calendar included; or only the films recorded in one year. */
function useDirected(year?: number) {
  const seen = useSeen();
  const marks = data.use((s) => s.marks);
  const of = directors.use((s) => s.of);
  return useMemo(() => {
    const given = year ? starsGiven(inYear(seen, year), {}) : starsGiven(seen, marks ?? {});
    const all = directed(given, of);
    const films = [...given.keys()];
    return {
      all,
      /** Those met in more than one film. */
      often: all.filter((d) => d.films.length > 1),
      films: films.length,
      lookedUp: films.filter((id) => of.has(id)).length,
      /** Films whose director is known. */
      counted: films.filter((id) => of.get(id)?.length).length,
      /** Films that are not in the calendar. */
      undated: given.size - new Set(seen.flatMap((e) => e.movie.tmdbId ?? [])).size,
    };
  }, [seen, marks, of, year]);
}

/** Fewer films than this are looked up in a moment. */
const MANY = 25;

/** The directors met most often, with my mean stars for each. */
export function DirectorCard({ year }: { year: number }) {
  const whole = card.use((s) => s.whole);
  const asking = directors.use((s) => s.asking);
  const loaded = data.use((s) => s.marks !== null);
  const ever = useDirected();
  const then = useDirected(year);
  const { often } = whole ? ever : then;
  // The first time, there may be hundreds of films to look up. Part of them would tell something wrong.
  const waiting = ever.films >= MANY && ever.lookedUp > 0 && ever.lookedUp < ever.films * 0.9;
  if (!loaded || (!waiting && !ever.often.length)) return null;
  return (
    <section className="card cast-card">
      <header className="card-head">
        <h2>자주 만난 감독</h2>
        {!waiting && (
          <Segments
            label="기간"
            value={whole ? 'whole' : 'year'}
            options={[['whole', '전체'], ['year', `${year}년`]]}
            onChange={(v) => card.set({ whole: v === 'whole' })}
          />
        )}
      </header>
      {waiting ? (
        <div role="status">
          <p className="card-lead">본 영화의 감독을 확인하고 있어요</p>
          <progress value={ever.lookedUp} max={ever.films} />
          <p className="card-note">
            {ever.films.toLocaleString()}편 가운데 {ever.lookedUp.toLocaleString()}편{!asking && ' · 인터넷에 연결되면 이어서 확인해요'}
          </p>
        </div>
      ) : (
        <>
          <p className="card-lead">
            {often.length ? mostMet('감독', often.map((d) => ({ actor: d.director, films: d.films.length }))) : `${year}년에는 두 편 이상 본 감독이 없어요`}
          </p>
          {often.length > 0 && (
            <Faces who="감독" onOpen={open} people={often.slice(0, 12).map((d) => ({ actor: d.director, films: d.films.length, average: d.average }))} />
          )}
          {whole && <LinkRow label="감독별 별점 모두 보기" value={`${ever.often.length}명`} onClick={() => openSheet({ kind: 'directors' })} />}
        </>
      )}
    </section>
  );
}

/** Every director met more than once, by my mean stars or by the number of films. */
export function DirectorList({ onClose }: { onClose: () => void }) {
  const { often, counted, undated } = useDirected();
  const [order, setOrder] = useState<'stars' | 'films'>('stars');
  const list = useMemo(() => (order === 'films' ? often : [...often].sort(byStars)), [often, order]);
  return (
    <>
      <SheetHead title="감독별 별점" right={<Close onClose={onClose} />} />
      <Segments label="순서" value={order} options={[['stars', '별점 높은 순'], ['films', '많이 본 순']]} onChange={setOrder} />
      <div className="scroll directors" key={order}>
        <p>
          두 편 이상 본 감독 {often.length}명이에요. 지금까지 본 영화 {counted.toLocaleString()}편을 {undated > 0 ? '셌고, 달력에 없는 영화도 들어 있어요.' : '셌어요.'}
        </p>
        <div className="group-box">
          {list.map(({ director, films: seen, average }) => (
            <button key={director.id} type="button" className="entry-row" onClick={() => open(director)}>
              <Face actor={director} lazy />
              <span className="entry-text">
                <strong>{director.name}</strong>
                <span className="entry-sub">
                  {seen.length}편
                  {average > 0 && <Stars value={average} size={13} />}
                </span>
              </span>
              <b aria-hidden="true">{average ? score(average) : '-'}</b>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

/** A film by more people than this names them in one line. */
const A_FEW = 3;

/** Who directed a recorded film. A tap opens the films I have seen by that director. */
export function DirectorRows({ movie }: { movie: Movie }) {
  const seen = useSeen();
  const marks = data.use((s) => s.marks);
  const of = directors.use((s) => s.of);
  const met = useMemo(() => {
    const films = new Map<number, number>();
    for (const id of starsGiven(seen, marks ?? {}).keys()) for (const d of of.get(id) ?? []) films.set(d.id, (films.get(d.id) ?? 0) + 1);
    return films;
  }, [seen, marks, of]);
  const people = of.get(movie.tmdbId ?? 0) ?? [];
  const names = directorNames(movie, of);
  if (!people.length || people.length > A_FEW) return names.length > 0 && <Row label="감독">{names.join(', ')}</Row>;
  return people.map((d) => {
    const films = met.get(d.id) ?? 0;
    // The first film of a director is booked and not seen yet: there is nothing to open.
    if (!films) return <Row key={d.id} label="감독">{d.name}</Row>;
    return <LinkRow key={d.id} label="감독" value={films > 1 ? <>{d.name} <small>{films}편</small></> : d.name} onClick={() => open(d)} />;
  });
}

/** The films of one director that I have seen, the best first. */
export function DirectorFilms({ director, onClose }: { director: Actor; onClose: () => void }) {
  const { all } = useDirected();
  const seen = useSeen();
  const marks = data.use((s) => s.marks);
  const { films = [], average = 0 } = all.find((d) => d.director.id === director.id) ?? {};
  /** The newest record of each film that has one. */
  const recorded = useMemo(() => new Map([...seen].sort((a, b) => a.date.localeCompare(b.date)).map((e) => [e.movie.tmdbId, e])), [seen]);
  const show = (e: Entry) => {
    // A record that lies under this sheet is exchanged, so the sheet has to go. Without one, the record opens above and leads back here.
    if (ui.get().sel) (onClose(), openEntry(e));
    else ui.set({ sel: { day: e.date, id: e.id } });
  };
  return (
    <>
      <SheetHead title="감독 기록" right={<Close onClose={onClose} />} />
      <div className="scroll">
        <div className="actor-top">
          <Face actor={director} size="h632" />
          <h3>{director.name}</h3>
          <p>{[`${films.length}편을 봤어요`, average > 0 && `평균 별점 ${score(average)}`].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="poster-grid films">
          {films.map(({ movie, stars }) => {
            const entry = recorded.get(movie.tmdbId);
            const { vote = 0, votes = 0 } = marks?.[movie.tmdbId!] ?? {};
            return (
              <button
                key={movie.tmdbId}
                type="button"
                onClick={() => (entry ? show(entry) : openSheet({ kind: 'film', film: { movie, vote, votes } }))}
              >
                <Poster movie={movie} {...(entry && { entry })} lazy />
                <span>{movie.title}</span>
                {stars > 0 && (
                  <small>
                    <Stars value={stars} size={12} />
                  </small>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
