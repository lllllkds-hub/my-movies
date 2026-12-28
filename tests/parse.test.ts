import { describe, expect, it } from 'vitest';
import { fixBranch, jamoDistance, parseTicket, seatText } from '../src/receipt/parse';
import { BRANCHES } from '../src/receipt/theaters';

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
        cells: l.replace(/^# /, '').split(/\s{2,}/).map((t) => ({ text: t })),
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

  it('연도가 없는 날짜는 요일이 맞는 해로 보고, 요일이 없으면 가장 가까운 날로 본다', () => {
    const date = (d: string) => read(`CGV 하계\n${d} 19:00`).date;
    expect(date('12월 24일 (목)')).toBe('2026-12-24');
    expect(date('12월 30일 (수)')).toBe('2026-12-30');
    expect(date('1.8 (금)')).toBe('2027-01-08');
    expect(date('01/08(금)')).toBe('2027-01-08');
    expect(date('12월 30일 (화)')).toBe('2025-12-30');
    expect(date('8월 15일 (일)')).toBe('2021-08-15');
    expect(date('1월 5일')).toBe('2027-01-05');
    expect(date('5월 5일')).toBe('2026-05-05');
  });

  it('석 달 넘게 남은 날짜는 잘못 읽은 것으로 본다', () => {
    expect(read('CGV 하계\n2027-01-16 (토) 19:00').date).toBe('2027-01-16');
    expect(read('CGV 하계\n2027-10-16 (토) 19:00').date).toBe('');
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

describe('예매 화면 읽기', () => {
  it('롯데시네마 바로티켓: 화면에 극장 이름이 지점만 있다', () => {
    const t = read(`
      오후 3:07  5G 36%
      바로티켓
      # 15 고래의 시간
      2D(더빙)
      인천아시아드 4관
      2027-01-08(금)17:55~19:56
      성인3
      C17, C18, C19
      예매번호281717366971`);
    expect(t).toMatchObject({ place: '롯데시네마 인천아시아드', hall: '4관', seat: 'C17, C18, C19', date: '2027-01-08' });
    expect(t.titles).toContain('고래의 시간');
  });

  it('표로 된 예매 내역: 이름표 옆의 값을 읽는다', () => {
    const t = read(`
      예매확인/취소
      예매번호  6845-313-88192
      영화명  마지막 상영/2D
      극장/상영관  파주금촌/10관
      관람일시  2026.12.24(목)2회차18:45
      관람인원  성인3명
      관람좌석  B열7,8,9
      결제일시  2026.12.07`);
    expect(t).toMatchObject({ place: '메가박스 파주금촌', hall: '10관', seat: 'B7, B8, B9', date: '2026-12-24' });
    expect(t.titles).toEqual(['마지막 상영']);
  });

  it('알림톡: 인사말을 지점으로 읽지 않는다', () => {
    const t = read(`
      롯데시네마
      알림톡 도착
      [롯데시네마]홍*동님,예매가 완료되었습
      니다.
      ■ 예매번호: 2629-5670-8506-311
      ■ 영화제목:우주 고양이
      ■ 관람일시:2027-01-08(금)18:45
      ■ 극장:롯데시네마속초 5관
      ■ 좌석:L9`);
    expect(t).toMatchObject({ place: '롯데시네마 속초', hall: '5관', seat: 'L9', date: '2027-01-08' });
    expect(t.titles[0]).toBe('우주 고양이');
  });

  it('지갑 티켓: 이름표가 값 위에 나란히 있다', () => {
    const t = read(`
      메가박스  영화
      # 등대지기
      날짜  시간
      2026.12.10  08:15
      극장  상영관  좌석
      제천  Dolby Cinema관  G9, G10`);
    expect(t).toMatchObject({ place: '메가박스 제천', hall: '돌비 시네마', seat: 'G9, G10', date: '2026-12-10' });
    expect(t.titles[0]).toBe('등대지기');
  });

  it('예매한 날이 아니라 볼 날을 고르고, 포스터 속 조각 글자는 제목으로 보지 않는다', () => {
    const t = read(`
      예매내역
      예매  취소  매점
      예매일 2026.12.16
      # 북쪽으로 가
      # 는 기차  북쪽으로 가는 기차
      CGV부평
      IMAX관
      한여름 서도윤  01.14(목)10:15~12:31
      L열16번,17번
      예매취소  모바일티켓`);
    expect(t).toMatchObject({ place: 'CGV 부평', hall: 'IMAX관', seat: 'L16, L17', date: '2027-01-14' });
    expect(t.titles[0]).toBe('북쪽으로 가는 기차');
  });

  it('씨네Q: 화면에 지점 이름만 있어도 이름이 같은 롯데시네마로 읽지 않는다', () => {
    const t = read(`
      10:32  82%
      모바일티켓
      # 등대지기
      2D(자막)·15세이상관람가
      신도림 3관
      2026.12.30(수)19:20~21:35
      F7,F8
      예매번호 1001-3012-0457`);
    expect(t).toMatchObject({ place: '씨네Q 신도림', hall: '3관', seat: 'F7, F8', date: '2026-12-30' });
    expect(t.twins).toEqual(['롯데시네마 신도림', '씨네Q 신도림']);
    expect(t.titles[0]).toBe('등대지기');
    const table = read('예매내역\n영화명  등대지기\n관람극장  신도림점\n상영관  6관\n관람일시  2026-12-30(수)19:20\n좌석번호  F열 07번,F열 08번');
    expect(table).toMatchObject({ place: '씨네Q 신도림', hall: '6관', seat: 'F7, F8' });
  });

  it('씨네Q: 이름이나 특별관이 있으면 다른 영화관일 수 없다', () => {
    for (const text of ['CINE Q\n등대지기\n신도림 5관', '등대지기\n신도림(RESERVE)3관', '등대지기\n신도림 | (SUITE)7관', '씨네큐 신도림 10관', '씨네오 신도림 10관', '[씨네Q] 예매가 완료되었습니다.\n■ 극장 : 신도림 3관']) {
      expect(read(text), text).toMatchObject({ place: '씨네Q 신도림', twins: [] });
    }
    expect(read('바로티켓\n등대지기\n신도림 4관')).toMatchObject({ place: '롯데시네마 신도림', twins: [] });
    expect(read('롯데시네마 신도림 4관')).toMatchObject({ place: '롯데시네마 신도림', twins: [] });
    expect(read('씨네큐브 광화문\n1관').place).not.toContain('씨네Q');
  });

  it('두 극장에 다 있는 지점은 화면의 다른 단서나 예전 기록으로 가리고, 모르면 고르게 한다', () => {
    const place = (text: string, own: string[] = []) => {
      const t = parseTicket(text.split('\n').map((c) => ({ height: 40, cells: [{ text: c }] })), TODAY, own);
      return [t.place, ...t.twins];
    };
    const both = ['롯데시네마 강동', '메가박스 강동'];
    expect(place('바로티켓\n등대지기\n강동 4관')).toEqual(['롯데시네마 강동']);
    expect(place('등대지기\n강동 4관', ['CGV 목동', '메가박스 강동'])).toEqual(['메가박스 강동']);
    expect(place('등대지기\n강동 4관', ['메가박스 강동', '롯데시네마 강동'])).toEqual(['롯데시네마 강동', ...both]);
    expect(place('등대지기\n강동 4관')).toEqual(['', ...both]);
    // Once saved as 씨네Q's there is nothing left to ask. A record of its namesake alone may be the earlier misreading.
    expect(place('등대지기\n신도림 3관', ['씨네Q 신도림'])).toEqual(['씨네Q 신도림']);
    expect(place('등대지기\n신도림 3관', ['롯데시네마 신도림'])).toEqual(['씨네Q 신도림', '롯데시네마 신도림', '씨네Q 신도림']);
    expect(place('바로티켓\n등대지기\n신도림 4관', ['씨네Q 신도림'])).toEqual(['롯데시네마 신도림']);
  });

  it('다른 영화관에만 있는 지점을 씨네Q로 읽지 않는다', () => {
    for (const [brand, list] of Object.entries(BRANCHES)) {
      for (const name of list) {
        if (brand !== '씨네Q' && !BRANCHES['씨네Q']!.includes(name)) expect(read(`등대지기\n${name} 3관`).place, name).not.toContain('씨네Q');
      }
    }
  });

  it('숫자 1로 읽힌 I열을 되살린다', () => {
    expect(read('CGV 제주노형|3관\n2027.01.06(수)20:40~23:29\n15,16,17').seat).toBe('I5, I6, I7');
    expect(read('CGV 광명역\n3관| 117').seat).toBe('I17');
    expect(read('CGV 광명역\n3관\n12').seat).toBe('');
  });

  it('목록에 있는 지점 이름을 모두 알아본다', () => {
    for (const [brand, list] of Object.entries(BRANCHES)) {
      for (const name of list) {
        expect(read(`${brand} ${name} 3관`).place).toBe(`${brand} ${name}`);
        expect(read(`${brand}${name.replace(/\s/g, '')}3관`).place).toBe(`${brand} ${name}`);
      }
    }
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
