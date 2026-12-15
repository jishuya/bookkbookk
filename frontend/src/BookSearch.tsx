import { useEffect, useId, useState, type ReactNode } from "react";
import { LoadingState } from "./page-state";
import { request } from "./api";
import openBookIcon from "./assets/bookku/reading/icons/stat-icon-open-book.webp";

export type BookSearchResult = {
  title: string;
  author: string;
  publisher: string;
  publicationYear: string | null;
  edition: string;
  format: string;
  isbn: string;
  pages: number | null;
  coverUrl: string | null;
};

type ProductDetails = { coverUrl: string | null; productUrl: string };
type EditionDetails = { pages: number | null; yes24: ProductDetails | null };
type SearchResults = {
  searchId: symbol;
  query: string;
  page: number;
  books: BookSearchResult[];
  hasMore: boolean;
  products: Record<string, EditionDetails>;
};

const cleanIsbn = (value: string) => value.replace(/[\s-]/g, "").toUpperCase();
const normalize = (value: string) => value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, "");
const workTitle = (title: string) => title.split(/[:：]/u, 1)[0].trim();

function editionType(book: BookSearchResult) {
  const label = `${book.title} ${book.format ?? ""} ${book.edition ?? ""}`;
  if (/큰글자|큰글씨/u.test(label)) return "큰글자책";
  if (/전자책|e-?book|EPUB/iu.test(label)) return "전자책";
  if (/오디오북|audiobook/iu.test(label)) return "오디오북";
  if (/특별판|리커버/u.test(label)) return "특별판";
  return "";
}

function groupEditions(books: BookSearchResult[], query: string) {
  const byIsbn = new Set<string>();
  const groups = new Map<string, BookSearchResult[]>();
  const byIdentifier = /^(?:\d{9}[\dX]|\d{13})$/.test(cleanIsbn(query));

  books.forEach((book, index) => {
    const isbn = cleanIsbn(book.isbn ?? "");
    if (isbn && byIsbn.has(isbn)) return;
    if (isbn) byIsbn.add(isbn);

    const title = normalize(workTitle(book.title));
    const author = normalize(book.author.replace(/^(?:지은이|글쓴이|저자)\s*[:：]\s*/u, ""));
    const key = byIdentifier || !author ? `result:${isbn || index}` : `work:${JSON.stringify([title, author])}`;
    const group = groups.get(key) ?? [];
    group.push(book);
    groups.set(key, group);
  });

  const match = normalize(query);
  return [...groups].sort(([, first], [, second]) =>
    Number(normalize(workTitle(second[0].title)) === match) - Number(normalize(workTitle(first[0].title)) === match),
  );
}

function rankEditions(books: BookSearchResult[], products: SearchResults["products"]) {
  const score = (book: BookSearchResult) => {
    const product = products[cleanIsbn(book.isbn ?? "")];
    const cover = !!(book.coverUrl || product?.yes24?.coverUrl);
    const pages = (book.pages ?? product?.pages) != null;
    const type = editionType(book);
    const format = /^(?:큰글자책|전자책|오디오북)$/.test(type) ? 0 : 4;
    return format + (cover ? 1 : 0) + (pages ? 2 : 0) - (type === "특별판" ? 0.5 : 0);
  };
  return [...books].sort((first, second) => score(second) - score(first));
}

function EditionRow({ book, product, title, alternative = false, disabled, onSelect }: {
  book: BookSearchResult;
  product?: EditionDetails;
  title?: string;
  alternative?: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const cover = book.coverUrl || product?.yes24?.coverUrl;
  const pages = book.pages ?? product?.pages;
  const name = alternative ? book.publisher || book.title : title ?? book.title;
  const subtitle = alternative && book.publisher ? book.title.split(/[:：]/u)[1]?.trim() : undefined;
  const type = editionType(book) || book.format;
  return <div>
    <button type="button" className="bk-book-search-result" disabled={disabled} onClick={onSelect}>
      {cover && <img key={cover} src={cover} alt="" loading="lazy" referrerPolicy="no-referrer"
        onError={(event) => { event.currentTarget.hidden = true; }} />}
      <span><strong>{name}</strong><small>{[
        alternative ? type || subtitle : book.author,
        !alternative && book.publisher, book.publicationYear && `${book.publicationYear}년`,
        book.edition, !alternative && type,
        pages && `${pages}쪽`, (!title || alternative) && book.isbn,
      ].filter(Boolean).join(" · ")}</small></span>
    </button>
    {product?.yes24 && (product.pages != null || (!book.coverUrl && cover)) &&
      <a className="bk-book-search-source" href={product.yes24.productUrl} target="_blank" rel="noreferrer">도서 정보 제공 · 예스24</a>}
  </div>;
}

export function BookSearch({ onSelect, disabled }: { onSelect: (book: BookSearchResult) => void; disabled: boolean }) {
  const searchInputId = useId();
  const [input, setInput] = useState("");
  const [result, setResult] = useState<SearchResults>();
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  async function search(query: string, page = 1) {
    if (!query || searching) return;
    if (page === 1) setResult(undefined);
    setSearching(true);
    setError("");
    try {
      const params = new URLSearchParams({ q: query, page: String(page) });
      const data = await request<{ books: BookSearchResult[]; hasMore: boolean }>(`/api/bookku/books/search?${params}`);
      const next: SearchResults = {
        searchId: page === 1 ? Symbol() : result?.searchId ?? Symbol(),
        query, page, books: page === 1 ? data.books : [...(result?.books ?? []), ...data.books],
        hasMore: data.hasMore, products: {},
      };
      setResult((current) => page === 1 ? next : { ...next, products: current?.products ?? {} });
      if (page === 1) {
        const firstGroup = groupEditions(next.books, query)[0]?.[1] ?? [];
        if (firstGroup.length > 1) {
          const ranked = rankEditions(firstGroup, {}).filter((book) => /^\d{13}$/.test(cleanIsbn(book.isbn ?? "")));
          const [first, ...rest] = ranked;
          const second = rest.find((book) => book.publisher !== first?.publisher && editionType(book) === editionType(first)) ?? rest[0];
          const candidates = [first, second].filter((book) => book !== undefined);
          void Promise.allSettled(candidates.map(async (book) => {
            const isbn = cleanIsbn(book.isbn);
            const params = new URLSearchParams({ isbn, ...(!book.coverUrl && { cover: "yes" }) });
            const details = await request<BookDetails>(`/api/bookku/books/details?${params}`);
            return [isbn, details] as const;
          })).then((lookups) => {
            const products = Object.fromEntries(lookups.flatMap((lookup) =>
              lookup.status === "fulfilled" && lookup.value[1] ? [[lookup.value[0], lookup.value[1]]] : [],
            ));
            setResult((current) => current?.searchId === next.searchId ? { ...current, products } : current);
          });
        }
      }
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSearching(false);
    }
  }

  return <form className="bk-form bk-book-search" role="search" aria-label="도서 검색" onSubmit={(event) => {
    event.preventDefault();
    void search(input.trim());
  }}>
    <div className="bk-book-search-controls">
      <label htmlFor={searchInputId}>
        <span className="bk-book-search-label-icon"><img src={openBookIcon} alt="" /></span>
        도서 검색
      </label>
      <div className="bk-book-search-bar">
        <input id={searchInputId} placeholder="책 제목 또는 ISBN" value={input} maxLength={150}
          onChange={(event) => setInput(event.target.value)} />
        <button type="submit" disabled={disabled || searching || !input.trim()}>
          <span className="bk-book-search-glass" aria-hidden="true" />검색
        </button>
      </div>
    </div>
    {searching && <LoadingState>도서관에서 검색 중…</LoadingState>}
    {error && <p role="alert">{error}</p>}
    {result?.books.length === 0 && <p role="status">검색 결과가 없어요. 아래에서 직접 등록할 수 있어요.</p>}
    {!!result?.books.length && <ul className="bk-book-search-results">{groupEditions(result.books, result.query).map(([key, group]) => {
      const { products } = result;
      const [representative, ...alternatives] = rankEditions(group, products);
      function row(book: BookSearchResult, title?: string, alternative = false) {
        return <EditionRow book={book} product={products[cleanIsbn(book.isbn ?? "")]} title={title} alternative={alternative}
          disabled={disabled || searching} onSelect={() => { onSelect({ ...book, pages: book.pages ?? products[cleanIsbn(book.isbn ?? "")]?.pages ?? null }); setResult(undefined); }} />;
      }
      return <li key={key} className="bk-book-search-card">
        {row(representative, alternatives.length ? workTitle(representative.title) : undefined)}
        {!!alternatives.length && <details className="bk-book-search-editions">
          <summary>
            <span className="bk-book-search-editions-icon" aria-hidden="true" />
            <span className="bk-book-search-editions-show">판본 보기</span>
            <span className="bk-book-search-editions-hide">판본 접기</span>
            <span className="bk-book-search-editions-count">{group.length}종</span>
          </summary>
          <ul className="bk-book-search-edition-list">{alternatives.map((book) => <li key={book.isbn || JSON.stringify(book)}>
            {row(book, undefined, true)}
          </li>)}</ul>
        </details>}
      </li>;
    })}</ul>}
    {result?.hasMore && <button type="button" className="bk-chip" disabled={disabled || searching}
      onClick={() => void search(result.query, result.page + 1)}>결과 더 보기</button>}
  </form>;
}

type BookDetails = EditionDetails & {
  publicationDate: string | null;
  description: string | null;
};

const descriptionEntities: Record<string, string> = {
  amp: "&", apos: "'", gt: ">", lt: "<", nbsp: "\u00a0", quot: '"',
};

function decodeBookDescription(value: string) {
  return value.replace(/&(amp|apos|gt|lt|nbsp|quot|#(?:\d+|x[\da-f]+));/gi, (entity, token: string) => {
    const code = token.toLowerCase();
    if (!code.startsWith("#")) return descriptionEntities[code];
    const point = code.startsWith("#x") ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
      ? String.fromCodePoint(point) : entity;
  });
}

export function useLibraryBookDetails(isbn: string | null, showAlternateCover = false, onPages?: (pages: number | null) => void) {
  const [result, setResult] = useState<{ isbn: string; details?: BookDetails; failed?: boolean }>();

  useEffect(() => {
    if (!isbn) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ isbn, ...(showAlternateCover && { cover: "yes" }), ...(!onPages && { pages: "no" }) });
    request<BookDetails>(`/api/bookku/books/details?${params}`, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setResult({ isbn, details: data });
        onPages?.(data?.pages ?? null);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setResult({ isbn, failed: true });
        onPages?.(null);
      });
    return () => controller.abort();
  }, [isbn, onPages, showAlternateCover]);
  const current = result?.isbn === isbn ? result : undefined;
  const description = current?.details?.description?.trim();
  return { isbn, showAlternateCover, details: current?.details, failed: current?.failed,
    introduction: description && decodeBookDescription(description) };
}

type LibraryRegistration = { coverUrl: string | null; publicationYear: string | null; coverActions: (hasCover: boolean) => ReactNode };

export function LibraryBookDetails({ isbn, showAlternateCover, registration, onPages }: {
  isbn: string;
  showAlternateCover?: boolean;
  onPages?: (pages: number | null) => void;
  registration: LibraryRegistration;
}) {
  const library = useLibraryBookDetails(isbn, showAlternateCover, onPages);
  return <LibraryBookDetailsContent {...library} registration={registration} />;
}

export function BookIntroduction({ description }: { description: string }) {
  return <details className="bk-book-introduction">
    <summary className="bk-story-book-info-row">
      <span className="bk-story-date-label">책 소개</span>
      <span className="bk-story-book-info-box">
        <span className="bk-story-introduction-text">{description}</span>
      </span>
    </summary>
  </details>;
}

export function LibraryBookDetailsContent({ isbn, showAlternateCover, details, failed, introduction, publisher, registration }:
  ReturnType<typeof useLibraryBookDetails> & { publisher?: string | null; registration?: LibraryRegistration }) {

  const publicationDate = details?.publicationDate || registration?.publicationYear;
  const published = publicationDate && <time dateTime={publicationDate}>
    {publicationDate.length === 4 ? `${publicationDate}년` : publicationDate}
  </time>;
  const product = details?.yes24;
  const alternateCover = showAlternateCover && !registration?.coverUrl ? product?.coverUrl : null;
  const coverUrl = registration?.coverUrl || alternateCover;
  const cover = coverUrl && <img key={coverUrl} className="bk-preview-image" src={coverUrl}
    alt={registration?.coverUrl ? "책 표지 미리보기" : "예스24 책 표지"} referrerPolicy="no-referrer"
    onError={(event) => { event.currentTarget.hidden = true; }} />;
  const description = registration && introduction && <div className="bk-book-introduction">
    <p>{introduction}</p>
    <small>출처 · 도서관 정보나루</small>
  </div>;

  const coverCredit = product && alternateCover &&
    <a className="bk-registration-cover-credit" href={product.productUrl} target="_blank" rel="noreferrer"
      aria-label="예스24 표지 출처">예스24</a>;

  return <div className="bk-library-book-details">
    {registration && published && <dl className="bk-registration-publication">
      <div>
        <dt className="overlay-subtitle">{publicationDate?.length === 4 ? "출판연도" : "출판일"}</dt>
        <dd className="bk-registration-publication-value">{published}</dd>
      </div>
    </dl>}
    {(registration || cover || description) && <div className="bk-registration-preview" data-with-cover={!!cover && !!description}>
      {registration && <strong className="overlay-subtitle bk-registration-preview-title">책 표지</strong>}
      {cover && <div className="bk-registration-cover">{cover}{coverCredit}</div>}
      {description}
      {registration?.coverActions(!!cover)}
    </div>}
    {!registration && publisher && <p className="bk-story-book-info-row">
      <span className="bk-story-date-label">출판사</span><span>{publisher}</span>
    </p>}
    {isbn && !details && !failed && <p role="status">책 정보를 불러오는 중…</p>}
    {failed && <p role="status">도서관 상세 정보를 불러오지 못했어요.</p>}
  </div>;
}
