import { useMemo, useState } from 'react';
import { regulars, type Met } from '../lib/cast';
import { WEEKDAYS } from '../lib/dates';
import { counts, hours, inYear, peaks, score, summarize } from '../lib/stats';
import { Faces, facesOf } from './Cast';
import { Button, cx, Empty } from './parts';
import { ui, useSeen } from './state';

const MONTHS = Array.from({ length: 12 }, (_, i) => `${i + 1}`);

/** Joins names of equal rank: "3월", "3월과 8월", "3월, 8월, 9월". */
const join = (names: string[]) => (names.length === 2 ? names.join('과 ') : names.join(', '));

/** Columns for one series. The tallest carries its number; tapping another moves the number there. */
export function Bars({ values, labels, name, selected, onSelect }: {
  values: number[];
  labels: readonly string[];
  /** The full name of a column, for screen readers: "8월". */
  name: (i: number) => string;
  selected: number | null;
  onSelect: (i: number | null) => void;
}) {
  const max = Math.max(...values, 1);
  const lit = selected === null ? peaks(values) : [selected];
  return (
    <div className="bars" style={{ '--n': values.length } as React.CSSProperties}>
      {values.map((v, i) => (
        <button
          key={labels[i]}
          type="button"
          className={cx(lit.includes(i) && 'lit')}
          aria-label={`${name(i)} ${v}편`}
          aria-pressed={selected === i}
          onClick={() => onSelect(selected === i ? null : i)}
        >
          <span className="bar-plot">
            <span className="bar-value">{lit.includes(i) ? v : ''}</span>
            <span className="bar" style={{ height: `${(v / max) * 100}%` }} />
          </span>
          <span className="bar-label">{labels[i]}</span>
        </button>
      ))}
    </div>
  );
}

export function Stats() {
  const year = ui.use((s) => s.year);
  const entries = useSeen();
  const list = useMemo(() => inYear(entries, year), [entries, year]);
  const sum = useMemo(() => summarize(list), [list]);
  const { months, weekdays } = useMemo(() => counts(list), [list]);
  const cast = useMemo(() => regulars(list), [list]);
  const [month, setMonth] = useState<number | null>(null);
  const [day, setDay] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  const topMonths = peaks(months);
  const topDays = peaks(weekdays);
  const picked = month === null ? null : summarize(list.filter((e) => +e.date.slice(5, 7) === month + 1));

  return (
    <main className="view" id="stats">
      {!list.length ? (
        <Empty title={`${year}년에 기록한 영화가 없어요`}>영화를 기록하면 월별, 요일별로 얼마나 봤는지 보여 드려요.</Empty>
      ) : (
        <div className="cards">
          <section className="card totals">
            <p className="hero">
              {sum.count}
              <small>편</small>
            </p>
            <dl>
              <div>
                <dt>본 시간</dt>
                <dd>
                  {sum.minutes ? hours(sum.minutes) : '-'}
                  {sum.minutes > 0 && <small>{sum.minutes.toLocaleString('ko')}분</small>}
                </dd>
              </div>
              <div>
                <dt>평균 별점</dt>
                <dd>
                  {sum.rated ? score(sum.average) : '-'}
                  {sum.rated > 0 && <small>{sum.rated}편 기준</small>}
                </dd>
              </div>
            </dl>
            {sum.unknown > 0 && <p className="card-note">상영 시간을 모르는 {sum.unknown}편은 본 시간에 넣지 않았어요.</p>}
          </section>

          <section className="card">
            <h2>월별</h2>
            <p className="card-lead">
              {join(topMonths.map((m) => `${m + 1}월`))}에 {topMonths.length > 1 ? '각각 ' : ''}
              {months[topMonths[0]!]}편으로 가장 많이 봤어요
            </p>
            {table ? (
              <CountTable head="월" rows={months.map((v, i) => [`${i + 1}월`, v])} />
            ) : (
              <Bars values={months} labels={MONTHS} name={(i) => `${i + 1}월`} selected={month} onSelect={setMonth} />
            )}
            {picked && !table && (
              <div className="card-foot">
                <span>
                  {month! + 1}월 {picked.count}편{picked.minutes > 0 && ` · ${hours(picked.minutes)}`}
                </span>
                {picked.count > 0 && (
                  <Button onClick={() => ui.set({ tab: 'calendar', month: `${year}-${String(month! + 1).padStart(2, '0')}` })}>달력에서 보기</Button>
                )}
              </div>
            )}
          </section>

          <section className="card">
            <h2>요일별</h2>
            <p className="card-lead">
              {topDays.length > 3 ? '요일을 가리지 않고 봤어요' : `${join(topDays.map((d) => `${WEEKDAYS[d]}요일`))}에 가장 많이 봤어요`}
            </p>
            {table ? (
              <CountTable head="요일" rows={weekdays.map((v, i) => [`${WEEKDAYS[i]}요일`, v])} />
            ) : (
              <Bars values={weekdays} labels={WEEKDAYS} name={(i) => `${WEEKDAYS[i]}요일`} selected={day} onSelect={setDay} />
            )}
          </section>
          {cast.length > 0 && (
            <section className="card cast-card">
              <h2>자주 만난 배우</h2>
              <p className="card-lead">{mostMet(cast)}</p>
              <Faces people={facesOf(cast.slice(0, 12))} />
            </section>
          )}
          <Button look="plain" className="table-toggle" aria-pressed={table} onClick={() => setTable(!table)}>
            {table ? '그래프로 보기' : '숫자 표로 보기'}
          </Button>
        </div>
      )}
    </main>
  );
}

/** Names those met most often, unless they are many. */
const mostMet = (cast: Met[]) => {
  const n = cast[0]!.films.length;
  const top = cast.filter((m) => m.films.length === n);
  return top.length > 3 ? `배우 ${top.length}명을 ${n}편씩 만났어요` : `가장 자주 만난 배우는 ${top.map((m) => m.actor.name).join(', ')}, ${n}편이에요`;
};

const CountTable = ({ head, rows }: { head: string; rows: [string, number][] }) => (
  <table className="count-table">
    <thead>
      <tr>
        <th scope="col">{head}</th>
        <th scope="col">편수</th>
      </tr>
    </thead>
    <tbody>
      {rows.map(([name, n]) => (
        <tr key={name}>
          <th scope="row">{name}</th>
          <td>{n}</td>
        </tr>
      ))}
    </tbody>
  </table>
);
