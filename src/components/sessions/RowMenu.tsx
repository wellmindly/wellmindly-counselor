import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';

export interface RowMenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  /** Opens a link (the meeting room) instead of running a handler. */
  href?: string;
  onSelect?: () => void;
  danger?: boolean;
  /** Draws a divider above the item, used to set Cancel apart. */
  separated?: boolean;
}

interface RowMenuProps {
  /** Accessible name for the trigger, e.g. "More actions for Eva Green". */
  label: string;
  items: RowMenuItem[];
}

/** Space the page header and the cookie bar take at the top and foot of the screen. */
function obstructions() {
  const header = document.querySelector('header');
  const top = header && getComputedStyle(header).position === 'sticky' ? header.getBoundingClientRect().bottom : 0;
  // The cookie bar (when showing) covers the foot of the screen; count it as not there.
  const bottom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bottom-obstruction')) || 0;
  return { top: Math.max(0, top), bottom };
}

/**
 * The "..." overflow menu on a session row. Keyboard: Enter/Space/ArrowDown open,
 * arrows/Home/End move, Escape closes and returns focus to the trigger.
 * It opens upward only when it does not fit below and fits whole between the sticky
 * header and the trigger; otherwise it opens downward and the page scrolls to show it.
 */
export function RowMenu({ label, items }: RowMenuProps) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const toggle = () => {
    if (!open) setUp(false);
    setOpen((o) => !o);
  };

  // One layout pass, before paint: measure the menu where it first renders (below the
  // trigger, from its real height since long labels wrap on a phone), choose the
  // direction, and scroll once for where it will actually sit. Deciding the direction
  // and scrolling in separate passes scrolled twice and made the menu jump.
  useLayoutEffect(() => {
    if (!open) return;
    const menu = wrapRef.current?.querySelector<HTMLElement>('[role="menu"]');
    const trigger = triggerRef.current;
    if (!menu || !trigger) return;
    const height = menu.getBoundingClientRect().height;
    const rect = trigger.getBoundingClientRect();
    const { top, bottom } = obstructions();
    const gap = 4; // mt-1 / mb-1
    const need = height + gap + 8; // the menu, its gap and an 8 px margin
    const flip = window.innerHeight - bottom - rect.bottom < need && rect.top - top >= need;
    const mTop = flip ? rect.top - gap - height : rect.bottom + gap;
    const mBottom = mTop + height;
    // Bring the whole menu into view, clear of the sticky header and the cookie bar.
    const overTop = top + 8 - mTop;
    const overBottom = mBottom - (window.innerHeight - bottom - 8);
    const by = overTop > 0 ? -overTop : overBottom > 0 ? Math.min(overBottom, mTop - top - 8) : 0;
    if (flip) setUp(true);
    if (by) {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollBy({ top: by, behavior: calm ? 'auto' : 'smooth' });
    }
  }, [open]);

  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const first = wrapRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    first?.focus({ preventScroll: true });
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    const nodes = Array.from(wrapRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') || []);
    const i = nodes.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === 'Tab') {
      setOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      nodes[(i + 1) % nodes.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      nodes[(i - 1 + nodes.length) % nodes.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      nodes[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      nodes[nodes.length - 1]?.focus();
    }
  };

  if (items.length === 0) return null;

  const itemClass = (item: RowMenuItem) =>
    `flex w-full items-center gap-2.5 min-h-11 px-3.5 text-left text-sm focus:outline-none focus-visible:bg-slate-100 ${
      item.danger ? 'text-rose-700 hover:bg-rose-50 focus-visible:bg-rose-50' : 'text-slate-700 hover:bg-slate-50'
    } ${item.separated ? 'border-t border-slate-100' : ''}`;

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            toggle();
          }
        }}
        className="w-11 h-11 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
      >
        <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKeyDown}
          className={`absolute right-0 z-30 w-56 rounded-2xl border border-slate-200 bg-white py-1 shadow-lg ${
            up ? 'bottom-full mb-1' : 'top-full mt-1'
          }`}
        >
          {items.map((item) =>
            item.href ? (
              <a
                key={item.key}
                role="menuitem"
                href={item.href}
                target="_blank"
                rel="noreferrer"
                onClick={() => setOpen(false)}
                className={itemClass(item)}
              >
                {item.icon}
                <span>{item.label}</span>
              </a>
            ) : (
              <button
                key={item.key}
                role="menuitem"
                type="button"
                onClick={() => {
                  // Hand focus back to the trigger first so a dialog opened by the
                  // item can return focus to it on close.
                  close(true);
                  item.onSelect?.();
                }}
                className={itemClass(item)}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
