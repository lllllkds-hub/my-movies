import { ChevronLeft, ChevronRight, Pencil, Plus, Search, Star, Ticket, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { directors } from '../data/lookups';
import { data, removeEntry, usePhoto } from '../data/store';
import { actors } from '../lib/cast';
import { dayOf, longDate, monthNo, monthOf, WEEKDAYS, weekdayOf } from '../lib/dates';
import { directorNames, type ByFilm } from '../lib/directors';
import { ask, notify } from '../lib/notice';
import { hours, inMonth, monthLine, onDay } from '../lib/stats';
import type { Entry } from '../lib/types';
import { Faces } from './Cast';
import { DirectorRows } from './Directors';
import { Button, Empty, Group, IconButton, Poster, Row, Stars, useWide } from './parts';
import { Sheet, SheetHead } from './Sheet';
import { openAdd, openEdit, openEntry, openSheet, ui, useSeen } from './state';

export const movieLine = (e: { movie: Entry['movie'] }) =>
  [e.movie.year, e.movie.runtime && hours(e.movie.runtime), e.movie.genres?.slice(0, 2).join('·')].filter(Boolean).join(' · ');

/** Marks a film that is booked and not watched yet. */
const Booked = ({ entry }: { entry: Entry }) => (ui.use((s) => entry.date > s.today) ? <span className="tag">예매</span> : null);

export const EntryRow = ({ entry, onClick, showMonth, note }: { entry: Entry; onClick: () => void; showMonth?: boolean; note?: string }) => (
  <button type="button" className="entry-row" onClick={onClick}>
    <Poster movie={entry.movie} entry={entry} />
    <span className="entry-text">
      <strong>{entry.movie.title}</strong>
      <span className="entry-sub">
        {showMonth && `${monthNo(entry.date)}월 `}
        {dayOf(entry.date)}일 {WEEKDAYS[weekdayOf(entry.date)]}
        <Booked entry={entry} />
        {entry.rating > 0 && (
          <>
            <Stars value={entry.rating} size={13} />
          </>
        )}
      </span>
      {(note || entry.review) && <span className="entry-review">{note || entry.review}</span>}
    </span>
  </button>
);

export function EntryDetail({ entry, onClose, onBack }: { entry: Entry; onClose: () => void; onBack?: () => void }) {
  const ticket = usePhoto(entry, 'ticket');
  const { movie } = entry;
  const ahead = ui.use((s) => entry.date > s.today);
  const remove = async () => {
    const ok = await ask({
      title: '기록을 삭제할까요?',
      message: ahead
        ? `‘${movie.title}’을(를) 달력에서 지워요. 영화관 예매는 취소되지 않아요.`
        : `‘${movie.title}’의 별점과 한줄평${entry.ticket ? ', 티켓 사진' : ''}이 모두 지워져요.`,
      confirm: '삭제',
      danger: true,
    });
    if (!ok) return;
    const left = onDay(data.get().entries, entry.date).length - 1;
    ui.set({ sel: left > 0 ? { day: entry.date, id: null } : null });
    await removeEntry(entry);
    notify('기록을 삭제했어요');
  };
  return (
    <article className="detail">
      <header className="detail-bar">
        {onBack ? (
          <IconButton label="이 날 본 영화 목록으로" className="round" onClick={onBack}>
            <ChevronLeft />
          </IconButton>
        ) : (
          <span />
        )}
        <IconButton label="닫기" className="round" onClick={onClose}>
          <X />
        </IconButton>
      </header>
      <div className="detail-top">
        <Poster movie={movie} entry={entry} size="w500" />
        <div>
          <h2>{movie.title}</h2>
          <p className="detail-line">{movieLine(entry)}</p>
          {ahead ? (
            <p className="detail-rating">
              <Booked entry={entry} />
            </p>
          ) : entry.rating > 0 ? (
            <p className="detail-rating">
              <Stars value={entry.rating} size={22} />
              <b>{entry.rating.toFixed(1)}</b>
            </p>
          ) : (
            <Button className="rate" onClick={() => openEdit(entry)}>
              <Star aria-hidden="true" />
              별점 남기기
            </Button>
          )}
        </div>
      </div>
      {entry.review && <blockquote>{entry.review}</blockquote>}
      <Group>
        <Row label={ahead ? '볼 날' : '본 날'}>{longDate(entry.date)}</Row>
        {entry.place && <Row label={ahead ? '볼 곳' : '본 곳'}>{entry.place}</Row>}
        {entry.seat && <Row label="좌석">{entry.seat}</Row>}
        <DirectorRows movie={movie} />
      </Group>
      <Cast movie={movie} />
      {entry.ticket && (
        <button type="button" className="ticket-thumb" onClick={() => openSheet({ kind: 'ticket', entry })}>
          {ticket ? <img src={ticket} alt="" /> : <Ticket aria-hidden="true" />}
          <span>티켓 사진 보기</span>
          <ChevronRight aria-hidden="true" />
        </button>
      )}
      <div className="detail-actions">
        <Button onClick={() => openEdit(entry)}>
          <Pencil aria-hidden="true" />
          편집
        </Button>
        <Button onClick={() => openAdd(entry.date)}>
          <Plus aria-hidden="true" />이 날 한 편 더
        </Button>
        <IconButton label="기록 삭제" className="round danger" onClick={remove}>
          <Trash2 />
        </IconButton>
      </div>
    </article>
  );
}

/** Who acts in a film, and in how many films seen so far. */
function Cast({ movie }: { movie: Entry['movie'] }) {
  const seen = useSeen();
  const met = useMemo(() => new Map(actors(seen).map((m) => [m.actor.id, m.films.length])), [seen]);
  if (!movie.cast?.length) return null;
  return (
    <section className="group">
      <h3>출연</h3>
      <Faces people={movie.cast.map((actor) => ({ actor, films: met.get(actor.id) ?? 0 }))} />
    </section>
  );
}

/** What the chosen day holds: one film in full, or the list of that day's films. */
export function Selection({ onClose }: { onClose: () => void }) {
  const sel = ui.use((s) => s.sel);
  const entries = data.use((s) => s.entries);
  if (!sel) return null;
  const films = onDay(entries, sel.day);
  const entry = films.find((f) => f.id === sel.id) ?? (films.length === 1 ? films[0] : undefined);
  if (entry) {
    return (
      <EntryDetail
        key={entry.id}
        entry={entry}
        onClose={onClose}
        {...(films.length > 1 && { onBack: () => ui.set({ sel: { day: sel.day, id: null } }) })}
      />
    );
  }
  return (
    <div className="day-list">
      <SheetHead
        title={longDate(sel.day)}
        right={
          <IconButton label="닫기" className="round" onClick={onClose}>
            <X />
          </IconButton>
        }
      />
      <div className="group-box">
        {films.map((f) => (
          <EntryRow key={f.id} entry={f} onClick={() => ui.set({ sel: { day: sel.day, id: f.id } })} />
        ))}
      </div>
      <Button className="wide-btn" onClick={() => openAdd(sel.day)}>
        <Plus aria-hidden="true" />이 날 한 편 더
      </Button>
    </div>
  );
}

/** The month's films beside the calendar on a wide screen. */
export function MonthList() {
  const month = ui.use((s) => s.month);
  const entries = data.use((s) => s.entries);
  const today = ui.use((s) => s.today);
  const films = useMemo(() => inMonth(entries, month).reverse(), [entries, month]);
  return (
    <div className="month-list">
      <header>
        <h2>{monthNo(month)}월에 {month > monthOf(today) ? '볼' : '본'} 영화</h2>
        {films.length > 0 && <p>{monthLine(films, today)}</p>}
      </header>
      {films.length ? (
        films.map((f) => <EntryRow key={f.id} entry={f} onClick={() => ui.set({ sel: { day: f.date, id: f.id } })} />)
      ) : (
        <Empty title="기록이 없어요">달력에서 날짜를 누르면 그날 본 영화를 기록할 수 있어요.</Empty>
      )}
    </div>
  );
}

const plain = (s: string) => s.toLowerCase().replace(/\s/g, '');

/** "출연 박하늘", when that and nothing in the row itself is why a film was found. */
function why({ movie, place, review }: Entry, want: string, by: ByFilm): string | null {
  const has = (t: string) => plain(t).includes(want);
  if ([movie.title, movie.original ?? '', place, review].some(has)) return '';
  const actor = movie.cast?.find((a) => has(a.name));
  if (actor) return `출연 ${actor.name}`;
  const director = directorNames(movie, by).join(', ');
  return has(director) || has(movie.director ?? '') ? `감독 ${director}` : null;
}

/** Every record, newest first, narrowed by title, people, place or review. */
export function Find({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('');
  const entries = data.use((s) => s.entries);
  const by = directors.use((s) => s.of);
  const wide = useWide();
  const open = (e: Entry) => {
    // Beside the wide calendar the record would lie behind this sheet.
    if (wide) onClose();
    openEntry(e);
  };
  const groups = useMemo(() => {
    const want = plain(q);
    const m = new Map<string, { entry: Entry; note: string }[]>();
    for (const e of [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)) {
      const note = want ? why(e, want, by) : '';
      if (note === null) continue;
      const ym = monthOf(e.date);
      m.set(ym, [...(m.get(ym) ?? []), { entry: e, note }]);
    }
    return [...m];
  }, [entries, q, by]);
  return (
    <>
      <SheetHead title="내 기록 찾기" right={<Button look="plain" onClick={onClose}>닫기</Button>} />
      <label className="search">
        <Search aria-hidden="true" />
        <input type="search" enterKeyHint="search" placeholder="제목, 배우, 감독, 본 곳, 한줄평" aria-label="내 기록에서 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="scroll">
        {groups.map(([ym, list]) => (
          <section key={ym} className="group">
            <h3>
              {ym.slice(0, 4)}년 {monthNo(ym)}월
            </h3>
            <div className="group-box">
              {list.map(({ entry, note }) => (
                <EntryRow key={entry.id} entry={entry} note={note} onClick={() => open(entry)} />
              ))}
            </div>
          </section>
        ))}
        {!groups.length && <Empty title={entries.length ? '찾는 기록이 없어요' : '아직 기록이 없어요'} />}
      </div>
    </>
  );
}

export function TicketView({ entry, open, onClose, onGone }: { entry: Entry; open: boolean; onClose: () => void; onGone: () => void }) {
  const url = usePhoto(entry, 'ticket');
  return (
    <Sheet open={open} onClose={onClose} onGone={onGone} label={`${entry.movie.title} 티켓 사진`} size="full" className="ticket-view">
      <IconButton label="닫기" className="round on-dark" onClick={onClose}>
        <X />
      </IconButton>
      {url && <img src={url} alt={`${entry.movie.title} 티켓`} />}
    </Sheet>
  );
}
