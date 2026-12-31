/**
 * Made-up films and records for the preview build. None of the films exist, and the posters were
 * drawn for this purpose, so nothing here belongs to anyone else.
 */
import type { PhotoWrites, Repo, Snapshot } from '../data/repo';
import type { Film as Voted } from '../lib/suggest';
import type { FilmPage, Hit } from '../lib/tmdb';
import type { Actor, Entry, Mark, Marks, Movie, Settings } from '../lib/types';

const files = import.meta.glob<string>('./posters/*.webp', { eager: true, query: '?url', import: 'default' });
const art = (name: string) => files[`./posters/${name}.webp`];

type Film = [art: string, title: string, runtime: number, genres: string, year?: number];
const FILMS: Film[] = [
  ['whale', '고래의 시간', 128, '드라마 판타지'], ['garden', '겨울 정원', 106, '드라마'], ['train', '북쪽으로 가는 기차', 134, '드라마 모험'],
  ['summer', '여름의 끝에서', 112, '로맨스 드라마'], ['laundry', '미드나잇 세탁소', 98, '코미디 판타지'], ['curtain', '마지막 상영', 117, '드라마'],
  ['door', '제4의 문', 121, '스릴러 미스터리'], ['dawn', '서울, 새벽 네 시', 109, '드라마'], ['moon', '달의 뒷면', 142, 'SF 드라마'],
  ['umbrella', '초록 우산', 101, '로맨스'], ['wave', '파도 도서관', 95, '애니메이션 가족'], ['sand', '모래의 이름', 151, '모험 드라마'],
  ['coffee', '오늘의 커피', 93, '드라마'], ['space', '은하 배달부', 119, 'SF 코미디'], ['popsicle', '안녕, 나의 여름방학', 88, '가족 애니메이션'],
  ['lake', '검은 호수', 124, '스릴러 공포'], ['plane', '종이비행기 클럽', 97, '가족 코미디'], ['glass', '유리 도시', 138, 'SF 스릴러'],
  ['pot', '할머니의 레시피', 104, '드라마 가족'], ['shadow', '그림자 게임', 129, '스릴러 범죄'], ['spring', '스물아홉의 봄', 108, '로맨스 드라마'],
  ['bus', '심야 버스', 99, '드라마'], ['lies', '하얀 거짓말들', 116, '미스터리 드라마'], ['cat', '우주 고양이', 91, '애니메이션 모험'],
  ['mist', '소리 없는 마을', 113, '미스터리'], ['lemon', '레몬 선셋', 102, '로맨스 코미디'], ['earth', '두 번째 지구', 147, 'SF 드라마'],
  ['boxes', '이상한 이사', 94, '코미디'], ['vinyl', '골목의 재즈', 110, '음악 드라마'], ['firework', '불꽃의 계절', 105, '로맨스 드라마'],
  ['stairs', '비밀의 계단', 118, '미스터리 스릴러'], ['lighthouse', '등대지기', 103, '드라마'], ['table', '수요일의 식탁', 96, '드라마 가족'],
];

/** Invented people, a few of them in many of the films. */
const ACTORS: Actor[] = ['한서람', '도이경', '윤가온', '백이든', '노아람', '민하루', '주단비', '오로운', '채이솔', '강새벽', '문겨울', '유해솔', '남우림', '서리온']
  .map((name, i) => ({ id: 8_000_000 + i, name }));
const castOf = (i: number) => [...new Set([(i * i) % 5, (i * 3 + 5) % 14, (i * 5 + 2) % 14, (i * 7 + 9) % 14])].map((n) => ACTORS[n]!);

const movies: Movie[] = FILMS.map(([pic, title, runtime, genres, year = 2026], i) => ({
  tmdbId: 9_000_000 + i, title, runtime, year, genres: genres.split(' '), cast: castOf(i), poster: art(pic)!,
}));
const film = (title: string) => movies.find((m) => m.title === title)!;

type Line = [date: string, title: string, rating: number, review: string, place: string, seat?: string];
const LINES: Line[] = [
  ['2025-11-08', '서울, 새벽 네 시', 4, '', 'CGV 왕십리', '5관 H11'],
  ['2025-11-22', '골목의 재즈', 4.5, '음악이 다 했다', '씨네큐브', '2관 다열 7번'],
  ['2025-12-06', '스물아홉의 봄', 3.5, '', '넷플릭스'],
  ['2025-12-20', '달의 뒷면', 5, '올해의 영화', 'CGV 용산아이파크몰', 'IMAX관 H17'],
  ['2025-12-31', '할머니의 레시피', 4, '마지막 날은 역시 따뜻한 영화', '티빙'],

  ['2026-01-03', '겨울 정원', 4, '눈 오는 날 보길 잘했다', 'CGV 왕십리', '7관 G9, G10'],
  ['2026-01-25', '심야 버스', 3.5, '조용한데 자꾸 생각난다', '넷플릭스'],
  ['2026-02-07', '제4의 문', 4.5, '마지막 십 분, 숨도 못 쉬었다', 'CGV 용산아이파크몰', 'IMAX관 H14'],
  ['2026-02-13', '초록 우산', 4, '비 오는 장면이 전부 그림 같다', '롯데시네마 월드타워', '11관 F7, F8'],
  ['2026-02-22', '이상한 이사', 3, '웃기긴 한데 조금 길다', '티빙'],
  ['2026-03-13', '스물아홉의 봄', 4.5, '내 얘기인 줄', '메가박스 성수', '3관 E6'],
  ['2026-03-25', '수요일의 식탁', 4, '보고 나서 엄마한테 전화했다', '왓챠'],
  ['2026-04-11', '유리 도시', 3.5, '화면은 최고, 이야기는 보통', 'CGV 용산아이파크몰', 'IMAX관 J18'],
  ['2026-04-26', '우주 고양이', 4, '고양이가 다 했다', '메가박스 코엑스', '5관 C4, C5'],
  ['2026-05-05', '종이비행기 클럽', 4, '', 'CGV 왕십리', '2관 F12'],
  ['2026-05-15', '골목의 재즈', 5, '엔딩 크레딧까지 아무도 안 일어났다', '씨네큐브', '1관 라열 9번'],
  ['2026-05-31', '하얀 거짓말들', 3.5, '반전은 예상했지만 연기가 좋다', '넷플릭스'],
  ['2026-06-21', '레몬 선셋', 3, '', '쿠팡플레이'],
  ['2026-07-03', '은하 배달부', 4.5, '속편 언제 나오나요', 'CGV 용산아이파크몰', 'SCREENX관 G15'],
  ['2026-07-12', '안녕, 나의 여름방학', 4, '초등학교 때로 돌아간 기분', '메가박스 코엑스', '2관 D8, D9'],
  ['2026-07-18', '여름의 끝에서', 4.5, '바다 보러 가고 싶어졌다', 'CGV 왕십리', '5관 H12, H13'],
  ['2026-07-26', '그림자 게임', 3.5, '', '티빙'],
  ['2026-08-01', '모래의 이름', 4.5, '큰 화면으로 봐야 하는 영화', 'CGV 용산아이파크몰', 'IMAX관 H16'],
  ['2026-08-08', '파도 도서관', 4, '색이 너무 예쁘다', '롯데시네마 월드타워', '9관 G11'],
  ['2026-08-08', '검은 호수', 2.5, '무섭기만 하고 남는 게 없다', '롯데시네마 월드타워', '4관 J5'],
  ['2026-08-17', '불꽃의 계절', 3.5, '', '넷플릭스'],
  ['2026-08-26', '비밀의 계단', 4, '계단 장면 어떻게 찍었을까', '메가박스 성수', '1관 F6'],
  ['2026-08-29', '두 번째 지구', 5, '두 시간 반이 이십 분 같았다', 'CGV 용산아이파크몰', 'IMAX관 I17'],
  ['2026-09-06', '소리 없는 마을', 3.5, '', '웨이브'],
  ['2026-09-18', '등대지기', 4, '말이 없어서 더 좋았다', '씨네큐브', '2관 나열 5번'],
  ['2026-10-09', '할머니의 레시피', 4.5, '휴지 필수', 'CGV 왕십리', '3관 G8, G9'],
  ['2026-10-25', '오늘의 커피', 3.5, '커피 마시고 싶다', '티빙'],
  ['2026-11-15', '서울, 새벽 네 시', 4, '두 번째인데 더 좋다', '넷플릭스'],
  ['2026-11-25', '달의 뒷면', 4.5, '다시 봐도 압도적', 'CGV 용산아이파크몰', 'IMAX관 H15'],
  ['2026-12-11', '미드나잇 세탁소', 4, '이런 세탁소 있으면 매일 간다', '메가박스 성수', '2관 E7'],
  ['2026-12-16', '북쪽으로 가는 기차', 4.5, '창밖 풍경만으로도 충분하다', 'CGV 왕십리', '5관 H12'],
  ['2026-12-24', '마지막 상영', 5, '극장을 좋아하는 사람이라면 울 수밖에', 'CGV 용산아이파크몰', '7관 F10, F11'],
  ['2026-12-24', '고래의 시간', 4, '크리스마스이브에 두 편', 'CGV 용산아이파크몰', '4관 G9, G10'],
  ['2026-12-27', '파도 도서관', 4.5, '조카랑 또 봤다', '롯데시네마 월드타워', '9관 F11, F12'],
];

const entries: Entry[] = LINES.map(([date, title, rating, review, place, seat = ''], i) => ({
  id: `s${String((i * 37) % 101).padStart(3, '0')}`, date, movie: film(title), rating, review, place, seat, ticket: false, cover: false,
  createdAt: Date.parse(`${date}T12:00:00Z`) + i, updatedAt: 1,
}));

/** Films to suggest, made up as well. They have no poster. */
const MORE: [title: string, year: number, runtime: number, genres: string, vote: number, votes: number, director: string, plot: string][] = [
  ['구름 우체국', 2019, 112, '드라마 판타지', 8.2, 2140, '문하경', '하늘 위 우체국에서 일하게 된 우진이 주인을 잃은 편지를 하나씩 돌려주러 떠난다.'],
  ['소금 호텔', 2021, 118, '미스터리 드라마', 7.9, 960, '서도건', '바닷가 호텔에 묵은 손님들이 저마다 같은 꿈을 꾸었다고 말하기 시작한다.'],
  ['느린 편지', 2016, 104, '로맨스 드라마', 8.0, 1820, '이레나', '일 년 뒤에 도착하는 편지를 주고받던 두 사람이 마침내 같은 역에 내린다.'],
  ['일요일의 지도', 2022, 98, '모험 가족', 7.6, 730, '강이수', '할아버지가 남긴 지도를 따라 남매가 매주 일요일 동네 밖으로 한 걸음씩 나간다.'],
  ['열세 번째 의자', 2018, 126, '스릴러 범죄', 7.8, 1540, '차무겸', '열두 명이 모인 저녁 식탁에 의자가 하나 더 놓여 있다.'],
  ['자정의 온실', 2020, 121, 'SF 드라마', 8.1, 1310, '윤서린', '밤에만 문을 여는 온실에서 사라진 식물학자의 기록이 발견된다.'],
  ['겨울잠 클럽', 2017, 95, '코미디 가족', 7.2, 610, '표지훈', '겨울 동안 아무것도 하지 않기로 약속한 다섯 친구의 가장 바쁜 석 달.'],
  ['두 겹의 창문', 2015, 109, '드라마', 7.7, 890, '한유담', '마주 보는 두 창문 사이로 십 년 동안 이어진 인사.'],
  ['오후 세 시의 택시', 2023, 102, '드라마 코미디', 7.5, 540, '노경태', '늘 같은 시각에 타는 손님을 위해 택시 기사가 길을 돌아가기 시작한다.'],
  ['바람의 서랍', 2014, 116, '판타지 로맨스', 7.4, 470, '정다온', '서랍을 열 때마다 지난 계절의 바람이 불어 나온다.'],
];
const more: Voted[] = MORE.map(([title, year, , genres, vote, votes], i) => ({ movie: { tmdbId: 9_100_000 + i, title, year, genres: genres.split(' ') }, vote, votes }));
/** Who directed each film: ten people, a few films each. */
export const made = new Map([...movies, ...more.map((f) => f.movie)].map(({ tmdbId: id }) => [id!, [{ id: id! % 10, name: MORE[id! % 10]![6] }] as Actor[]]));
/** When each film opened: in the year it was made. */
export const opened = new Map([...movies, ...more.map((f) => f.movie)].map((m) => [m.tmdbId!, m.year!]));
const votes = (m: Movie): Voted => ({ movie: m, vote: 6.4 + ((m.tmdbId! * 7) % 18) / 10, votes: 300 + ((m.tmdbId! * 131) % 2400) });
const said = (i: number, verdict: Mark['verdict']): Mark => ({ ...more[i]!, verdict, rating: 0, updatedAt: Date.parse('2026-12-20T12:00:00Z') + i });

/** Keeps changes only while the page is open. */
export class SampleRepo implements Repo {
  private data = { entries, settings: { tmdbKey: 'sample' }, marks: { 9100007: said(7, 'later'), 9100008: said(8, 'later') } as Marks };
  private photos = new Map<string, Blob>();
  private report: (s: Snapshot) => void = () => undefined;

  watch(onData: (s: Snapshot) => void) {
    this.report = onData;
    onData(this.data);
    return () => undefined;
  }
  private set(change: Partial<SampleRepo['data']>) {
    this.data = { ...this.data, ...change };
    this.report(this.data);
  }
  async save(list: Entry[], photos: PhotoWrites = {}) {
    for (const [id, b] of Object.entries(photos)) b ? this.photos.set(id, b) : this.photos.delete(id);
    const ids = new Set(list.map((e) => e.id));
    this.set({ entries: [...this.data.entries.filter((e) => !ids.has(e.id)), ...list] });
  }
  async addCasts() {}
  async remove(e: Entry) {
    this.set({ entries: this.data.entries.filter((x) => x.id !== e.id) });
  }
  async photo(id: string) {
    return this.photos.get(id) ?? null;
  }
  async saveSettings(settings: Settings) {
    this.set({ settings: { tmdbKey: '', ...settings } });
  }
  async saveMarks(changes: Record<string, Mark | null>) {
    this.set({ marks: Object.fromEntries(Object.entries({ ...this.data.marks, ...changes }).filter(([, m]) => m)) as Marks });
  }
}

const hit = (m: Movie): Hit => ({ id: m.tmdbId!, title: m.title, original: m.title, released: `${m.year}-06-01`, poster: m.poster ?? null });
const bare = (s: string) => s.replace(/\s|,/g, '');

/** Stands in for TMDB, with the invented films. */
export const catalog = {
  search: async (q: string) => movies.filter((m) => bare(m.title).includes(bare(q))).map(hit),
  playing: async () => ['고래의 시간', '마지막 상영', '우주 고양이', '북쪽으로 가는 기차', '레몬 선셋', '겨울 정원', '은하 배달부', '제4의 문', '골목의 재즈'].map((t) => hit(film(t))),
  details: async (id: number) => movies.find((m) => m.tmdbId === id)!,
  posters: async (id: number) => [movies.find((m) => m.tmdbId === id)!.poster!],
  /** Two or three films that share a genre with this one. */
  next: async (id: number) => {
    const m = [...movies, ...more.map((f) => f.movie)].find((x) => x.tmdbId === id)!;
    return { film: votes(m), next: more.filter((f) => f.movie.genres!.some((g) => m.genres!.includes(g)) && (f.movie.tmdbId! + id) % 3), by: [id % 10] };
  },
  /** Each of the ten directors made one of the films to suggest and a few of the others. */
  by: async (n: number) => ({ name: MORE[n]![6], films: [more[n]!, ...movies.filter((m) => m.tmdbId! % 10 === n).map(votes)] }),
  praised: async () => more,
  rated: async (q: string) => [...movies.map(votes), ...more].filter((f) => bare(f.movie.title).includes(bare(q))),
  page: async (id: number): Promise<FilmPage> => {
    const i = more.findIndex((f) => f.movie.tmdbId === id);
    if (i < 0) return { movie: movies.find((m) => m.tmdbId === id)!, plot: '', cast: castOf(id % 33), director: MORE[id % 10]![6] };
    const [, , runtime, , , , director, plot] = MORE[i]!;
    return { movie: { ...more[i]!.movie, runtime, director }, plot, cast: castOf(i + 3), director };
  },
};
