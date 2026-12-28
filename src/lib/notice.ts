import { createStore } from './create-store';

export interface Question {
  title: string;
  message?: string;
  confirm: string;
  cancel?: string;
  danger?: boolean;
}

/** Short messages and yes/no questions, usable from anywhere in the app. */
export const notices = createStore({
  toast: null as { id: number; text: string } | null,
  question: null as (Question & { answer: (ok: boolean) => void }) | null,
});

let id = 0;
export const notify = (text: string) => notices.set({ toast: { id: ++id, text } });

export const ask = (q: Question) =>
  new Promise<boolean>((resolve) => {
    notices.get().question?.answer(false);
    notices.set({
      question: {
        ...q,
        answer: (ok) => {
          notices.set({ question: null });
          resolve(ok);
        },
      },
    });
  });
