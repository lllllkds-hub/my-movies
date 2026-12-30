import { X } from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { data } from '../data/store';
import { withActor, type Met } from '../lib/cast';
import { yearOf } from '../lib/dates';
import { filmKey, inYear, score, summarize, years } from '../lib/stats';
import { posterUrl } from '../lib/tmdb';
import type { Actor, Entry } from '../lib/types';
import { Group, IconButton, titleHue } from './parts';
import { EntryRow } from './Records';
import { SheetHead } from './Sheet';
import { openEntry, openSheet, ui } from './state';

/** The portrait of an actor, or the first letter of the name. */
export function Face({ actor, size = 'w185' }: { actor: Actor; size?: 'w185' | 'h632' }) {
  const src = posterUrl(actor.photo, size);
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || broken === src) {
    return (
      <span className="face blank" aria-hidden="true" style={{ '--hue': titleHue(actor.name) } as CSSProperties}>
        <span>{[...actor.name][0]}</span>
      </span>
    );
  }
  return <img className="face" src={src} alt="" draggable={false} decoding="async" crossOrigin="anonymous" onError={() => setBroken(src)} />;
}

/** A row of portraits that scrolls sideways. A tap opens the films seen with that actor. */
export const Faces = ({ people }: { people: { actor: Actor; films: number }[] }) => (
  <div className="faces" role="group" aria-label="배우">
    {people.map(({ actor, films }) => (
      <button key={actor.id} type="button" onClick={() => openSheet({ kind: 'actor', actor })}>
        <Face actor={actor} />
        <span>{actor.name}</span>
        {films > 1 && <small>{films}편</small>}
      </button>
    ))}
  </div>
);

export const facesOf = (met: Met[]) => met.map(({ actor, films }) => ({ actor, films: films.length }));

/** "3편에서 만났어요 · 평균 별점 4.3" */
function metLine(list: Entry[], today: string) {
  const seen = list.filter((e) => e.date <= today);
  if (!seen.length) return '곧 처음 만나요';
  const { average, rated } = summarize(seen);
  return [`${new Set(seen.map((e) => filmKey(e.movie))).size}편에서 만났어요`, rated > 0 && `평균 별점 ${score(average)}`].filter(Boolean).join(' · ');
}

/** Everything recorded with one actor in it, newest first. */
export function ActorFilms({ actor, onClose }: { actor: Actor; onClose: () => void }) {
  const entries = data.use((s) => s.entries);
  const today = ui.use((s) => s.today);
  const list = useMemo(() => withActor(entries, actor.id), [entries, actor.id]);
  return (
    <>
      <SheetHead
        title="배우 기록"
        right={
          <IconButton label="닫기" className="round" onClick={onClose}>
            <X />
          </IconButton>
        }
      />
      <div className="scroll">
        <div className="actor-top">
          <Face actor={actor} size="h632" />
          <h3>{actor.name}</h3>
          <p>{metLine(list, today)}</p>
        </div>
        {years(list, yearOf(today)).map((year) => {
          const films = inYear(list, year).reverse();
          return (
            films.length > 0 && (
              <Group key={year} title={`${year}년`}>
                {films.map((e) => (
                  // The record may lie under this sheet, so it has to go.
                  <EntryRow key={e.id} entry={e} showMonth onClick={() => (onClose(), openEntry(e))} />
                ))}
              </Group>
            )
          );
        })}
      </div>
    </>
  );
}
