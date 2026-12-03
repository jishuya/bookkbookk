import { useState } from "react";
import { LoadingState } from "./page-state";
import { request } from "./api";

export type BookSearchResult = {
  title: string;
  author: string;
  publisher: string;
  edition: string;
  format: string;
  isbn: string;
  pages: number | null;
  coverUrl: string | null;
};

export function BookSearch({ onSelect, disabled }: { onSelect: (book: BookSearchResult) => void; disabled: boolean }) {
  const [input, setInput] = useState("");
  const [result, setResult] = useState<{ query: string; page: number; books: BookSearchResult[]; hasMore: boolean }>();
  const [selection, setSelection] = useState<BookSearchResult>();
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  async function search(query: string, page = 1) {
    if (!query || searching) return;
    if (page === 1) {
      setResult(undefined);
      setSelection(undefined);
    }
    setSearching(true);
    setError("");
    try {
      const params = new URLSearchParams({ q: query, page: String(page) });
      const data = await request<{ books: BookSearchResult[]; hasMore: boolean }>(`/api/bookku/books/search?${params}`);
      setResult({ query, page, books: page === 1 ? data.books : [...(result?.books ?? []), ...data.books], hasMore: data.hasMore });
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSearching(false);
    }
  }

  return <form className="bk-form" role="search" onSubmit={(event) => {
    event.preventDefault();
    void search(input.trim());
  }}>
    <label><span className="overlay-subtitle">도서 검색</span><input placeholder="책 제목 또는 ISBN" value={input} maxLength={150} onChange={(event) => setInput(event.target.value)} /></label>
    <button type="submit" className="bk-chip" disabled={disabled || searching || !input.trim()}>책 검색</button>
    {searching && <LoadingState>도서관에서 검색 중…</LoadingState>}
    {error && <p role="alert">{error}</p>}
    {selection && <p role="status">
      {selection.title}을(를) 선택했어요. {selection.pages === null ? "전체 쪽수는 비워둬도 돼요." : "아래에서 책 정보를 확인해 주세요."}
    </p>}
    {result?.books.length === 0 && <p role="status">검색 결과가 없어요. 아래에서 직접 등록할 수 있어요.</p>}
    {!!result?.books.length && <ul className="bk-book-search-results">{result.books.map((book, index) => (
      <li key={index}><button type="button" className="bk-book-search-result" disabled={disabled || searching} onClick={() => {
        onSelect(book);
        setSelection(book);
        setResult(undefined);
      }}>
        {book.coverUrl && <img src={book.coverUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />}
        <span><strong>{book.title}</strong><small>{[book.author, book.publisher, book.edition, book.format, book.isbn].filter(Boolean).join(" · ")}</small></span>
      </button></li>
    ))}</ul>}
    {result?.hasMore && <button type="button" className="bk-chip" disabled={disabled || searching}
      onClick={() => void search(result.query, result.page + 1)}>결과 더 보기</button>}
  </form>;
}
