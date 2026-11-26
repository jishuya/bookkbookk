import { useSyncExternalStore } from "react";
import { Button } from "./ui";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
let installPrompt: InstallPrompt | null = null;
let installed = matchMedia("(display-mode: standalone)").matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true;
let dismissed = false;
try { dismissed = sessionStorage.getItem(`${__STORAGE_PREFIX__}.install-dismissed`) === "1"; } catch { /* Optional persistence. */ }
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const snapshot = () => installed || dismissed ? "hidden" : installPrompt ? "prompt" : "manual";

if (import.meta.env.PROD) {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event as InstallPrompt;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    installPrompt = null;
    notify();
  });
}

export function PwaSettings() {
  const state = useSyncExternalStore(subscribe, snapshot);
  if (!import.meta.env.PROD) return <p>앱 설치는 빌드된 웹 앱에서 사용할 수 있어요.</p>;
  if (state === "hidden") return <p>{installed ? "이 기기에 앱이 설치되어 있어요." : "설치 안내를 닫았어요. 브라우저 메뉴에서 앱을 설치할 수 있어요."}</p>;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);

  return <section className="space-y-3 border-t border-line pt-4">
    <h2>앱 설치</h2>
    {state === "prompt" ? <Button onClick={async () => {
      const event = installPrompt;
      if (!event) return;
      installPrompt = null;
      notify();
      try {
        await event.prompt();
        if ((await event.userChoice).outcome === "accepted") installed = true;
      } catch { /* Keep the browser-menu instructions. */ }
      notify();
    }}>이 기기에 설치</Button> : <p className="text-muted">
      {ios ? "Safari의 공유 메뉴에서 ‘홈 화면에 추가’를 선택하고 ‘웹 앱으로 열기’를 켜세요."
        : "브라우저의 앱 설치 또는 홈 화면 추가 메뉴가 표시되면 해당 메뉴를 사용하세요."}
    </p>}
    <Button variant="secondary" onClick={() => {
      dismissed = true;
      try { sessionStorage.setItem(`${__STORAGE_PREFIX__}.install-dismissed`, "1"); } catch { /* Optional persistence. */ }
      notify();
    }}>설치 안내 닫기</Button>
  </section>;
}
