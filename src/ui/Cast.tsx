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
export function Face({ actor, size = 'w185', lazy }: { actor: Actor; size?: 'w185' | 'h632'; lazy?: boolean }) {
  const src = posterUrl(actor.photo, size);
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || broken === src) {
    return (
      <span className="face blank" aria-hidden="true" style={{ '--hue': titleHue(actor.name) } as CSSProperties}>
        <span>{[...actor.name][0]}</span>
      </span>
    );
  }
  // "lazy" has to come before the address, or the image is loaded all the same.
  return <img className="face" {...(lazy && { loading: 'lazy' as const })} src={src} alt="" draggable={false} decoding="async" crossOrigin="anonymous" onError={() => setBroken(src)} />;
}

interface Portrait {
  actor: Actor;
  films: number;
  /** My mean stars, where they are to be shown. */
  average?: number;
}

/** A row of portraits that scrolls sideways. A tap opens the films seen with that actor. */
export const Faces = ({ people, who = '배우', onOpen = (actor) => openSheet({ kind: 'actor', actor }) }: {
  people: Portrait[];
  who?: string;
  onOpen?: (person: Actor) => void;
}) => (
  <div className="faces" role="group" aria-label={who}>
    {people.map(({ actor, films, average }) => (
      <button key={actor.id} type="button" onClick={() => onOpen(actor)}>
        <Face actor={actor} />
        <span>{actor.name}</span>
        {films > 1 && <small>{films}편</small>}
        {!!average && (
          <small className="mean" role="img" aria-label={`평균 별점 ${score(average)}`}>
            {score(average)}
          </small>
        )}
      </button>
    ))}
  </div>
);

/** Names those met most often, unless they are many. */
export function mostMet(who: '배우' | '감독', people: Portrait[]) {
  const n = people[0]!.films;
  const top = people.filter((p) => p.films === n);
  if (top.length > 3) return `${who} ${top.length}명을 ${n}편씩 만났어요`;
  return `가장 자주 만난 ${who}${who === '감독' ? '은' : '는'} ${top.map((p) => p.actor.name).join(', ')}, ${top.length > 1 ? '각각 ' : ''}${n}편이에요`;
}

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
