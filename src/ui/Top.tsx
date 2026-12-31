import { CircleMinus, CirclePlus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { directors, openings, wantOpenings } from '../data/lookups';
import { data, leaveOut } from '../data/store';
import { directorNames } from '../lib/directors';
import type { Given } from '../lib/suggest';
import { topTen } from '../lib/top';
import { Button, Empty, Group, Poster, Stars } from './parts';
import { PictureView } from './Picture';
import { Close, SheetHead } from './Sheet';
import { openSeen, openSheet, useRecorded, useSeen } from './state';

/** Fewer films than this make no ranking. */
const FEW = 3;
/** The years of so many films can be a guess for a moment: they are new ones, and the guess is nearly always right. */
const GUESSED = 5;

function useTop(year: number) {
  const seen = useSeen();
  const marks = data.use((s) => s.marks);
  const leftOut = data.use((s) => s.settings.leftOut);
  const of = openings.use((s) => s.of);
  return useMemo(() => topTen(seen, marks ?? {}, of, year, leftOut), [seen, marks, of, year, leftOut]);
}

/** My ten best among the films that opened in Korea in this year, side by side. */
export function TopCard({ year }: { year: number }) {
  const { films, out, unsure } = useTop(year);
  const recorded = useRecorded();
  const loaded = data.use((s) => s.marks !== null);
  const hasKey = data.use((s) => !!s.settings.tmdbKey);
  const asking = openings.use((s) => s.asking);
  useEffect(() => wantOpenings(year), [year]);
  const waiting = hasKey && unsure.length > GUESSED;
  if (!loaded || films.length + out.length < FEW) return null;
  return (
    <section>
      <header className="shelf-head">
        <h2>개봉작 TOP {(!waiting && films.length) || 10}</h2>
        {waiting ? (
          <p role="status">{asking ? '개봉일을 확인하고 있어요' : '인터넷에 연결되면 보여 드려요'}</p>
        ) : (
          <Button look="plain" onClick={() => openSheet({ kind: 'top', year })}>모두 보기</Button>
        )}
      </header>
      <ol className="shelf" key={`${year}${waiting}`}>
        {waiting
          ? Array.from({ length: 10 }, (_, i) => (
              <li key={i} aria-hidden="true">
                <span className="poster" />
              </li>
            ))
          : films.map(({ movie, stars }, i) => {
              const entry = recorded.get(movie.tmdbId);
              return (
                <li key={movie.tmdbId}>
                  <button type="button" onClick={() => openSeen(movie, entry)}>
                    <Poster movie={movie} {...(entry && { entry })} />
                    <span>
                      <b>{i + 1}</b> {movie.title}
                    </span>
                    <Stars value={stars} size={13} />
                  </button>
                </li>
              );
            })}
      </ol>
    </section>
  );
}

/** The same as a picture to share or save. "편집" exchanges it for the list of its films. */
export function TopSheet({ year, onClose }: { year: number; onClose: () => void }) {
  const { films, out } = useTop(year);
  const [editing, setEditing] = useState(false);
  const recorded = useRecorded();
  const of = directors.use((s) => s.of);
  const shown = useMemo(
    () =>
      films.map((f) => {
        const entry = recorded.get(f.movie.tmdbId);
        return { ...f, by: directorNames(f.movie, of).join(', '), ...(entry && { entry }) };
      }),
    [films, recorded, of],
  );
  const title = `${year}년 개봉작 TOP ${films.length || 10}`;
  /** A tap anywhere on the row moves the film from one list to the other. */
  const row = ({ movie, stars }: Given, isOut: boolean) => {
    const entry = recorded.get(movie.tmdbId);
    const Icon = isOut ? CirclePlus : CircleMinus;
    return (
      <button
        key={movie.tmdbId}
        type="button"
        className="entry-row choice"
        aria-label={`${movie.title} ${isOut ? '다시 넣기' : '빼기'}`}
        onClick={() => leaveOut(movie.tmdbId!, !isOut)}
      >
        <Icon aria-hidden="true" />
        <Poster movie={movie} {...(entry && { entry })} />
        <span className="entry-text">
          <strong>{movie.title}</strong>
          <span className="entry-sub">
            <Stars value={stars} size={13} />
          </span>
        </span>
      </button>
    );
  };
  return (
    <>
      <SheetHead
        title={title}
        left={<Button look="plain" onClick={() => setEditing(!editing)}>{editing ? '완료' : '편집'}</Button>}
        right={<Close onClose={onClose} />}
      />
      {editing ? (
        <div className="scroll">
          <Group note={`국내 개봉일이 ${year}년인 영화를 별점순, 가나다순으로 놓아요. 영화를 빼면 다음 영화가 올라와요.`}>
            {films.map((f) => row(f, false))}
          </Group>
          {out.length > 0 && <Group title="뺀 영화">{out.map((f) => row(f, true))}</Group>}
        </div>
      ) : films.length ? (
        <PictureView spec={{ kind: 'top', year, films: shown }} label={title} long />
      ) : (
        <Empty title="순위에 남은 영화가 없어요">편집을 누르면 뺀 영화를 다시 넣을 수 있어요.</Empty>
      )}
    </>
  );
}
