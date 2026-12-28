const pad = (n: number) => String(n).padStart(2, '0');

export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

/** The phone's own calendar day. toISOString would give the UTC day, nine hours behind Korea. */
export const today = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export const monthOf = (date: string) => date.slice(0, 7);
export const yearOf = (date: string) => +date.slice(0, 4);
export const dayOf = (date: string) => +date.slice(8, 10);
export const monthNo = (ym: string) => +ym.slice(5, 7);

/** 0 = Sunday. Reads the parts, so no time zone can shift the day. */
export const weekdayOf = (date: string) => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).getDay();
};

export const addDays = (date: string, n: number) => {
  const t = new Date(`${date}T00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

/** The furthest day a film can be booked for: cinemas sell tickets a few weeks ahead. */
export const lastBooking = (today: string) => addDays(today, 100);

export const addMonths = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${pad((((t % 12) + 12) % 12) + 1)}`;
};

export const daysInMonth = (ym: string) => new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate();

/** Weeks of a month, Sunday first; null where another month's days would be. */
export function monthWeeks(ym: string): (string | null)[][] {
  const lead = weekdayOf(`${ym}-01`);
  const n = daysInMonth(ym);
  const cells: (string | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: n }, (_, i) => `${ym}-${pad(i + 1)}`)];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/** "12월 24일 목요일", with the year only when it is not the current one. */
export const longDate = (date: string, now = today()) =>
  `${yearOf(date) === yearOf(now) ? '' : `${yearOf(date)}년 `}${+date.slice(5, 7)}월 ${dayOf(date)}일 ${WEEKDAYS[weekdayOf(date)]}요일`;

export const shortDate = (date: string) => `${+date.slice(5, 7)}월 ${dayOf(date)}일`;

export const isDate = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return !!m && +m[2]! >= 1 && +m[2]! <= 12 && +m[3]! >= 1 && +m[3]! <= daysInMonth(s.slice(0, 7));
};
