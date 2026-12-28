import { ChevronRight, Download, Play, Share, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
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
  // The latest films, each once, as often as it takes to fill the wall.
  const films = [...new Map(list.map((e) => [e.movie.tmdbId ?? e.movie.title, e])).values()].slice(-24);

  return (
    <main className="view" id="wrap">
      {!list.length ? (
        <Empty title={`${year}년에 기록한 영화가 없어요`}>영화를 기록하면 월말과 연말에 모아서 보여 드려요.</Empty>
      ) : (
        <>
          <button type="button" className="year-card" onClick={() => openSheet({ kind: 'story', year })}>
            <span className="year-card-wall" aria-hidden="true">
              <span>
                {Array.from({ length: 24 }, (_, i) => films[i % films.length]!).map((e, i) => (
                  <Poster key={i} movie={e.movie} entry={e} />
                ))}
              </span>
            </span>
            <span className="year-card-text">
              연말 리캡
              <strong>{year}</strong>
              <span className="btn fill">
                <Play aria-hidden="true" />
                재생
              </span>
            </span>
          </button>

          <section className="months-list">
            <h2>월말 결산</h2>
            <div className="group-box">
              {months.map(([ym, films]) => {
                const s = summarize(films);
                return (
                  <button key={ym} type="button" className="month-row" onClick={() => openSheet({ kind: 'image', ym })}>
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

export type YearPicture = 'ticket' | 'wall' | 'credits';
type PictureSpec = { kind: 'month'; ym: string } | { kind: YearPicture; year: number };
type Picture = { url: string; file: File };

const PICTURE_NAME = { ticket: '티켓', wall: '포스터', credits: '크레딧' };

/** Draws a picture to share or save. One that was drawn before is kept while the records stay the same. */
export function usePicture(spec: PictureSpec): Picture | 'failed' | null {
  const entries = data.use((s) => s.entries);
  const name = spec.kind === 'month' ? spec.ym : `${spec.year}_${PICTURE_NAME[spec.kind]}`;
  const [made, setMade] = useState<{ of: Entry[]; pics: Record<string, Picture | 'failed'> }>({ of: entries, pics: {} });
  const pic = made.of === entries ? (made.pics[name] ?? null) : null;
  useEffect(() => {
    if (pic) return;
    let live = true;
    void (async () => {
      let got: Picture | 'failed' = 'failed';
      try {
        const draw = await import('../images/draw');
        const canvas = await (spec.kind === 'month' ? draw.drawMonth(entries, spec.ym) : draw.drawYear[spec.kind](entries, spec.year));
        const blob = await draw.toPng(canvas);
        got = { url: URL.createObjectURL(blob), file: new File([blob], `${APP_NAME}_${name}.png`, { type: 'image/png' }) };
      } catch (e) {
        console.error(e);
      }
      if (live) setMade((m) => ({ of: entries, pics: { ...(m.of === entries && m.pics), [name]: got } }));
      else if (got !== 'failed') URL.revokeObjectURL(got.url);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, name, pic]);
  const all = useRef(made);
  all.current = made;
  useEffect(() => () => Object.values(all.current.pics).forEach((p) => p !== 'failed' && URL.revokeObjectURL(p.url)), []);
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

export function PictureSheet({ ym, onClose }: { ym: string; onClose: () => void }) {
  const pic = usePicture({ kind: 'month', ym });
  const label = `${ym.slice(0, 4)}년 ${monthNo(ym)}월 결산`;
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
