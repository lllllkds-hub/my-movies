import { X } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { notices } from '../lib/notice';
import { cx, IconButton } from './parts';

export const CLOSE_MS = 380;

interface SheetProps {
  open: boolean;
  /** Asked for by a swipe, a tap outside, Esc or the phone's back button. */
  onClose: () => void;
  /** After the closing animation. */
  onGone?: () => void;
  label: string;
  /** "fit" is as tall as its content, "tall" fills the screen, "full" covers it edge to edge. */
  size?: 'fit' | 'tall' | 'full';
  className?: string;
  children: ReactNode;
}

/**
 * A panel that slides up from the bottom, or sits in the middle of a wide screen. Built on <dialog>,
 * which keeps focus inside and lets the Android back button close it.
 */
export function Sheet({ open, onClose, onGone, label, size = 'fit', className, children }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const kept = useRef<ReactNode>(null);
  const [shown, setShown] = useState(open);
  if (open) kept.current = children;

  useLayoutEffect(() => {
    const d = ref.current!;
    if (open) {
      setShown(true);
      d.style.translate = '';
      if (!d.open) d.showModal();
      // The panel itself, not its first button or field: no ring, and no keyboard popping up.
      d.focus();
      return;
    }
    if (!d.open) return onGone?.();
    d.close();
    const t = setTimeout(() => {
      kept.current = null;
      setShown(false);
      onGone?.();
    }, CLOSE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  const grab = {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if ((e.target as HTMLElement).closest('button, input')) return;
      drag.current = { y: e.clientY, t: e.timeStamp, dy: 0 };
      e.currentTarget.setPointerCapture(e.pointerId);
      ref.current!.classList.add('dragging');
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const s = drag.current;
      if (!s) return;
      s.dy = Math.max(0, e.clientY - s.y);
      ref.current!.style.translate = `0 ${s.dy}px`;
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const s = drag.current;
      if (!s) return;
      drag.current = null;
      const d = ref.current!;
      d.classList.remove('dragging');
      const speed = s.dy / Math.max(1, e.timeStamp - s.t);
      d.style.translate = '';
      if (s.dy > d.offsetHeight * 0.35 || (s.dy > 30 && speed > 0.6)) onClose();
    },
    onPointerCancel() {
      drag.current = null;
      ref.current!.classList.remove('dragging');
      ref.current!.style.translate = '';
    },
  };

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      className={cx('sheet', size, className)}
      aria-label={label}
      onCancel={(e) => {
        // When the browser is going to close it anyway, onClose below deals with it.
        if (e.target !== e.currentTarget || !e.cancelable) return;
        e.preventDefault();
        onClose();
      }}
      onClose={(e) => {
        // Pressing back twice in a row closes it without asking: bring it back, then ask.
        if (e.target !== e.currentTarget || !open || e.currentTarget.open) return;
        e.currentTarget.showModal();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-body">
        {size !== 'full' && <div className="grabber" {...grab} />}
        {shown || open ? kept.current : null}
      </div>
    </dialog>
  );
}

/** The title row of a sheet: a button on each side at most. */
export const SheetHead = ({ title, left, right }: { title: string; left?: ReactNode; right?: ReactNode }) => (
  <header className="sheet-head">
    <span>{left}</span>
    <h2>{title}</h2>
    <span>{right}</span>
  </header>
);

export const Close = ({ onClose }: { onClose: () => void }) => (
  <IconButton label="닫기" className="round" onClick={onClose}>
    <X />
  </IconButton>
);

/** The yes/no box and the short messages, above everything else. */
export function Notices() {
  const question = notices.use((s) => s.question);
  const toast = notices.use((s) => s.toast);
  const box = useRef<HTMLDialogElement>(null);
  const last = useRef(question);
  if (question) last.current = question;
  useLayoutEffect(() => {
    const d = box.current!;
    if (question && !d.open) d.showModal();
    if (!question && d.open) d.close();
  }, [question]);

  const pop = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const p = pop.current!;
    if (!toast) return;
    // Showing it again lifts it above a sheet that opened in the meantime.
    if (p.matches(':popover-open')) p.hidePopover();
    p.showPopover();
    const t = setTimeout(() => p.hidePopover(), Math.max(2600, toast.text.length * 95));
    return () => clearTimeout(t);
  }, [toast]);

  const q = last.current;
  return (
    <>
      <dialog
        ref={box}
        className="alert"
        role="alertdialog"
        aria-labelledby="alert-title"
        onCancel={(e) => {
          e.preventDefault();
          q?.answer(false);
        }}
        onClose={() => question?.answer(false)}
      >
        {q && (
          <>
            <div className="alert-text">
              <h2 id="alert-title">{q.title}</h2>
              {q.message && <p>{q.message}</p>}
            </div>
            <div className="alert-actions">
              <button type="button" onClick={() => q.answer(false)}>
                {q.cancel ?? '취소'}
              </button>
              <button type="button" className={cx('strong', q.danger && 'danger')} onClick={() => q.answer(true)}>
                {q.confirm}
              </button>
            </div>
          </>
        )}
      </dialog>
      <div ref={pop} popover="manual" className="toast" role="status">
        {toast?.text}
      </div>
    </>
  );
}
