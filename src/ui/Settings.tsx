import { useRef, useState } from 'react';
import { APP_NAME, FIREBASE, PREVIEW } from '../config';
import { data, readPhoto, saveMany, saveMarks, saveSettings, signIn, signOut } from '../data/store';
import { mergeInto, newerMarks } from '../data/repo';
import { makeBackup, readBackup } from '../lib/backup';
import { install } from '../lib/install';
import { ask, notify } from '../lib/notice';
import { checkKey, TmdbError, tmdbMessage } from '../lib/tmdb';
import type { Entry } from '../lib/types';
import { Button, Group, LinkRow } from './parts';
import { SheetHead } from './Sheet';
import { ui } from './state';

function KeyField() {
  const settings = data.use((s) => s.settings);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | string>('idle');
  const save = async () => {
    const key = value.trim();
    if (!key) return;
    setState('busy');
    try {
      await checkKey(key);
      await saveSettings({ ...settings, tmdbKey: key });
      setValue('');
      setEditing(false);
      setState('idle');
      notify('이제 포스터를 자동으로 찾아 드려요');
    } catch (e) {
      setState(tmdbMessage[e instanceof TmdbError ? e.problem : 'other']);
    }
  };
  const remove = async () => {
    if (!(await ask({ title: 'TMDB 키를 지울까요?', message: '포스터 자동 검색이 멈춰요. 이미 저장한 기록은 그대로예요.', confirm: '지우기', danger: true }))) return;
    const { tmdbKey: _, ...rest } = settings;
    await saveSettings(rest);
  };
  if (settings.tmdbKey && !editing) {
    return (
      <div className="row">
        <span className="row-label">TMDB</span>
        <span className="row-value">연결됨</span>
        <Button look="plain" onClick={() => setEditing(true)}>바꾸기</Button>
        <Button look="plain" onClick={() => void remove()}>지우기</Button>
      </div>
    );
  }
  return (
    <form
      className="key-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <input type="password" autoComplete="off" placeholder="TMDB API 키 붙여넣기" aria-label="TMDB API 키" value={value} onChange={(e) => (setValue(e.target.value), setState('idle'))} />
      <button type="submit" className="btn fill" disabled={!value.trim() || state === 'busy'}>
        {state === 'busy' ? '확인 중' : '확인'}
      </button>
      {state !== 'idle' && state !== 'busy' && <p role="alert">{state}</p>}
    </form>
  );
}

/** How a booking screen gets here from the cinema's app: only an app on the home screen is in the share menu. */
function Sharing({ safe }: { safe: boolean }) {
  const { installed, offer } = install.use((s) => s);
  return (
    <Group
      title="예매 화면 공유"
      note={
        !installed
          ? '홈 화면에 추가하면 휴대폰의 공유 목록에 이 앱이 나와요. 예매 화면을 캡처해서 공유하면 영화, 극장, 좌석, 날짜가 채워진 채로 열려요.'
          : safe
            ? '공유 목록에 안 보이면 홈 화면에서 앱을 지우고 다시 추가해 주세요. 기록은 계정에 그대로 있어요.'
            : '공유 목록에 안 보이면 하루 이틀 뒤에 다시 확인해 주세요.'
      }
    >
      {offer ? (
        <LinkRow label="홈 화면에 추가" onClick={() => void offer.prompt()} />
      ) : (
        <ol className="steps">
          {(installed
            ? ['영화관 앱에서 예매 화면을 캡처해요', `공유를 누르고 ${APP_NAME}를 골라요`, '채워진 내용을 보고 저장해요']
            : ['휴대폰의 크롬으로 이 앱을 열어요', '오른쪽 위 메뉴(⋮)에서 홈 화면에 추가를 눌러요', '설치를 눌러요']
          ).map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
      )}
    </Group>
  );
}

export function Settings({ onClose }: { onClose: () => void }) {
  const { where, account, entries } = {
    where: data.use((s) => s.where),
    account: data.use((s) => s.account),
    entries: data.use((s) => s.entries),
  };
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const backup = async () => {
    if (PREVIEW) return notify('미리보기에서는 저장할 수 없어요. 실제 앱에서는 파일로 저장돼요.');
    setBusy(true);
    try {
      const blob = await makeBackup(entries, readPhoto, data.get().marks ?? {});
      const { download } = await import('../images/draw');
      download(blob, `${APP_NAME}_백업_${ui.get().today}.json`);
      notify(`기록 ${entries.length}편을 파일로 저장했어요`);
    } catch (e) {
      console.error(e);
      notify('백업 파일을 만들지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  const restore = async (f: File) => {
    try {
      const b = readBackup(await f.text());
      const have = new Map(entries.map((e) => [e.id, e.updatedAt]));
      const fresh = b.entries.filter((e: Entry) => (have.get(e.id) ?? -1) < e.updatedAt).length;
      const marks = newerMarks(b.marks, data.get().marks ?? {});
      const said = Object.keys(marks).length;
      if (!fresh && !said) return notify('백업에 있는 기록이 이미 모두 있어요');
      const what = [fresh > 0 && `기록 ${fresh}편`, said > 0 && `추천에서 고른 영화 ${said}편`].filter(Boolean).join('과 ');
      const ok = await ask({
        title: `${what}을 불러올까요?`,
        message: `백업에는 모두 ${b.entries.length}편이 있어요. 지금 있는 기록은 지워지지 않아요.`,
        confirm: '불러오기',
      });
      if (!ok) return;
      const n = await mergeInto(
        { entries: b.entries, photo: async (id) => b.photos.get(id) ?? null },
        { save: saveMany },
        entries,
      );
      if (said) await saveMarks(marks);
      notify(`${n ? `기록 ${n}편` : what}을 불러왔어요${b.skipped ? ` (읽을 수 없는 ${b.skipped}편은 뺐어요)` : ''}`);
    } catch (e) {
      notify(e instanceof Error ? e.message : '백업 파일을 읽지 못했어요.');
    }
  };

  return (
    <>
      <SheetHead title="설정" right={<Button look="plain" onClick={onClose}>완료</Button>} />
      <div className="scroll">
        <Group
          title="저장"
          note={
            where === 'sample'
              ? '예시 기록을 담은 미리보기예요. 여기서 쓴 내용은 창을 닫으면 사라져요.'
              : where === 'cloud'
                ? '휴대폰을 바꿔도 같은 계정으로 로그인하면 기록이 그대로 있어요. 인터넷이 없을 때 쓴 기록은 연결되면 올라가요.'
                : FIREBASE
                  ? '지금은 이 기기에만 저장돼요. 로그인하면 지금까지의 기록도 계정으로 옮겨져요.'
                  : '기록이 이 기기에만 저장돼요. 구글 로그인을 연결하기 전까지는 가끔 백업해 두세요.'
          }
        >
          {where === 'cloud' ? (
            <div className="row">
              <span className="row-label">
                Google 계정
                <small>{account?.email}</small>
              </span>
              <Button look="plain" onClick={() => void signOut()}>로그아웃</Button>
            </div>
          ) : where === 'device' && FIREBASE ? (
            <LinkRow label="Google 계정으로 로그인" onClick={() => void signIn()} />
          ) : (
            <div className="row">
              <span className="row-label">저장 위치</span>
              <span className="row-value">{where === 'sample' ? '미리보기' : '이 기기'}</span>
            </div>
          )}
        </Group>

        <Group
          title="포스터 검색"
          note={
            <>
              키는 내 기록과 같은 곳에만 저장돼요.{' '}
              <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noreferrer">
                TMDB에서 무료로 발급받기
              </a>
            </>
          }
        >
          {where === 'sample' ? (
            <div className="row">
              <span className="row-label">TMDB</span>
              <span className="row-value">예시 영화 사용 중</span>
            </div>
          ) : (
            <KeyField />
          )}
        </Group>

        {where !== 'sample' && <Sharing safe={where === 'cloud'} />}

        <Group title="백업" note="백업 파일에는 별점, 한줄평, 티켓 사진, 추천에서 고른 영화가 모두 들어 있어요.">
          <LinkRow label={busy ? '백업 만드는 중' : '백업 파일 저장'} onClick={() => !busy && void backup()} />
          <LinkRow label="백업 파일 불러오기" onClick={() => file.current!.click()} />
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void restore(f);
            }}
          />
        </Group>

        <footer className="credits">
          <svg viewBox="0 0 24 24" role="img" aria-label="TMDB">
            <title>TMDB</title>
            <path d="M6.62 12a2.291 2.291 0 0 1 2.292-2.295h-.013A2.291 2.291 0 0 1 11.189 12a2.291 2.291 0 0 1-2.29 2.291h.013A2.291 2.291 0 0 1 6.62 12zm10.72-4.062h4.266a2.291 2.291 0 0 0 2.29-2.291 2.291 2.291 0 0 0-2.29-2.296H17.34a2.291 2.291 0 0 0-2.291 2.296 2.291 2.291 0 0 0 2.29 2.29zM2.688 20.645h8.285a2.291 2.291 0 0 0 2.291-2.292 2.291 2.291 0 0 0-2.29-2.295H2.687a2.291 2.291 0 0 0-2.291 2.295 2.291 2.291 0 0 0 2.29 2.292zm10.881-6.354h.81l1.894-4.586H15.19l-1.154 3.008h-.013l-1.135-3.008h-1.154zm4.208 0h1.011V9.705h-1.011zm2.878 0h3.235v-.93h-2.223v-.933h1.99v-.934h-1.99v-.855h2.107v-.934h-3.112zM1.31 7.941h1.01V4.247h1.31v-.895H0v.895h1.31zm3.747 0h1.011V5.959h1.958v1.984h1.011v-4.59h-1.01v1.711H6.061V3.351H5.057zm5.348 0h3.242v-.933H11.41v-.934h1.99v-.933h-1.99v-.856h2.107v-.934h-3.112zM.162 14.296h1.005v-3.52h.013l1.167 3.52h.765l1.206-3.52h.013v3.52h1.011v-4.59H3.82L2.755 12.7h-.013L1.686 9.705H.156zm14.534 6.353h1.641a3.188 3.188 0 0 0 .98-.149 2.531 2.531 0 0 0 .824-.437 2.123 2.123 0 0 0 .567-.713 2.193 2.193 0 0 0 .223-.983 2.399 2.399 0 0 0-.218-1.07 1.958 1.958 0 0 0-.586-.716 2.405 2.405 0 0 0-.873-.392 4.349 4.349 0 0 0-1.046-.13h-1.519zm1.013-3.656h.596a2.26 2.26 0 0 1 .606.08 1.514 1.514 0 0 1 .503.244 1.167 1.167 0 0 1 .34.412 1.28 1.28 0 0 1 .13.587 1.546 1.546 0 0 1-.13.658 1.127 1.127 0 0 1-.347.433 1.41 1.41 0 0 1-.518.238 2.797 2.797 0 0 1-.649.07h-.538zm4.686 3.656h1.88a2.997 2.997 0 0 0 .613-.064 1.735 1.735 0 0 0 .554-.214 1.221 1.221 0 0 0 .402-.39 1.105 1.105 0 0 0 .155-.606 1.188 1.188 0 0 0-.071-.415 1.01 1.01 0 0 0-.204-.34 1.087 1.087 0 0 0-.317-.24 1.297 1.297 0 0 0-.413-.13v-.012a1.203 1.203 0 0 0 .575-.366.962.962 0 0 0 .216-.648 1.081 1.081 0 0 0-.149-.603 1.022 1.022 0 0 0-.389-.354 1.673 1.673 0 0 0-.54-.169 4.463 4.463 0 0 0-.6-.041h-1.712zm1.011-3.734h.687a1.4 1.4 0 0 1 .24.022.748.748 0 0 1 .22.075.432.432 0 0 1 .16.147.418.418 0 0 1 .061.236.47.47 0 0 1-.055.233.433.433 0 0 1-.146.156.62.62 0 0 1-.204.084 1.058 1.058 0 0 1-.23.026h-.745zm0 1.835h.765a1.96 1.96 0 0 1 .266.02 1.015 1.015 0 0 1 .26.07.519.519 0 0 1 .204.152.406.406 0 0 1 .08.26.481.481 0 0 1-.06.253.519.519 0 0 1-.16.168.62.62 0 0 1-.217.09 1.155 1.155 0 0 1-.237.027H21.4z" />
          </svg>
          <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
          <p>영화 정보와 포스터는 TMDB에서 가져와요. 티켓의 글자는 PaddleOCR로 이 기기 안에서만 읽어요.</p>
          <p>
            <a href="./licenses.txt" target="_blank" rel="noreferrer">
              오픈소스 라이선스
            </a>
          </p>
        </footer>
      </div>
    </>
  );
}
