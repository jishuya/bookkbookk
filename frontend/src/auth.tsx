import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { disconnectBrowserPush } from "./push-browser";
import { request, RequestError } from "./api";

export type User = { id: string; email: string; display_name: string; role: "user" | "admin" };
type State = { kind: "checking" } | { kind: "guest" } | { kind: "error" } | { kind: "user"; user: User };
type Features = { auth: boolean; registration: boolean; push: boolean };

const Auth = createContext<{
  state: State;
  features: Features | null;
  session: AbortSignal;
  refresh: () => void;
  applyUser: (user: User) => void;
  login: (email: string, password: string, keepSignedIn: boolean) => Promise<void>;
  logout: () => Promise<void>;
} | null>(null);

export function authWrite<T>(path: `/api/${string}`, body: object = {}, signal?: AbortSignal) {
  return request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Starter-Request": "1" },
    body: JSON.stringify(body),
    signal,
  });
}

export function useAuth() {
  const auth = useContext(Auth);
  if (!auth) throw new Error("AuthProvider가 필요합니다.");
  return auth;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [features, setFeatures] = useState<Features | null>(null);
  const lastFeatures = useRef<Features | null>(null);
  const [state, setState] = useState<State>({ kind: "checking" });
  const session = useRef(new AbortController());
  const activeRequest = useRef<AbortController | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const currentUser = useRef<string | null>(null);

  const setIdentity = useCallback((next: State) => {
    const nextId = next.kind === "user" ? next.user.id : null;
    if (nextId !== currentUser.current) {
      session.current.abort();
      session.current = new AbortController();
      currentUser.current = nextId;
    }
    setState(next);
  }, []);

  function announce() {
    channel.current?.postMessage("session-change");
    // This fallback stores only an event marker, never a credential.
    try { localStorage.setItem(`${__STORAGE_PREFIX__}.session-change`, crypto.randomUUID()); } catch { /* Storage unavailable. */ }
  }

  const refresh = useCallback(async () => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    try {
      const flags = lastFeatures.current ?? await request<Features>("/api/features", { signal: controller.signal });
      if (controller.signal.aborted) return;
      lastFeatures.current = flags;
      setFeatures(flags);
      if (!flags.auth) {
        setIdentity({ kind: "guest" });
        return;
      }
      const { user } = await request<{ user: User }>("/api/auth/me", { signal: controller.signal });
      if (!controller.signal.aborted) setIdentity({ kind: "user", user });
    } catch (error) {
      if (controller.signal.aborted) return;
      const guest = error instanceof RequestError && error.status === 401;
      setIdentity({ kind: guest ? "guest" : "error" });
    }
  }, [setIdentity]);

  useEffect(() => {
    void refresh();
    const sync = () => void refresh();
    const onStorage = (event: StorageEvent) => { if (event.key === `${__STORAGE_PREFIX__}.session-change` && !channel.current) sync(); };
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel(`${__STORAGE_PREFIX__}.auth`);
      channel.current.addEventListener("message", sync);
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", sync);
    const interval = window.setInterval(() => { if (currentUser.current) sync(); }, 60_000);
    window.addEventListener("starter:sessionExpired", sync);
    return () => {
      window.clearInterval(interval);
      activeRequest.current?.abort();
      channel.current?.close();
      channel.current = null;
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", sync);
      window.removeEventListener("starter:sessionExpired", sync);
    };
  }, [refresh]);

  return <Auth.Provider value={{
    state, features, session: session.current.signal, refresh: () => void refresh(),
    applyUser: (user) => setIdentity({ kind: "user", user }),
    login: async (email, password, keepSignedIn) => {
      activeRequest.current?.abort();
      const { user } = await authWrite<{ user: User }>("/api/auth/login", { email, password, keepSignedIn });
      activeRequest.current?.abort();
      setIdentity({ kind: "user", user });
      announce();
    },
    logout: async () => {
      if (features?.push) await disconnectBrowserPush();
      try { await authWrite("/api/auth/logout"); }
      catch (error) {
        if (error instanceof RequestError && ["NETWORK", "TIMEOUT"].includes(error.details.code)) {
          throw new RequestError({ code: "LOGOUT_PENDING", message: "서버에서 로그아웃을 확인할 수 없습니다. 연결을 복원한 다음 다시 시도하세요." });
        }
        throw error;
      }
      activeRequest.current?.abort();
      setIdentity({ kind: "guest" });
      announce();
    },
  }}>
    {children}
  </Auth.Provider>;
}
