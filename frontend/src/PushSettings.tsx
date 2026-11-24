import { useCallback, useEffect, useRef, useState } from "react";
import { request, RequestError } from "./api";
import { authWrite, useAuth } from "./auth";
import { disconnectBrowserPush } from "./push-browser";
import { Button } from "./ui";

type Status = "checking" | "unsupported" | "disabled" | "denied" | "active" | "out-of-sync";
type Ready = { registration: ServiceWorkerRegistration; key: Uint8Array<ArrayBuffer> };

const statusText: Record<Status, string> = {
  checking: "알림 상태를 확인 중입니다.",
  unsupported: "이 환경에서는 푸시를 사용할 수 없습니다. iPhone이나 iPad에서는 홈 화면에 추가한 웹 앱에서 열어 보세요.",
  disabled: "이 브라우저의 알림이 꺼져 있습니다.",
  denied: "알림 권한이 차단되었습니다. 브라우저 또는 기기 설정에서 변경할 수 있습니다.",
  active: "이 브라우저에서 알림을 받을 수 있습니다.",
  "out-of-sync": "브라우저와 서버의 구독 상태가 다릅니다. 연결을 복구할 수 있습니다.",
};

export function PushSettings() {
  const auth = useAuth();
  const signal = auth.session;
  const [status, setStatus] = useState<Status>("checking");
  const [ready, setReady] = useState<Ready>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const occupied = useRef(false);

  const check = useCallback(async () => {
    if (signal.aborted) return;
    if (!import.meta.env.PROD || !window.isSecureContext || !("serviceWorker" in navigator)
      || !("PushManager" in window) || !("Notification" in window)) {
      setStatus("unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      setReady(undefined);
      setStatus("denied");
      return;
    }
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration?.active) {
        setStatus("checking");
        return;
      }
      const { publicKey } = await request<{ publicKey: string }>("/api/push/public-key", { signal });
      const key = Uint8Array.from(atob(publicKey.replaceAll("-", "+").replaceAll("_", "/")), (character) => character.charCodeAt(0));
      const subscription = await registration.pushManager.getSubscription();
      if (signal.aborted) return;
      setReady({ registration, key });
      if (!subscription) {
        setStatus("disabled");
        return;
      }
      const { registered } = await authWrite<{ registered: boolean }>("/api/push/status", { endpoint: subscription.endpoint }, signal);
      if (!signal.aborted) setStatus(registered ? "active" : "out-of-sync");
    } catch {
      if (!signal.aborted) {
        setStatus("out-of-sync");
        setMessage("알림 연결을 확인하지 못했습니다.");
      }
    }
  }, [signal]);

  useEffect(() => {
    void check();
    const sync = () => void check();
    navigator.serviceWorker?.addEventListener("controllerchange", sync);
    window.addEventListener("online", sync);
    window.addEventListener("focus", sync);
    return () => {
      navigator.serviceWorker?.removeEventListener("controllerchange", sync);
      window.removeEventListener("online", sync);
      window.removeEventListener("focus", sync);
    };
  }, [check]);

  async function run(action: "enable" | "disable" | "test") {
    if (!ready || occupied.current) return;
    occupied.current = true;
    setBusy(true);
    setMessage("");
    try {
      if (action === "enable") {
        const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
        if (permission !== "granted") {
          setStatus(permission === "denied" ? "denied" : "disabled");
          setMessage(permission === "denied" ? "알림 권한을 거절했습니다." : "알림 권한을 선택하지 않았습니다.");
          return;
        }
        let subscription: PushSubscription;
        try {
          subscription = await ready.registration.pushManager.getSubscription()
            ?? await ready.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: ready.key });
        } catch {
          setMessage("브라우저에서 구독을 만들지 못했습니다.");
          return;
        }
        try {
          await authWrite("/api/push/subscribe", subscription.toJSON(), signal);
        } catch (error) {
          if (signal.aborted) return;
          setStatus("out-of-sync");
          setMessage(error instanceof RequestError && error.details.code === "PUSH_OWNERSHIP"
            ? "이 브라우저의 이전 구독을 해제한 뒤 다시 연결하세요." : "구독을 서버에 등록하지 못했습니다.");
          return;
        }
        setStatus("active");
        setMessage("알림을 켰습니다.");
      } else {
        const subscription = await ready.registration.pushManager.getSubscription();
        if (!subscription) {
          setStatus("disabled");
          setMessage("브라우저 구독을 찾지 못했습니다.");
          return;
        }
        if (action === "disable") {
          let serverRemoved = false;
          try {
            await authWrite("/api/push/unsubscribe", { endpoint: subscription.endpoint }, signal);
            serverRemoved = true;
          } finally {
            try { await subscription.unsubscribe(); }
            finally { if (!signal.aborted) setStatus(serverRemoved ? "disabled" : "out-of-sync"); }
          }
          setMessage("알림을 껐습니다.");
        } else {
          await authWrite("/api/push/test", { endpoint: subscription.endpoint, title: "테스트 알림", body: "이 기기의 알림이 동작합니다.", path: "/settings" }, signal);
          setMessage("시험 알림 요청을 보냈습니다.");
        }
      }
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof RequestError && error.details.code === "PUSH_EXPIRED") {
        await disconnectBrowserPush();
        setStatus("disabled");
      }
      setMessage(error instanceof RequestError ? error.message : "알림 설정을 변경하지 못했습니다.");
    } finally {
      occupied.current = false;
      setBusy(false);
    }
  }

  return <section className="space-y-3 border-t border-line pt-4">
    <h2 className="text-lg font-semibold">이 기기의 알림</h2>
    <p role="status">{statusText[status]}</p>
    <div className="flex flex-wrap gap-2">
      {(status === "disabled" || status === "out-of-sync") && ready && <Button loading={busy} onClick={() => void run("enable")}>
        {status === "disabled" ? "알림 켜기" : "연결 복구"}
      </Button>}
      {(status === "active" || status === "out-of-sync") && ready && <Button variant="secondary" disabled={busy} onClick={() => void run("disable")}>구독 해제</Button>}
      {status === "active" && auth.state.kind === "user" && auth.state.user.role === "admin" && <Button variant="secondary" disabled={busy} onClick={() => void run("test")}>시험 알림 보내기</Button>}
      {(status === "checking" || status === "out-of-sync" || status === "denied") && <Button variant="secondary" disabled={busy} onClick={() => void check()}>상태 다시 확인</Button>}
    </div>
    {message && <p role="status">{message}</p>}
  </section>;
}
