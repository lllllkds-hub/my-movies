import { useEffect, useMemo, useRef, useState } from 'react';
import { cups, keepCup, type Cup } from '../data/cups';
import { directors } from '../data/lookups';
import { posterImage } from '../images/load';
import { play, type Match } from '../lib/cup';
import { directorNames } from '../lib/directors';
import type { Given } from '../lib/suggest';
import { PLACES } from '../lib/top';
import { Button, cx, Poster } from './parts';
import { Close, SheetHead } from './Sheet';
import { useRecorded } from './state';

/** Long enough to see which one I took, in milliseconds. It also swallows a double tap. */
const PAUSE = 280;

/** Two films at a time, until every place is taken. */
export function Games({ year, films, onDone, onClose }: { year: number; films: Given[]; onDone: (cup: Cup, order: number[]) => void; onClose: () => void }) {
  const [cup, setCup] = useState(() => cups.get().of[year]!);
  /** The game that was just decided, still on the screen. */
  const [just, setJust] = useState<{ match: Match; better: number } | null>(null);
  const recorded = useRecorded();
  const by = directors.use((s) => s.of);
  const places = Math.min(PLACES, films.length);
  const film = useMemo(() => new Map(films.map((f) => [f.movie.tmdbId!, f.movie])), [films]);
  /** Films may have been taken out or put in since the game began. */
  const follow = (c: Cup) => {
    const order = c.order.filter((id) => film.has(id));
    const more = [...film.keys()].filter((id) => !order.includes(id) && !c.films.includes(id));
    return play(order, [...c.films.filter((id) => film.has(id)), ...more], c.choices, places);
  };
  const step = useMemo(() => follow(cup), [cup, film, places]); // eslint-disable-line react-hooks/exhaustive-deps
  const timer = useRef(0);
  const change = (c: Cup) => {
    setCup(c);
    keepCup(year, c);
  };
  const choose = (match: Match, better: number) => {
    if (just) return;
    const next: Cup = { ...cup, choices: [...cup.choices, [better, match.pair.find((id) => id !== better)!]] };
    change(next);
    setJust({ match, better });
    const { order } = follow(next);
    timer.current = window.setTimeout(() => (order ? onDone(next, order) : setJust(null)), PAUSE);
  };
  useEffect(() => {
    // The posters are there before their turn comes.
    for (const { movie } of films) void posterImage({ movie, entry: recorded.get(movie.tmdbId) }, 'w500');
    return () => clearTimeout(timer.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // Without a film that was taken out, everything may be decided already.
    if (step.order && !just) onDone(cup, step.order);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const match = just?.match ?? step.match;
  if (!match) return null;
  return (
    <>
      <SheetHead
        title={`${match.name}${match.games > 1 ? ` ${match.game}/${match.games}` : ''}`}
        left={
          <Button look="plain" disabled={!cup.choices.length} onClick={() => !just && change({ ...cup, choices: cup.choices.slice(0, -1) })}>
            되돌리기
          </Button>
        }
        right={<Close onClose={onClose} />}
      />
      <div className="cup">
        <p>{cup.order.length ? `지금 ${match.place}위인 영화와 비교해 주세요` : '더 좋은 영화를 눌러 주세요'}</p>
        <div className="cup-stage">
          <div className="cup-pair">
            {match.pair.map((id) => {
              const movie = film.get(id)!;
              const entry = recorded.get(id);
              return (
                <button
                  key={id}
                  type="button"
                  className={cx('cup-film', just && (just.better === id ? 'won' : 'lost'))}
                  onClick={() => choose(match, id)}
                >
                  <Poster movie={movie} size="w500" {...(entry && { entry })} />
                  <strong>{movie.title}</strong>
                  <span>{directorNames(movie, by).join(', ')}</span>
                </button>
              );
            })}
            <i aria-hidden="true">VS</i>
          </div>
        </div>
        <ol className="cup-places" aria-label="정해진 순위">
          {Array.from({ length: places }, (_, i) => {
            const movie = film.get(match.placed[i] ?? 0);
            const entry = movie && recorded.get(movie.tmdbId);
            return (
              <li key={i} className={cx(match.place === i + 1 && 'now')} aria-label={`${i + 1}위 ${movie?.title ?? '아직 없음'}`}>
                {movie ? <Poster key={movie.tmdbId} movie={movie} {...(entry && { entry })} /> : <span className="poster" />}
                <b aria-hidden="true">{i + 1}</b>
              </li>
            );
          })}
        </ol>
      </div>
    </>
  );
}
