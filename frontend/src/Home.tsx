import { useEffect, useState } from "react";

import { request } from "./api";
import app from "./config/app.json";

const messages = {
  loading: "연결 확인 중",
  online: "정상 연결",
  offline: "연결할 수 없음",
};

export function Home() {
  const [status, setStatus] = useState<keyof typeof messages>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function checkHealth() {
      try {
        const data = await request<{ status: string }>("/api/health", { signal: controller.signal });
        if (!controller.signal.aborted) {
          setStatus(data?.status === "ok" ? "online" : "offline");
        }
      } catch {
        if (!controller.signal.aborted) setStatus("offline");
      }
    }

    void checkHealth();
    return () => controller.abort();
  }, [attempt]);

  return (
    <div className="grid place-items-center">
      <section className="panel w-full max-w-xl p-6 sm:p-10" aria-labelledby="page-title">
        <h1 id="page-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {app.name}
        </h1>
        <p className="mt-3 leading-relaxed text-muted">{app.description}</p>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-subtle p-5">
          <div>
            <h2 className="text-sm font-medium text-muted">백엔드 상태</h2>
            <p className="mt-1 font-semibold" role="status">{messages[status]}</p>
          </div>
          <button
            className="control bg-accent px-4 text-sm font-medium text-on-accent hover:opacity-90"
            type="button"
            disabled={status === "loading"}
            onClick={() => {
              setStatus("loading");
              setAttempt((previous) => previous + 1);
            }}
          >
            다시 확인
          </button>
        </div>
      </section>
    </div>
  );
}
