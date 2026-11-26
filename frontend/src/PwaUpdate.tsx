import { useEffect, useState } from "react";
import { useFeedback } from "./feedback";
import { Button } from "./ui";

function hasUnsavedInput() {
  return !!document.querySelector('[data-unsaved="true"]') || [...document.querySelectorAll("form input, form textarea, form select")].some((element) => {
    if (element instanceof HTMLTextAreaElement) return element.value !== element.defaultValue;
    if (element instanceof HTMLInputElement) {
      if (element.type === "checkbox" || element.type === "radio") return element.checked !== element.defaultChecked;
      return element.value !== element.defaultValue;
    }
    return element instanceof HTMLSelectElement && [...element.options].some((option, index) =>
      option.selected !== (element.multiple ? option.defaultSelected
        : index === Math.max(0, [...element.options].map((item) => item.defaultSelected).lastIndexOf(true))));
  });
}

export function PwaUpdate() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [later, setLater] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const { askConfirm } = useFeedback();

  useEffect(() => {
    if (!import.meta.env.PROD || !window.isSecureContext || !("serviceWorker" in navigator)) return;
    let alive = true;
    let dispose: (() => void) | undefined;
    void navigator.serviceWorker.register("/sw.js", { scope: "/" }).then((result) => {
      if (!alive) return;
      setRegistration(result);
      const workerCleanups = new Map<ServiceWorker, () => void>();
      const detect = () => {
        if (!alive) return;
        setWaiting(navigator.serviceWorker.controller ? result.waiting : null);
      };
      const watch = () => {
        const worker = result.installing;
        if (worker && !workerCleanups.has(worker)) {
          worker.addEventListener("statechange", detect);
          workerCleanups.set(worker, () => worker.removeEventListener("statechange", detect));
        }
      };
      const check = () => {
        void result.update().then(detect).catch(() => {
          if (alive) setStatus(navigator.onLine ? "업데이트를 확인하지 못했습니다." : "연결이 복원되면 업데이트를 확인합니다.");
        });
      };
      detect();
      watch();
      result.addEventListener("updatefound", watch);
      navigator.serviceWorker.addEventListener("controllerchange", detect);
      window.addEventListener("online", check);
      const interval = window.setInterval(check, 60_000);
      dispose = () => {
        workerCleanups.forEach((fn) => fn());
        result.removeEventListener("updatefound", watch);
        navigator.serviceWorker.removeEventListener("controllerchange", detect);
        window.removeEventListener("online", check);
        window.clearInterval(interval);
      };
    }).catch(() => { if (alive) setStatus("서비스 워커를 등록하지 못했습니다."); });
    return () => { alive = false; dispose?.(); };
  }, []);

  async function apply() {
    if (!waiting || busy) return;
    setBusy(true);
    if (hasUnsavedInput() && !await askConfirm({ title: "앱을 업데이트할까요?", message: "저장하지 않은 입력 내용이 사라집니다.", confirmText: "업데이트" })) {
      setBusy(false);
      return;
    }
    const controller = navigator.serviceWorker.controller;

    function reload() {
      if (navigator.serviceWorker.controller === controller) return;
      window.clearTimeout(timeout);
      navigator.serviceWorker.removeEventListener("controllerchange", reload);
      window.location.reload();
    }
    navigator.serviceWorker.addEventListener("controllerchange", reload);
    const timeout = window.setTimeout(() => {
      navigator.serviceWorker.removeEventListener("controllerchange", reload);
      setBusy(false);
      setStatus("업데이트를 적용하지 못했습니다. 다시 시도하세요.");
    }, 12_000);
    if (waiting.state === "activated" && navigator.serviceWorker.controller === waiting) {
      window.clearTimeout(timeout);
      navigator.serviceWorker.removeEventListener("controllerchange", reload);
      window.location.reload();
    } else waiting.postMessage({ type: "ACTIVATE_UPDATE" });
  }

  if (!import.meta.env.PROD) return null;
  return <div className={waiting || status ? "mx-auto my-2 w-full max-w-3xl space-y-2 px-4" : ""}>
    {waiting && <section className="panel flex flex-wrap items-center justify-between gap-3 p-3" aria-label="앱 업데이트">
      <p role="status">{later ? "새 버전을 나중에 적용하도록 선택했습니다." : "새 버전을 적용할 수 있습니다."}</p>
      <div className="flex flex-wrap gap-2">
        {!later && <Button variant="secondary" disabled={busy} onClick={() => setLater(true)}>나중에</Button>}
        <Button loading={busy} onClick={() => void apply()}>지금 업데이트</Button>
      </div>
    </section>}
    {status && <p role="status">{status} {registration && <button type="button" className="action-button action-text" onClick={() => {
      void registration.update().then(() => {
        setStatus("");
        setWaiting(registration.waiting);
      }).catch(() => setStatus("업데이트를 확인하지 못했습니다."));
    }}>다시 확인</button>}</p>}
  </div>;
}
