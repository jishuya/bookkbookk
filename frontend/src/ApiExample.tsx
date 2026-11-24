import { useEffect, useRef, useState } from "react";
import { request, RequestError } from "./api";
import { EmptyState, ErrorState, LoadingState } from "./page-state";
import { Button, Card } from "./ui";

type Mode = "normal" | "delay" | "empty" | "error";
type State = { kind: "idle" | "loading" | "cancelled" } | { kind: "success"; items: string[] } | { kind: "error"; message: string };

export function ApiExample() {
  const active = useRef<AbortController | null>(null);
  const latest = useRef<Mode>("normal");
  const [state, setState] = useState<State>({ kind: "idle" });

  useEffect(() => () => active.current?.abort(), []);

  async function load(mode: Mode) {
    latest.current = mode;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setState({ kind: "loading" });
    try {
      const items = await request<string[]>(`/api/dev/items?mode=${mode}`, { signal: controller.signal });
      if (!controller.signal.aborted) setState({ kind: "success", items });
    } catch (error) {
      if (!controller.signal.aborted) setState({ kind: "error", message: error instanceof RequestError ? error.message : "요청을 처리하지 못했습니다." });
    }
  }

  return <Card>
    <h2 className="text-xl font-semibold">API 화면 상태</h2>
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => void load("normal")}>정상</Button>
      <Button onClick={() => void load("delay")}>지연</Button>
      <Button onClick={() => void load("empty")}>빈 데이터</Button>
      <Button onClick={() => void load("error")}>오류</Button>
      <Button variant="secondary" disabled={state.kind !== "loading"} onClick={() => {
        active.current?.abort();
        setState({ kind: "cancelled" });
      }}>취소</Button>
    </div>
    {state.kind === "loading" && <LoadingState />}
    {state.kind === "error" && <ErrorState message={state.message} retry={() => void load(latest.current)} />}
    {state.kind === "cancelled" && <p role="status">요청을 취소했습니다.</p>}
    {state.kind === "success" && (state.items.length
      ? <ul className="list-disc pl-5">{state.items.map((item) => <li key={item}>{item}</li>)}</ul>
      : <EmptyState />)}
  </Card>;
}
