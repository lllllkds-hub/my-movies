import { Bookmark, CalendarPlus, Check, Search, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { advice, decide, ENOUGH, guessFor, mark, openAdvice, rate, undo, useFilmInfo } from '../data/suggest';
import { data } from '../data/store';
import type { Film, Suggestion } from '../lib/suggest';
import { tmdbMessage } from '../lib/tmdb';
import type { Mark, Movie, Verdict } from '../lib/types';
import { Faces } from './Cast';
import { Button, cx, Empty, Group, IconButton, LinkRow, Poster, RatingInput, Stars } from './parts';
import { movieLine } from './Records';
import { SheetHead } from './Sheet';
import { openAddFilm, openSheet } from './state';

const VERDICTS: { id: Verdict; label: string; Icon: typeof Check }[] = [
  { id: 'seen', label: '봤어요', Icon: Check },
  { id: 'later', label: '안 봤어요', Icon: Bookmark },
  { id: 'no', label: '관심 없어요', Icon: X },
];
const LISTS: Record<Verdict, string> = { seen: '달력에 없는 본 영화', later: '나중에 볼 영화', no: '관심 없는 영화' };

const idOf = (f: Film) => f.movie.tmdbId!;

export function SuggestHead() {
  const some = advice.use((s) => s.past.length > 0);
  return (
    <header className="title">
      <h1>추천</h1>
      {some && (
        <Button className="undo" onClick={undo}>
          <Undo2 aria-hidden="true" />
          되돌리기
        </Button>
      )}
    </header>
  );
}

/** The films with one answer that are not in the calendar, the latest answers first. */
function useMarked(verdict: Verdict): Mark[] {
  const marks = data.use((s) => s.marks);
  const entries = data.use((s) => s.entries);
  return useMemo(() => {
    const recorded = new Set(entries.map((e) => e.movie.tmdbId));
    return Object.values(marks ?? {})
      .filter((m) => m.verdict === verdict && !recorded.has(m.movie.tmdbId))
      .sort((a, b) => b.updatedAt - a.updatedAt || b.rating - a.rating || a.movie.title.localeCompare(b.movie.title, 'ko'));
  }, [marks, entries, verdict]);
}

/** False while there are too few films of mine to guess anything. */
const useGuesses = () => advice.use((s) => s.compared.films >= ENOUGH);

/** My probable stars beside those of TMDB's users. */
function Scores({ film, guess }: { film: Film; guess: number | undefined }) {
  const guesses = useGuesses();
  return (
    <dl className="votes">
      {guesses && guess !== undefined && (
        <div>
          <dt>예상 별점</dt>
          <dd>
            <Stars value={guess} />
            <b>{guess.toFixed(1)}</b>
          </dd>
        </div>
      )}
      {film.votes > 0 && (
        <div>
          <dt>TMDB 이용자</dt>
          <dd>
            <Stars value={film.vote / 2} />
            {(film.vote / 2).toFixed(1)}
          </dd>
        </div>
      )}
    </dl>
  );
}

const points = (stars: number) => `${stars % 1 ? stars.toFixed(1) : stars}점`;

/** Why a film was picked, in one sentence, and my films behind it. */
function reason({ because, movie }: Suggestion, lean: Map<string, number> | undefined): { text: string; mine: Movie[] } {
  const { director, stars } = because[0] ?? {};
  if (director) {
    const { name, mine } = director;
    const text =
      mine.length > 1
        ? `${name} 감독의 영화 ${mine.length}편에 평균 ${stars!.toFixed(1)}점을 주셨어요`
        : `${name} 감독의 ‘${mine[0]!.title}’에 ${points(stars!)}을 주셨어요`;
    return { text, mine: mine.slice(0, 2) };
  }
  const beside = because.filter((s) => s.movie).slice(0, 2);
  if (beside.length) {
    return { text: `${beside.map((s) => `‘${s.movie!.title}’ ${points(s.stars!)}`).join(', ')}을 보고 골랐어요`, mine: beside.map((s) => s.movie!) };
  }
  const played = because.find((s) => s.actor);
  if (played) return { text: `${played.actor!.name} 배우가 나온 영화에 평균 ${played.stars!.toFixed(1)}점을 주셨어요`, mine: [] };
  const liked = movie.genres?.filter((g) => (lean?.get(g) ?? 0) >= 0.1).sort((x, y) => lean!.get(y)! - lean!.get(x)!)[0];
  return { text: liked ? `별점을 후하게 주시는 ${liked} 영화예요` : 'TMDB 이용자들이 높게 평가한 영화예요', mine: [] };
}

function Why({ film }: { film: Suggestion }) {
  const { text, mine } = reason(film, advice.use((s) => s.taste)?.lean);
  return (
    <p className="why">
      {mine.length > 0 && (
        <span className="why-pics" aria-hidden="true">
          {mine.map((movie) => (
            <Poster key={movie.tmdbId} movie={movie} />
          ))}
        </span>
      )}
      <span>{text}</span>
    </p>
  );
}

function Card({ card, rating }: { card: Suggestion; rating: boolean }) {
  const info = useFilmInfo(idOf(card));
  const movie = { ...card.movie, ...info?.movie };
  const people = [info?.director && `감독 ${info.director}`, info?.cast.length && `출연 ${info.cast.slice(0, 3).map((a) => a.name).join(', ')}`].filter(Boolean);
  return (
    <article className="card deck-card">
      <button type="button" className="deck-film" onClick={() => openSheet({ kind: 'film', film: card })}>
        <Poster movie={card.movie} size="w500" />
        <span className="deck-text">
          <strong>{movie.title}</strong>
          <span className="deck-line">{movieLine({ movie })}</span>
          <Scores film={card} guess={card.guess} />
          <span className="deck-people">{people.join(' · ')}</span>
        </span>
      </button>
      <Why film={card} />
      <p className="plot">{info?.plot}</p>
      {rating ? (
        <GiveStars title={movie.title} />
      ) : (
        <div className="verdicts">
          {VERDICTS.map(({ id, label, Icon }) => (
            <button key={id} type="button" onClick={() => decide(id)}>
              <Icon aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

/** Stars for a film that was seen. Letting go of them brings the next film. */
function GiveStars({ title }: { title: string }) {
  const [stars, setStars] = useState(0);
  const now = useRef(0);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className="verdicts give" role="group" aria-label={`‘${title}’ 별점`}>
      <RatingInput
        value={stars}
        onChange={(v) => {
          clearTimeout(timer.current);
          now.current = v;
          setStars(v);
        }}
        onRelease={() => {
          if (now.current) timer.current = window.setTimeout(() => rate(now.current), 650);
        }}
      />
      <Button onClick={() => (clearTimeout(timer.current), rate(stars))}>{stars ? '다음' : '건너뛰기'}</Button>
    </div>
  );
}

function Deck() {
  const { ready, card, rating, problem, progress } = advice.use((s) => s);
  const key = data.use((s) => s.settings.tmdbKey);
  if (!key) {
    return (
      <div className="card deck-card blank">
        <Empty title="TMDB 키가 필요해요">영화를 추천하려면 포스터 검색에 쓰는 키를 먼저 넣어 주세요.</Empty>
        <Button look="fill" onClick={() => openSheet({ kind: 'settings' })}>설정에서 키 넣기</Button>
      </div>
    );
  }
  if (card) return <Card key={idOf(card)} card={card} rating={rating} />;
  if (problem) {
    return (
      <div className="card deck-card blank">
        <Empty title="추천을 가져오지 못했어요">{tmdbMessage[problem]}</Empty>
        {problem === 'key' ? (
          <Button onClick={() => openSheet({ kind: 'settings' })}>설정 열기</Button>
        ) : (
          <Button onClick={openAdvice}>다시 시도</Button>
        )}
      </div>
    );
  }
  if (!ready) {
    return (
      <div className="card deck-card blank" role="status">
        <div className="empty">
          <strong>취향을 살펴보고 있어요</strong>
          <p>별점을 준 영화와 TMDB 이용자들의 평점을 비교해요</p>
          <progress value={progress} max={1} />
        </div>
      </div>
    );
  }
  return (
    <div className="card deck-card blank">
      <Empty title="지금은 추천할 영화가 없어요">별점을 남긴 영화가 늘면 새로 찾아 드려요.</Empty>
    </div>
  );
}

/** Posters with a line of stars below; a tap opens the film. */
function FilmGrid({ films }: { films: Mark[] }) {
  // Works the guesses out again whenever the taste has changed.
  advice.use((s) => s.later);
  const guesses = useGuesses();
  return (
    <div className="poster-grid films">
      {films.map((m) => {
        const guess = guesses && m.verdict === 'later' ? guessFor(m)?.guess : undefined;
        return (
          <button key={idOf(m)} type="button" onClick={() => openSheet({ kind: 'film', film: { movie: m.movie, vote: m.vote, votes: m.votes } })}>
            <Poster movie={m.movie} lazy />
            <span>{m.movie.title}</span>
            {guess !== undefined && <small>예상 {guess.toFixed(1)}</small>}
            {m.rating > 0 && (
              <small>
                <Stars value={m.rating} size={12} />
              </small>
            )}
          </button>
        );
      })}
    </div>
  );
}

function Later({ most }: { most: number }) {
  const films = useMarked('later');
  return (
    <section className="later">
      <header>
        <h2>{LISTS.later}</h2>
        {films.length > 0 && <p>{films.length.toLocaleString()}편</p>}
      </header>
      {films.length ? (
        <FilmGrid films={films.slice(0, most)} />
      ) : (
        <p className="later-none">‘안 봤어요’를 누른 영화가 여기에 모여요.</p>
      )}
      {films.length > most && (
        <Button className="wide-btn" onClick={() => openSheet({ kind: 'marks', verdict: 'later' })}>
          {films.length.toLocaleString()}편 모두 보기
        </Button>
      )}
    </section>
  );
}

const signed = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}`;

/** Where I give more or fewer stars than the votes of TMDB's users suggest. */
function TasteCard() {
  const taste = advice.use((s) => s.taste);
  const { films, mine, theirs } = advice.use((s) => s.compared);
  if (!taste || films < 8) return null;
  const all = [...taste.lean].filter(([, v]) => Math.abs(v) >= 0.05).sort((a, b) => b[1] - a[1]);
  const more = all.filter(([, v]) => v > 0).slice(0, 3);
  const less = all.filter(([, v]) => v < 0).slice(-3);
  const rows = [...more, ...less];
  const most = Math.max(0.3, ...rows.map(([, v]) => Math.abs(v)));
  const lead = [more[0] && `${more[0][0]}에 후하고`, less.at(-1) && `${less.at(-1)![0]}에 짜요`].filter(Boolean).join(' ').replace(/하고$/, '해요');
  return (
    <section className="card taste">
      <h2>TMDB 이용자와 비교한 내 취향</h2>
      <p className="card-lead">{lead || '이용자들과 거의 같아요'}</p>
      {rows.length > 0 && (
        <ul>
          {rows.map(([name, v]) => (
            <li key={name} className={v > 0 ? 'up' : 'down'}>
              <span>{name}</span>
              <span className="lean" style={{ '--w': `${(Math.abs(v) / most) * 50}%` } as CSSProperties} />
              <b>{signed(v)}</b>
            </li>
          ))}
        </ul>
      )}
      <p className="card-note">
        같은 영화 {films.toLocaleString()}편에 나는 평균 {mine.toFixed(1)}점, TMDB 이용자는 {theirs.toFixed(1)}점을 줬어요. 막대는 이용자 평점으로 짐작한 것보다 별을 더 주거나 덜 준 장르예요.
      </p>
    </section>
  );
}

function More() {
  const seen = useMarked('seen').length;
  const no = useMarked('no').length;
  return (
    <Group note="왓챠피디아에서 평가한 영화를 한꺼번에 가져오면 이미 본 영화는 추천하지 않고, 그 별점까지 취향에 넣어요.">
      <LinkRow label="왓챠피디아 별점 가져오기" onClick={() => openSheet({ kind: 'watcha' })} />
      {seen > 0 && <LinkRow label={LISTS.seen} value={`${seen.toLocaleString()}편`} onClick={() => openSheet({ kind: 'marks', verdict: 'seen' })} />}
      {no > 0 && <LinkRow label={LISTS.no} value={`${no.toLocaleString()}편`} onClick={() => openSheet({ kind: 'marks', verdict: 'no' })} />}
    </Group>
  );
}

export function Suggest({ wide }: { wide: boolean }) {
  useEffect(openAdvice, []);
  return (
    <main className="suggest">
      <div className="suggest-main">
        <Deck />
        {!wide && <Later most={6} />}
        <TasteCard />
        <More />
      </div>
      {wide && (
        <aside className="panel">
          <Later most={60} />
        </aside>
      )}
    </main>
  );
}

const Close = ({ onClose }: { onClose: () => void }) => (
  <IconButton label="닫기" className="round" onClick={onClose}>
    <X />
  </IconButton>
);

/** One film in full, with the same choices as on the card. */
export function FilmSheet({ film, onClose }: { film: Film; onClose: () => void }) {
  const id = idOf(film);
  const info = useFilmInfo(id);
  const now = data.use((s) => s.marks)?.[id];
  advice.use((s) => s.taste);
  const guess = guessFor(film);
  const movie = { ...film.movie, ...info?.movie };
  const section = (title: string, children: ReactNode) => (
    <section className="group">
      <h3>{title}</h3>
      {children}
    </section>
  );
  return (
    <>
      <SheetHead title="영화 정보" right={<Close onClose={onClose} />} />
      <div className="scroll film">
        <div className="detail-top">
          <Poster movie={film.movie} size="w500" />
          <div>
            <h2>{movie.title}</h2>
            <p className="detail-line">{movieLine({ movie })}</p>
            {info?.director && <p className="detail-line">감독 {info.director}</p>}
            <Scores film={film} guess={now?.verdict === 'seen' ? undefined : guess?.guess} />
          </div>
        </div>
        <div className="verdicts">
          {VERDICTS.map(({ id: verdict, label, Icon }) => (
            <button
              key={verdict}
              type="button"
              aria-pressed={now?.verdict === verdict}
              onClick={() => mark(film, now?.verdict === verdict ? null : verdict)}
            >
              <Icon aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        {now?.verdict === 'seen' && <RatingInput value={now.rating} onChange={(v) => v !== now.rating && mark(film, 'seen', v)} />}
        {guess && now?.verdict !== 'seen' && <Why film={guess} />}
        {info?.plot && section('줄거리', <p className="group-box film-plot">{info.plot}</p>)}
        {!!info?.cast.length && section('출연', <Faces people={info.cast.map((actor) => ({ actor, films: 0 }))} />)}
        <Button
          className="wide-btn"
          onClick={() => {
            onClose();
            openAddFilm({ ...film.movie, ...info?.movie }, now?.verdict === 'seen' ? now.rating : 0);
          }}
        >
          <CalendarPlus aria-hidden="true" />
          달력에 기록하기
        </Button>
      </div>
    </>
  );
}

const PAGE = 90;

/** Every film with one answer, for looking it up or changing it. */
export function MarkList({ verdict, onClose }: { verdict: Verdict; onClose: () => void }) {
  const films = useMarked(verdict);
  const [q, setQ] = useState('');
  const [most, setMost] = useState(PAGE);
  const plain = (s: string) => s.toLowerCase().replace(/\s/g, '');
  const shown = q.trim() ? films.filter((m) => plain(`${m.movie.title}${m.movie.original ?? ''}`).includes(plain(q))) : films;
  return (
    <>
      <SheetHead title={`${LISTS[verdict]} ${films.length.toLocaleString()}편`} right={<Close onClose={onClose} />} />
      {films.length > 20 && (
        <label className="search">
          <Search aria-hidden="true" />
          <input type="search" enterKeyHint="search" placeholder="제목" aria-label="제목으로 찾기" value={q} onChange={(e) => (setQ(e.target.value), setMost(PAGE))} />
        </label>
      )}
      <div className={cx('scroll', 'marks')}>
        <FilmGrid films={shown.slice(0, most)} />
        {shown.length > most && (
          <Button className="wide-btn" onClick={() => setMost(most + PAGE)}>
            더 보기
          </Button>
        )}
        {!shown.length && <Empty title={films.length ? '찾는 영화가 없어요' : '아직 고른 영화가 없어요'} />}
      </div>
    </>
  );
}
