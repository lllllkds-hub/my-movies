import { ChevronRight, CircleMinus, CirclePlus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { cups, keepCup, type Cup } from '../data/cups';
import { directors, openings, wantOpenings } from '../data/lookups';
import { data, leaveOut, rank } from '../data/store';
import { choicesFor, shuffle } from '../lib/cup';
import { directorNames } from '../lib/directors';
import { ask } from '../lib/notice';
import { score } from '../lib/stats';
import type { Given } from '../lib/suggest';
import { PLACES, topTen } from '../lib/top';
import { Games } from './Cup';
import { Button, Group, Poster, Stars, useBarColour } from './parts';
import { StoryPicture } from './Picture';
import { Close, Sheet, SheetHead } from './Sheet';
import { openSeen, openSheet, useRecorded, useSeen } from './state';

/** Fewer films than this make no ranking. */
const FEW = 3;
/** The years of so many films can be a guess for a moment: they are new ones, and the guess is nearly always right. */
const GUESSED = 5;

const ids = (films: Given[]) => films.map((f) => f.movie.tmdbId!);

function useTop(year: number) {
  const seen = useSeen();
  const marks = data.use((s) => s.marks);
  const settings = data.use((s) => s.settings);
  const of = openings.use((s) => s.of);
  return useMemo(() => {
    const top = topTen(seen, marks ?? {}, of, year, settings);
    /** Films that came after I had put the others in order. */
    const fresh = top.ranked.length ? top.films.filter((f) => !top.ranked.includes(f)) : [];
    return { ...top, fresh };
  }, [seen, marks, of, year, settings]);
}

/** The films of a year that can get into my ranking, or the ranking once I have made it. */
export function TopCard({ year }: { year: number }) {
  const { films, ranked, fresh, out, unsure } = useTop(year);
  const recorded = useRecorded();
  const started = cups.use((s) => !!s.of[year]?.choices.length);
  const loaded = data.use((s) => s.marks !== null);
  const hasKey = data.use((s) => !!s.settings.tmdbKey);
  const asking = openings.use((s) => s.asking);
  useEffect(() => wantOpenings(year), [year]);
  const waiting = hasKey && unsure.length > GUESSED;
  if (!loaded || films.length + out.length < FEW) return null;
  const mine = ranked.slice(0, PLACES);
  const inOrder = mine.length > 0;
  const openList = () => openSheet({ kind: 'top', year, list: true });
  const more = inOrder && (started ? '순위를 다시 정하던 중이에요' : fresh.length > 0 && `새 영화 ${fresh.length}편의 순위를 정해 주세요`);
  return (
    <section>
      <header className="shelf-head">
        <h2>
          개봉작 TOP {(!waiting && (mine.length || Math.min(PLACES, films.length))) || PLACES}
          {!waiting && !inOrder && ' 후보'}
        </h2>
        {waiting ? (
          <p role="status">{asking ? '개봉일을 확인하고 있어요' : '인터넷에 연결되면 보여 드려요'}</p>
        ) : inOrder ? (
          <Button look="plain" onClick={() => openSheet({ kind: 'top', year })}>모두 보기</Button>
        ) : (
          <Button look="fill" onClick={openList}>{started ? '이어서 고르기' : '순위 정하기'}</Button>
        )}
      </header>
      {!waiting && !inOrder && (
        <p className="shelf-say">
          {films.length > 1
            ? `${films.length > PLACES ? `별점 ${score(films.at(-1)!.stars)} 이상 ` : ''}${films.length}편 중에서 둘씩 골라 순위를 정해요`
            : '뺀 영화를 다시 넣으면 순위를 정할 수 있어요'}
        </p>
      )}
      <ol className="shelf" key={`${year}${waiting}${inOrder}`}>
        {waiting
          ? Array.from({ length: PLACES }, (_, i) => (
              <li key={i} aria-hidden="true">
                <span className="poster" />
              </li>
            ))
          : (inOrder ? mine : films).map(({ movie, stars }, i) => {
              const entry = recorded.get(movie.tmdbId);
              return (
                <li key={movie.tmdbId}>
                  <button type="button" onClick={() => openSeen(movie, entry)}>
                    <Poster movie={movie} {...(entry && { entry })} />
                    <span>
                      {inOrder && <b>{i + 1} </b>}
                      {movie.title}
                    </span>
                    {!inOrder && <Stars value={stars} size={13} />}
                  </button>
                </li>
              );
            })}
      </ol>
      {!waiting && more && (
        <button type="button" className="shelf-more" onClick={openList}>
          {more}
          <ChevronRight aria-hidden="true" />
        </button>
      )}
    </section>
  );
}

/** The films to choose from. A tap on one takes it out or lets it in again. */
function Films({ year, onStart, onClose }: { year: number; onStart: () => void; onClose: () => void }) {
  const { films, ranked, fresh, out } = useTop(year);
  const recorded = useRecorded();
  const said = cups.use((s) => s.of[year]?.choices.length ?? 0);
  const places = Math.min(PLACES, films.length);
  const choices = useMemo(() => choicesFor(films.length, PLACES), [films.length]);
  const start = (order: Given[], others: Given[]) => {
    keepCup(year, { order: ids(order), films: shuffle(ids(others)), choices: [] });
    onStart();
  };
  const anew = async () => {
    if (said && !(await ask({ title: '처음부터 다시 고를까요?', message: `지금까지 고른 ${said}번은 지워져요.`, confirm: '다시 고르기' }))) return;
    start([], films);
  };
  const row = ({ movie, stars }: Given, isOut: boolean, place = 0) => {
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
          <strong>
            {place > 0 && place <= PLACES && <b>{place} </b>}
            {movie.title}
          </strong>
          <span className="entry-sub">
            <Stars value={stars} size={13} />
          </span>
        </span>
      </button>
    );
  };
  const least = films.length > PLACES ? `별점이 ${score(films.at(-1)!.stars)} 이상인` : '별점을 준';
  const again = said > 0 || ranked.length > 0;
  return (
    <>
      <SheetHead title={`${year}년 개봉작 월드컵`} right={<Close onClose={onClose} />} />
      <div className="scroll">
        <p className="cup-say">
          {fresh.length > 0 && !said
            ? `새 영화만 고르면 서너 번 만에 제자리를 찾아요. 처음부터 다시 고르면 모두 ${choices}번쯤이에요.`
            : `둘 중 더 좋은 영화를 고르면 1위부터 ${places}위까지 정해져요. 모두 ${choices}번쯤 고르고, 중간에 닫아도 이어서 할 수 있어요.`}
        </p>
        {fresh.length > 0 && <Group title="새 영화">{fresh.map((f) => row(f, false))}</Group>}
        <Group title={ranked.length ? '지금 순위' : `후보 ${films.length}편`} note={`국내 개봉일이 ${year}년이고 ${least} 영화예요. 누르면 후보에서 빠져요.`}>
          {ranked.length ? ranked.map((f, i) => row(f, false, i + 1)) : films.map((f) => row(f, false))}
        </Group>
        {out.length > 0 && <Group title="뺀 영화">{out.map((f) => row(f, true))}</Group>}
      </div>
      <div className="sheet-foot">
        {said > 0 ? (
          <Button look="fill" onClick={onStart}>이어서 고르기</Button>
        ) : (
          fresh.length > 0 && <Button look="fill" onClick={() => start(ranked, fresh)}>새 영화 {fresh.length}편만 고르기</Button>
        )}
        <Button look={said || fresh.length ? 'soft' : 'fill'} disabled={films.length < 2} onClick={() => void anew()}>
          {again ? '처음부터 다시 고르기' : '시작'}
        </Button>
      </div>
    </>
  );
}

/** The ranking of a year: its films, the games between them, and the picture of the ten best. */
export function Top({ year, list, open, onClose, onGone }: { year: number; list?: boolean; open: boolean; onClose: () => void; onGone: () => void }) {
  const { films, ranked } = useTop(year);
  const [page, setPage] = useState<'films' | 'games' | 'picture'>(list || !ranked.length ? 'films' : 'picture');
  /** The games that have just come to an end. */
  const [ended, setEnded] = useState<Cup | null>(null);
  /** How often I went back to them. */
  const [again, setAgain] = useState(0);
  const recorded = useRecorded();
  const of = directors.use((s) => s.of);
  const shown = useMemo(
    () =>
      ranked.slice(0, PLACES).map(({ movie }) => {
        const entry = recorded.get(movie.tmdbId);
        return { movie, by: directorNames(movie, of).join(', '), ...(entry && { entry }) };
      }),
    [ranked, recorded, of],
  );
  const inStory = page === 'picture' && shown.length > 0;
  useBarColour('#000000', open && inStory);
  const done = (cup: Cup, order: number[]) => {
    rank(year, [...order, ...ids(films).filter((id) => !order.includes(id))]);
    keepCup(year, null);
    setEnded(cup);
    setPage('picture');
  };
  const back = () => {
    if (ended) keepCup(year, { ...ended, choices: ended.choices.slice(0, -1) });
    setPage(ended ? 'games' : 'films');
    setEnded(null);
    setAgain(again + 1);
  };
  const label = `${year}년 개봉작 TOP ${shown.length || PLACES}`;
  // One of the two is closed all the time; only when both are, nothing is left to show.
  const gone = () => {
    if (!open) onGone();
  };
  return (
    <>
      <Sheet open={open && !inStory} onClose={onClose} onGone={gone} label={`${year}년 개봉작 월드컵`} size="tall" className="s-top">
        {page === 'games' || ended ? (
          <Games key={again} year={year} films={films} onDone={done} onClose={onClose} />
        ) : (
          <Films year={year} onStart={() => setPage('games')} onClose={onClose} />
        )}
      </Sheet>
      <Sheet open={open && inStory} onClose={onClose} onGone={gone} label={label} size="full" className="s-top-story">
        <StoryPicture spec={{ kind: 'top', year, films: shown }} label={label} onClose={onClose}>
          <Button onClick={back}>{ended ? '되돌리기' : '순위 다시 정하기'}</Button>
        </StoryPicture>
      </Sheet>
    </>
  );
}
