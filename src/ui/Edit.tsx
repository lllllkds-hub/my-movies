import { Camera, ChevronLeft, Image as ImageIcon, LoaderCircle, Search, Ticket, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { data, saveEntry, usePhoto } from '../data/store';
import { lastBooking, longDate, shortDate } from '../lib/dates';
import { ask, notify } from '../lib/notice';
import { PhotoError, shrink } from '../lib/photos';
import { CINEMAS, STREAMING } from '../lib/places';
import { asMovie, movieDetails, moviePosters, nowPlaying, searchMovies, TmdbError, tmdbMessage, type Hit } from '../lib/tmdb';
import type { Entry, Movie, PhotoEdits } from '../lib/types';
import type { TicketInfo } from '../receipt/parse';
import { Button, cx, DayPicker, IconButton, Poster, RatingInput } from './parts';
import { movieLine } from './Records';
import { SheetHead } from './Sheet';
import { draftOf, openSheet, ui, type Draft } from './state';

/** Places used before come first, the most frequent at the front. */
function usePlaces() {
  const entries = data.use((s) => s.entries);
  return useMemo(() => {
    const n = new Map<string, number>();
    for (const e of entries) if (e.place) n.set(e.place, (n.get(e.place) ?? 0) + 1);
    const own = [...n].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([p]) => p);
    return [...own, ...[...CINEMAS, ...STREAMING].filter((p) => !own.includes(p))];
  }, [entries]);
}

/** The address of an image that is chosen but not saved. */
function useBlobUrl(blob: Blob | null | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return setUrl(null);
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

export function PhotoButton({ onPick, camera, className = 'btn soft', children }: {
  onPick: (f: File) => void;
  camera?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => input.current!.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        {...(camera && { capture: 'environment' as const })}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onPick(f);
        }}
      />
    </>
  );
}

type Reading = { stage: 'download' | 'read' | 'film'; value: number } | null;
const STAGE = {
  download: '처음 한 번만 글자 인식 파일을 받고 있어요 (약 38MB)',
  read: '티켓의 글자를 읽고 있어요',
  film: '어떤 영화인지 찾고 있어요',
};

/** Reads a ticket photo; the recognizer is loaded only when it is first needed. */
async function readTicket(photo: Blob, today: string, on: (r: Reading) => void): Promise<TicketInfo> {
  on({ stage: 'read', value: 0 });
  const [{ readText }, { parseTicket }] = await Promise.all([import('../receipt/ocr'), import('../receipt/parse')]);
  const rows = await readText(photo, on);
  return parseTicket(rows, today, data.get().entries.map((e) => e.place));
}

const Progress = ({ reading }: { reading: NonNullable<Reading> }) => (
  <div className="reading" role="status">
    <LoaderCircle className="spin" aria-hidden="true" />
    <span>
      {STAGE[reading.stage]}
      <progress value={reading.value} max={1} />
    </span>
  </div>
);

/** What came of reading a ticket. */
interface Note {
  /** "CGV 목동" */
  place: string;
  /** "7관 F20, F21" */
  seat: string;
  /** The cinemas it may be, where the ticket shows only a branch name that several chains have. */
  twins: string[];
  /** What the photo did not show: "좌석은" */
  missing: string;
  error?: string;
  /** The film was found by its title on the ticket, or was even recorded on that day before. */
  film?: 'found' | 'again';
  /** The record named another chain's cinema of the same branch name. */
  corrected?: boolean;
  /** A date on the ticket that differs from the one in the form. */
  date?: string;
}

const noteText = ({ place, seat, twins, missing, film, corrected }: Note, picking: boolean) => {
  if (film === 'again') {
    const next = corrected ? '영화관을 고쳤으니 확인하고 저장해 주세요.' : '저장하면 이 사진이 티켓 사진으로 남아요.';
    return `이 날 이미 기록한 영화라서 그 기록을 열었어요. ${next}`;
  }
  const later = picking ? '영화를 고른 뒤 ' : '';
  if (!place && !seat && !twins.length) return `사진에서 영화관과 좌석을 찾지 못했어요. ${later}직접 적어 주세요. 사진은 함께 저장돼요.`;
  if (!place && twins.length && !picking) {
    return `지점 이름이 같은 영화관이 여러 곳이에요. 어디인지 골라 주세요.${missing && ` ${missing} 찾지 못했어요.`}`;
  }
  if (missing) return `${missing} 찾지 못했어요. ${later}직접 적어 주세요.`;
  if (picking) return '티켓에서 읽었어요. 이제 영화를 골라 주세요.';
  if (twins.length) return '티켓에 영화관 이름이 없어서 지점 이름으로 골랐어요. 다르면 바꿔 주세요.';
  return `티켓에서 읽었어요. ${film ? '영화나 좌석이 다르면' : '다르면 아래에서'} 고쳐 주세요.`;
};

const NoteText = ({ note, picking }: { note: Note; picking: boolean }) => (
  <p>
    {(note.place || note.seat) && <strong>{[note.place, note.seat].filter(Boolean).join(' · ')}</strong>}
    {note.error ?? noteText(note, picking)}
  </p>
);

/** "롯데시네마 신도림" and "씨네Q 신도림" */
const sameBranch = (a: string, b: string) => a !== b && a.includes(' ') && a.slice(a.indexOf(' ')) === b.slice(b.indexOf(' '));

/** Says whether the sheet may close. The phone's back button (not `byButton`) only goes one step back. */
export type Guard = (byButton: boolean) => Promise<boolean>;

export function Edit({ draft: first, ticket, unsaved, keep, onClose, onSaved, guard }: {
  draft: Draft;
  /** A picture to read straight away. */
  ticket?: Blob;
  /** `draft` was typed before the app was closed, and is not saved yet. */
  unsaved?: boolean;
  /** Stores the form in case the phone closes the app. */
  keep: (d: Draft | null) => void;
  /** Leaves the form, after asking when something is unsaved. */
  onClose: () => void;
  onSaved: () => void;
  /** Lets the sheet ask before throwing away what was typed. */
  guard: React.RefObject<Guard | null>;
}) {
  const [draft, setDraft] = useState(first);
  const [step, setStep] = useState<'pick' | 'poster' | 'form'>(first.movie ? 'form' : 'pick');
  const [query, setQuery] = useState('');
  /** The title on the ticket, when it chose the film: searched for again if that was wrong. */
  const [title, setTitle] = useState('');
  const [reading, setReading] = useState<Reading>(null);
  const [note, setNote] = useState<Note | null>(null);
  /** Fields filled from the ticket and not touched since. */
  const [filled, setFilled] = useState<ReadonlySet<string>>(new Set());
  const filledNow = useRef(filled);
  filledNow.current = filled;
  const [saving, setSaving] = useState(false);
  const today = ui.use((s) => s.today);
  const draftNow = useRef(draft);
  draftNow.current = draft;
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const change = (p: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...p }));
    setFilled((f) => (Object.keys(p).some((k) => f.has(k)) ? new Set([...f].filter((k) => !(k in p))) : f));
  };

  const dirty = (unsaved || draft !== first) && (!!draft.movie || !!draft.photos.ticket);
  useEffect(() => keep(dirty && draft.movie ? draft : null), [draft, dirty]);
  guard.current = async (byButton) => {
    if (!byButton && step !== 'form' && draft.movie) {
      setStep('form');
      return false;
    }
    const ok =
      !dirty ||
      (await ask({
        title: draft.id ? '바꾼 내용을 버릴까요?' : '작성 중인 기록을 버릴까요?',
        confirm: '버리기',
        cancel: '계속 쓰기',
        danger: true,
      }));
    if (ok) keep(null);
    return ok;
  };

  /** Stores the photo with the record and fills in what it says: the film as well, when it is the start of a record. */
  const addTicket = async (file: Blob, starting: boolean) => {
    setNote(null);
    setReading({ stage: 'read', value: 0 });
    try {
      const small = await shrink(file);
      if (!live.current) return;
      setDraft((d) => ({ ...d, photos: { ...d.photos, ticket: small } }));
      const t = await readTicket(file, today, (r) => live.current && setReading(r));
      if (!live.current) return;
      const { seatText } = await import('../receipt/parse');
      const seat = seatText(t);
      const tmdbKey = data.get().settings.tmdbKey;
      let found: { film: Hit | null; query: string } = { film: null, query: t.titles[0] ?? '' };
      if (starting && tmdbKey && t.titles.length && !draftNow.current.movie) {
        setReading({ stage: 'film', value: 1 });
        const { findFilm } = await import('../receipt/film');
        found = await findFilm(t.titles, t.date || draftNow.current.date, tmdbKey);
        if (!live.current) return;
      }
      // One chosen by hand in the meantime stays.
      const film = draftNow.current.movie ? null : found.film;
      const again = film && data.get().entries.find((e) => e.date === t.date && e.movie.tmdbId === film.id);
      const d = again ? draftOf(again) : draftNow.current;
      // What was typed by hand stays; only empty fields and earlier readings are filled.
      // "CGV" may still grow into "CGV 목동", and a saved cinema may have been misread for its namesake.
      const earlier = filledNow.current;
      const corrected = !!d.id && sameBranch(d.place, t.place);
      const fill: Partial<Draft> = {
        ...(t.place && (corrected || earlier.has('place') || t.place.startsWith(d.place)) && { place: t.place }),
        ...(seat && (earlier.has('seat') || !d.seat) && { seat }),
        ...(starting && t.date && { date: t.date }),
      };
      setDraft((now) => ({ ...now, ...(again ? { ...d, photos: now.photos } : film && { movie: asMovie(film) }), ...fill }));
      setFilled(new Set(Object.keys(fill)));
      if (film) {
        setTitle(found.query);
        setStep('form');
        if (!again) addDetails(film.id);
      } else if (starting) setQuery((q) => q || found.query);
      const missing = [!t.place && !t.twins.length && '영화관', !t.seat && '좌석', starting && !t.date && '날짜'].filter(Boolean).join(', ');
      setNote({
        place: t.place,
        seat,
        twins: t.twins,
        corrected,
        missing: missing && `${missing}${missing.endsWith('날짜') ? '는' : '은'}`,
        ...(film && { film: again ? 'again' : 'found' }),
        ...(!starting && t.date && t.date !== d.date && { date: t.date }),
      });
    } catch (e) {
      if (!live.current) return;
      if (!(e instanceof PhotoError)) console.error(e);
      setNote({
        place: '',
        seat: '',
        twins: [],
        missing: '',
        error: e instanceof PhotoError ? e.message : '글자를 읽지 못했어요. 인터넷 연결을 확인하고 다시 시도하거나 직접 적어 주세요.',
      });
    } finally {
      if (live.current) setReading(null);
    }
  };

  useEffect(() => void (ticket && addTicket(ticket, true)), []);

  /** Lets go of an own poster image: one chosen just now is dropped, one saved earlier gets deleted. */
  const withoutCover = ({ cover: _, ...photos }: PhotoEdits): PhotoEdits =>
    data.get().entries.find((e) => e.id === draft.id)?.cover ? { ...photos, cover: null } : photos;

  const pick = (movie: Movie, id?: number) => {
    // An own image belongs to the film it was chosen for. A title typed by hand may still be that film.
    const another = id !== undefined && id !== draft.movie?.tmdbId;
    change({ movie, ...(another && { photos: withoutCover(draft.photos) }) });
    setStep('form');
    if (id) addDetails(id);
  };

  /** Fetches the running time, the genres and the director. */
  const addDetails = (id: number) => {
    const tmdbKey = data.get().settings.tmdbKey;
    if (!tmdbKey) return;
    movieDetails(id, tmdbKey)
      .then((m) => {
        if (!live.current) return;
        // The poster may have been changed while the details were on their way.
        setDraft((d) => (d.movie?.tmdbId === id ? { ...d, movie: { ...m, ...(d.movie.poster && { poster: d.movie.poster }) } } : d));
      })
      .catch(() => undefined);
  };

  const pickPoster = (poster: string) => {
    change({ movie: { ...draft.movie!, poster }, photos: withoutCover(draft.photos) });
    setStep('form');
  };

  const ownPoster = async (f: File) => {
    try {
      const small = await shrink(f, 900, 350_000);
      if (!live.current) return;
      setDraft((d) => ({ ...d, photos: { ...d.photos, cover: small } }));
      setStep('form');
    } catch (e) {
      notify(e instanceof PhotoError ? e.message : '이미지를 불러오지 못했어요.');
    }
  };

  const save = async () => {
    if (!draft.movie || saving) return;
    setSaving(true);
    const before = data.get().entries.find((e) => e.id === draft.id);
    const now = Date.now();
    const has = (k: 'ticket' | 'cover') => (draft.photos[k] === undefined ? !!before?.[k] : draft.photos[k] !== null);
    const entry: Entry = {
      id: before?.id ?? crypto.randomUUID(),
      date: draft.date,
      movie: draft.movie,
      rating: draft.rating,
      review: draft.review.trim(),
      place: draft.place.trim(),
      seat: STREAMING.includes(draft.place.trim()) ? '' : draft.seat.trim(),
      ticket: has('ticket'),
      cover: has('cover'),
      ...(before?.pick && { pick: true }),
      createdAt: before?.createdAt ?? now,
      updatedAt: now,
    };
    try {
      await saveEntry(entry, draft.photos);
      keep(null);
      const { sel } = ui.get();
      ui.set({ month: entry.date.slice(0, 7), sel: sel ? { day: entry.date, id: entry.id } : null });
      notify(before ? '바꾼 내용을 저장했어요' : `${shortDate(entry.date)}에 ${entry.date > today ? '볼 영화로 올렸어요' : '기록했어요'}`);
      onSaved();
    } catch (e) {
      console.error(e);
      setSaving(false);
      notify('저장하지 못했어요. 기기의 저장 공간을 확인하고 다시 눌러 주세요.');
    }
  };

  if (step === 'pick') {
    return (
      <Pick
        query={query}
        setQuery={setQuery}
        changing={!!draft.movie}
        date={draft.date}
        reading={reading}
        note={note}
        photo={draft.photos.ticket}
        onTicket={draft.movie ? undefined : (f) => void addTicket(f, true)}
        onPick={pick}
        onClose={onClose}
        onBack={draft.movie ? () => setStep('form') : undefined}
      />
    );
  }
  if (step === 'poster') return <PosterPick draft={draft} onPick={pickPoster} onOwn={(f) => void ownPoster(f)} onBack={() => setStep('form')} />;
  return (
    <Form
      draft={draft}
      change={change}
      filled={filled}
      today={today}
      reading={reading}
      note={note}
      saving={saving}
      onUseDate={(date) => (change({ date }), setNote(null))}
      onUsePlace={(place) => (change({ place }), setNote((n) => n && { ...n, place, twins: [] }))}
      onTicket={(f) => void addTicket(f, false)}
      onChangeMovie={() => (setQuery(title), setStep('pick'))}
      onChangePoster={() => setStep('poster')}
      onBack={draft.id ? undefined : () => setStep('pick')}
      onClose={onClose}
      onSave={() => void save()}
    />
  );
}

/* ---------- 1. Choosing the film ---------- */

type Results = { state: 'idle' | 'busy' | 'ok'; hits: Hit[] } | { state: 'error'; hits: Hit[]; text: string };

function Pick(p: {
  query: string;
  setQuery: (q: string) => void;
  /** Replacing the film of a record that is already filled in. */
  changing: boolean;
  date: string;
  reading: Reading;
  note: Note | null;
  photo: Blob | null | undefined;
  onTicket: ((f: File) => void) | undefined;
  onPick: (m: Movie, id?: number) => void;
  onClose: () => void;
  onBack: (() => void) | undefined;
}) {
  const key = data.use((s) => s.settings.tmdbKey);
  const [found, setFound] = useState<Results>({ state: 'idle', hits: [] });
  const [playing, setPlaying] = useState<Hit[]>([]);
  const photo = useBlobUrl(p.photo);
  const q = p.query.trim();

  useEffect(() => {
    if (!key) return;
    const stop = new AbortController();
    nowPlaying(key, stop.signal).then(setPlaying).catch(() => undefined);
    return () => stop.abort();
  }, [key]);

  useEffect(() => {
    if (!q || !key) return setFound({ state: 'idle', hits: [] });
    const stop = new AbortController();
    setFound((f) => ({ state: 'busy', hits: f.hits }));
    const t = setTimeout(() => {
      searchMovies(q, key, stop.signal)
        .then((hits) => setFound({ state: 'ok', hits }))
        .catch((e) => {
          if (stop.signal.aborted) return;
          setFound({ state: 'error', hits: [], text: tmdbMessage[e instanceof TmdbError ? e.problem : 'other'] });
        });
    }, 280);
    return () => {
      clearTimeout(t);
      stop.abort();
    };
  }, [q, key]);

  const choose = (h: Hit) => p.onPick(asMovie(h), h.id);

  return (
    <>
      <SheetHead
        title={p.changing ? '영화 바꾸기' : p.reading ? '영화 기록' : longDate(p.date)}
        left={p.onBack ? <IconButton label="뒤로" className="round" onClick={p.onBack}><ChevronLeft /></IconButton> : null}
        right={<IconButton label="닫기" className="round" onClick={p.onClose}><X /></IconButton>}
      />
      <label className="search">
        <Search aria-hidden="true" />
        <input type="search" enterKeyHint="search" autoComplete="off" placeholder="어떤 영화를 봤나요?" aria-label="영화 제목" value={p.query} onChange={(e) => p.setQuery(e.target.value)} />
      </label>
      <div className="scroll">
        {p.reading && !q && photo && <img className="reading-photo" src={photo} alt="읽고 있는 티켓" />}
        {p.reading && <Progress reading={p.reading} />}
        {p.note && !p.reading && (
          <div className="reading-note" role="status">
            <NoteText note={p.note} picking />
          </div>
        )}
        {!q && p.onTicket && !p.reading && !p.photo && (
          <div className="ticket-start">
            <Ticket aria-hidden="true" />
            <p>
              <strong>티켓이나 영수증이 있나요?</strong>
              영화와 극장, 좌석, 날짜를 대신 채워 드려요.
            </p>
            <PhotoButton camera onPick={p.onTicket}>
              <Camera aria-hidden="true" />
              찍기
            </PhotoButton>
            <PhotoButton onPick={p.onTicket}>
              <ImageIcon aria-hidden="true" />
              앨범
            </PhotoButton>
          </div>
        )}
        {q ? (
          <>
            <ul className="hits" aria-busy={found.state === 'busy'}>
              {found.hits.map((h) => (
                <li key={h.id}>
                  <button type="button" className="entry-row" onClick={() => choose(h)}>
                    <Poster movie={{ tmdbId: h.id, title: h.title, ...(h.poster && { poster: h.poster }) }} />
                    <span className="entry-text">
                      <strong>{h.title}</strong>
                      <span className="entry-sub">
                        {[h.released.slice(0, 4), h.original !== h.title && h.original].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {found.state === 'error' && <p className="reading-note">{found.text}</p>}
            {found.state === 'ok' && !found.hits.length && <p className="reading-note">‘{q}’(으)로 찾은 영화가 없어요.</p>}
            {(found.state !== 'busy' || !key) && (
              <button type="button" className="entry-row by-hand" onClick={() => p.onPick({ tmdbId: null, title: q })}>
                <span className="poster plus" aria-hidden="true">+</span>
                <span className="entry-text">
                  <strong>‘{q}’ 직접 입력</strong>
                  <span className="entry-sub">검색에 없는 영화를 제목만으로 기록해요</span>
                </span>
              </button>
            )}
          </>
        ) : (
          playing.length > 0 &&
          !p.reading && (
            <section className="playing">
              <h3>지금 상영 중</h3>
              <div className="poster-grid">
                {playing.map((h) => (
                  <button key={h.id} type="button" onClick={() => choose(h)}>
                    <Poster movie={{ tmdbId: h.id, title: h.title, ...(h.poster && { poster: h.poster }) }} />
                    <span>{h.title}</span>
                  </button>
                ))}
              </div>
            </section>
          )
        )}
        {!key && (
          <div className="key-note">
            <p>포스터 자동 검색을 쓰려면 TMDB 키가 한 번 필요해요. 키가 없어도 제목을 직접 적어 기록할 수 있어요.</p>
            <Button onClick={() => openSheet({ kind: 'settings' })}>설정에서 키 넣기</Button>
          </div>
        )}
      </div>
    </>
  );
}

/* ---------- Another poster ---------- */

type Posters = { state: 'busy' | 'ok'; list: string[] } | { state: 'error'; list: string[]; text: string };

function PosterPick({ draft, onPick, onOwn, onBack }: {
  draft: Draft;
  onPick: (path: string) => void;
  onOwn: (f: File) => void;
  onBack: () => void;
}) {
  const movie = draft.movie!;
  const id = movie.tmdbId;
  const key = data.use((s) => s.settings.tmdbKey);
  const saved = data.use((s) => s.entries).find((e) => e.id === draft.id);
  const own = draft.photos.cover === undefined ? !!saved?.cover : draft.photos.cover !== null;
  const [found, setFound] = useState<Posters>({ state: id && key ? 'busy' : 'ok', list: [] });

  useEffect(() => {
    if (!id || !key) return;
    const stop = new AbortController();
    moviePosters(id, key, stop.signal)
      .then((list) => setFound({ state: 'ok', list }))
      .catch((e) => {
        if (stop.signal.aborted) return;
        setFound({ state: 'error', list: [], text: tmdbMessage[e instanceof TmdbError ? e.problem : 'other'] });
      });
    return () => stop.abort();
  }, [id, key]);

  return (
    <>
      <SheetHead title="포스터 바꾸기" left={<IconButton label="뒤로" className="round" onClick={onBack}><ChevronLeft /></IconButton>} />
      <div className="scroll">
        <p className="poster-help">
          찾는 포스터가 없으면{' '}
          <a href={`https://search.naver.com/search.naver?where=image&query=${encodeURIComponent(`${movie.title} 포스터`)}`} target="_blank" rel="noreferrer">
            네이버에서 찾아
          </a>{' '}
          사진으로 저장한 뒤 앨범에서 골라 주세요.
        </p>
        {found.state === 'error' && <p className="reading-note">{found.text}</p>}
        <div className="poster-grid" aria-busy={found.state === 'busy'}>
          <PhotoButton className="own-poster" onPick={onOwn}>
            <span className="poster">
              <ImageIcon aria-hidden="true" />
              앨범에서
            </span>
          </PhotoButton>
          {found.list.map((path, i) => (
            <button key={path} type="button" aria-label={`포스터 ${i + 1}`} aria-pressed={!own && path === movie.poster} onClick={() => onPick(path)}>
              <Poster movie={{ ...movie, poster: path }} lazy />
            </button>
          ))}
          {found.state === 'busy' && <LoaderCircle className="spin" aria-label="포스터를 찾고 있어요" />}
        </div>
      </div>
    </>
  );
}

/* ---------- 2. Rating, review, where and when ---------- */

function Form(p: {
  draft: Draft;
  change: (c: Partial<Draft>) => void;
  filled: ReadonlySet<string>;
  today: string;
  reading: Reading;
  note: Note | null;
  saving: boolean;
  onUseDate: (d: string) => void;
  onUsePlace: (place: string) => void;
  onTicket: (f: File) => void;
  onChangeMovie: () => void;
  onChangePoster: () => void;
  onBack: (() => void) | undefined;
  onClose: () => void;
  onSave: () => void;
}) {
  const { draft, change, filled } = p;
  const movie = draft.movie!;
  const saved = data.use((s) => s.entries).find((e) => e.id === draft.id);
  const [picking, setPicking] = useState(false);
  const places = usePlaces();
  /** Other cinemas of that branch name, as long as none of another name was typed. */
  const twins = !draft.place || p.note?.twins.includes(draft.place) ? (p.note?.twins.filter((t) => t !== draft.place) ?? []) : [];
  const cover = useBlobUrl(draft.photos.cover);
  const newTicket = useBlobUrl(draft.photos.ticket);
  const oldTicket = usePhoto(draft.photos.ticket === undefined ? saved : undefined, 'ticket');
  const ticket = newTicket ?? oldTicket;
  const online = STREAMING.includes(draft.place.trim());
  /** Booked, not watched yet: there is nothing to rate. */
  const ahead = draft.date > p.today;
  const when = ahead ? '볼' : '본';
  // Asked only for films typed in by hand: the yearly minutes depend on it.
  const askRuntime = movie.tmdbId === null;

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        p.onSave();
      }}
    >
      <SheetHead
        title={draft.id ? '기록 편집' : '영화 기록'}
        left={
          p.onBack ? (
            <IconButton label="뒤로" className="round" onClick={p.onBack}><ChevronLeft /></IconButton>
          ) : (
            <IconButton label="닫기" className="round" onClick={p.onClose}><X /></IconButton>
          )
        }
        right={<button type="submit" className="btn fill" disabled={p.saving}>저장</button>}
      />
      <div className="scroll form-cols">
        <div className="form-film">
          <Poster movie={movie} entry={draft.photos.cover === null ? undefined : saved} preview={cover} size="w500" />
          <div>
            <h3>{movie.title}</h3>
            <p>{movieLine({ movie })}</p>
            <div className="form-film-actions">
              <Button onClick={p.onChangeMovie}>영화 바꾸기</Button>
              <Button onClick={p.onChangePoster}>포스터 바꾸기</Button>
            </div>
          </div>
        </div>
        <div className="form-fields">
          {ahead ? (
            <p className="booked">
              <Ticket aria-hidden="true" />
              <span>
                <strong>아직 보기 전이에요</strong>
                달력의 {shortDate(draft.date)}에 올려 둘게요. 별점과 한줄평은 보고 나서 남겨 주세요.
              </span>
            </p>
          ) : (
            <RatingInput value={draft.rating} onChange={(rating) => change({ rating })} />
          )}
          <div className="group-box" hidden={ahead}>
            <textarea
              className="review"
              rows={2}
              maxLength={300}
              placeholder="한줄평"
              aria-label="한줄평"
              value={draft.review}
              onChange={(e) => change({ review: e.target.value.replace(/\n/g, ' ') })}
            />
          </div>

          {p.reading ? (
            <Progress reading={p.reading} />
          ) : (
            p.note && (
              <div className="reading-note" role="status">
                <NoteText note={p.note} picking={false} />
                {twins.map((place) => (
                  <Button key={place} onClick={() => p.onUsePlace(place)}>{draft.place ? `${place.split(' ')[0]}로 바꾸기` : place}</Button>
                ))}
                {p.note.date && <Button onClick={() => p.onUseDate(p.note!.date!)}>날짜를 {shortDate(p.note.date)}로 바꾸기</Button>}
              </div>
            )
          )}

          <div className="group-box">
            <button type="button" className={cx('row', filled.has('date') && 'filled')} aria-expanded={picking} onClick={() => setPicking(!picking)}>
              <span className="row-label">{when} 날</span>
              <span className={cx('row-value', picking && 'on')}>{longDate(draft.date, p.today)}</span>
            </button>
            {picking && <DayPicker value={draft.date} max={ahead || ticket ? lastBooking(p.today) : p.today} onChange={(date) => (change({ date }), setPicking(false))} />}
            <div className={cx('place', filled.has('place') && 'filled')}>
              <label className="row">
                <span className="row-label">{when} 곳</span>
                <input value={draft.place} maxLength={60} placeholder="영화관이나 OTT" enterKeyHint="done" onChange={(e) => change({ place: e.target.value })} />
              </label>
              <div className="chips" role="group" aria-label={`${when} 곳 빠른 선택`}>
                {places.map((name) => (
                  <button key={name} type="button" aria-pressed={draft.place === name} onClick={() => change({ place: draft.place === name ? '' : name })}>
                    {name}
                  </button>
                ))}
              </div>
            </div>
            {!online && (
              <label className={cx('row', filled.has('seat') && 'filled')}>
                <span className="row-label">좌석</span>
                <input value={draft.seat} maxLength={60} placeholder="예) 5관 H14" enterKeyHint="done" onChange={(e) => change({ seat: e.target.value })} />
              </label>
            )}
            {askRuntime && (
              <label className="row">
                <span className="row-label">상영 시간</span>
                <input
                  inputMode="numeric"
                  maxLength={3}
                  placeholder="분"
                  enterKeyHint="done"
                  value={movie.runtime ?? ''}
                  onChange={(e) => {
                    const n = +e.target.value.replace(/\D/g, '');
                    const { runtime: _, ...rest } = movie;
                    change({ movie: n ? { ...rest, runtime: n } : rest });
                  }}
                />
              </label>
            )}
          </div>

          <div className="group-box ticket-box">
            {ticket ? (
              <>
                <img src={ticket} alt="첨부한 티켓 사진" />
                <span>티켓 사진</span>
                <PhotoButton onPick={p.onTicket}>바꾸기</PhotoButton>
                <Button onClick={() => change({ photos: { ...draft.photos, ticket: null } })}>빼기</Button>
              </>
            ) : (
              <>
                <Ticket aria-hidden="true" />
                <span>
                  티켓·영수증
                  <small>찍으면 영화관과 좌석을 채워요</small>
                </span>
                <PhotoButton camera onPick={p.onTicket}>
                  <Camera aria-hidden="true" />
                  찍기
                </PhotoButton>
                <PhotoButton onPick={p.onTicket}>
                  <ImageIcon aria-hidden="true" />
                  앨범
                </PhotoButton>
              </>
            )}
          </div>
        </div>
      </div>
    </form>
  );
}

