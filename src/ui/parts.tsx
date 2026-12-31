import { ChevronLeft, ChevronRight, Star } from 'lucide-react';
import { memo, useEffect, useRef, useState, type ButtonHTMLAttributes, type PointerEvent, type ReactNode } from 'react';
import { usePhoto } from '../data/store';
import { daysInMonth, monthNo, monthOf, monthWeeks, WEEKDAYS, addMonths, dayOf, longDate } from '../lib/dates';
import { posterUrl } from '../lib/tmdb';
import type { Entry, Movie } from '../lib/types';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** True while the screen is wide enough for two columns, such as the unfolded phone. */
export function useWide(query = '(min-width: 700px)') {
  const [wide, setWide] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const on = () => setWide(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return wide;
}

/** Gives the phone's status bar the colour of the page. */
export function useBarColour(colour: string, on: boolean) {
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

/** Picks one of a few quiet colours from the title, so a film keeps its colour everywhere. */
export const titleHue = (title: string) => [...title].reduce((h, c) => (h * 31 + c.codePointAt(0)!) % 360, 7);

interface PosterProps {
  movie: Movie;
  /** The saved record, needed to show an own poster image. */
  entry?: Entry;
  /** An image that is chosen but not saved yet. */
  preview?: string | null;
  size?: 'w342' | 'w500';
  /** Loads the image only once it is about to come into view, for long lists. */
  lazy?: boolean;
}

export const Poster = memo(function Poster({ movie, entry, preview, size = 'w342', lazy }: PosterProps) {
  const own = usePhoto(entry, 'cover');
  const src = preview ?? own ?? posterUrl(movie.poster, size);
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || broken === src) {
    return (
      <span className="poster blank" style={{ '--hue': titleHue(movie.title) } as React.CSSProperties}>
        <span>{movie.title}</span>
      </span>
    );
  }
  const remote = src.startsWith('https:');
  return (
    <img
      className="poster"
      {...(lazy && { loading: 'lazy' as const })}
      src={src}
      alt=""
      draggable={false}
      decoding="async"
      {...(remote && { crossOrigin: 'anonymous' as const })}
      onError={() => setBroken(src)}
    />
  );
});

export const Stars = ({ value, size }: { value: number; size?: number }) => (
  <span
    className="stars"
    role="img"
    aria-label={value ? `별점 5점 만점에 ${+value.toFixed(1)}점` : '별점 없음'}
    style={{ '--v': value, ...(size && { '--s': `${size}px` }) } as React.CSSProperties}
  />
);

/** Five stars to tap or slide over, in half steps. Sliding off the left edge clears the rating. */
export function RatingInput({ value, onChange, onRelease }: { value: number; onChange: (v: number) => void; onRelease?: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  const pick = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const v = Math.ceil(((e.clientX - r.left) / r.width) * 10) / 2;
    onChange(Math.max(0, Math.min(5, v)));
  };
  const step: Record<string, number> = { ArrowRight: 0.5, ArrowUp: 0.5, ArrowLeft: -0.5, ArrowDown: -0.5 };
  return (
    <div className="rating">
      <div
        ref={box}
        className="rating-stars"
        role="slider"
        tabIndex={0}
        aria-label="별점"
        aria-valuemin={0}
        aria-valuemax={5}
        aria-valuenow={value}
        aria-valuetext={value ? `${value}점` : '없음'}
        onPointerDown={(e) => {
          held.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          pick(e);
        }}
        onPointerMove={(e) => held.current && pick(e)}
        onPointerUp={() => ((held.current = false), onRelease?.())}
        onPointerCancel={() => (held.current = false)}
        onKeyDown={(e) => {
          const d = step[e.key];
          if (!d) return;
          e.preventDefault();
          onChange(Math.max(0, Math.min(5, value + d)));
        }}
      >
        <Stars value={value} />
      </div>
      <span className={cx('rating-value', !value && 'none')} aria-hidden="true">
        {value ? value.toFixed(1) : '별을 눌러 주세요'}
      </span>
    </div>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: 'fill' | 'soft' | 'plain' | 'danger';
}
export const Button = ({ look = 'soft', className, ...p }: ButtonProps) => (
  <button type="button" className={cx('btn', look, className)} {...p} />
);

/** A few choices side by side, of which one holds. */
export const Segments = <T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: [value: T, name: string][];
  onChange: (v: T) => void;
}) => (
  <div className="segmented" role="group" aria-label={label}>
    {options.map(([v, name]) => (
      <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
        {name}
      </button>
    ))}
  </div>
);

export const IconButton = ({ label, className, ...p }: { label: string } & ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" className={cx('icon-btn', className)} aria-label={label} {...p} />
);

/** A white rounded block of rows, like the lists in iPhone settings. */
export const Group = ({ title, note, children }: { title?: string; note?: ReactNode; children: ReactNode }) => (
  <section className="group">
    {title && <h3>{title}</h3>}
    <div className="group-box">{children}</div>
    {note && <p className="group-note">{note}</p>}
  </section>
);

export const Row = ({ label, children, className }: { label: string; children: ReactNode; className?: string }) => (
  <div className={cx('row', className)}>
    <span className="row-label">{label}</span>
    <span className="row-value">{children}</span>
  </div>
);

/** A row that leads somewhere. */
export const LinkRow = ({ label, value, onClick }: { label: string; value?: ReactNode; onClick: () => void }) => (
  <button type="button" className="row link" onClick={onClick}>
    <span className="row-label">{label}</span>
    {value && <span className="row-value">{value}</span>}
    <ChevronRight aria-hidden="true" />
  </button>
);

export function YearSwitch({ year, years, onChange }: { year: number; years: number[]; onChange: (y: number) => void }) {
  const older = years.filter((y) => y < year)[0];
  const newer = years.filter((y) => y > year).at(-1);
  if (years.length < 2) return null;
  return (
    <div className="year-switch" role="group" aria-label="연도">
      <IconButton label="이전 연도" disabled={older === undefined} onClick={() => onChange(older!)}>
        <ChevronLeft />
      </IconButton>
      <IconButton label="다음 연도" disabled={newer === undefined} onClick={() => onChange(newer!)}>
        <ChevronRight />
      </IconButton>
    </div>
  );
}

/** "2026년 통계" with arrows to other years; in the top bar when the screen is wide. */
export const YearTitle = ({ year, name, years, onChange }: { year: number; name: string; years: number[]; onChange: (y: number) => void }) => (
  <header className="title">
    <h1>
      {year}년 {name}
    </h1>
    <YearSwitch year={year} years={years} onChange={onChange} />
  </header>
);

/** A month grid for choosing a day, opened inside a list like the iPhone date picker. */
export function DayPicker({ value, max, onChange }: { value: string; max: string; onChange: (d: string) => void }) {
  const [ym, setYm] = useState(monthOf(value));
  return (
    <div className="day-picker">
      <div className="day-picker-head">
        <strong aria-live="polite">{`${ym.slice(0, 4)}년 ${monthNo(ym)}월`}</strong>
        <IconButton label="이전 달" onClick={() => setYm(addMonths(ym, -1))}>
          <ChevronLeft />
        </IconButton>
        <IconButton label="다음 달" disabled={ym >= monthOf(max)} onClick={() => setYm(addMonths(ym, 1))}>
          <ChevronRight />
        </IconButton>
      </div>
      <div className="day-picker-grid" style={{ '--days': daysInMonth(ym) } as React.CSSProperties}>
        {WEEKDAYS.map((w) => (
          <span key={w} aria-hidden="true">
            {w}
          </span>
        ))}
        {monthWeeks(ym).flat().map((d, i) =>
          d ? (
            <button key={d} type="button" disabled={d > max} aria-pressed={d === value} aria-label={longDate(d)} onClick={() => onChange(d)}>
              {dayOf(d)}
            </button>
          ) : (
            <span key={`x${i}`} />
          ),
        )}
      </div>
    </div>
  );
}

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="empty">
    <Star aria-hidden="true" />
    <strong>{title}</strong>
    {children && <p>{children}</p>}
  </div>
);
