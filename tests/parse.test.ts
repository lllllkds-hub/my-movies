import { describe, expect, it } from 'vitest';
import { fixBranch, jamoDistance, parseTicket, seatText } from '../src/receipt/parse';

const TODAY = '2026-12-28';
/** One printed row per line; two or more spaces separate cells, "# " marks big print. */
const read = (text: string) =>
  parseTicket(
    text
      .trim()
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => ({
        height: l.startsWith('# ') ? 70 : 40,
        cells: l.replace(/^# /, '').split(/\s{2,}/).map((t) => ({ text: t, conf: 1 })),
      })),
    TODAY,
  );

describe('영수증 읽기', () => {
  it('CGV 종이 티켓', () => {
    const t = read(`
      영화입장권(고객용)
      CGV용산아이파크몰
      # [2D 자막] 고래의 시간
      15세이상관람가
      2026-03-02(월) 3회 14:20~17:15
      IMAX관 6층 H열14번
      총인원 1명(일반1명)
      결제금액  21,000원`);
    expect(t).toMatchObject({ place: 'CGV 용산아이파크몰', hall: 'IMAX관', seat: 'H14', date: '2026-03-02' });
    expect(t.titles[0]).toBe('고래의 시간');
    expect(seatText(t)).toBe('IMAX관 H14');
  });

  it('롯데시네마 영수증, 여러 좌석', () => {
    const t = read(`
      LOTTE CINEMA
      롯데시네마 월드타워점
      # 겨울 정원
      일시  2026.02.24(화)
      시간  21:10 ~ 23:34
      상영관  21관(수퍼플렉스)
      좌석번호  H12, H13
      인원  성인 2명
      승인번호  30114252`);
    expect(t).toMatchObject({ place: '롯데시네마 월드타워', hall: '21관', seat: 'H12, H13', date: '2026-02-24' });
    expect(t.titles[0]).toBe('겨울 정원');
  });

  it('메가박스 돌비 시네마', () => {
    const t = read(`
      MEGABOX
      코엑스
      # 북쪽으로 가는 기차(자막)
      2026년 3월 1일 (일)  19:30 ~ 22:26
      Dolby Cinema관  2층
      C열 10번, 11번`);
    expect(t).toMatchObject({ place: '메가박스 코엑스', hall: '돌비 시네마', seat: 'C10, C11', date: '2026-03-01' });
  });

  it('앱 예매 화면: 좌석 이름표 아래 줄에 좌석이 온다', () => {
    const t = read(`
      예매내역
      # 여름의 끝에서
      CGV 왕십리 | 5관 | 2D
      2026.08.15 (토) 18:40 ~ 20:51
      좌석
      F7, F8`);
    expect(t).toMatchObject({ place: 'CGV 왕십리', hall: '5관', seat: 'F7, F8', date: '2026-08-15' });
  });

  it('흔히 잘못 읽는 글자를 바로잡는다', () => {
    expect(read('CGV 강변\n1열 9번\n1열10번').seat).toBe('I9, I10');
    expect(read('메가박스 성수\nB일 3번').seat).toBe('B3');
    expect(read('롯데시네마 노원\n좌석:C1.C2').seat).toBe('C1, C2');
    expect(read('CGV 센시티').place).toBe('CGV 센텀시티');
    expect(read('CGV 용산아이파크b').place).toBe('CGV 용산아이파크몰');
  });

  it('독립영화관의 한글 열과 숫자 열은 그대로 둔다', () => {
    expect(read('씨네큐브 광화문\n2관\n다열 7번')).toMatchObject({ hall: '2관', seat: '다열 7번' });
    expect(read('필름포럼\n1관\n3열 5번').seat).toBe('3열 5번');
  });

  it('줄이 바뀐 좌석 번호를 잇는다', () => {
    expect(read('CGV 판교\nD열 22번,\n23번').seat).toBe('D22, D23');
    expect(read('CGV 판교\nD열\n22번').seat).toBe('D22');
  });

  it('상영 날짜를 결제 날짜보다 먼저 고른다', () => {
    const t = read(`
      메가박스 신촌
      결제일시 2026-04-01 10:22
      2026.04.09(목) 13:00~15:18`);
    expect(t.date).toBe('2026-04-09');
  });

  it('연도가 없는 날짜는 가장 가까운 과거로 본다', () => {
    expect(read('CGV 하계\n12월 24일 (목) 19:00').date).toBe('2026-12-24');
    expect(read('CGV 하계\n12월 30일 (수) 19:00').date).toBe('2025-12-30');
  });

  it('금액, 회차, 층, 시간은 좌석으로 읽지 않는다', () => {
    const t = read('CGV 서면\n2026-06-14(일)5회\n10:20~12:44\n7층\n총인원 2명\n40,000원\n승인번호 42621752');
    expect(t.seat).toBe('');
    expect(t.hall).toBe('');
  });

  it('영화와 상관없는 영수증에서는 아무것도 채우지 않는다', () => {
    const t = read('○○마트 역삼점\n우유 2,800원\n합계 2,800원\n2026-05-01 12:33\n신용카드');
    expect(t).toMatchObject({ place: '', hall: '', seat: '' });
  });
});

describe('지점 이름 보정', () => {
  it('획 하나 차이는 고치고 목록에 없는 이름은 그대로 둔다', () => {
    expect(jamoDistance('몰', '물')).toBe(1);
    expect(fixBranch('CGV', '용산아이파크물')).toBe('용산아이파크몰');
    expect(fixBranch('CGV', '새로생긴지점')).toBe('새로생긴지점');
    expect(fixBranch('메가박스', '코엑스')).toBe('코엑스');
  });
  it('서로 비슷한 두 지점 사이에서는 고치지 않는다', () => {
    expect(fixBranch('CGV', '수원')).toBe('수원');
    expect(fixBranch('CGV', '김포')).toBe('김포');
  });
});
