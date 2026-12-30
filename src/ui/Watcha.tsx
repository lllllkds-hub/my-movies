import { ChevronRight, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { data, saveMany, saveMarks } from '../data/store';
import { shortDate } from '../lib/dates';
import { notify } from '../lib/notice';
import { eachOf, genreNames, patiently, searchFilms, TmdbError, tmdbMessage } from '../lib/tmdb';
import type { Entry, Mark, Marks } from '../lib/types';
import type { Review } from '../lib/watcha';
import { Button, Group, IconButton, Poster } from './parts';
import { SheetHead } from './Sheet';
import { ui } from './state';

const AT_ONCE = 6;

type Step =
  | { at: 'paste'; trouble?: string }
  | { at: 'search'; done: number; of: number }
  | { at: 'review'; review: Review; read: number }
  | Applied;

interface Applied {
  at: 'done';
  stars: number;
  seen: number;
  undo: () => Promise<void>;
}

/** Films that were watched, without those booked for a later day. */
const watched = () => data.get().entries.filter((e) => e.date <= ui.get().today);

/** In parts, because the cloud takes at most 500 records at once. */
async function write(entries: Entry[], marks: Record<string, Mark | null>) {
  for (let i = 0; i < entries.length; i += 200) await saveMany(entries.slice(i, i + 200));
  if (Object.keys(marks).length) await saveMarks(marks);
}

/** Takes over the stars from the list of rated films on 왓챠피디아, which the user copies there and pastes here. */
export function Watcha({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const [step, setStep] = useState<Step>({ at: 'paste' });
  const stop = useRef(new AbortController());
  useEffect(() => {
    stop.current = new AbortController();
    return () => stop.current.abort();
  }, []);

  const read = async () => {
    const { signal } = stop.current;
    const { readRated, known, findRated, review } = await import('../lib/watcha');
    const list = readRated(text);
    if (!list.length) {
      return setStep({ at: 'paste', trouble: '별점이 있는 영화를 찾지 못했어요. 평가한 영화 목록이 보이는 화면에서 전체를 선택해 복사했는지 확인해 주세요.' });
    }
    const { marks, settings } = data.get();
    const { found, ask } = known(list, watched(), marks ?? {});
    const key = settings.tmdbKey;
    try {
      if (key && ask.length) {
        setStep({ at: 'search', done: 0, of: ask.length });
        const genres = await patiently(() => genreNames(key));
        let done = 0;
        await eachOf(ask, AT_ONCE, async (r) => {
          found.set(r, await findRated(r, (q, page) => patiently(() => searchFilms(q, page, key, genres, signal))));
          if (!signal.aborted) setStep({ at: 'search', done: ++done, of: ask.length });
        });
      }
      setStep({ at: 'review', review: review(list, watched(), found), read: list.reduce((n, r) => n + r.stars.length, 0) });
    } catch (e) {
      if (signal.aborted) return;
      if (!(e instanceof TmdbError)) console.error(e);
      setStep({ at: 'paste', trouble: `영화를 찾다가 멈췄어요. ${tmdbMessage[e instanceof TmdbError ? e.problem : 'other']}` });
    }
  };

  return (
    <>
      <SheetHead
        title="왓챠피디아 별점 가져오기"
        right={
          <IconButton label="닫기" className="round" onClick={onClose}>
            <X />
          </IconButton>
        }
      />
      {step.at === 'paste' ? (
        <div className="scroll watcha">
          <Group note="왓챠피디아에는 별점을 내보내는 기능이 없어서, 목록 화면을 복사해 옮겨요. 컴퓨터에서 하면 편하고, 같은 계정으로 로그인한 휴대폰에도 바로 반영돼요.">
            <ol className="steps">
              <li>
                <span>
                  <a href="https://pedia.watcha.com/ko" target="_blank" rel="noreferrer">
                    왓챠피디아
                  </a>
                  에 로그인하고 내 프로필에서 영화, 평가를 차례로 눌러요
                </span>
              </li>
              <li>별점을 준 영화가 끝까지 나오도록 맨 아래까지 내려요</li>
              <li>Ctrl+A로 전체를 선택하고 Ctrl+C로 복사해요</li>
              <li>아래 칸을 누르고 Ctrl+V로 붙여 넣어요. 다른 글자가 섞여 있어도 그대로 두면 돼요</li>
            </ol>
          </Group>
          {step.trouble && (
            <p className="reading-note" role="alert">
              {step.trouble}
            </p>
          )}
          <textarea
            className="paste"
            aria-label="복사한 목록"
            placeholder="여기에 붙여 넣기"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => {
              // The browser itself needs half a minute for the lines of 2,000 films.
              e.preventDefault();
              const { selectionStart, selectionEnd } = e.currentTarget;
              setText(text.slice(0, selectionStart) + e.clipboardData.getData('text/plain') + text.slice(selectionEnd));
            }}
          />
          <Button look="fill" className="wide-btn" disabled={!text.trim()} onClick={() => void read()}>
            목록 읽기
          </Button>
        </div>
      ) : step.at === 'search' ? (
        <div className="scroll">
          <div className="empty" role="status">
            <strong>영화를 찾고 있어요</strong>
            <p>
              {step.of.toLocaleString()}편 가운데 {step.done.toLocaleString()}편
            </p>
            <progress value={step.done} max={step.of} />
            <p>편수가 많으면 1~2분 걸려요. 이 화면을 열어 두세요.</p>
          </div>
        </div>
      ) : step.at === 'review' ? (
        <Result {...step} onApplied={setStep} />
      ) : (
        <Done {...step} onClose={onClose} />
      )}
    </>
  );
}

const Titles = ({ title, note, list }: { title: string; note: string; list: string[] }) =>
  list.length > 0 && (
    <details className="group-box titles">
      <summary>
        {title}
        <b>{list.length.toLocaleString()}편</b>
        <ChevronRight aria-hidden="true" />
      </summary>
      <p>{note}</p>
      <p>{list.join(', ')}</p>
    </details>
  );

/** What would change. Nothing has changed before "적용하기". */
function Result({ review, read, onApplied }: { review: Review; read: number; onApplied: (a: Applied) => void }) {
  const [on, setOn] = useState(() => new Set(review.changes.filter((c) => c.on).map((c) => c.entry.id)));
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const noKey = !data.get().settings.tmdbKey;
  const all = on.size === review.changes.length;
  const seen = remember ? review.seen : [];

  const apply = async () => {
    setBusy(true);
    const now = Date.now();
    // As they are now, not as they were when the list was read.
    const { entries, marks } = data.get();
    const stars = new Map(review.changes.filter((c) => on.has(c.entry.id)).map((c) => [c.entry.id, c.stars]));
    const old = new Map(entries.filter((e) => stars.has(e.id)).map((e) => [e.id, e.rating]));
    const rate = (by: Map<string, number>, at: number) => data.get().entries.filter((e) => by.has(e.id)).map((e) => ({ ...e, rating: by.get(e.id)!, updatedAt: at }));
    const fresh: Marks = Object.fromEntries(
      seen.map(({ film, stars: s }) => {
        const id = film.movie.tmdbId!;
        const before = marks?.[id];
        return [id, { ...film, verdict: 'seen' as const, rating: s || (before?.verdict === 'seen' ? before.rating : 0), updatedAt: now }];
      }),
    );
    try {
      await write(rate(stars, now), fresh);
      onApplied({
        at: 'done',
        stars: old.size,
        seen: seen.length,
        undo: () => write(rate(old, Date.now()), Object.fromEntries(Object.keys(fresh).map((id) => [id, marks?.[id] ?? null]))),
      });
    } catch (e) {
      console.error(e);
      setBusy(false);
      notify('저장하지 못했어요. 잠시 뒤에 다시 눌러 주세요.');
    }
  };

  return (
    <>
      <div className="scroll watcha">
        <p className="watcha-read">
          목록에서 영화 {read.toLocaleString()}편을 읽었어요. {review.same > 0 && `${review.same}편은 별점이 이미 같아요. `}아직 아무것도 바뀌지 않았어요.
        </p>
        {review.changes.length > 0 && (
          <section className="group">
            <h3 className="watcha-head">
              별점이 바뀌는 기록 {review.changes.length}편
              <Button look="plain" onClick={() => setOn(all ? new Set() : new Set(review.changes.map((c) => c.entry.id)))}>
                {all ? '모두 끄기' : '모두 켜기'}
              </Button>
            </h3>
            <div className="group-box">
              {review.changes.map(({ entry, stars }) => (
                <label key={entry.id} className="entry-row change">
                  <Poster movie={entry.movie} entry={entry} lazy />
                  <span className="entry-text">
                    <strong>{entry.movie.title}</strong>
                    <span className="entry-sub">
                      {entry.date.slice(0, 4)}년 {shortDate(entry.date)}
                    </span>
                  </span>
                  <span className="change-stars">
                    {entry.rating ? entry.rating.toFixed(1) : '없음'} → <b>{stars.toFixed(1)}</b>
                  </span>
                  <input
                    type="checkbox"
                    checked={on.has(entry.id)}
                    onChange={() => {
                      const next = new Set(on);
                      if (!next.delete(entry.id)) next.add(entry.id);
                      setOn(next);
                    }}
                  />
                </label>
              ))}
            </div>
          </section>
        )}
        {review.seen.length > 0 && (
          <section className="group">
            <h3>달력에 없는 본 영화 {review.seen.length.toLocaleString()}편</h3>
            <div className="group-box">
              <label className="row">
                <span className="row-label">
                  본 영화로 기억하기
                  <small>추천에서 빼고, 별점은 취향과 감독 통계에 넣어요. 달력과 월별 통계에는 들어가지 않아요.</small>
                </span>
                <input type="checkbox" checked={remember} onChange={() => setRemember(!remember)} />
              </label>
            </div>
          </section>
        )}
        <Titles title="제목이 같은 영화" note="같은 제목에 다른 별점이 있어서 어느 쪽인지 알 수 없어요. 본 영화로만 기억하고 별점은 그대로 둬요." list={review.twins} />
        <Titles
          title="찾지 못한 제목"
          note={noKey ? 'TMDB 키가 없어서 달력에 있는 기록하고만 견줬어요.' : 'TMDB에서 같은 제목을 찾지 못했어요. 추천에 나오면 ‘봤어요’를 눌러 주세요.'}
          list={review.missing}
        />
      </div>
      <div className="sheet-foot">
        <Button look="fill" className="wide-btn" disabled={busy || (!on.size && !seen.length)} onClick={() => void apply()}>
          {on.size || seen.length ? '적용하기' : '바뀌는 내용이 없어요'}
        </Button>
      </div>
    </>
  );
}

/** A backup does not bring back stars that were changed later, so this is the place to take it all back. */
function Done({ stars, seen, undo, onClose }: Applied & { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const back = async () => {
    setBusy(true);
    try {
      await undo();
      notify('가져오기 전으로 되돌렸어요');
      onClose();
    } catch (e) {
      console.error(e);
      setBusy(false);
      notify('되돌리지 못했어요. 잠시 뒤에 다시 눌러 주세요.');
    }
  };
  return (
    <>
      <div className="scroll">
        <div className="empty" role="status">
          <strong>{stars ? `별점 ${stars.toLocaleString()}개를 바꿨어요` : `본 영화 ${seen.toLocaleString()}편을 기억할게요`}</strong>
          {stars > 0 && seen > 0 && <p>달력에 없는 본 영화 {seen.toLocaleString()}편도 기억할게요.</p>}
          <p>잘못 바뀐 것이 있으면 이 화면을 닫기 전에 되돌릴 수 있어요.</p>
        </div>
      </div>
      <div className="sheet-foot">
        <Button look="fill" className="wide-btn" onClick={onClose}>
          완료
        </Button>
        <Button className="wide-btn" disabled={busy} onClick={() => void back()}>
          되돌리기
        </Button>
      </div>
    </>
  );
}
