import { useEffect, useId, useRef, type ReactNode } from "react";
import { LoadingState } from "./page-state";
import { trackOverlay } from "./overlay-history";
import { BackButton, Button } from "./ui";

const stack: HTMLDialogElement[] = [];
const stackListeners = new Set<() => void>();

export function subscribeToActiveOverlay(listener: () => void) {
  stackListeners.add(listener);
  return () => { stackListeners.delete(listener); };
}

export function getActiveOverlay() {
  return stack.at(-1) ?? null;
}

let previousOverflow = "";

export type OverlayProps = {
  title: string;
  description?: string;
  kind?: "modal" | "sheet" | "fullscreen";
  size?: "default" | "small" | "large";
  className?: string;
  centerWithin?: string;
  illustration?: ReactNode;
  titleAside?: ReactNode;
  busy?: boolean;
  escape?: boolean;
  backdrop?: boolean;
  closeButton?: boolean;
  closeIcon?: boolean;
  backButton?: boolean;
  historyEntry?: boolean;
  onClose: () => void;
  children?: ReactNode;
  footer?: ReactNode;
};

export function Overlay({
  title, description, kind = "modal", size = "default", className, centerWithin = kind === "sheet" ? ".bk-shell" : undefined,
  illustration, titleAside, busy = false, escape = true, backdrop = true, closeButton = true,
  closeIcon = kind !== "fullscreen", backButton = false, historyEntry = true, onClose, children, footer,
}: OverlayProps) {
  const titleId = useId();
  const descriptionId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const backAction = useRef(() => {});
  const outside = useRef(false);
  const sizeClass = kind === "modal" && size !== "default" ? `overlay--${size}` : "";
  const small = sizeClass === "overlay--small";

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    if (!stack.length) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    stack.push(dialog);
    dialog.showModal();
    stackListeners.forEach((listener) => listener());

    const viewport = window.visualViewport;
    const updateViewport = () => {
      dialog.style.setProperty("--overlay-height", `${viewport?.height ?? window.innerHeight}px`);
      dialog.style.setProperty("--overlay-viewport-top", `${viewport?.offsetTop ?? 0}px`);
    };
    updateViewport();
    viewport?.addEventListener("resize", updateViewport);
    viewport?.addEventListener("scroll", updateViewport);
    return () => {
      viewport?.removeEventListener("resize", updateViewport);
      viewport?.removeEventListener("scroll", updateViewport);
      const index = stack.indexOf(dialog);
      const wasTop = index === stack.length - 1;
      if (index !== -1) stack.splice(index, 1);
      dialog.close();
      if (wasTop) stackListeners.forEach((listener) => listener());
      if (!stack.length) document.body.style.overflow = previousOverflow;
      if (wasTop && trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const dialog = ref.current;
    const container = centerWithin ? dialog?.closest(centerWithin) : null;
    if (!dialog || !container) return;

    const center = () => {
      dialog.style.removeProperty("--overlay-offset-x");
      const bounds = dialog.getBoundingClientRect();
      const target = container.getBoundingClientRect();
      const offset = (target.left + target.right - bounds.left - bounds.right) / 2;
      // Insets keep fixed-position toasts anchored to the viewport.
      dialog.style.setProperty("--overlay-offset-x", `${offset}px`);
    };

    center();
    const observer = new ResizeObserver(center);
    observer.observe(container);
    window.addEventListener("resize", center);
    window.visualViewport?.addEventListener("resize", center);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", center);
      window.visualViewport?.removeEventListener("resize", center);
      dialog.style.removeProperty("--overlay-offset-x");
    };
  }, [centerWithin]);

  useEffect(() => {
    backAction.current = () => {
      if (!busy && stack.at(-1) === ref.current) onClose();
    };
  }, [busy, onClose]);

  useEffect(() => historyEntry ? trackOverlay(() => backAction.current()) : undefined, [historyEntry]);

  function dismiss(allowed: boolean) {
    if (allowed && !busy && stack.at(-1) === ref.current) onClose();
  }

  return (
    <dialog
      ref={ref}
      className={`overlay overlay--${kind} ${sizeClass} text-ink backdrop:bg-black/55 ${className ?? ""}`}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      aria-busy={busy || undefined}
      onCancel={(event) => { event.preventDefault(); dismiss(escape); }}
      onPointerDown={(event) => { outside.current = event.target === event.currentTarget; }}
      onClick={(event) => {
        if (outside.current && event.target === event.currentTarget) dismiss(backdrop);
        outside.current = false;
      }}
    >
      <div className="overlay-panel panel flex flex-col">
        <header className="overlay-header flex items-start justify-between gap-3 px-5 pt-5">
          <div className="min-w-0">
            {illustration}
            <h2 id={titleId} className="overlay-title wrap-anywhere">
              {small ? <span>{title}</span> : title}
            </h2>
            {titleAside}
            {description && <p id={descriptionId} className="overlay-description mt-2 whitespace-pre-wrap wrap-anywhere text-muted">{description}</p>}
          </div>
          {backButton && <BackButton disabled={busy} onClick={() => dismiss(true)} />}
          {closeButton && !backButton && <Button variant="secondary" className={closeIcon ? "overlay-close-icon" : undefined}
            aria-label={closeIcon ? "닫기" : undefined} disabled={busy} onClick={() => dismiss(true)}>
            {closeIcon ? <span aria-hidden="true" /> : "닫기"}
          </Button>}
        </header>
        {(children != null || (!small && !illustration)) && (
          <div className="min-h-0 overflow-auto overscroll-contain px-5 py-4">{children}</div>
        )}
        {footer && <footer className="overlay-footer flex flex-wrap justify-end gap-2 border-t border-line px-5 py-4">{footer}</footer>}
      </div>
    </dialog>
  );
}

export function LoadingOverlay({ title = "작업 중" }: { title?: string }) {
  return <Overlay title={title} busy closeButton={false} onClose={() => {}}>
    <LoadingState>잠시 기다려 주세요.</LoadingState>
  </Overlay>;
}
