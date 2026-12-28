import { addDays, isDate, lastBooking, weekdayOf, WEEKDAYS } from '../lib/dates';
import { BRANCHES } from './theaters';

/** What a receipt, paper ticket or app screenshot says about one screening. */
export interface TicketInfo {
  /** "CGV 용산아이파크몰" */
  place: string;
  /** All cinemas it may be, where chains share the branch name and neither the ticket nor the records tell: "씨네Q 신도림", "롯데시네마 신도림". */
  twins: string[];
  /** "IMAX관" or "5관" */
  hall: string;
  /** "H14, H15", or "다열 7번" where rows are not lettered */
  seat: string;
  /** YYYY-MM-DD */
  date: string;
  /** What may be the film's title, most likely first. */
  titles: string[];
}

/** What the name printed beside a value says it is. */
type Field = 'film' | 'place' | 'date' | 'seat' | 'other';

interface Line {
  /** The whole row, name included. */
  text: string;
  field: Field | null;
  /** The pieces of the row, without the name. */
  cells: string[];
  /** Print size of each piece. */
  sizes: number[];
}

const clean = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[‐-―~∼〜]/g, (c) => (/[~∼〜]/.test(c) ? '~' : '-'))
    .replace(/[|ㅣ│]/g, ' | ')
    .replace(/\s+/g, ' ')
    .trim();

const FIELDS: [Field, RegExp][] = [
  ['film', /^(?:영화\s?(?:명|제목)?|작품\s?명?|제목|상영작)$/],
  ['place', /^(?:(?:관람\s?|상영\s?)?극장\s?명?|영화관|상영관|지점|(?:관람\s?|이용\s?)?장소)(?:\s?\/\s?상영관)?$/],
  ['date', /^(?:(?:상영|관람|이용)\s?(?:일시?|시간|날짜)|일시|날짜|시간)$/],
  ['seat', /^(?:상영관\s?\/\s?)?(?:관람\s?|선택\s?)?좌석(?:\s?(?:번호|정보))?$/],
  ['other', /^(?:(?:관람\s?|총\s?)?인원|매수|수량|회차|성인|일반|청소년|주소|전화|대표자?|카드|(?:최종\s?|총\s?)?(?:결제|예매|구매|발권|승인|할인|금액|합계).{0,4})$/],
];
const fieldOf = (s: string) => FIELDS.find(([, re]) => re.test(s))?.[0] ?? null;

/** Splits rows into named values: "좌석 : H14", "좌석  H14", or the name in one row and H14 below it. */
function toLines(rows: Rows): Line[] {
  const all = rows
    .map((r) => r.cells.map((c) => ({ text: clean(c.text).replace(/^[■□▪▶▷●•·※*-]+\s*(?=[가-힣])/, ''), size: c.height ?? r.height })).filter((c) => c.text))
    .filter((r) => r.length);
  const lines: Line[] = [];
  const put = (field: Field | null, text: string, values: { text: string; size: number }[]) =>
    lines.push({ field, text, cells: values.map((v) => v.text), sizes: values.map((v) => v.size) });
  for (const [i, row] of all.entries()) {
    const names = row.map((c) => fieldOf(c.text));
    if (names.every(Boolean)) {
      const below = all[i + 1] ?? [];
      const fits = names.length === 1 || below.length === names.length;
      for (const [j, name] of names.entries()) {
        const values = !fits ? [] : names.length === 1 ? below : [below[j]!];
        put(name, [row[j]!, ...values].map((v) => v.text).join(' '), values);
      }
      continue;
    }
    let open: Line | undefined;
    for (const [j, c] of row.entries()) {
      const [, name = '', value = ''] = /^([^:]{2,9}?)\s?:\s?(.+)$/.exec(c.text) ?? [];
      const named = names[j] ?? fieldOf(name);
      if (named || !open) {
        put(named, c.text, names[j] ? [] : [{ text: named ? value : c.text, size: c.size }]);
        open = lines[lines.length - 1]!;
      } else {
        open.cells.push(c.text);
        open.sizes.push(c.size);
        open.text += ` ${c.text}`;
      }
    }
  }
  return lines;
}

/** Edit distance over jamo, so one wrong vowel in a syllable costs 1, not a whole syllable. */
export function jamoDistance(a: string, b: string): number {
  const x = [...a.normalize('NFD')];
  const y = [...b.normalize('NFD')];
  let prev = y.map((_, j) => j + 1);
  prev.unshift(0);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[y.length]!;
}

const dropsOne = (full: string, short: string) =>
  full.length === short.length + 1 && [...full].some((_, i) => full.slice(0, i) + full.slice(i + 1) === short);

/** Snaps a branch to a known name when only a stroke or two differ. */
export function fixBranch(brand: string, read: string): string {
  const known = BRANCHES[brand];
  if (!known || !read) return read;
  const bare = (s: string) => s.replace(/\s/g, '');
  const target = bare(read);
  const exact = known.find((k) => bare(k) === target);
  if (exact) return exact;
  // A smudged syllable often comes out as a Latin letter ("용산아이파크b"): treat it as unknown.
  if (/[A-Za-z]/.test(target)) {
    const like = new RegExp(`^${target.replace(/[^가-힣0-9A-Za-z]/g, '').replace(/[A-Za-z]+/g, '.{1,2}')}$`);
    const fits = known.filter((k) => like.test(bare(k)));
    if (fits.length === 1) return fits[0]!;
  }
  // One syllable lost ("센시티"): safe only when a single branch fits.
  const missing = target.length >= 3 ? known.filter((k) => dropsOne(bare(k), target)) : [];
  if (missing.length === 1) return missing[0]!;
  let best = read;
  let bestD = Infinity;
  let tie = false;
  for (const k of known) {
    const d = jamoDistance(target, bare(k));
    if (d < bestD) (best = k), (bestD = d), (tie = false);
    else if (d === bestD) tie = true;
  }
  const allowed = Math.max(1, Math.floor([...target.normalize('NFD')].length * 0.14));
  return bestD <= allowed && !tie ? best : read;
}

const SPECIAL =
  '아이맥스|IMAX|4DX(?:\\s?SCREEN)?|SCREEN\\s?X|스크린\\s?X|MX4D|(?:수퍼|슈퍼)\\s?(?:플렉스|LED|S)|돌비\\s?(?:시네마|비전)|DOLBY\\s?(?:CINEMA|VISION|ATMOS)|광음시네마|광음LED|컬러리움|샤롯데|씨네\\s?드\\s?쉐프|템퍼시네마|(?:더\\s?)?부티크|르\\s?리클라이너|리클라이너|컴포트|프라이빗\\s?박스|씨네앤포레|씨네비스트로|골드클래스';
const HALL_NUM = /(?:제\s?)?(\d{1,2})\s?관(?![람객련광])|상영관[\s:]*(\d{1,2})\s?[관권판]/;
const HALL_SPECIAL = new RegExp(`(${SPECIAL})\\s?관?(?![람객])`, 'i');
/** Where a branch name stops when the line goes on. */
const BRANCH_END = new RegExp(
  `[\\[({|/<:,]|(?:(?<=\\s)제\\s?)?\\d{1,2}\\s?관|\\d{1,2}\\s?층|\\d{2,4}\\s?[-./년]\\s?\\d|\\d{1,2}:\\d{2}|(?:${SPECIAL})|영화|입장권|티켓|예매|매점|사업자|대표|전화|TEL|[A-Z]\\s?열|\\(주\\)|주식회사`,
  'i',
);

const BRANDS: [string, RegExp][] = [
  ['CGV', /[CＣ(]\s?G\s?V|씨지브이|씨제이\s?씨지브이/i],
  ['롯데시네마', /[롯룻롤룟]\s?데\s?[시씨]\s?[네내]\s?마|L[O0]TTE\s?CINEMA/i],
  ['메가박스', /[메매]\s?가\s?박\s?[스수]|MEGA\s?B[O0]X/i],
  // 씨네큐브 is another cinema.
  ['씨네Q', /[씨시]네\s?(?:Q|큐(?!브)|[오O0](?![가-힣A-Za-z0-9]))|CINE\s?Q/i],
];

const INDIE =
  /씨네큐브|에무시네마|아트하우스\s?모모|라이카\s?시네마|더숲\s?아트\s?시네마|필름포럼|서울아트시네마|시네마테크|인디스페이스|상상마당\s?시네마|이봄씨어터|영화의전당|오오극장|인디플러스|아트나인|KU\s?시네마|자동차\s?극장|[가-힣A-Za-z]{2,10}\s?(?:시네마|씨네마|극장)$/;

/** Printed only by one chain: tells apart branches that two chains have ("강동", "신도림"). */
const TELLTALE: Record<string, RegExp> = {
  CGV: /CJ\s?ONE|(?:SCREEN\s?X|4DX|IMAX)\s?관|템퍼|쉐프|(?<!\d)\d{4}-\d{4}-\d{4}-\d{3}(?!\d)/i,
  롯데시네마: /바로\s?티켓|엘포인트|L\.?\s?(?:POINT|PAY)|(?:수퍼|슈퍼)\s?(?:플렉스|LED|S)|샤롯데|광음|컬러리움/i,
  메가박스: /돌비|DOLBY\s?CINEMA|부티크|MX4D|르\s?리클|(?<!\d)\d{4}-\d{3}-\d{5}(?!\d)/i,
  씨네Q: /(?<![A-Z])(?:RESERVE|SUITE)(?![A-Z])|리저브|스위트/i,
};

const inList = (brand: string, branch: string) => !!BRANCHES[brand]?.includes(branch);
const letters = (s: string) => s.replace(/[^가-힣A-Za-z0-9]/g, '');

/** The branch of a chain that a text starts with, corrected if it was misread. */
function branchIn(text: string, brand: string): string {
  // Some names hold what would end another one: "청주(서문)", "병점", "더부티크 목동현대백화점".
  const t = letters(text);
  const listed = BRANCHES[brand]?.filter((k) => t.startsWith(letters(k)) && /^점?(?:제?\d|[^가-힣]|$)/.test(t.slice(letters(k).length)));
  if (listed?.length) return listed.sort((a, b) => b.length - a.length)[0]!;
  const cut = text.search(BRANCH_END);
  return fixBranch(brand, tidyBranch(cut < 0 ? text : text.slice(0, cut)));
}

type Place = Pick<TicketInfo, 'place' | 'twins'>;

/** `own` are the cinemas in earlier records, which settle what the ticket leaves open. */
function findPlace(lines: Line[], own: string[]): Place {
  const sure = (place: string): Place => ({ place, twins: [] });
  const brands: string[] = [];
  let brandAt = -1;
  let unlisted = '';
  for (const [i, line] of lines.entries()) {
    for (const cell of line.cells) {
      const hit = BRANDS.map(([name, re]) => ({ name, m: re.exec(cell) })).find((x) => x.m);
      if (!hit?.m) continue;
      if (!brands.length) brandAt = i;
      if (!brands.includes(hit.name)) brands.push(hit.name);
      const rest = cell.slice(hit.m.index + hit.m[0].length).replace(/^[\s\-·.]+/, '');
      const branch = branchIn(rest, hit.name);
      if (inList(hit.name, branch)) return sure(`${hit.name} ${branch}`);
      // "[CGV]홍*동님, 예매가 …" goes on with a sentence, not with a branch.
      if (branch && !unlisted && !/^[\])]/.test(rest)) unlisted = `${hit.name} ${branch}`;
    }
  }
  let undecided: string[] = [];
  /** The chain's own app leaves its name out: "전주평화 6관" can only be 롯데시네마. */
  const chainOf = (cell: string): Place | undefined => {
    const all = Object.keys(BRANCHES)
      .map((brand) => ({ brand, branch: branchIn(cell, brand) }))
      .filter((x) => inList(x.brand, x.branch))
      .map((x) => ({ brand: x.brand, place: `${x.brand} ${x.branch}` }));
    const seen = brands.length ? all.find((x) => brands.includes(x.brand)) : all.length === 1 ? all[0] : undefined;
    if (seen || brands.length || !all.length) return seen && sure(seen.place);
    const text = lines.map((l) => l.text).join('\n');
    const told = all.filter((x) => TELLTALE[x.brand]!.test(text));
    if (told.length === 1) return sure(told[0]!.place);
    // The screens of the other chains carry one of those marks or the name. One with neither is taken for 씨네Q's.
    const known = all.filter((x) => own.includes(x.place));
    const likely = all.find((x) => x.brand === '씨네Q') ?? known[0];
    if (known.length === 1 && known[0] === likely) return sure(likely!.place);
    const twins = all.map((x) => x.place);
    if (likely) return { place: likely.place, twins };
    if (!undecided.length) undecided = twins;
    return undefined;
  };
  const isHall = (s = '') => HALL_NUM.test(s) || HALL_SPECIAL.test(s);
  const spots = lines.flatMap((l, i) =>
    l.cells.map((c, j) => ({ c, near: l.field === 'place' || isHall(c) ? 0 : isHall(l.cells[j + 1]) || isHall(lines[i + 1]?.cells[0]) ? 1 : 2 })),
  );
  for (const near of [0, 1]) {
    for (const spot of spots) {
      const hit = spot.near === near && chainOf(spot.c);
      if (hit) return hit;
    }
  }
  if (unlisted) return sure(unlisted);
  if (brands.length) {
    // The logo stood alone: the branch is often the neighbouring line, if it is a known one.
    for (const j of [brandAt, brandAt + 1, brandAt + 2, brandAt - 1]) {
      for (const cell of lines[j]?.cells ?? []) {
        const hit = chainOf(cell);
        if (hit) return hit;
      }
    }
    return sure(brands[0]!);
  }
  for (const line of lines) {
    for (const cell of line.cells) {
      const head = cell.split(/[|/\[(]|\s\d{1,2}\s?관/)[0]!.trim();
      if (head.length <= 18 && INDIE.test(head)) return sure(head);
    }
  }
  return { place: '', twins: undecided };
}

function tidyBranch(s: string): string {
  const b = s
    .replace(/[^가-힣A-Za-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(?<!본)점$/, '')
    .trim();
  return /[가-힣]/.test(b) && b.length >= 2 && b.length <= 20 ? b : '';
}

/** One spelling per special hall, however the ticket printed it. */
function hallName(read: string): string {
  const key = read.replace(/\s/g, '').toUpperCase();
  if (/^(아이맥스|IMAX)$/.test(key)) return 'IMAX관';
  if (/^(스크린X|SCREENX)$/.test(key)) return 'SCREENX관';
  if (/^(돌비|DOLBY)/.test(key)) return '돌비 시네마';
  if (/(시네마|쉐프|박스|포레|비스트로|클래스|LED)$/.test(key)) return key;
  return `${key}관`;
}

function findHall(lines: Line[]): string {
  let special = '';
  for (const { text } of lines) {
    const n = HALL_NUM.exec(text);
    if (n) return `${+(n[1] ?? n[2])!}관`;
    if (special) continue;
    const s = HALL_SPECIAL.exec(text);
    if (s && /관|상영|CINEMA|시네마/i.test(text)) special = hallName(s[1]!);
  }
  return special;
}

const CHAINS = /^(CGV|롯데시네마|메가박스|씨네Q)/;
/** Chains letter their rows, so a digit in the row's place is a misread letter. */
const LETTER: Record<string, string> = { '0': 'O', '1': 'I', '8': 'B', '6': 'G', '5': 'S', l: 'I', '|': 'I' };

function findSeats(lines: Line[], place: string): string {
  const chain = CHAINS.test(place);
  const seats: string[] = [];
  const add = (row: string, num: string) => {
    const r = chain && LETTER[row] ? LETTER[row]! : row.toUpperCase();
    // "H14" is how lettered rows are said; "다열 7번" and "3열 5번" would be unreadable that way.
    const code = /[A-Z]/.test(r) ? `${r}${+num}` : `${r}열 ${+num}번`;
    if (+num > 0 && +num < 100 && !seats.includes(code)) seats.push(code);
  };
  // "H열 14번, 15번", also when the number wrapped to the next line.
  const text = lines.map((l) => l.text).join('\n');
  // A row mark is "열"; "일" or "얼" is a misread one, trusted only between a letter and "N번".
  const byRow = /(?:([A-Za-z가-하]|\d{1,2})\s?[열렬]|([A-Z])\s?[일얼옐엻](?=\s?\d{1,3}\s?번))\s*((?:\d{1,3}(?!\d|\s?[열렬:원명층관회])\s?번?[\s,.·/&]*)+)/g;
  for (const m of text.matchAll(byRow)) {
    const row = m[1] ?? m[2];
    const parts = m[3]!.split('\n');
    const own = parts[0]!.trim() ? parts[0]! : /번/.test(parts[1] ?? '') ? parts[1]! : '';
    const wrapped = own === parts[0] && /[,·/]\s*$/.test(own) && /번/.test(parts[1] ?? '') ? parts[1]! : '';
    for (const n of `${own} ${wrapped}`.matchAll(/\d{1,3}/g)) add(row!, n[0]);
  }
  if (seats.length) return seats.join(', ');
  // "좌석 H14, H15" or, in app screenshots, the codes alone under a "좌석" label.
  const code = '[A-Za-z|]\\s?-?\\s?\\d{1,2}';
  const list = new RegExp(`^(?:${code})(?:[\\s,./·]*(?:${code}))*$`);
  const loose = /^[A-Za-z0-9|]\s?-?\d{1,2}(?:[\s,./·]+[A-Za-z0-9|]\s?-?\d{1,2})*$/;
  /** Row I reads as a one: "15,16,17" or "115" by itself on a chain's ticket is I5, I6, I7 or I15. */
  const ones = (c: string) => {
    const n = chain && /^1\d{1,2}(?:[\s,·]+1\d{1,2})*$/.test(c) ? c.match(/\d+/g)!.map((x) => +x.slice(1)) : [];
    return n.length > 1 ? n.every((x, i) => !i || x === n[i - 1]! + 1) : n[0]! >= 10;
  };
  const hallFirst = /^.{0,14}관\s*[·|/,-]?\s*(?=\S)/;
  for (const [i, line] of lines.entries()) {
    const label = /좌석(?:\s?번호)?/.exec(line.text);
    const after = label ? line.text.slice(label.index + label[0].length).replace(/^[\s:|]+/, '') : '';
    const candidates = label ? [after || (lines[i + 1]?.text ?? '')] : line.field ? [] : line.cells;
    for (const c of candidates) {
      const seat = c.replace(hallFirst, '');
      const body = seat.replace(/\s*(?:일반|성인|청소년|총).*$/, '').trim();
      // Codes such as 114 are seats only where nothing else can stand: named so, or right behind the hall.
      if (!(label || (chain && seat !== c) || (candidates.length === 1 && ones(body)) ? loose : list).test(body)) continue;
      for (const tok of body.split(/[\s,./·]+(?=[A-Za-z0-9|])|(?<=\d)(?=[A-Za-z|])/)) {
        const t = /^([A-Za-z0-9|])\s?-?(\d{1,2})$/.exec(tok.trim());
        if (t) add(t[1]!, t[2]!);
      }
    }
    if (seats.length) break;
  }
  return seats.join(', ');
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The year a ticket leaves out: the last one in which the weekday fits, or simply the nearest day. */
function guessYear(m: number, d: number, weekday: number, today: string): string {
  const days = Array.from({ length: 8 }, (_, i) => `${+today.slice(0, 4) + 1 - i}-${pad(m)}-${pad(d)}`).filter(isDate);
  const near = (x: string) => x <= addDays(today, 60);
  return days.find((x) => x <= lastBooking(today) && weekdayOf(x) === weekday) ?? days.find(near) ?? '';
}

function findDate(lines: Line[], today: string): string {
  const found: { date: string; score: number }[] = [];
  for (const [i, { text }] of lines.entries()) {
    const near = `${text} ${lines[i + 1]?.text ?? ''}`;
    const day = /\(\s?([일월화수목금토])\s?\)|([일월화수목금토])요일/.exec(text);
    let score = 0;
    if (day) score += 3;
    if (/\d{1,2}:\d{2}\s?[-~]\s?\d{1,2}:\d{2}/.test(near)) score += 3;
    if (/상영|관람일|일시/.test(text)) score += 1;
    if (/발권|발행|출력|결제|승인|거래|판매|예매일|구매/.test(text)) score -= 4;
    const push = (date: string) => isDate(date) && date >= '2000' && date <= lastBooking(today) && found.push({ date, score });
    const full = /(20\d{2})\s?[-./년]\s?(\d{1,2})\s?[-./월]\s?(\d{1,2})/.exec(text);
    const short = /(?<!\d)(\d{2})[-./](\d{2})[-./](\d{2})(?!\d)/.exec(text);
    // "12월 27일", and "12.27(일)" or "12/27 18:40", which only what follows tells from other numbers.
    const bare =
      /(?<!\d)(\d{1,2})\s?월\s?(\d{1,2})\s?일/.exec(text) ??
      /(?<![\d./-])(\d{1,2})\s?[./]\s?(\d{1,2})(?=\s?\(?\s?[일월화수목금토](?:요일|\s?\))|\s+(?:오전\s?|오후\s?)?\d{1,2}:\d{2})/.exec(text);
    if (full) push(`${full[1]}-${pad(+full[2]!)}-${pad(+full[3]!)}`);
    else if (short) push(`20${short[1]}-${short[2]}-${short[3]}`);
    else if (bare) push(guessYear(+bare[1]!, +bare[2]!, WEEKDAYS.indexOf((day?.[1] ?? day?.[2]) as '일'), today));
  }
  return found.sort((a, b) => b.score - a.score)[0]?.date ?? '';
}

/** Words that appear in the small print, never in a title we would want. */
const FINE_PRINT =
  /입장권|영수증|전표|관람가|관람불가|총\s?인원|결제|합계|신용카드|체크카드|승인|사업자|번호|팝콘|콤보|탄산|할인|쿠폰|포인트|\d원$|고객|문의|입장이|입장\s?시작|제한될|즐거운\s?관람|가맹점|발권|예매|환불|바코드|QR|LOTTE\s?CINEMA|MEGA\s?BOX|TICKET/i;
/** Field names, alone or in front of their value. "시간을 달리는 소녀" is not one. */
const LABEL = /^(?:상영관|상영일시?|상영\s?시간|관람일시?|일시|시간|날짜|좌석|인원|성인|일반|청소년|금액|영화관|극장|회차|매수|주소|전화|대표자?|카드)\s*(?:$|[:\d])/;
/** Headings, tabs and buttons of booking apps and messengers. */
const HEADING =
  /^(?:모바일|바로|스마트|전자|영화|포토|내)?\s?티켓(?:\s?(?:보기|확인|정보|함))?$|^(?:ALL|전체|영화|공연|매점|스토어|이벤트|혜택|극장|마이|홈|취소|공유|공유하기|상세\s?보기|길\s?찾기|오늘|내일)$|^(?:나의|마이|지난|이용|예약|주문|관람|상영)\s?[가-힣]{0,4}\s?(?:내역|상세|확인|완료|확정|정보|예정|종료|중|안내)$|^알림톡|^D\s?-|니다\.$|보여\s?주세요/;
const FORMAT = '2D|3D|4DX|4K|IMAX|SCREENX|ATMOS|LASER|HFR|자막|더빙|디지털|DOLBY(?:\\s?(?:CINEMA|VISION|ATMOS))?|돌비(?:\\s?(?:시네마|비전|애트모스))?';
const FORMATS = new RegExp(`(?:^|[\\s/|·,])(?:${FORMAT})(?=$|[\\s/|·,])`, 'gi');

/** Letters and digits only: how two spellings of a title are compared. */
export const bareTitle = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^가-힣a-z0-9]/g, '');

function tidyTitle(s: string): string {
  return s
    .replace(/[\[(（][^\])）]*(?:[\])）]|$)/g, ' ')
    .replace(FORMATS, ' ')
    .replace(FORMATS, ' ')
    .replace(/^[\s<「『《"'“/|·,]+|[\s>」』》"'”/|·,]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * A poster on the screen repeats the title in pieces ("전지적 독자 시" / "점"). Finds the pieces that add up
 * to a title printed in full elsewhere.
 */
function pieces(whole: string, parts: string[]): number[] {
  for (const [first, part] of parts.entries()) {
    if (!part || part === whole || !whole.startsWith(part)) continue;
    const used = [first];
    let rest = whole.slice(part.length);
    for (let i = first + 1; rest && i < parts.length && i <= used[used.length - 1]! + 4; i++) {
      if (!parts[i] || !rest.startsWith(parts[i]!)) continue;
      used.push(i);
      rest = rest.slice(parts[i]!.length);
    }
    if (!rest) return used;
  }
  return [];
}

function findTitles(lines: Line[], place: string): string[] {
  const cells = lines.flatMap((line, i) => line.cells.map((raw, j) => ({ raw, line, i, j, size: line.sizes[j]! })));
  const bare = cells.map((c) => bareTitle(c.raw));
  const top = Math.max(...cells.map((c) => c.size), 1);
  const found: { t: string; score: number; at: number }[] = [];
  for (const [at, { raw, line, i, j, size }] of cells.entries()) {
    const named = line.field === 'film';
    if ((line.field && !named) || (j > 0 && FINE_PRINT.test(line.cells[0]!))) continue;
    const t = tidyTitle(raw);
    // "1987" is a title, "115" or "12" is not.
    if (t.length > 40 || ((t.match(/[가-힣A-Za-z]/g)?.length ?? 0) < 2 && !/^(?:19|20)\d\d$/.test(t))) continue;
    if (FINE_PRINT.test(raw) || LABEL.test(t) || HEADING.test(t) || BRANDS.some(([, re]) => re.test(t)) || (place && place.includes(t))) continue;
    if (/\d{1,2}:\d{2}|20\d{2}\s?[-./년]|\d{1,2}월\s?\d{1,2}일|[A-Z가-하]\s?열\s?\d|^[A-Z]\d{1,2}(?:[\s,]+[A-Z]\d{1,2})*$/.test(raw)) continue;
    if (HALL_NUM.test(raw) || new RegExp(`^(?:.{0,14}/\\s?)?(?:${SPECIAL})\\s?관?$`, 'i').test(raw)) continue;
    found.push({ t, at, score: size / top - (i / lines.length) * 0.7 + (named ? 2 : 0) });
  }
  const parts = new Set<number>();
  for (const f of found) {
    const used = pieces(bareTitle(f.t), bare);
    if (used.length) f.score += 0.3;
    for (const i of used) parts.add(i);
  }
  const best = found.filter((f) => !parts.has(f.at)).sort((a, b) => b.score - a.score);
  const out: string[] = [];
  const add = (t: string) => {
    if (t && !out.some((o) => bareTitle(o) === bareTitle(t))) out.push(t);
  };
  for (const [n, { t, at }] of best.slice(0, 3).entries()) {
    add(t);
    // The age mark in front of a title reads as a number: "15 하얼빈", but there is a film called "12 솔져스".
    add(t.replace(/^(?:ALL|전체|12|15|18|19)\s?(?=[^\d\s])/, ''));
    // A long title goes on in the next row, in the same print.
    const next = found.find((f) => f.at > at && cells[f.at]!.i === cells[at]!.i + 1 && Math.abs(cells[f.at]!.size / cells[at]!.size - 1) < 0.2);
    if (!n && next) add(`${t} ${next.t}`);
  }
  return out;
}

type Rows = { cells: { text: string; height?: number }[]; height: number }[];

/** Pulls the cinema, seat, date and likely titles out of recognized text rows. */
export function parseTicket(rows: Rows, today: string, own: string[] = []): TicketInfo {
  const lines = toLines(rows);
  const { place, twins } = findPlace(lines, own);
  return { place, twins, hall: findHall(lines), seat: findSeats(lines, place), date: findDate(lines, today), titles: findTitles(lines, place) };
}

/** "IMAX관 H14, H15", the text shown in the seat field. */
export const seatText = (t: Pick<TicketInfo, 'hall' | 'seat'>) => [t.hall, t.seat].filter(Boolean).join(' ');
