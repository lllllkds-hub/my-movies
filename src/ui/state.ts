import { PREVIEW } from '../config';
import { data } from '../data/store';
import { createStore, local } from '../lib/create-store';
import { monthOf, today, yearOf } from '../lib/dates';
import { onDay } from '../lib/stats';
import type { Entry, Movie, PhotoEdits } from '../lib/types';

export type Tab = 'calendar' | 'stats' | 'wrap';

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
  | { kind: 'edit'; draft: Draft }
  | { kind: 'months' }
  | { kind: 'find' }
  | { kind: 'settings' }
  | { kind: 'image'; ym: string | null; year: number }
  | { kind: 'story'; year: number }
  | { kind: 'ticket'; entry: Entry };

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

let nextKey = 0;
export const openSheet = (spec: SheetSpec) => ui.set({ sheets: [...ui.get().sheets, { key: ++nextKey, open: true, spec }] });
export const closeSheet = (key: number) =>
  ui.set({ sheets: ui.get().sheets.map((s) => (s.key === key ? { ...s, open: false } : s)) });
export const dropSheet = (key: number) => ui.set({ sheets: ui.get().sheets.filter((s) => s.key !== key) });

const emptyDraft = (date: string): Draft => ({ id: null, movie: null, date, rating: 0, review: '', place: '', seat: '', photos: {} });

export const openAdd = (date = ui.get().today) => openSheet({ kind: 'edit', draft: emptyDraft(date) });

export const openEdit = (e: Entry) =>
  openSheet({
    kind: 'edit',
    draft: { id: e.id, movie: e.movie, date: e.date, rating: e.rating, review: e.review, place: e.place, seat: e.seat, photos: {} },
  });

export function openDay(day: string) {
  const films = onDay(data.get().entries, day);
  if (films.length) ui.set({ sel: { day, id: films.length === 1 ? films[0]!.id : null } });
  else openAdd(day);
}

/** Shows one record, with the calendar behind it on its month. */
export const openEntry = (e: Entry) => ui.set({ tab: 'calendar', month: monthOf(e.date), sel: { day: e.date, id: e.id } });

const DRAFT = 'draft';
/** Keeps an unfinished form in case the phone closes the app, for example while the camera is open. */
export const keepDraft = (d: Draft | null) => PREVIEW || local.write(DRAFT, d && { ...d, photos: {} });
export const takeDraft = () => {
  const d = local.read<Draft>(DRAFT);
  local.write(DRAFT, null);
  return d;
};
