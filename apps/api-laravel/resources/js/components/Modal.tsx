"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/Icon";

export type ModalSize = "sm" | "md" | "lg" | "xl";
export type ModalTone = "default" | "danger" | "ok";

type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: React.ReactNode;
  eyebrow?: string;
  size?: ModalSize;
  tone?: ModalTone;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Konten tambahan di sebelah kanan header (mis. tombol edit). */
  headerRight?: React.ReactNode;
};

/** Stack of mounted dialogs; only the topmost one reacts to Escape/Tab. */
const modalStack: string[] = [];

let scrollLockCount = 0;
let baseHtmlOverflow = "";

/**
 * Freeze page scrolling on the root element only. Setting `overflow: hidden`
 * on `body` turns it into a scroll container, which makes the sticky rail and
 * topbar jump to the document top and vanish when a dialog is opened from a
 * row below the fold. Root overflow keeps them pinned while scroll is locked.
 */
function lockPageScroll() {
  if (scrollLockCount > 0) {
    scrollLockCount += 1;
    return;
  }
  baseHtmlOverflow = document.documentElement.style.overflow;
  document.documentElement.style.overflow = "hidden";
  scrollLockCount = 1;
}

function unlockPageScroll() {
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount === 0) {
    document.documentElement.style.overflow = baseHtmlOverflow;
  }
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  eyebrow,
  size = "md",
  tone = "default",
  children,
  footer,
  headerRight,
}: ModalProps) {
  const uid = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const [layer, setLayer] = useState(0);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    const previousFocus = document.activeElement as HTMLElement | null;
    modalStack.push(uid);
    setLayer(modalStack.length - 1);
    const isTop = () => modalStack[modalStack.length - 1] === uid;
    lockPageScroll();

    function onKeyDown(event: KeyboardEvent) {
      if (!isTop()) return;

      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }

      if (event.key !== "Tab") return;
      const nodes = panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (!nodes || nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    const focusTimer = window.setTimeout(() => {
      if (!isTop()) return;
      const target =
        panelRef.current?.querySelector<HTMLElement>("[data-autofocus]") ||
        panelRef.current?.querySelector<HTMLElement>(FOCUSABLE);
      target?.focus();
    }, 0);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
      const index = modalStack.indexOf(uid);
      const wasTop = isTop();
      if (index >= 0) modalStack.splice(index, 1);
      unlockPageScroll();
      if (wasTop && previousFocus && document.contains(previousFocus)) previousFocus.focus();
    };
  }, [open, uid]);

  if (!open) return null;

  return (
    <div
      className="ui-modal-backdrop"
      style={{ zIndex: 70 + layer * 10 }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={`ui-modal ui-modal-${size}`}
        data-tone={tone}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-title`}
        aria-describedby={subtitle ? `${uid}-sub` : undefined}
      >
        <div className="ui-modal-head">
          <div className="ui-modal-heading">
            {eyebrow && <span className="ui-modal-eyebrow">{eyebrow}</span>}
            <h2 id={`${uid}-title`} className="ui-modal-title">
              {title}
            </h2>
            {subtitle && (
              <p id={`${uid}-sub`} className="ui-modal-sub">
                {subtitle}
              </p>
            )}
          </div>
          {headerRight}
          <button type="button" className="ui-modal-close" onClick={onClose} aria-label="Tutup">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="ui-modal-body">{children}</div>
        {footer && <div className="ui-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export type ConfirmOptions = {
  title: string;
  message: React.ReactNode;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ModalTone;
};

type ConfirmState = ConfirmOptions & { resolve: (value: boolean) => void };

/**
 * Drop-in replacement for window.confirm.
 *   const { confirm, dialog } = useConfirm();
 *   if (!(await confirm({ title, message }))) return;
 *   ... // then render {dialog} once in the page
 */
export function useConfirm() {
  const [state, setState] = useState<ConfirmState | null>(null);
  const stateRef = useRef<ConfirmState | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      const next = { ...options, resolve };
      stateRef.current = next;
      setState(next);
    });
  }, []);

  const settle = useCallback((value: boolean) => {
    const current = stateRef.current;
    stateRef.current = null;
    setState(null);
    current?.resolve(value);
  }, []);

  const dialog = (
    <ConfirmDialog state={state} onSettle={settle} />
  );

  return { confirm, dialog };
}

function ConfirmDialog({
  state,
  onSettle,
}: {
  state: ConfirmState | null;
  onSettle: (value: boolean) => void;
}) {
  const tone = state?.tone ?? "danger";
  return (
    <Modal
      open={!!state}
      onClose={() => onSettle(false)}
      title={state?.title ?? ""}
      subtitle={state?.detail}
      eyebrow="Konfirmasi"
      size="sm"
      tone={tone}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={() => onSettle(false)}>
            {state?.cancelLabel ?? "Batal"}
          </button>
          <button
            type="button"
            data-autofocus
            className={tone === "danger" ? "btn btn-danger" : "btn"}
            onClick={() => onSettle(true)}
          >
            {state?.confirmLabel ?? "Ya, lanjutkan"}
          </button>
        </>
      }
    >
      <div className="ui-confirm">
        <span className={`ui-confirm-icon ${tone}`}>
          <Icon name={tone === "danger" ? "alert" : "info"} size={20} />
        </span>
        <div className="ui-confirm-copy">{state?.message}</div>
      </div>
    </Modal>
  );
}
