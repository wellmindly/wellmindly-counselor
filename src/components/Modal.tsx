import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface ModalProps {
  /** id of the element inside `children` that names the dialog. */
  labelledBy: string;
  /** Called on Escape. Callers decide what closing means (and may ignore it while saving). */
  onClose: () => void;
  children: ReactNode;
  /** Classes for the white panel. */
  panelClassName?: string;
  /** Classes for the dimmed backdrop. */
  overlayClassName?: string;
}

/**
 * Shared accessible dialog shell: role="dialog", aria-modal, aria-labelledby,
 * Escape to close, Tab kept inside, focus moved in on open and returned to the
 * element that opened it on close. Render it only while the dialog is open.
 */
export function Modal({
  labelledBy,
  onClose,
  children,
  panelClassName = 'bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl',
  overlayClassName = 'bg-slate-900/50 backdrop-blur-sm',
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? panel)?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) {
        e.preventDefault();
        panelRef.current.focus();
        return;
      }
      const head = items[0];
      const tail = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === head || active === panelRef.current)) {
        e.preventDefault();
        tail.focus();
      } else if (!e.shiftKey && active === tail) {
        e.preventDefault();
        head.focus();
      } else if (!panelRef.current.contains(active)) {
        e.preventDefault();
        head.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (trigger && trigger.isConnected) trigger.focus();
    };
  }, []);

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${overlayClassName}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
    >
      <div ref={panelRef} tabIndex={-1} className={`${panelClassName} focus:outline-none`}>
        {children}
      </div>
    </div>
  );
}
