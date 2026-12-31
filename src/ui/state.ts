import { useMemo } from 'react';
import { PREVIEW } from '../config';
import { data } from '../data/store';
import { createStore, local } from '../lib/create-store';
import { monthOf, today, yearOf } from '../lib/dates';
import { notify } from '../lib/notice';
import { takeShared } from '../lib/shared';
import { onDay } from '../lib/stats';
import type { Film } from '../lib/suggest';
import type { Actor, Entry, Movie, PhotoEdits, Verdict } from '../lib/types';

export type Tab = 'calendar' | 'stats' | 'wrap' | 'suggest';

/** A record being written, before it is saved. */
export interface Draft {
  /** The record being changed, or null for a new one. */
  id: string | null;
  movie: Movie | null;
  date: string;
  rating: number;
  review: string;
  place: string;
  seat: string;
  photos: PhotoEdits;
}

export type SheetSpec =
  /** `ticket` is a picture to read straight away; `unsaved` marks a form that was brought back. */
  | { kind: 'edit'; draft: Draft; ticket?: Blob; unsaved?: boolean }
  | { kind: 'months' }
  | { kind: 'find' }
  | { kind: 'settings' }
  | { kind: 'image'; ym: string }
  /** `list` opens it with the films to choose from, not with the picture. */
  | { kind: 'top'; year: number; list?: boolean }
  | { kind: 'story'; year: number }
  | { kind: 'ticket'; entry: Entry }
  | { kind: 'actor'; actor: Actor }
  | { kind: 'directors' }
  | { kind: 'director'; director: Actor }
  /** A film that was suggested, or one marked before. */
  | { kind: 'film'; film: Film }
  | { kind: 'marks'; verdict: Verdict }
  | { kind: 'watcha' };

export interface OpenSheet {
  key: number;
  /** False while the closing animation plays. */
  open: boolean;
  spec: SheetSpec;
}

/** The sample records end in December 2026, so the preview stays there. */
const now = PREVIEW && !today().startsWith('2026-12') ? '2026-12-28' : today();

export const ui = createStore({
  tab: 'calendar' as Tab,
  today: now,
  month: monthOf(now),
  year: yearOf(now),
  /** The day being looked at; `id` once one of its films is chosen. */
  sel: null as { day: string; id: string | null } | null,
  sheets: [] as OpenSheet[],
});

/** The films watched so far. One booked for a later day joins them on that day. */
export function useSeen() {
  const entries = data.use((s) => s.entries);
  const today = ui.use((s) => s.today);
  return useMemo(() => entries.filter((e) => e.date <= today), [entries, today]);
}

/** The newest record of each film that has one, by TMDB number. */
export function useRecorded() {
  const seen = useSeen();
  return useMemo(() => new Map([...seen].sort((a, b) => a.date.localeCompare(b.date)).map((e) => [e.movie.tmdbId, e])), [seen]);
}

/** The month where the calendar ends: this one, or a later one that has a booked film. */
export function useLastMonth() {
  const today = ui.use((s) => s.today);
  return data.use((s) => monthOf(s.entries.reduce((last, e) => (e.date > last ? e.date : last), today)));
}

let nextKey = 0;
export const openSheet = (spec: SheetSpec) => ui.set({ sheets: [...ui.get().sheets, { key: ++nextKey, open: true, spec }] });
export const closeSheet = (key: number) =>
  ui.set({ sheets: ui.get().sheets.map((s) => (s.key === key ? { ...s, open: false } : s)) });
export const dropSheet = (key: number) => ui.set({ sheets: ui.get().sheets.filter((s) => s.key !== key) });

const emptyDraft = (date: string): Draft => ({ id: null, movie: null, date, rating: 0, review: '', place: '', seat: '', photos: {} });

export const openAdd = (date = ui.get().today) => openSheet({ kind: 'edit', draft: emptyDraft(date) });
/** Starts a record of a film that is chosen already. */
export const openAddFilm = (movie: Movie, rating: number) => openSheet({ kind: 'edit', draft: { ...emptyDraft(ui.get().today), movie, rating } });

/** Starts a record from a booking screen that was shared with the app. */
export async function openShared() {
  const got = await takeShared();
  if (!got) return;
  if (!got.picture) return notify('공유한 사진을 받지 못했어요. 한 번 더 공유해 주세요.');
  openSheet({ kind: 'edit', draft: emptyDraft(ui.get().today), ticket: got.picture });
  if (got.count > 1) notify('사진은 한 장씩 읽어요. 첫 번째 사진으로 시작할게요.');
}

export const draftOf = ({ id, movie, date, rating, review, place, seat }: Entry): Draft => ({ id, movie, date, rating, review, place, seat, photos: {} });
export const openEdit = (e: Entry) => openSheet({ kind: 'edit', draft: draftOf(e) });

export function openDay(day: string) {
  const films = onDay(data.get().entries, day);
  if (films.length) ui.set({ sel: { day, id: films.length === 1 ? films[0]!.id : null } });
  else openAdd(day);
}

/** Shows one record, with the calendar behind it on its month. One that is open on another page is exchanged where it is. */
export function openEntry(e: Entry) {
  const { tab, sel } = ui.get();
  const there = sel && tab !== 'calendar';
  ui.set({ sel: { day: e.date, id: e.id }, ...(!there && { tab: 'calendar', month: monthOf(e.date) }) });
}

/** Shows a film I have seen above everything that is open: its record, or its page when it is not in the calendar. */
export function openSeen(movie: Movie, entry?: Entry) {
  if (entry) return ui.set({ sel: { day: entry.date, id: entry.id } });
  const { vote = 0, votes = 0 } = data.get().marks?.[movie.tmdbId!] ?? {};
  openSheet({ kind: 'film', film: { movie, vote, votes } });
}

const DRAFTS = 'draft';
type Drafts = Record<number, Draft>;
/** Keeps an unfinished form in case the phone closes the app: for the camera, or to take in a shared picture. */
export function keepDraft(sheet: number, d: Draft | null) {
  if (PREVIEW) return;
  const { [sheet]: _, ...others } = local.read<Drafts>(DRAFTS) ?? {};
  local.write(DRAFTS, d ? { ...others, [sheet]: { ...d, photos: {} } } : others);
}
/** Opens the forms that were left unfinished, the last one on top. */
export function openDrafts() {
  const drafts = Object.values(local.read<Drafts>(DRAFTS) ?? {});
  local.write(DRAFTS, null);
  for (const draft of drafts) if (draft?.movie) openSheet({ kind: 'edit', draft, unsaved: true });
}
