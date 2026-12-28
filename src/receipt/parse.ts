import type { OcrRow } from './ocr.worker';
import { BRANCHES } from './theaters';

/** What a receipt, paper ticket or app screenshot says about one screening. */
export interface TicketInfo {
  /** "CGV 용산아이파크몰" */
  place: string;
  /** "IMAX관" or "5관" */
  hall: string;
  /** "H14, H15", or "다열 7번" where rows are not lettered */
  seat: string;
  /** YYYY-MM-DD */
  date: string;
  /** Lines that may be the film title, most likely first. */
  titles: string[];
}

type Line = { text: string; cells: string[]; height: number };

const clean = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[‐-―~∼〜]/g, (c) => (/[~∼〜]/.test(c) ? '~' : '-'))
    .replace(/[|ㅣ│]/g, ' | ')
    .replace(/\s+/g, ' ')
    .trim();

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
  `[\\[({|/<:,]|(?:제\\s?)?\\d{1,2}\\s?관|\\d{1,2}\\s?층|\\d{2,4}\\s?[-./년]\\s?\\d|\\d{1,2}:\\d{2}|(?:${SPECIAL})|영화|입장권|티켓|매점|사업자|대표|전화|TEL|[A-Z]\\s?열|\\(주\\)|주식회사`,
  'i',
);

const BRANDS: [string, RegExp][] = [
  ['CGV', /[CＣ(]\s?G\s?V|씨지브이|씨제이\s?씨지브이/i],
  ['롯데시네마', /[롯룻롤룟]\s?데\s?[시씨]\s?[네내]\s?마|L[O0]TTE\s?CINEMA/i],
  ['메가박스', /[메매]\s?가\s?박\s?[스수]|MEGA\s?B[O0]X/i],
  ['씨네Q', /[씨시]네\s?Q|CINE\s?Q/i],
];

const INDIE =
  /씨네큐브|에무시네마|아트하우스\s?모모|라이카\s?시네마|더숲\s?아트\s?시네마|필름포럼|서울아트시네마|시네마테크|인디스페이스|상상마당\s?시네마|이봄씨어터|영화의전당|오오극장|인디플러스|아트나인|KU\s?시네마|자동차\s?극장|[가-힣A-Za-z]{2,10}\s?(?:시네마|씨네마|극장)$/;

function findPlace(lines: Line[]): string {
  let brandOnly = '';
  let brandAt = -1;
  for (const [i, line] of lines.entries()) {
    for (const cell of line.cells) {
      const hit = BRANDS.map(([name, re]) => ({ name, m: re.exec(cell) })).find((x) => x.m);
      if (!hit?.m) continue;
      const rest = cell.slice(hit.m.index + hit.m[0].length).replace(/^[\s\-·.]+/, '');
      const cut = rest.search(BRANCH_END);
      const branch = tidyBranch(cut < 0 ? rest : rest.slice(0, cut));
      if (branch) return `${hit.name} ${fixBranch(hit.name, branch)}`;
      if (!brandOnly) (brandOnly = hit.name), (brandAt = i);
    }
  }
  if (brandOnly) {
    // The logo stood alone: the branch is often the neighbouring line, if it is a known one.
    for (const j of [brandAt, brandAt + 1, brandAt + 2, brandAt - 1]) {
      for (const cell of lines[j]?.cells ?? []) {
        const b = tidyBranch(cell);
        const fixed = b && fixBranch(brandOnly, b);
        if (fixed && BRANCHES[brandOnly]?.includes(fixed)) return `${brandOnly} ${fixed}`;
      }
    }
    return brandOnly;
  }
  for (const line of lines) {
    for (const cell of line.cells) {
      const head = cell.split(/[|/\[(]|\s\d{1,2}\s?관/)[0]!.trim();
      if (head.length <= 18 && INDIE.test(head)) return head;
    }
  }
  return '';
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
  const list = new RegExp(`^(?:${code})(?:[\\s,./·]+(?:${code}))*$`);
  const loose = /^[A-Za-z0-9|]\s?-?\d{1,2}(?:[\s,./·]+[A-Za-z0-9|]\s?-?\d{1,2})*$/;
  for (const [i, line] of lines.entries()) {
    const label = /좌석(?:\s?번호)?/.exec(line.text);
    const after = label ? line.text.slice(label.index + label[0].length).replace(/^[\s:|]+/, '') : '';
    const candidates = label ? [after || (lines[i + 1]?.text ?? '')] : line.cells.filter((c) => list.test(c));
    for (const c of candidates) {
      const body = c.replace(/\s*(?:일반|성인|청소년|총).*$/, '').trim();
      if (!(label ? loose : list).test(body)) continue;
      for (const tok of body.split(/[\s,./·]+(?=[A-Za-z0-9|])/)) {
        const t = /^([A-Za-z0-9|])\s?-?(\d{1,2})$/.exec(tok.trim());
        if (t) add(t[1]!, t[2]!);
      }
    }
    if (seats.length) break;
  }
  return seats.join(', ');
}

const pad = (n: number) => String(n).padStart(2, '0');

function findDate(lines: Line[], today: string): string {
  const found: { date: string; score: number }[] = [];
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number];
  for (const [i, { text }] of lines.entries()) {
    const near = `${text} ${lines[i + 1]?.text ?? ''}`;
    let score = 0;
    if (/\([일월화수목금토]\)|[일월화수목금토]요일/.test(text)) score += 3;
    if (/\d{1,2}:\d{2}\s?[-~]\s?\d{1,2}:\d{2}/.test(near)) score += 3;
    if (/상영|관람일|일시/.test(text)) score += 1;
    if (/발권|발행|출력|결제|승인|거래|판매|예매일|구매/.test(text)) score -= 4;
    const push = (y: number, m: number, d: number) => {
      const t = new Date(Date.UTC(y, m - 1, d));
      if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d || y < 2000 || y > ty + 1) return;
      found.push({ date: `${y}-${pad(m)}-${pad(d)}`, score });
    };
    const full = /(20\d{2})\s?[-./년]\s?(\d{1,2})\s?[-./월]\s?(\d{1,2})/.exec(text);
    if (full) push(+full[1]!, +full[2]!, +full[3]!);
    else {
      const short = /(?<!\d)(\d{2})[-./](\d{2})[-./](\d{2})(?!\d)/.exec(text);
      const kor = /(?<!\d)(\d{1,2})\s?월\s?(\d{1,2})\s?일/.exec(text);
      if (short) push(2000 + +short[1]!, +short[2]!, +short[3]!);
      else if (kor) {
        const [m, d] = [+kor[1]!, +kor[2]!];
        push(m > tm || (m === tm && d > td) ? ty - 1 : ty, m, d);
      }
    }
  }
  return found.sort((a, b) => b.score - a.score)[0]?.date ?? '';
}

/** Words that appear in the small print, never in a title we would want. */
const FINE_PRINT =
  /입장권|영수증|전표|관람가|관람불가|총\s?인원|결제|합계|신용카드|체크카드|승인|사업자|번호|팝콘|콤보|탄산|할인|쿠폰|포인트|\d원$|고객|문의|입장이|입장\s?시작|제한될|즐거운\s?관람|가맹점|발권|예매|환불|바코드|QR|LOTTE\s?CINEMA|MEGA\s?BOX|TICKET/i;
/** Field names, alone or in front of their value. "시간을 달리는 소녀" is not one. */
const LABEL = /^(?:상영관|상영일시?|상영\s?시간|관람일시?|일시|시간|날짜|좌석|인원|성인|일반|청소년|금액|영화관|극장|회차|매수|주소|전화|대표자?|카드)\s*(?:$|[:\d])/;

function findTitles(lines: Line[], place: string): string[] {
  const out: { t: string; score: number }[] = [];
  const top = Math.max(...lines.map((l) => l.height), 1);
  for (const [i, line] of lines.entries()) {
    const raw = line.cells[0] ?? '';
    const t = raw
      .replace(/[\[(（][^\])）]*(?:[\])）]|$)/g, ' ')
      .replace(/(?:^|\s)(?:2D|3D|4DX|IMAX|자막|더빙|디지털|LASER)(?=\s|$)/gi, ' ')
      .replace(/^[<「『《"'“]+|[>」』》"'”]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (t.length > 40 || (t.match(/[가-힣A-Za-z]/g)?.length ?? 0) < 2) continue;
    if (FINE_PRINT.test(raw) || LABEL.test(t) || BRANDS.some(([, re]) => re.test(raw)) || (place && place.includes(t))) continue;
    if (/\d{1,2}:\d{2}|20\d{2}\s?[-./년]|\d{1,2}월\s?\d{1,2}일|[A-Z가-하]\s?열\s?\d/.test(raw)) continue;
    if (HALL_NUM.test(raw) || new RegExp(`^(?:${SPECIAL})\\s?관?$`, 'i').test(t)) continue;
    out.push({ t, score: line.height / top - (i / lines.length) * 0.7 });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 3).map((o) => o.t);
}

/** Pulls the cinema, seat, date and likely title out of recognized text rows. */
export function parseTicket(rows: Pick<OcrRow, 'cells' | 'height'>[], today: string): TicketInfo {
  const lines: Line[] = rows
    .map((r) => {
      const cells = r.cells.map((c) => clean(c.text)).filter(Boolean);
      return { cells, text: cells.join(' '), height: r.height };
    })
    .filter((l) => l.text);
  const place = findPlace(lines);
  return { place, hall: findHall(lines), seat: findSeats(lines, place), date: findDate(lines, today), titles: findTitles(lines, place) };
}

/** "IMAX관 H14, H15", the text shown in the seat field. */
export const seatText = (t: Pick<TicketInfo, 'hall' | 'seat'>) => [t.hall, t.seat].filter(Boolean).join(' ');
