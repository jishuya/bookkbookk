import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router";
import { getActiveOverlay, Overlay, subscribeToActiveOverlay } from "./Overlay";
import { Button } from "./ui";
import alertArt from "./assets/bookku/feedback/modal-alert.webp";
import confirmArt from "./assets/bookku/feedback/modal-confirm.webp";
import successArt from "./assets/bookku/feedback/modal-success.webp";
import infoArt from "./assets/bookku/feedback/toast-info.webp";

type Kind = "success" | "error" | "warning" | "info";
type ToastOptions = { duration?: number; key?: string };
type Toast = { id: number; kind: Kind; message: string; key: string };
type Prompt = { title: string; message?: string; confirmText?: string; cancelText?: string; danger?: boolean; illustrationSrc?: string };
type Result = "confirmed" | "cancelled" | "dismissed";
const illustrations = { alert: alertArt, confirm: confirmArt, success: successArt };
const toastAppearance = {
  success: { label: "성공", art: successArt },
  error: { label: "오류", art: alertArt },
  warning: { label: "주의", art: confirmArt },
  info: { label: "안내", art: infoArt },
};
type PromptKind = keyof typeof illustrations;
type Pending = Prompt & { pathname: string; kind: PromptKind; resolve: (result: Result) => void };

const Feedback = createContext<{
  toast: Record<Kind, (message: string, options?: ToastOptions) => void>;
  showAlert: (prompt: Prompt, signal?: AbortSignal) => Promise<Result>;
  showSuccess: (prompt: Prompt, signal?: AbortSignal) => Promise<Result>;
  askConfirm: (prompt: Prompt, signal?: AbortSignal) => Promise<boolean>;
} | null>(null);

export function useFeedback() {
  const feedback = useContext(Feedback);
  if (!feedback) throw new Error("FeedbackProvider가 필요합니다.");
  return feedback;
}

export function FeedbackProvider({ children, maxToasts = 3, toastDuration = 4500 }: {
  children: ReactNode;
  maxToasts?: number;
  toastDuration?: number;
}) {
  const { pathname } = useLocation();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const activeOverlay = useSyncExternalStore(subscribeToActiveOverlay, getActiveOverlay, () => null);
  const [prompts, setPrompts] = useState<Pending[]>([]);
  const active = prompts[0]?.pathname === pathname ? prompts[0] : undefined;
  const pending = useRef<Pending[]>([]);
  const timers = useRef(new Map<number, number>());
  const visible = useRef<Toast[]>([]);
  const nextId = useRef(0);

  useEffect(() => {
    const scheduled = timers.current;
    return () => {
      scheduled.forEach(window.clearTimeout);
      scheduled.clear();
      pending.current.splice(0).forEach(({ resolve }) => resolve("dismissed"));
    };
  }, []);

  useEffect(() => {
    const previous = pending.current.filter((prompt) => prompt.pathname !== pathname);
    if (!previous.length) return;
    pending.current = pending.current.filter((prompt) => prompt.pathname === pathname);
    setPrompts(pending.current);
    previous.forEach(({ resolve }) => resolve("dismissed"));
  }, [pathname]);

  function dismiss(id: number) {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    visible.current = visible.current.filter((item) => item.id !== id);
    setToasts(visible.current);
  }

  function add(kind: Kind, message: string, options: ToastOptions = {}) {
    const key = options.key ?? `${kind}:${message}`;
    if (visible.current.some((item) => item.key === key)) return;
    const id = ++nextId.current;
    const limit = Math.max(1, maxToasts);
    while (visible.current.length >= limit) dismiss(visible.current[0].id);
    visible.current = [...visible.current, { id, kind, message, key }];
    setToasts(visible.current);
    const duration = options.duration ?? toastDuration;
    if (duration > 0) timers.current.set(id, window.setTimeout(() => dismiss(id), duration));
  }

  function enqueue(prompt: Prompt, kind: PromptKind, signal?: AbortSignal) {
    if (signal?.aborted) return Promise.resolve<Result>("dismissed");
    return new Promise<Result>((resolve) => {
      const item: Pending = {
        ...prompt, pathname, kind,
        resolve(result) {
          signal?.removeEventListener("abort", cancel);
          resolve(result);
        },
      };
      function cancel() {
        pending.current = pending.current.filter((entry) => entry !== item);
        setPrompts(pending.current);
        item.resolve("dismissed");
      }
      signal?.addEventListener("abort", cancel, { once: true });
      pending.current = [...pending.current, item];
      setPrompts(pending.current);
    });
  }

  function finish(result: Result) {
    const [first, ...rest] = pending.current;
    pending.current = rest;
    setPrompts(rest);
    first?.resolve(result);
  }

  const toastStack = (
    <div className="toast-stack">
      {toasts.map(({ id, kind, message }) => (
        <div key={id} className="feedback-toast" data-kind={kind}>
          <img className="feedback-toast-art" src={toastAppearance[kind].art} alt="" />
          <p className="feedback-toast-copy" role={kind === "error" ? "alert" : "status"}>
            <strong>{toastAppearance[kind].label}</strong>{" "}{message}
          </p>
          <button className="feedback-toast-close" type="button" onClick={() => dismiss(id)} aria-label="알림 닫기">
            <span aria-hidden="true">×</span>
          </button>
        </div>
      ))}
    </div>
  );

  return (
    <Feedback.Provider value={{
      toast: {
        success: (message, options) => add("success", message, options),
        error: (message, options) => add("error", message, options),
        warning: (message, options) => add("warning", message, options),
        info: (message, options) => add("info", message, options),
      },
      showAlert: (prompt, signal) => enqueue(prompt, "alert", signal),
      showSuccess: (prompt, signal) => enqueue(prompt, "success", signal),
      askConfirm: async (prompt, signal) => (await enqueue(prompt, "confirm", signal)) === "confirmed",
    }}>
      {children}
      {activeOverlay ? createPortal(toastStack, activeOverlay) : toastStack}
      {active && (
        <Overlay title={active.title} description={active.message} backdrop={false}
          className="feedback-modal"
          illustration={<img className="feedback-modal-art" src={active.illustrationSrc ?? illustrations[active.kind]} alt="" />}
          onClose={() => finish("dismissed")}
          footer={<>
            {active.kind === "confirm" && <Button className="feedback-modal-cancel" variant="secondary" autoFocus onClick={() => finish("cancelled")}>{active.cancelText ?? "취소"}</Button>}
            <Button variant={active.danger ? "danger" : "primary"} className="feedback-modal-confirm" autoFocus={active.kind !== "confirm"} onClick={() => finish("confirmed")}>{active.confirmText ?? "확인"}</Button>
          </>} />
      )}
    </Feedback.Provider>
  );
}
