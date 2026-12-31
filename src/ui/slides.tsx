import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { APP_NAME } from '../config';
import { saveMany } from '../data/store';
import type { Met } from '../lib/cast';
import { longDate, shortDate, WEEKDAYS } from '../lib/dates';
import { fitGrid } from '../lib/grid';
import { reel, words, type Recap, type SeatMap } from '../lib/recap';
import { hours, score } from '../lib/stats';
import { bright, type Tone } from '../lib/tone';
import type { Entry } from '../lib/types';
import { Face } from './Cast';
import { Button, cx, Poster, Stars } from './parts';
import { PictureActions, usePicture, type YearPicture } from './Picture';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const vars = (v: Record<string, string | number>) => v as CSSProperties;

/** The size of an element, followed while the phone folds and unfolds. */
function useBox<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, box] as const;
}

const Page = ({ name, text, art }: { name: string; text: ReactNode; art?: ReactNode }) => (
  <section className={cx('slide', `p-${name}`)}>
    <div className="slide-text">{text}</div>
    {art && <div className="slide-art">{art}</div>}
  </section>
);

/** Counts up to the number when its page appears. */
function CountUp({ to }: { to: number }) {
  const [n, setN] = useState(() => (calm() ? to : 0));
  useEffect(() => {
    if (calm()) return setN(to);
    let id = 0;
    const from = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - from) / 1100));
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

/** The number of a page, as large as its width allows. */
function Big({ to, unit }: { to: number; unit: string }) {
  const wide = [...to.toLocaleString('ko')].reduce((s, c) => s + (c === ',' ? 0.24 : 0.62), 0.46);
  return (
    <h2 className="big" style={vars({ '--em': wide })}>
      <CountUp to={to} />
      <small>{unit}</small>
    </h2>
  );
}

/** A film title; long ones are set smaller. */
const Title = ({ children }: { children: string }) => (
  <h2 className={children.length > 24 ? 'longer' : children.length > 12 ? 'long' : undefined}>{children}</h2>
);

const whereWhen = (e: Entry) => [longDate(e.date), e.place].filter(Boolean).join(', ');

/* ---------- Opening ---------- */

export function Opening({ r }: { r: Recap }) {
  const [box, { w, h }] = useBox<HTMLDivElement>();
  const cols = Math.max(3, Math.min(8, Math.round(w / 165)));
  // Enough posters to fill a column while its first half moves out of view.
  const per = Math.ceil(h / ((w / cols) * 1.5 || 1)) + 2;
  const mixed = [...r.list].sort((a, b) => (a.id < b.id ? -1 : 1));
  return (
    <section className="slide p-opening">
      <div className="reels" ref={box} aria-hidden="true" style={vars({ '--cols': cols, '--t': `${per * 11}s` })}>
        {w > 0 &&
          Array.from({ length: cols }, (_, c) => {
            const col = Array.from({ length: per }, (_, i) => mixed[(i * cols + c) % mixed.length]!);
            return (
              <div key={c}>
                {[...col, ...col].map((e, i) => (
                  <Poster key={i} movie={e.movie} entry={e} />
                ))}
              </div>
            );
          })}
      </div>
      <div className="opening-title">
        <p>{APP_NAME} 연말 리캡</p>
        <h2>{r.year}</h2>
        <p>{thisYear(r) ? '올해' : '그해'} 본 영화를 처음부터 다시 틀어 드릴게요</p>
        <small>화면을 누르면 다음 장으로 넘어가요</small>
      </div>
    </section>
  );
}

/* ---------- The first film ---------- */

export const First = ({ r }: { r: Recap }) => {
  const e = r.list[0]!;
  return (
    <Page
      name="first"
      text={
        <>
          <p>{r.when}의 첫 영화</p>
          <Title>{e.movie.title}</Title>
          <p>{whereWhen(e)}</p>
        </>
      }
      art={
        <div className="hero-poster" aria-hidden="true">
          <Poster movie={e.movie} entry={e} size="w500" />
        </div>
      }
    />
  );
};

/* ---------- How many ---------- */

/** All posters thrown on a table, each a little askew but none hidden. */
function Pile({ entries }: { entries: Entry[] }) {
  const [box, { w, h }] = useBox<HTMLDivElement>();
  const { cols, rows, cell } = fitGrid(entries.length, w, h, 0, 210);
  // A large poster turned a little needs room at its corners.
  const width = cell * (entries.length > 6 ? 0.98 : 0.86);
  return (
    <div className="pile" ref={box} aria-hidden="true">
      {cell > 0 &&
        entries.map((e, i) => {
          const row = Math.floor(i / cols);
          const inRow = Math.min(cols, entries.length - row * cols);
          const pitch = Math.min(w / cols, cell * 1.3);
          const x = w / 2 + ((i % cols) - (inRow - 1) / 2) * pitch;
          const y = h / 2 + (row - (rows - 1) / 2) * Math.min(h / rows, cell * 1.75);
          return (
            <span
              key={e.id}
              style={vars({
                width: `${width}px`,
                left: `${x + (((i * 53) % 11) - 5) * cell * 0.012}px`,
                top: `${y + (((i * 31) % 9) - 4) * cell * 0.014}px`,
                '--turn': `${((i * 47) % 15) - 7}deg`,
                '--i': i,
                '--n': entries.length,
              })}
            >
              <Poster movie={e.movie} entry={e} />
            </span>
          );
        })}
    </div>
  );
}

const thisYear = (r: Recap) => r.when === '올해';
const during = (r: Recap) => (thisYear(r) ? '올해' : `${r.when}에`);
const since = (r: Recap) => (thisYear(r) ? '작년 이맘때' : '그 전해');

export function Count({ r }: { r: Recap }) {
  const { count } = r.sum;
  const perMonth = Math.round((count / r.span) * 10) / 10;
  const more = r.before === null ? 0 : count - r.before;
  return (
    <Page
      name="count"
      text={
        <>
          <p>{during(r)} 본 영화</p>
          <Big to={count} unit="편" />
          <p>
            {r.before === null
              ? perMonth >= 1
                ? `한 달에 ${perMonth}편꼴이에요`
                : '한 편 한 편이 귀했어요'
              : more
                ? `${since(r)}보다 ${Math.abs(more)}편 ${more > 0 ? '더 봤어요' : '적게 봤어요'}`
                : `${since(r)}와 똑같이 봤어요`}
            {r.again[0] && (
              <>
                . <b>{r.again[0].movie.title}</b>
                {eun(r.again[0].movie.title)} {TIMES[r.again[0].times] ?? `${r.again[0].times}번`}이나 봤고요
              </>
            )}
          </p>
        </>
      }
      art={<Pile entries={r.list.slice(-160)} />}
    />
  );
}

const TIMES: Record<number, string> = { 2: '두\u00a0번', 3: '세\u00a0번', 4: '네\u00a0번', 5: '다섯\u00a0번' };
/** The topic particle after a title: "고래의 시간은", "겨울 왕국 2는". */
const eun = (s: string) => {
  const c = s.replace(/[^가-힣0-9]+$/, '').at(-1) ?? '';
  if (/\d/.test(c)) return '013678'.includes(c) ? '은' : '는';
  return c && (c.charCodeAt(0) - 0xac00) % 28 ? '은' : '는';
};

/* ---------- How long ---------- */

/** Every film as a stretch of a reel that goes round once a day. */
function Reel({ list, tone }: { list: Entry[]; tone: (e: Entry) => Tone }) {
  const arcs = reel(list);
  const days = arcs.at(-1)!.day + 1;
  const total = days - 1 + arcs.at(-1)!.to;
  const pitch = Math.min(15, 62 / days);
  const radius = (day: number) => 96 - pitch * (day + 0.4);
  const point = (r: number, part: number) => `${100 + r * Math.sin(part * 2 * Math.PI)} ${100 - r * Math.cos(part * 2 * Math.PI)}`;
  return (
    <svg className="reel" viewBox="0 0 200 200" aria-hidden="true" style={vars({ '--w': pitch * 0.78 })}>
      {Array.from({ length: days }, (_, d) => (
        <circle key={d} cx="100" cy="100" r={radius(d)} />
      ))}
      {arcs.map((a, i) => {
        const r = radius(a.day);
        // A small gap, so that two films in a row stay two.
        const to = Math.max(a.from + 0.002, a.to - 1.1 / (2 * Math.PI * r));
        return (
          <path
            key={i}
            d={`M${point(r, a.from)}A${r} ${r} 0 ${to - a.from > 0.5 ? 1 : 0} 1 ${point(r, to)}`}
            stroke={bright(tone(a.entry))}
            style={vars({ '--at': (a.day + a.from) / total })}
          />
        );
      })}
      <text x="100" y="94">
        한 바퀴가
      </text>
      <text x="100" y="108">
        24시간
      </text>
    </svg>
  );
}

const inDays = (min: number) => {
  const h = Math.round(min / 60);
  return [h >= 24 && `${Math.floor(h / 24)}일`, h % 24 && `${h % 24}시간`].filter(Boolean).join(' ');
};

export const Time = ({ r, tone }: { r: Recap; tone: (e: Entry) => Tone }) => (
  <Page
    name="time"
    text={
      <>
        <p>영화와 함께한 시간</p>
        <Big to={r.sum.minutes} unit="분" />
        <p>
          {r.sum.minutes >= 1440 ? `꼬박 ${inDays(r.sum.minutes)}이에요` : `${hours(r.sum.minutes)}이에요`}
          {r.sum.count > 2 && r.longest && (
            <>
              . 가장 긴 영화는 {r.longest.movie.runtime}분짜리 <b>{r.longest.movie.title}</b>
              {ieot(r.longest.movie.title)}
            </>
          )}
        </p>
      </>
    }
    art={<Reel list={r.list} tone={tone} />}
  />
);

/** "이었어요" after a final consonant, "였어요" otherwise. */
const ieot = (s: string) => (eun(s) === '은' ? '이었어요' : '였어요');

/* ---------- Twelve months ---------- */

/** One stack of posters per month. The first film of a month stands in front. */
function Columns({ r }: { r: Recap }) {
  const [box, { w, h }] = useBox<HTMLDivElement>();
  const pitch = w / 12;
  const cell = Math.min(pitch * 0.9, 84);
  // On a wide screen the words stand above the first months, and the stacks below must not reach them.
  const words = box.current?.closest('.slide')?.querySelector('.slide-text')?.getBoundingClientRect();
  const mine = box.current?.getBoundingClientRect();
  const under = words && mine && words.bottom > mine.top + 1 ? words : null;
  const step = r.months.reduce((s, films, m) => {
    const room = (under && mine!.left + m * pitch < under.right ? mine!.bottom - under.bottom - 8 : h) - 28 - 30 - cell * 1.5;
    return films.length > 1 ? Math.min(s, room / (films.length - 1)) : s;
  }, cell * 1.5 + 3);
  return (
    <div className="columns" ref={box} role="img" aria-label={r.months.map((m, i) => `${i + 1}월 ${m.length}편`).join(', ')}>
      {w > 0 &&
        r.months.map((films, m) => (
          <div key={m} className={cx(r.topMonths.includes(m) && 'top', m >= r.span && 'ahead')} style={vars({ '--m': m })}>
            {films.map((e, i) => (
              <span key={e.id} style={vars({ width: `${cell}px`, bottom: `${28 + i * step}px`, zIndex: films.length - i, '--i': i })}>
                <Poster movie={e.movie} entry={e} />
              </span>
            ))}
            {films.length > 0 && <b style={{ bottom: 28 + (films.length - 1) * step + cell * 1.5 + 4 }}>{films.length}</b>}
            <i>{m + 1}</i>
          </div>
        ))}
    </div>
  );
}

export function Months({ r }: { r: Recap }) {
  const top = r.topMonths;
  const n = r.months[top[0]!]!.length;
  return (
    <Page
      name="months"
      text={
        <>
          <p>{top.length > 3 ? '달마다 본 영화' : '가장 많이 본 달'}</p>
          {top.length === 1 ? <Big to={top[0]! + 1} unit="월" /> : <h2>{top.length > 3 ? '고르게 봤어요' : top.map((m) => `${m + 1}월`).join(', ')}</h2>}
          <p>{top.length > 3 ? `많은 달에는 ${n}편을 봤어요` : top.length > 1 ? `한 달에 ${n}편씩 봤어요` : `한 달 동안 ${n}편을 봤어요`}</p>
        </>
      }
      art={<Columns r={r} />}
    />
  );
}

/* ---------- Seven weekdays ---------- */

export function Week({ r }: { r: Recap }) {
  const most = Math.max(...r.weekdays);
  const { count, days } = r.busiest;
  const weekdays = r.sum.count - r.weekend;
  const split = !weekdays ? '전부 주말에 봤어요' : !r.weekend ? '전부 평일에 봤어요' : `주말에 ${r.weekend}편, 평일에 ${weekdays}편을 봤어요`;
  const spree = days.length > 1 ? `하루에 ${count}편 본 날도 ${days.length}번 있어요` : `${shortDate(days[0]!)}에는 하루에 ${count}편을 봤어요`;
  return (
    <Page
      name="week"
      text={
        <>
          <p>영화 보는 날</p>
          <h2>{r.topDays.length > 3 ? '요일을 가리지 않는 편' : r.topDays.map((d) => `${WEEKDAYS[d]}요일`).join(', ')}</h2>
          <p>
            {split}
            {count > 1 && `. ${spree}`}
          </p>
        </>
      }
      art={
        <div className="pills" role="img" aria-label={r.weekdays.map((n, i) => `${WEEKDAYS[i]}요일 ${n}편`).join(', ')}>
          {r.weekdays.map((n, i) => (
            <div key={i} className={cx(n === most && 'top', n / most > 0.16 && 'high')} style={vars({ '--part': n / most, '--i': i })}>
              <span>
                <i />
                <b>{n || ''}</b>
              </span>
              {WEEKDAYS[i]}
            </div>
          ))}
        </div>
      }
    />
  );
}

/* ---------- Places ---------- */

export function Places({ r }: { r: Recap }) {
  const { cinema, ott, home } = r.venues;
  const { places } = r.sum;
  const both = cinema > 0 && ott + home > 0;
  return (
    <Page
      name="places"
      text={
        <>
          <p>{both ? '영화를 본 곳' : '가장 많이 본 곳'}</p>
          {both ? (
            <h2>
              극장에서 {cinema}편,
              <br />
              {!home ? 'OTT로' : !ott ? '집에서' : '집·OTT에서'} {ott + home}편
            </h2>
          ) : (
            <Title>{places[0]!.name}</Title>
          )}
          {both && places[0]!.count > 1 && (places[1]?.count ?? 0) < places[0]!.count && <p>{places[0]!.name}에서 가장 많이 봤어요</p>}
        </>
      }
      art={
        <ol className="stubs">
          {places.slice(0, 4).map((p, i) => (
            <li key={p.name} style={vars({ '--i': i })}>
              <div>
                <strong>{p.name}</strong>
                <span aria-hidden="true">
                  {r.list
                    .filter((e) => e.place.trim() === p.name)
                    .slice(-9)
                    .map((e) => (
                      <Poster key={e.id} movie={e.movie} entry={e} />
                    ))}
                </span>
              </div>
              <b>
                {p.count}
                <small>편</small>
              </b>
            </li>
          ))}
        </ol>
      }
    />
  );
}

/* ---------- Seats ---------- */

/** One hall with every seat of the year in it, seen from above with the screen at the top. */
function Hall({ map }: { map: SeatMap }) {
  const [box, { w, h }] = useBox<HTMLDivElement>();
  const cols = Math.max(18, map.cols + 1);
  const rows = Math.max(11, map.rows + 1);
  const side = 16;
  const pitch = Math.min((w - side * 2) / cols, (h - 64) / rows, 30);
  // Rows stand further apart than seats, as in a real hall, where there is room for it.
  const deep = Math.min(pitch * 1.55, (h - 64) / rows);
  return (
    <div className="hall" ref={box} aria-hidden="true">
      {pitch > 0 && (
        <div style={vars({ width: `${pitch * cols}px`, '--p': `${pitch}px`, '--deep': `${deep}px` })}>
          <div className="screen" />
          {Array.from({ length: rows }, (_, y) => {
            const isTop = map.topRows.includes(y + 1);
            const letter = isTop ? map.top[map.topRows.indexOf(y + 1)]!.replace('열', '') : y < 26 ? String.fromCharCode(65 + y) : '';
            return (
              <div key={y} className={cx('seats', isTop && 'top')}>
                {(pitch >= 11 || isTop) && <i>{letter}</i>}
                {Array.from({ length: cols }, (_, x) => {
                  const n = map.taken.get(`${y + 1}-${x + 1}`) ?? 0;
                  return <span key={x} className={n ? 'mine' : undefined} style={n ? vars({ '--i': x % 7 }) : undefined} />;
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export const Seats = ({ r, map }: { r: Recap; map: SeatMap }) => (
  <Page
    name="seat"
    text={
      <>
        <p>{map.top.length > 2 ? `${during(r)} 앉은 자리` : '가장 자주 앉은 줄'}</p>
        <h2>{map.top.length > 2 ? '골고루 앉았어요' : map.top.join(', ')}</h2>
        <p>
          {map.top.length > 2
            ? `극장에서 본 ${map.films}편의 자리예요`
            : `좌석을 적은 ${map.films}편 중 ${map.inTop}편${map.top.length > 1 ? '씩' : ''}을 여기서 봤어요`}
        </p>
      </>
    }
    art={<Hall map={map} />}
  />
);

/* ---------- Genres ---------- */

export function Genres({ r }: { r: Recap }) {
  const list = r.sum.genres.slice(0, 5);
  const films = r.list.filter((e) => e.movie.genres?.includes(list[0]!.name));
  const strip = Array.from({ length: Math.max(8, films.length) }, (_, i) => films[i % films.length]!).slice(0, 16);
  return (
    <section className="slide p-genres">
      <div className="slide-text">
        <p>가장 많이 본 장르</p>
        <ol>
          {list.map((g, i) => (
            <li key={g.name} style={vars({ '--part': g.count / list[0]!.count, '--i': i })}>
              <span>{g.name}</span>
              <b>{g.count}편</b>
            </li>
          ))}
        </ol>
        {r.director && (
          <p>
            가장 자주 만난 감독은 {r.director.name}, {r.director.count}편이에요
          </p>
        )}
      </div>
      <div className="strip" aria-hidden="true">
        <div style={vars({ '--n': strip.length })}>
          {[...strip, ...strip].map((e, i) => (
            <Poster key={i} movie={e.movie} entry={e} />
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- Actors ---------- */

/** Everyone met as often as the first, side by side; one alone stands large with the films, and the next ones below. */
export function Cast({ r }: { r: Recap }) {
  const [{ films, actor }] = r.cast as [Met];
  const n = films.length;
  const tied = r.cast.filter((m) => m.films.length === n);
  const others = r.cast.slice(1, 5);
  const alone = tied.length === 1;
  return (
    <Page
      name="cast"
      text={
        <>
          <p>{alone || tied.length < 4 ? '가장 자주 만난 배우' : '여러 번 만난 배우'}</p>
          {tied.length < 4 ? <Title>{tied.map((m) => m.actor.name).join(', ')}</Title> : <Big to={tied.length} unit="명" />}
          <p>{alone ? `영화 ${n}편에서 만났어요` : `${n}편씩 만났어요`}</p>
        </>
      }
      art={
        alone ? (
          <div className="lead">
            <div className="lead-top">
              <Face actor={actor} size="h632" />
              <div className="lead-films" aria-hidden="true">
                {films.slice(0, 6).map((e) => (
                  <Poster key={e.id} movie={e.movie} entry={e} />
                ))}
              </div>
            </div>
            {others.length > 0 && (
              <ol className="others">
                {others.map((m) => (
                  <li key={m.actor.id}>
                    <Face actor={m.actor} />
                    <span>{m.actor.name}</span>
                    <small>{m.films.length}편</small>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ) : (
          <ol className="tied" style={vars(tied.length === 2 ? { '--cols': 2, '--rows': 1 } : { '--cols': 3, '--rows': tied.length > 3 ? 2 : 1 })}>
            {tied.slice(0, 6).map((m, i) => (
              <li key={m.actor.id} style={vars({ '--i': i })}>
                <Face actor={m.actor} size="h632" />
                <span>{m.actor.name}</span>
              </li>
            ))}
          </ol>
        )
      }
    />
  );
}

/* ---------- Short reviews ---------- */

/** The reviews as a chat: the film asks, the answer is what was written. As many as fit. */
export function Words({ r }: { r: Recap }) {
  const list = words(r.list, 8);
  const [box, { w, h }] = useBox<HTMLOListElement>();
  const [shown, setShown] = useState(list.length);
  useLayoutEffect(() => setShown(list.length), [w, h, list.length]);
  useLayoutEffect(() => {
    const el = box.current!;
    if (el.scrollHeight > el.clientHeight + 1 && shown > 1) setShown(shown - 1);
  }, [box, shown, w, h]);
  return (
    <Page
      name="words"
      text={
        <>
          <p>내가 남긴 한줄평</p>
          <Big to={r.reviews} unit="개" />
        </>
      }
      art={
        <ol className="chat" ref={box}>
          {list.slice(0, shown).map((e, i) => (
            <li key={e.id} style={vars({ '--i': i })}>
              <Poster movie={e.movie} entry={e} />
              <span className="ask">{e.movie.title}</span>
              <q>
                <span>{e.review.trim()}</span>
              </q>
            </li>
          ))}
        </ol>
      }
    />
  );
}

/* ---------- Ratings ---------- */

const manner = (r: Recap) => {
  const five = r.ratings[9]!;
  const { rated } = r.sum;
  if (!five) return `5점은 ${thisYear(r) ? '아직 ' : ''}한 편에도 주지 않았어요`;
  if (five === rated) return '전부 5점을 줬어요';
  return five / rated <= 0.15 ? `5점은 ${rated}편 중 ${five}편에만 줬어요` : `${rated}편 중 ${five}편에 5점을 줬어요`;
};

export function Ratings({ r }: { r: Recap }) {
  const most = Math.max(...r.ratings);
  // From 5 down to the lowest one used, but never fewer than five rows.
  const low = Math.min(5, r.ratings.findIndex(Boolean));
  const rows = Array.from({ length: 10 - low }, (_, i) => 9 - i);
  return (
    <Page
      name="ratings"
      text={
        <>
          <p>내가 준 별점 평균</p>
          <h2 className="big" style={vars({ '--em': 1.6 })}>
            {score(r.sum.average)}
          </h2>
          <p>{manner(r)}</p>
        </>
      }
      art={
        <ol className="scores">
          {rows.map((i, k) => (
            <li key={i} className={cx(r.ratings[i] === most && 'top')} style={vars({ '--part': r.ratings[i]! / most, '--i': k })}>
              <Stars value={(i + 1) / 2} />
              <span>
                <i />
              </span>
              <b>{r.ratings[i]}</b>
            </li>
          ))}
        </ol>
      }
    />
  );
}

/* ---------- The film of the year ---------- */

/** Several films share the highest rating: only the person who gave it can say which one was best. */
export function Choose({ r, onPick }: { r: Recap; onPick: (e: Entry) => void }) {
  const [box, { w, h }] = useBox<HTMLDivElement>();
  const list = r.top.slice(0, 60);
  const gap = list.length > 9 ? 7 : 14;
  const { cell } = fitGrid(list.length, w, h, gap, 200);
  return (
    <Page
      name="choose"
      text={
        <>
          <p>
            {r.top[0]!.rating}점을 준 영화가 {r.top.length}편이에요
          </p>
          <h2>올해의 영화를 골라 주세요</h2>
        </>
      }
      art={
        <div className="choices" ref={box} style={{ gap }}>
          {cell > 0 &&
            list.map((e, i) => (
              <button key={e.id} type="button" aria-label={e.movie.title} onClick={() => onPick(e)} style={vars({ width: `${Math.floor(cell)}px`, '--i': i })}>
                <Poster movie={e.movie} entry={e} size="w500" />
              </button>
            ))}
        </div>
      }
    />
  );
}

export const Best = ({ r, best, onAgain }: { r: Recap; best: Entry; onAgain: () => void }) => (
  <section className="slide p-best">
    <div className="best-poster" aria-hidden="true">
      <Poster movie={best.movie} entry={best} size="w500" />
    </div>
    <div className="slide-text">
      <p>{r.year}년 올해의 영화</p>
      <Title>{best.movie.title}</Title>
      <Stars value={best.rating} size={28} />
      {best.review.trim() && <blockquote className={cx(best.review.trim().length > 50 && 'long')}>{best.review.trim()}</blockquote>}
      <p>{whereWhen(best)}</p>
      {r.top.length > 1 && <Button onClick={onAgain}>다시 고르기</Button>}
    </div>
  </section>
);

/** Marks one record as the film of its year and clears the mark from the others. */
export async function choose(r: Recap, best: Entry | null) {
  const changed = r.list.filter((e) => !!e.pick !== (e.id === best?.id));
  await saveMany(changed.map(({ pick: _, ...e }) => ({ ...e, ...(e.id === best?.id && { pick: true as const }), updatedAt: Date.now() })));
}

/* ---------- End credits ---------- */

/** Stills from the year beside the credits, for a screen with room for them. */
function Still({ list, seconds }: { list: Entry[]; seconds: number }) {
  const n = Math.min(list.length, Math.max(1, Math.floor(seconds / 2.4)));
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (calm()) return;
    const t = setInterval(() => setAt((i) => Math.min(n - 1, i + 1)), (seconds * 1000) / n);
    return () => clearInterval(t);
  }, [n, seconds]);
  const film = (i: number) => list[Math.floor((i * list.length) / n)]!;
  return (
    <div className="still" aria-hidden="true">
      {[at - 1, at].map((i) => i >= 0 && <Poster key={i} movie={film(i).movie} entry={film(i)} size="w500" />)}
    </div>
  );
}

export const Credits = ({ r }: { r: Recap }) => {
  const seconds = Math.round(Math.max(16, 9 + r.list.length * 0.55));
  return (
    <section className="slide p-credits">
      <Still list={r.list} seconds={seconds * 0.7} />
      <div className="roll-window">
        <div className="roll" style={vars({ '--s': `${seconds}s` })}>
          <h2>{r.year}</h2>
          <p>등장 순서</p>
          <dl>
            {r.list.map((e) => (
              <div key={e.id}>
                <dt>{shortDate(e.date)}</dt>
                <dd>{e.movie.title}</dd>
              </div>
            ))}
          </dl>
          {r.sum.places.length > 0 && (
            <>
              <p>상영관</p>
              <ul>
                {r.sum.places.slice(0, 12).map((p) => (
                  <li key={p.name}>{p.name}</li>
                ))}
              </ul>
            </>
          )}
          <dl>
            {r.sum.minutes > 0 && (
              <div>
                <dt>상영 시간</dt>
                <dd>{r.sum.minutes.toLocaleString('ko')}분</dd>
              </div>
            )}
            {r.best && (
              <div>
                <dt>올해의 영화</dt>
                <dd>{r.best.movie.title}</dd>
              </div>
            )}
            <div>
              <dt>관객</dt>
              <dd>나</dd>
            </div>
          </dl>
          <h3>{r.year + 1}년에 계속</h3>
          <small>화면을 누르면 {r.year}년 티켓이 나와요</small>
        </div>
      </div>
    </section>
  );
};

/* ---------- Pictures to keep ---------- */

const PICTURES: [YearPicture, string][] = [
  ['ticket', '티켓'],
  ['wall', '포스터'],
  ['credits', '크레딧'],
];

export function Last({ r }: { r: Recap }) {
  const [kind, setKind] = useState<YearPicture>('ticket');
  const pic = usePicture({ kind, year: r.year });
  return (
    <section className="slide p-last">
      <div className="slide-text">
        <p>{r.when}의 나는</p>
        <h2>{r.audience}</h2>
      </div>
      <div className="last-tools">
        <div className="segments" role="radiogroup" aria-label="이미지 고르기">
          {PICTURES.map(([k, name]) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>
              {name}
            </button>
          ))}
        </div>
        <PictureActions pic={pic} />
      </div>
      <div className="slide-art">
        {pic === 'failed' ? (
          <p className="reading-note">이미지를 만들지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.</p>
        ) : pic ? (
          <img key={pic.url} className="last-picture" src={pic.url} alt={`${r.year}년 결산 이미지`} />
        ) : (
          <span className={cx('picture-wait', kind)} />
        )}
      </div>
    </section>
  );
}
