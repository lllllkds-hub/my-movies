import { ChevronDown, ChevronLeft, ChevronRight, Plus, Search, Settings as Gear, X } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { FIREBASE, PREVIEW } from './config';
import { data, signIn } from './data/store';
import { addMonths, monthNo, monthOf, today as todayNow, yearOf } from './lib/dates';
import { inMonth, monthLine, years } from './lib/stats';
import { Calendar, turnMonth } from './ui/Calendar';
import { ActorFilms } from './ui/Cast';
import { DirectorFilms, DirectorList } from './ui/Directors';
import { Edit, type Guard } from './ui/Edit';
import { CalendarIcon, ChartIcon, SuggestIcon, WrapIcon } from './ui/icons';
import { Button, cx, IconButton, useWide, YearTitle } from './ui/parts';
import { PictureSheet } from './ui/Picture';
import { Find, MonthList, Selection, TicketView } from './ui/Records';
import { Settings } from './ui/Settings';
import { Notices, Sheet, SheetHead } from './ui/Sheet';
import { closeSheet, dropSheet, keepDraft, openAdd, openDrafts, openShared, openSheet, ui, useLastMonth, useSeen, type OpenSheet, type Tab } from './ui/state';
import { Stats } from './ui/Stats';
import { Story } from './ui/Story';
import { FilmSheet, MarkList, Suggest, SuggestHead } from './ui/Suggest';
import { Top } from './ui/Top';
import { Watcha } from './ui/Watcha';
import { Wrap } from './ui/Wrap';

const TABS: { id: Tab; label: string; Icon: ComponentType }[] = [
  { id: 'calendar', label: '캘린더', Icon: CalendarIcon },
  { id: 'stats', label: '통계', Icon: ChartIcon },
  { id: 'wrap', label: '결산', Icon: WrapIcon },
  { id: 'suggest', label: '추천', Icon: SuggestIcon },
];

const TabBar = () => {
  const tab = ui.use((s) => s.tab);
  return (
    <nav className="tabs" aria-label="메뉴">
      {TABS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          aria-current={tab === id ? 'page' : undefined}
          onClick={() => {
            // The film beside the wide calendar stays there; on another tab it would open as a sheet.
            if (tab !== id) ui.set({ tab: id, sel: null });
            else if (id === 'calendar') ui.set({ month: monthOf(ui.get().today) });
          }}
        >
          <Icon />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
};

const AddButton = () => (
  <IconButton label="영화 기록하기" className="add" onClick={() => openAdd()}>
    <Plus />
  </IconButton>
);

function MonthTitle({ wide }: { wide: boolean }) {
  const month = ui.use((s) => s.month);
  const today = ui.use((s) => s.today);
  const entries = data.use((s) => s.entries);
  const other = yearOf(`${month}-01`) !== yearOf(today);
  return (
    <div className="month-title">
      <h1>
        <button type="button" onClick={() => openSheet({ kind: 'months' })} aria-label={`${month.slice(0, 4)}년 ${monthNo(month)}월, 다른 달 고르기`}>
          {(wide || other) && <span>{month.slice(0, 4)}년 </span>}
          {monthNo(month)}월
          <ChevronDown aria-hidden="true" />
        </button>
      </h1>
      {!wide && <p>{monthLine(inMonth(entries, month), today) || '기록한 영화가 없어요'}</p>}
    </div>
  );
}

function CalendarHead({ wide }: { wide: boolean }) {
  const month = ui.use((s) => s.month);
  const last = useLastMonth();
  return (
    <>
      <MonthTitle wide={wide} />
      {wide && (
        <div className="turn">
          <IconButton label="이전 달" onClick={() => turnMonth(-1)}>
            <ChevronLeft />
          </IconButton>
          <IconButton label="다음 달" disabled={month >= last} onClick={() => turnMonth(1)}>
            <ChevronRight />
          </IconButton>
        </div>
      )}
    </>
  );
}

function ToToday() {
  const month = ui.use((s) => s.month);
  const today = ui.use((s) => s.today);
  if (month === monthOf(today)) return null;
  return (
    <Button className="to-today" onClick={() => ui.set({ month: monthOf(today) })}>
      오늘
    </Button>
  );
}

function YearHead({ name }: { name: string }) {
  const year = ui.use((s) => s.year);
  const today = ui.use((s) => s.today);
  const seen = useSeen();
  return <YearTitle year={year} name={name} years={years(seen, yearOf(today))} onChange={(y) => ui.set({ year: y })} />;
}

const Tools = () => (
  <div className="tools">
    <IconButton label="내 기록 찾기" onClick={() => openSheet({ kind: 'find' })}>
      <Search />
    </IconButton>
    <IconButton label="설정" onClick={() => openSheet({ kind: 'settings' })}>
      <Gear />
    </IconButton>
  </div>
);

function MonthPicker({ onClose }: { onClose: () => void }) {
  const today = ui.use((s) => s.today);
  const month = ui.use((s) => s.month);
  const last = useLastMonth();
  const entries = data.use((s) => s.entries);
  const [year, setYear] = useState(yearOf(`${month}-01`));
  const list = Array.from({ length: 12 }, (_, i) => addMonths(`${year}-01`, i));
  return (
    <>
      <SheetHead
        title={`${year}년`}
        left={
          <>
            <IconButton label="이전 연도" className="round" onClick={() => setYear(year - 1)}>
              <ChevronLeft />
            </IconButton>
            <IconButton label="다음 연도" className="round" disabled={`${year + 1}-01` > last} onClick={() => setYear(year + 1)}>
              <ChevronRight />
            </IconButton>
          </>
        }
        right={
          <IconButton label="닫기" className="round" onClick={onClose}>
            <X />
          </IconButton>
        }
      />
      <div className="month-grid">
        {list.map((ym) => {
          const films = inMonth(entries, ym);
          const n = films.filter((e) => e.date <= today).length;
          return (
            <button key={ym} type="button" disabled={ym > last} aria-pressed={ym === month} onClick={() => (ui.set({ month: ym, sel: null }), onClose())}>
              <strong>{monthNo(ym)}월</strong>
              <span>{n ? `${n}편` : films.length ? '예매' : ' '}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

const SHEETS: Record<string, { label: string; size: 'fit' | 'tall' }> = {
  edit: { label: '영화 기록', size: 'tall' },
  months: { label: '달 고르기', size: 'fit' },
  find: { label: '내 기록 찾기', size: 'tall' },
  settings: { label: '설정', size: 'tall' },
  image: { label: '결산 이미지', size: 'tall' },
  actor: { label: '배우 기록', size: 'tall' },
  directors: { label: '감독별 별점', size: 'tall' },
  director: { label: '감독 기록', size: 'tall' },
  film: { label: '영화 정보', size: 'tall' },
  marks: { label: '표시한 영화', size: 'tall' },
  watcha: { label: '왓챠피디아 별점 가져오기', size: 'tall' },
};

function SheetFor({ item }: { item: OpenSheet }) {
  const { spec, open, key } = item;
  const guard = useRef<Guard | null>(null);
  const done = () => closeSheet(key);
  const gone = () => dropSheet(key);
  if (spec.kind === 'story') return <Story year={spec.year} open={open} onClose={done} onGone={gone} />;
  if (spec.kind === 'top') return <Top year={spec.year} {...(spec.list && { list: true })} open={open} onClose={done} onGone={gone} />;
  if (spec.kind === 'ticket') return <TicketView entry={spec.entry} open={open} onClose={done} onGone={gone} />;
  const { label, size } = SHEETS[spec.kind]!;
  /** Closing by hand may first ask about unsaved text; saving closes straight away. */
  const leave = async (byButton = false) => {
    if (!guard.current || (await guard.current(byButton))) done();
  };
  return (
    <Sheet open={open} onClose={() => void leave()} onGone={gone} label={label} size={size} className={`s-${spec.kind}`}>
      {spec.kind === 'edit' && <Edit {...spec} keep={(d) => keepDraft(item.key, d)} onClose={() => void leave(true)} onSaved={done} guard={guard} />}
      {spec.kind === 'months' && <MonthPicker onClose={done} />}
      {spec.kind === 'find' && <Find onClose={done} />}
      {spec.kind === 'settings' && <Settings onClose={done} />}
      {spec.kind === 'actor' && <ActorFilms actor={spec.actor} onClose={done} />}
      {spec.kind === 'directors' && <DirectorList onClose={done} />}
      {spec.kind === 'director' && <DirectorFilms director={spec.director} onClose={done} />}
      {spec.kind === 'image' && <PictureSheet ym={spec.ym} onClose={done} />}
      {spec.kind === 'film' && <FilmSheet film={spec.film} onClose={done} />}
      {spec.kind === 'marks' && <MarkList verdict={spec.verdict} onClose={done} />}
      {spec.kind === 'watcha' && <Watcha onClose={done} />}
    </Sheet>
  );
}

/** Keeps the height steady while the on-screen keyboard is up, and the date right after midnight. */
function useDevice() {
  useEffect(() => {
    let width = 0;
    const size = () => {
      const typing = document.activeElement?.matches('input:not([type=file]), textarea');
      if (typing && window.innerWidth === width) return;
      width = window.innerWidth;
      document.documentElement.style.setProperty('--app-h', `${window.innerHeight}px`);
    };
    const wake = () => {
      const t = todayNow();
      const { today, month } = ui.get();
      if (PREVIEW || document.hidden || t === today) return;
      ui.set({ today: t, ...(month === monthOf(today) && { month: monthOf(t) }) });
    };
    size();
    window.addEventListener('resize', size);
    window.addEventListener('focusout', () => setTimeout(size, 250));
    document.addEventListener('visibilitychange', wake);
    const t = setInterval(wake, 60_000);
    return () => {
      window.removeEventListener('resize', size);
      document.removeEventListener('visibilitychange', wake);
      clearInterval(t);
    };
  }, []);
}

/** A fresh page per year, so that a chosen column does not carry over. */
const StatsForYear = () => {
  const year = ui.use((s) => s.year);
  return <Stats key={year} />;
};

export function App() {
  useDevice();
  const wide = useWide();
  const tab = ui.use((s) => s.tab);
  const sel = ui.use((s) => s.sel);
  const sheets = ui.use((s) => s.sheets);
  const phase = data.use((s) => s.phase);
  const where = data.use((s) => s.where);
  const count = data.use((s) => s.entries.length);

  useEffect(() => {
    if (phase !== 'ready') return;
    openDrafts();
    void openShared();
  }, [phase]);

  // The phone's status bar takes the colour of the page under it.
  const top = !wide && tab === 'calendar' ? '#ffffff' : '#f2f2f7';
  useEffect(() => {
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', top);
  }, [top]);

  const clear = () => ui.set({ sel: null });
  const title = tab === 'suggest' ? <SuggestHead /> : <YearHead name={TABS.find((t) => t.id === tab)!.label} />;
  const inPanel = wide && tab === 'calendar';
  const askLogin = FIREBASE && where === 'device' && phase === 'ready';

  return (
    <div className={cx('app', wide ? 'wide' : 'narrow', `on-${tab}`)}>
      {wide ? (
        <header className="toolbar">
          <div className="toolbar-left">{tab === 'calendar' ? <CalendarHead wide /> : title}</div>
          <TabBar />
          <div className="toolbar-right">
            {tab === 'calendar' && <ToToday />}
            <Tools />
            <AddButton />
          </div>
        </header>
      ) : (
        <div className={cx('topbar', tab !== 'calendar' && 'on-year')}>
          {tab === 'calendar' ? (
            <>
              <CalendarHead wide={false} />
              <ToToday />
              <Tools />
            </>
          ) : (
            title
          )}
        </div>
      )}
      {PREVIEW && <p className="sample-note">예시 기록과 가상의 영화로 채운 미리보기</p>}
      {askLogin && tab === 'calendar' && (
        <button type="button" className="login-note" onClick={() => void signIn()}>
          {count ? 'Google 계정으로 로그인하면 휴대폰을 바꿔도 기록이 남아요' : '전에 쓰던 기록이 있다면 Google 계정으로 로그인해 주세요'}
          <ChevronRight aria-hidden="true" />
        </button>
      )}

      {phase === 'loading' ? (
        <main className="view waiting" aria-busy="true" />
      ) : tab === 'calendar' ? (
        <main className="calendar-page">
          <Calendar />
          {wide && <aside className="panel">{sel ? <Selection onClose={clear} /> : <MonthList />}</aside>}
        </main>
      ) : tab === 'stats' ? (
        <StatsForYear />
      ) : tab === 'wrap' ? (
        <Wrap />
      ) : (
        <Suggest wide={wide} />
      )}

      {!wide && (
        <div className="dock">
          <TabBar />
          <AddButton />
        </div>
      )}

      {sheets.map((s) => (
        <SheetFor key={s.key} item={s} />
      ))}
      <Sheet open={!!sel && !inPanel} onClose={clear} label="기록 보기" className="s-entry">
        <Selection onClose={clear} />
      </Sheet>
      <Notices />
    </div>
  );
}
