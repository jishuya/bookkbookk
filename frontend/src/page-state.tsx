import { Component, useEffect, useState, type ReactNode } from "react";
import { Button, Spinner } from "./ui";

export function LoadingState({ children = "불러오는 중…", className = "", hideLabel = false }: {
  children?: ReactNode;
  className?: string;
  hideLabel?: boolean;
}) {
  return <p role="status" className={`bk-loading-state ${className}`}>
    <Spinner />
    <span className={hideLabel ? "sr-only" : undefined}>{children}</span>
  </p>;
}

export function EmptyState() {
  return <p role="status" className="text-muted">표시할 데이터가 없습니다.</p>;
}

export function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return <div role="alert" className="space-y-3">
    <p>{message}</p><Button variant="secondary" onClick={retry}>다시 시도</Button>
  </div>;
}

export function OfflineNotice() {
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    update();
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return offline ? <p role="status" className="rounded-control border border-line bg-subtle p-3">기기가 오프라인 상태입니다.</p> : null;
}

export class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <ErrorState message="화면을 불러오지 못했습니다." retry={() => window.location.reload()} />
      : this.props.children;
  }
}
