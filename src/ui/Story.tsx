import { X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { data } from '../data/store';
import { monthOf, WEEKDAYS, yearOf } from '../lib/dates';
import { fitGrid } from '../lib/grid';
import { counts, hours, inYear, peaks, summarize, type Summary } from '../lib/stats';
import type { Entry } from '../lib/types';
import { cx, IconButton, Poster, Stars } from './parts';
import { Sheet } from './Sheet';
import { Bars } from './Stats';
import { PictureActions, usePicture } from './Wrap';
import { ui } from './state';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Counts up to the number when its page appears. */
function CountUp({ to }: { to: number }) {
  const [n, setN] = useState(() => (calm() ? to : 0));
  useEffect(() => {
    if (calm()) return setN(to);
    let id = 0;
    const from = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - from) / 900);
      setN(Math.round(to * (1 - (1 - k) ** 4)));
      if (k < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [to]);
  return (
    <span aria-label={to.toLocaleString('ko')}>
      <span aria-hidden="true">{n.toLocaleString('ko')}</span>
    </span>
  );
}

const Page = ({ name, text, art }: { name: string; text: ReactNode; art?: ReactNode }) => (
  <section className={cx('slide', name)}>
    <div className="slide-text">{text}</div>
    {art && <div className="slide-art">{art}</div>}
  </section>
);

/** Posters in the grid that shows them largest in the space there is. */
function Pics({ entries }: { entries: Entry[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [cell, setCell] = useState(0);
  const gap = entries.length > 12 ? 7 : 12;
  useLayoutEffect(() => {
    const el = box.current!;
    const fit = () => setCell(fitGrid(entries.length, el.clientWidth, el.clientHeight, gap, 240).cell);
    fit();
    const o = new ResizeObserver(fit);
    o.observe(el);
    return () => o.disconnect();
  }, [entries.length, gap]);
  return (
    <div className="slide-pics" ref={box} style={{ gap }} aria-hidden="true">
      {cell > 0 &&
        entries.map((e, i) => (
          <span key={e.id} style={{ width: Math.floor(cell * 10) / 10 - 0.1, '--i': i } as React.CSSProperties}>
            <Poster movie={e.movie} entry={e} />
          </span>
        ))}
    </div>
  );
}

/** One ring per day spent watching; the last one goes as far as it got. */
function Days({ minutes }: { minutes: number }) {
  const n = Math.max(1, Math.ceil(minutes / 1440));
  return (
    <div className="days" style={{ '--n': n } as React.CSSProperties} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => {
        const part = Math.min(1, minutes / 1440 - i);
        const h = Math.round(part * 24);
        return (
          <svg key={i} viewBox="0 0 100 100" style={{ '--i': i } as React.CSSProperties}>
            <circle cx="50" cy="50" r="42" />
            <circle className="on" cx="50" cy="50" r="42" pathLength={100} style={{ '--part': Math.max(part * 100, 0.5) } as React.CSSProperties} />
            <text x="50" y="51">
              {part === 1 ? '하루' : `${h}시간`}
            </text>
          </svg>
        );
      })}
    </div>
  );
}

const inDays = (min: number) => {
  const d = Math.floor(min / 1440);
  const h = Math.round((min % 1440) / 60);
  return [d && `${d}일`, h && `${h}시간`].filter(Boolean).join(' ');
};

const Ranks = ({ title, list }: { title: string; list: Summary['places'] }) => (
  <div className="ranks">
    <h3>{title}</h3>
    <ol>
      {list.slice(0, 3).map((r) => (
        <li key={r.name}>
          <span>{r.name}</span>
          <b>{r.count}편</b>
        </li>
      ))}
    </ol>
  </div>
);

function LastPage({ year }: { year: number }) {
  const pic = usePicture(null, year);
  return (
    <Page
      name="last"
      text={
        <>
          <p>내년에도</p>
          <h2>
            좋은 영화
            <br />
            많이 만나요
          </h2>
          <PictureActions pic={pic} />
        </>
      }
      art={pic && pic !== 'failed' ? <img className="last-picture" src={pic.url} alt={`${year}년 결산 이미지`} /> : <span className="picture-wait" />}
    />
  );
}

function pages(all: Entry[], year: number, thisMonth: number): ReactNode[] {
  const list = inYear(all, year);
  const sum = summarize(list);
  const { months, weekdays } = counts(list);
  const top = peaks(months);
  const day = peaks(weekdays);
  const month = top[0]!;
  const inTop = list.filter((e) => +monthOf(e.date).slice(5) === month + 1);
  const best = sum.best.filter((e) => e.rating === sum.best[0]!.rating);
  const mixed = [...list].sort((a, b) => (a.id < b.id ? -1 : 1));
  const thirds = [0, 1, 2].map((c) => mixed.filter((_, i) => i % 3 === c).slice(0, 8));
  const perMonth = Math.round((list.length / thisMonth) * 10) / 10;

  const out: ReactNode[] = [
    <Page
      name="cover"
      text={
        <>
          <p>연말 리캡</p>
          <h2>
            {year}년,
            <br />
            내가 본 영화
          </h2>
        </>
      }
      art={
        <div className="drift" aria-hidden="true">
          {thirds.map((col, i) => (
            <div key={i}>
              {[...col, ...col].map((e, j) => (
                <Poster key={j} movie={e.movie} entry={e} />
              ))}
            </div>
          ))}
        </div>
      }
    />,
    <Page
      name="count"
      text={
        <>
          <p>올해 본 영화</p>
          <h2 className="huge">
            <CountUp to={sum.count} />
            <small>편</small>
          </h2>
          <p>{perMonth >= 1 ? `한 달에 ${perMonth}편꼴이에요` : '한 편 한 편이 귀했어요'}</p>
        </>
      }
      art={<Pics entries={list.slice(-60)} />}
    />,
  ];
  if (sum.minutes) {
    const d = inDays(sum.minutes);
    out.push(
      <Page
        name="time"
        text={
          <>
            <p>영화와 함께한 시간</p>
            <h2 className="huge">
              <CountUp to={sum.minutes} />
              <small>분</small>
            </h2>
            <p>
              {hours(sum.minutes)}
              {sum.minutes >= 1440 && `, 꼬박 ${d}이에요`}
            </p>
          </>
        }
        art={<Days minutes={sum.minutes} />}
      />,
    );
  }
  out.push(
    <Page
      name="month"
      text={
        <>
          <p>가장 많이 본 달</p>
          <h2 className="huge">{top.slice(0, 2).map((m) => `${m + 1}월`).join(' ')}</h2>
          <p>{top.length > 1 ? `각각 ${months[month]}편씩 봤어요` : `한 달 동안 ${months[month]}편을 봤어요`}</p>
        </>
      }
      art={<Pics entries={inTop.slice(0, 9)} />}
    />,
  );
  if (day.length < 4 && list.length > 2) {
    out.push(
      <Page
        name="weekday"
        text={
          <>
            <p>영화 보는 날</p>
            <h2>{day.map((d) => `${WEEKDAYS[d]}요일`).join(', ')}</h2>
            <p>
              {day.length > 1 ? '각각 ' : ''}
              {weekdays[day[0]!]}편을 봤어요
            </p>
          </>
        }
        art={<Bars values={weekdays} labels={WEEKDAYS} name={(i) => `${WEEKDAYS[i]}요일`} selected={null} onSelect={() => undefined} />}
      />,
    );
  }
  if (best.length) {
    const one = best[0]!;
    out.push(
      best.length === 1 ? (
        <Page
          name="best"
          text={
            <>
              <p>올해의 영화</p>
              <h2>{one.movie.title}</h2>
              <Stars value={one.rating} size={26} />
              {one.review && <blockquote>{one.review}</blockquote>}
            </>
          }
          art={<Pics entries={[one]} />}
        />
      ) : (
        <Page
          name="best"
          text={
            <>
              <p>가장 높은 별점을 준</p>
              <h2>{best.length}편의 영화</h2>
              <Stars value={one.rating} size={26} />
            </>
          }
          art={<Pics entries={best.slice(0, 9)} />}
        />
      ),
    );
  }
  if (sum.places.length || sum.genres.length) {
    out.push(
      <Page
        name="places"
        text={
          sum.places.length ? (
            <>
              <p>가장 많이 본 곳</p>
              <h2>{sum.places[0]!.name}</h2>
              <p>{sum.places[0]!.count}편을 여기서 봤어요</p>
            </>
          ) : (
            <>
              <p>가장 좋아한 장르</p>
              <h2>{sum.genres[0]!.name}</h2>
            </>
          )
        }
        art={
          <>
            {sum.places.length > 1 && <Ranks title="본 곳" list={sum.places} />}
            {sum.genres.length > 0 && <Ranks title="장르" list={sum.genres} />}
          </>
        }
      />,
    );
  }
  out.push(<LastPage year={year} />);
  return out;
}

/** The year in review: full-screen pages turned by tapping the sides, a swipe or the arrow keys. */
export function Story({ year, open, onClose, onGone }: { year: number; open: boolean; onClose: () => void; onGone: () => void }) {
  const entries = data.use((s) => s.entries);
  const today = ui.use((s) => s.today);
  const list = useMemo(() => pages(entries, year, year === yearOf(today) ? +today.slice(5, 7) : 12), [entries, year, today]);
  const [at, setAt] = useState(0);
  const [from, setFrom] = useState<number | null>(null);
  const go = (d: number) => setAt((i) => Math.max(0, Math.min(list.length - 1, i + d)));

  return (
    <Sheet
      open={open}
      onClose={onClose}
      onGone={onGone}
      label={`${year}년 연말 리캡`}
      size="full"
      className="story"
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(1);
        if (e.key === 'ArrowLeft') go(-1);
      }}
    >
      <div
        className="story-stage"
        onPointerDown={(e) => setFrom(e.clientX)}
        onPointerUp={(e) => {
          const dx = from === null ? 0 : e.clientX - from;
          setFrom(null);
          if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
          else if (!(e.target as HTMLElement).closest('button')) go(e.clientX > window.innerWidth * 0.33 ? 1 : -1);
        }}
      >
        <div className="story-bar">
          <div className="story-steps" aria-hidden="true">
            {list.map((_, i) => (
              <i key={i} className={cx(i <= at && 'on')} />
            ))}
          </div>
          <IconButton label="닫기" className="round" onClick={onClose}>
            <X />
          </IconButton>
        </div>
        <div key={at} className="story-page" aria-live="polite">
          {list[at]}
        </div>
        <button type="button" className="story-nav prev" disabled={at === 0} onClick={() => go(-1)}>
          이전 장
        </button>
        <button type="button" className="story-nav next" disabled={at === list.length - 1} onClick={() => go(1)}>
          다음 장
        </button>
      </div>
    </Sheet>
  );
}
