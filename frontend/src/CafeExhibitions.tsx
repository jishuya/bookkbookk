import { useEffect, useState } from "react";
import { LoadingState } from "./page-state";
import { Overlay } from "./Overlay";
import { request } from "./api";
import { localDay } from "./bookku-data";

type Exhibition = {
  id: string;
  archived_at: string;
  books: { title: string; author: string; reason: string }[];
};
type ExhibitionPage = { exhibitions: Exhibition[]; next: string | null };

export function PastExhibitions({ onClose }: { onClose: () => void }) {
  const [exhibitions, setExhibitions] = useState<Exhibition[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [load, setLoad] = useState<{ before: string | null }>({ before: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const query = load.before ? `?before=${encodeURIComponent(load.before)}` : "";
    request<ExhibitionPage>(`/api/bookku/exhibitions${query}`, { signal: controller.signal })
      .then((page) => {
        setExhibitions((previous) => load.before ? [...previous, ...page.exhibitions] : page.exhibitions);
        setNext(page.next);
      })
      .catch((cause: Error) => { if (!controller.signal.aborted) setError(cause.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [load]);

  function loadPage(before: string | null) {
    setLoading(true);
    setError("");
    setLoad({ before });
  }

  return <Overlay title="지난 전시" size="large" onClose={onClose}>
    <div className="bk-cafe-exhibitions">
      {exhibitions.map((exhibition) => <details className="bk-card" key={exhibition.id}>
        <summary><strong>{localDay(new Date(exhibition.archived_at))}</strong> · {exhibition.books.map((book) => book.title).join(", ")}</summary>
        <ul>
          {exhibition.books.map((book, index) => <li key={index}>
            <strong>{book.title}</strong>{book.author && <small> · {book.author}</small>}
            {book.reason && <p>{book.reason}</p>}
          </li>)}
        </ul>
      </details>)}
      {loading && <LoadingState>지난 전시를 불러오고 있어요.</LoadingState>}
      {error && <p role="alert">{error} <button className="action-button" type="button" onClick={() => loadPage(load.before)}>다시 시도</button></p>}
      {!loading && !error && (next
        ? <button className="action-button" type="button" onClick={() => loadPage(next)}>이전 전시 더 보기</button>
        : exhibitions.length === 0 && <p>전시한 책을 바꾸면 이전 전시가 여기에 저장돼요.</p>)}
    </div>
  </Overlay>;
}
