import { ChevronRight, Download, Share, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { APP_NAME, PREVIEW } from '../config';
import { data } from '../data/store';
import { monthNo, monthOf } from '../lib/dates';
import { notify } from '../lib/notice';
import { hours, inYear, summarize } from '../lib/stats';
import type { Entry } from '../lib/types';
import { Button, Empty, IconButton, Poster } from './parts';
import { SheetHead } from './Sheet';
import { openSheet, ui } from './state';

export function Wrap() {
  const year = ui.use((s) => s.year);
  const entries = data.use((s) => s.entries);
  const list = useMemo(() => inYear(entries, year), [entries, year]);
  const months = useMemo(() => {
    const m = new Map<string, Entry[]>();
    for (const e of list) m.set(monthOf(e.date), [...(m.get(monthOf(e.date)) ?? []), e]);
    return [...m].reverse();
  }, [list]);
  const best = useMemo(() => summarize(list).best.slice(0, 5), [list]);
  const front = best.length >= 3 ? best : list.slice(-5);

  return (
    <main className="view" id="wrap">
      {!list.length ? (
        <Empty title={`${year}년에 기록한 영화가 없어요`}>영화를 기록하면 월말과 연말에 모아서 보여 드려요.</Empty>
      ) : (
        <>
          <button type="button" className="year-card" onClick={() => openSheet({ kind: 'story', year })}>
            <span className="year-card-text">
              <strong>연말 리캡</strong>
              <span>
                {list.length}편으로 돌아보는 {year}년
              </span>
              <span className="btn fill">보기</span>
            </span>
            <span className="fan" aria-hidden="true">
              {front.slice(0, 5).map((e) => (
                <Poster key={e.id} movie={e.movie} entry={e} />
              ))}
            </span>
          </button>

          <section className="months-list">
            <h2>월말 결산</h2>
            <div className="group-box">
              {months.map(([ym, films]) => {
                const s = summarize(films);
                return (
                  <button key={ym} type="button" className="month-row" onClick={() => openSheet({ kind: 'image', ym, year })}>
                    <span className="month-row-text">
                      <strong>{monthNo(ym)}월</strong>
                      <span>{[`${s.count}편`, s.minutes > 0 && hours(s.minutes)].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="month-row-pics" aria-hidden="true">
                      {films.slice(-4).map((e) => (
                        <Poster key={e.id} movie={e.movie} entry={e} />
                      ))}
                    </span>
                    <ChevronRight aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </section>
        </>
      )}
    </main>
  );
}

/** Draws a month or year picture and offers to share or save it. */
export function usePicture(ym: string | null, year: number) {
  const entries = data.use((s) => s.entries);
  const [pic, setPic] = useState<{ url: string; file: File } | 'failed' | null>(null);
  useEffect(() => {
    let live = true;
    let url = '';
    void (async () => {
      try {
        const { drawMonth, drawYear, toPng } = await import('../images/draw');
        const blob = await toPng(await (ym ? drawMonth(entries, ym) : drawYear(entries, year)));
        if (!live) return;
        url = URL.createObjectURL(blob);
        setPic({ url, file: new File([blob], `${APP_NAME}_${ym ?? year}.png`, { type: 'image/png' }) });
      } catch (e) {
        console.error(e);
        if (live) setPic('failed');
      }
    })();
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [entries, ym, year]);
  return pic;
}

export function PictureActions({ pic }: { pic: ReturnType<typeof usePicture> }) {
  const ready = pic && pic !== 'failed' ? pic : null;
  const share = async () => {
    if (!ready) return;
    if (PREVIEW) return notify('미리보기에서는 공유할 수 없어요. 실제 앱에서는 카카오톡 등으로 바로 보낼 수 있어요.');
    try {
      await navigator.share({ files: [ready.file] });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') notify('공유 창을 열지 못했어요. 이미지로 저장한 뒤 보내 주세요.');
    }
  };
  const save = async () => {
    if (!ready) return;
    if (PREVIEW) return notify('미리보기에서는 저장할 수 없어요. 실제 앱에서는 이미지 파일로 저장돼요.');
    const { download } = await import('../images/draw');
    download(ready.file, ready.file.name);
    notify('이미지를 저장했어요');
  };
  const sharing = PREVIEW || (!!ready && !!navigator.canShare?.({ files: [ready.file] }));
  return (
    <div className="picture-actions">
      {sharing && (
        <Button look="fill" disabled={!ready} onClick={() => void share()}>
          <Share aria-hidden="true" />
          공유
        </Button>
      )}
      <Button look={sharing ? 'soft' : 'fill'} disabled={!ready} onClick={() => void save()}>
        <Download aria-hidden="true" />
        이미지 저장
      </Button>
    </div>
  );
}

export function PictureSheet({ ym, year, onClose }: { ym: string | null; year: number; onClose: () => void }) {
  const pic = usePicture(ym, year);
  const label = ym ? `${year}년 ${monthNo(ym)}월 결산` : `${year}년 결산`;
  return (
    <>
      <SheetHead title={label} right={<IconButton label="닫기" className="round" onClick={onClose}><X /></IconButton>} />
      <div className="picture">
        {pic === 'failed' ? <p className="reading-note">이미지를 만들지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.</p> : pic ? <img src={pic.url} alt={label} /> : <span className="picture-wait" role="status" aria-label="이미지를 만들고 있어요" />}
      </div>
      <PictureActions pic={pic} />
    </>
  );
}
