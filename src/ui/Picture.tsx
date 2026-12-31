import { Download, Share, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { APP_NAME, PREVIEW } from '../config';
import type { TopFilm } from '../images/draw';
import { monthNo } from '../lib/dates';
import { notify } from '../lib/notice';
import { Button, IconButton } from './parts';
import { Close, SheetHead } from './Sheet';
import { useSeen } from './state';

export type YearPicture = 'ticket' | 'wall' | 'credits';
type PictureSpec = { kind: 'month'; ym: string } | { kind: YearPicture; year: number } | { kind: 'top'; year: number; films: TopFilm[] };
type Picture = { url: string; file: File };

const PICTURE_NAME = { ticket: '티켓', wall: '포스터', credits: '크레딧' };

function fileName(spec: PictureSpec) {
  if (spec.kind === 'month') return spec.ym;
  return `${spec.year}_${spec.kind === 'top' ? `개봉작_TOP${spec.films.length}` : PICTURE_NAME[spec.kind]}`;
}

/** Draws a picture to share or save. One that was drawn before is kept while what it shows stays the same. */
export function usePicture(spec: PictureSpec): Picture | 'failed' | null {
  const entries = useSeen();
  /** What the picture shows. */
  const of = spec.kind === 'top' ? spec.films : entries;
  const name = fileName(spec);
  const [made, setMade] = useState<{ of: object; pics: Record<string, Picture | 'failed'> }>({ of, pics: {} });
  const pic = made.of === of ? (made.pics[name] ?? null) : null;
  useEffect(() => {
    if (pic) return;
    let live = true;
    void (async () => {
      let got: Picture | 'failed' = 'failed';
      try {
        const draw = await import('../images/draw');
        const canvas = await (spec.kind === 'month'
          ? draw.drawMonth(entries, spec.ym)
          : spec.kind === 'top'
            ? draw.drawTop(spec.films, spec.year)
            : draw.drawYear[spec.kind](entries, spec.year));
        const blob = await draw.toPng(canvas);
        got = { url: URL.createObjectURL(blob), file: new File([blob], `${APP_NAME}_${name}.png`, { type: 'image/png' }) };
      } catch (e) {
        console.error(e);
      }
      if (live) setMade((m) => ({ of, pics: { ...(m.of === of && m.pics), [name]: got } }));
      else if (got !== 'failed') URL.revokeObjectURL(got.url);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [of, name, pic]);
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

const Shown = ({ pic, label }: { pic: ReturnType<typeof usePicture>; label: string }) =>
  pic === 'failed' ? (
    <p className="reading-note">이미지를 만들지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.</p>
  ) : pic ? (
    <img src={pic.url} alt={label} />
  ) : (
    <span className="picture-wait" role="status" aria-label="이미지를 만들고 있어요" />
  );

export function PictureSheet({ ym, onClose }: { ym: string; onClose: () => void }) {
  const label = `${ym.slice(0, 4)}년 ${monthNo(ym)}월 결산`;
  const pic = usePicture({ kind: 'month', ym });
  return (
    <>
      <SheetHead title={label} right={<Close onClose={onClose} />} />
      <div className="picture">
        <Shown pic={pic} label={label} />
      </div>
      <PictureActions pic={pic} />
    </>
  );
}

/** A picture made for a story, as large as the screen. The buttons lie where a story shows its own. */
export function StoryPicture({ spec, label, onClose, children }: { spec: PictureSpec; label: string; onClose: () => void; children: ReactNode }) {
  const pic = usePicture(spec);
  return (
    <div className="top-story">
      <Shown pic={pic} label={label} />
      <header>
        {children}
        <IconButton label="닫기" onClick={onClose}>
          <X />
        </IconButton>
      </header>
      <PictureActions pic={pic} />
    </div>
  );
}
