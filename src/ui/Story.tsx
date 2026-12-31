import { X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import '../story.css';
import { directors } from '../data/lookups';
import { posterImage, useTones } from '../images/load';
import { recap, type Recap } from '../lib/recap';
import { posterUrl } from '../lib/tmdb';
import { deep, ground, type Tone } from '../lib/tone';
import type { Entry } from '../lib/types';
import { cx, IconButton } from './parts';
import { Sheet } from './Sheet';
import {
  Best, Cast, Choose, choose, Count, Credits, First, Genres, Last, Months, Opening, Places, Ratings, Seats, Time, Week, Words,
} from './slides';
import { ui, useSeen } from './state';

interface Slide {
  name: string;
  /** The colour of the whole screen. */
  ground: string;
  /** Which text colours go with it. */
  look: 'dark' | 'light' | 'red' | 'orange';
  node: ReactNode;
}

const BLACK = '#000000';
const GREY = '#f2f2f7';
const RED = '#e9152d';
const ORANGE = '#ff9500';

/** The pages of a year. One without enough records behind it is left out. */
function slides(r: Recap, tone: (e: Entry) => Tone, onPick: (e: Entry | null) => void): Slide[] {
  const many = r.list.length > 2;
  const genre = r.sum.genres[0]?.name;
  const loved = r.sum.best.find((e) => genre && e.movie.genres?.includes(genre)) ?? r.list[0]!;
  const inTone = (e: Entry) => {
    const g = ground(tone(e));
    return { ground: g.colour, look: g.dark ? ('dark' as const) : ('light' as const) };
  };
  const all: (Slide | false | null | undefined)[] = [
    { name: 'opening', ground: BLACK, look: 'dark', node: <Opening r={r} /> },
    many && { name: 'first', ...inTone(r.list[0]!), node: <First r={r} /> },
    { name: 'count', ground: RED, look: 'red', node: <Count r={r} /> },
    r.sum.minutes > 0 && { name: 'time', ground: BLACK, look: 'dark', node: <Time r={r} tone={tone} /> },
    many && { name: 'months', ground: GREY, look: 'light', node: <Months r={r} /> },
    many && { name: 'week', ground: ORANGE, look: 'orange', node: <Week r={r} /> },
    many && r.sum.places.length > 0 && { name: 'places', ground: GREY, look: 'light', node: <Places r={r} /> },
    r.seats && r.seats.films > 2 && { name: 'seat', ground: BLACK, look: 'dark', node: <Seats r={r} map={r.seats} /> },
    many && !!genre && { name: 'genres', ...inTone(loved), node: <Genres r={r} /> },
    many && r.cast.length > 0 && { name: 'cast', ground: BLACK, look: 'dark', node: <Cast r={r} /> },
    r.reviews > 1 && { name: 'words', ground: '#ffffff', look: 'light', node: <Words r={r} /> },
    r.sum.rated > 2 && { name: 'ratings', ground: GREY, look: 'light', node: <Ratings r={r} /> },
    r.best
      ? { name: 'best', ground: deep(tone(r.best)), look: 'dark', node: <Best r={r} best={r.best} onAgain={() => onPick(null)} /> }
      : r.top.length > 0 && { name: 'best', ground: BLACK, look: 'dark', node: <Choose r={r} onPick={onPick} /> },
    many && { name: 'credits', ground: BLACK, look: 'dark', node: <Credits r={r} /> },
    { name: 'last', ground: GREY, look: 'light', node: <Last r={r} /> },
  ];
  return all.filter((s) => !!s);
}

/** Gives the phone's status bar the colour of the page. */
function useBarColour(colour: string, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const meta = document.querySelector<HTMLMetaElement>('meta[name=theme-color]');
    if (!meta) return;
    const before = meta.content;
    meta.content = colour;
    return () => {
      meta.content = before;
    };
  }, [colour, on]);
}

/** The year as a film: full-screen pages turned by tapping the sides, a swipe or the arrow keys. */
export function Story({ year, open, onClose, onGone }: { year: number; open: boolean; onClose: () => void; onGone: () => void }) {
  const entries = useSeen();
  const today = ui.use((s) => s.today);
  const by = directors.use((s) => s.of);
  const r = useMemo(() => recap(entries, year, today, by), [entries, year, today, by]);
  const tone = useTones(r.list);
  const list = slides(r, tone, (e) => void choose(r, e));
  const [at, setAt] = useState(0);
  const from = useRef<number | null>(null);
  const swiped = useRef(false);
  const last = list.length - 1;
  const go = (d: number) => setAt((i) => Math.max(0, Math.min(last, i + d)));
  const page = list[Math.min(at, last)]!;
  useBarColour(page.ground, open);
  // The pages with one large poster should not begin with an empty one.
  useEffect(() => {
    for (const m of r.cast.slice(0, 6)) new Image().src = posterUrl(m.actor.photo, 'h632') ?? '';
    for (const e of [r.list[0]!, ...r.top.slice(0, 12)]) void posterImage({ movie: e.movie, entry: e }, 'w500');
  }, [r]);
  // On the window, because the button that had the focus may be gone after a film is chosen.
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('[role=radio]')) return;
      if (e.key === 'ArrowRight') setAt((i) => Math.min(last, i + 1));
      if (e.key === 'ArrowLeft') setAt((i) => Math.max(0, i - 1));
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, [open, last]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      onGone={onGone}
      label={`${year}년 연말 리캡`}
      size="full"
      className="story"
    >
      <div
        className={cx('story-stage', page.look)}
        style={{ backgroundColor: page.ground }}
        onPointerDown={(e) => (from.current = e.clientX)}
        onPointerUp={(e) => {
          const dx = from.current === null ? 0 : e.clientX - from.current;
          from.current = null;
          swiped.current = Math.abs(dx) > 40;
          if (swiped.current) go(dx < 0 ? 1 : -1);
          else if (!(e.target as HTMLElement).closest('button')) go(e.clientX > window.innerWidth * 0.33 ? 1 : -1);
        }}
        onClickCapture={(e) => {
          // A swipe that begins on a poster turns the page; it must not choose the film as well.
          if (swiped.current) e.stopPropagation();
          swiped.current = false;
        }}
      >
        <div className="story-bar">
          <div className="story-steps" aria-hidden="true">
            {list.map((s, i) => (
              <i key={s.name} className={cx(i <= at && 'on')} />
            ))}
          </div>
          <IconButton label="닫기" className="story-close" onClick={onClose}>
            <X />
          </IconButton>
        </div>
        <div key={page.name} className="story-page" aria-live="polite">
          {page.node}
        </div>
        <button type="button" className="story-nav prev" disabled={at === 0} onClick={() => go(-1)}>
          이전 장
        </button>
        <button type="button" className="story-nav next" disabled={at >= last} onClick={() => go(1)}>
          다음 장
        </button>
      </div>
    </Sheet>
  );
}
