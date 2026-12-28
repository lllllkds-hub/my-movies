import type { Entry } from './types';

export const CINEMAS = ['CGV', '롯데시네마', '메가박스', '씨네Q'];
export const STREAMING = ['넷플릭스', '티빙', '웨이브', '쿠팡플레이', '디즈니+', '왓챠'];

const CHAIN = /cgv|롯데\s?시네마|lotte\s?cinema|메가박스|megabox|씨네\s?q/i;
const OTT =
  /넷플|netflix|티빙|tving|웨이브|wavve|쿠팡|디즈니|disney|왓챠|watcha|프라임|prime|애플|apple|유튜브|youtube|라프텔|시리즈온|\bott\b|vod/i;
const AT_HOME = /tv|티비|텔레비전|dvd|블루레이|집$|집에서/i;
const AT_CINEMA = /시네|씨네|극장|영화관|상영관|cine|아트하우스|아트나인|필름포럼|영상자료원/i;

export type Venue = 'cinema' | 'ott' | 'home';

/** Whether a film was seen at a cinema, on a streaming service or at home, as far as the record tells. */
export function venue({ place, seat }: Pick<Entry, 'place' | 'seat'>): Venue | null {
  if (CHAIN.test(place)) return 'cinema';
  if (OTT.test(place)) return 'ott';
  if (AT_HOME.test(place)) return 'home';
  return seat.trim() || AT_CINEMA.test(place) ? 'cinema' : null;
}

export interface Seat {
  /** 1 is the row at the front: A, 가 or 1. */
  row: number;
  no: number;
  /** How the row is said: "H열". */
  name: string;
}

const HANGUL_ROWS = '가나다라마바사아자차카타파하';

/** Reads "IMAX관 H14, H15", "1관 라열 9번" or "H열 14번, 15번" from the seat field. */
export function seatsOf(text: string): Seat[] {
  // The hall comes first ("IMAX관", "MX4D 3관") and its letters and digits are not a seat.
  const t = text.toUpperCase().replace(/[^\s,]*?관(?!람)/g, ' ');
  const seats: Seat[] = [];
  const one = /(?:(?<![A-Z])([A-Z])\s*열?|([가나다라마바사아자차카타파하])\s*열|(?<!\d)(\d{1,2})\s*열)\s*-?\s*(\d{1,2})(?!\d|\s*열)\s*번?((?:\s*[,·/&~-]\s*\d{1,2}(?!\d|\s*열)\s*번?)*)/g;
  for (const m of t.matchAll(one)) {
    const letter = m[1] ?? m[2] ?? m[3]!;
    const row = m[1] ? m[1].charCodeAt(0) - 64 : m[2] ? HANGUL_ROWS.indexOf(m[2]) + 1 : +m[3]!;
    for (const no of [m[4]!, ...(m[5]!.match(/\d+/g) ?? [])].map(Number)) {
      if (row && no && !seats.some((s) => s.row === row && s.no === no)) seats.push({ row, no, name: `${letter}열` });
    }
  }
  return seats;
}
