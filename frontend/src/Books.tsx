import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { imageUrl, localDay, preparePhoto, summarize, useBookku, type Book, type Reading } from "./bookku-data";
import { BookSearch, type BookSearchResult } from "./BookSearch";
import { Overlay } from "./Overlay";
import { useFeedback } from "./feedback";
import { homeIcons } from "./home-icons";
import openBookIcon from "./assets/bookku/stat-icon-open-book.webp";

export const bookPercent = (book: Book) => Math.round(book.current_page / book.total_pages * 100);
export const featuredSlots = [1, 2, 3];

export function BookCover({ book, fallbackArt, hideTitle = false }: { book: Book; fallbackArt?: string; hideTitle?: boolean }) {
  const progress = bookPercent(book);
  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  const url = [book.cover_id ? imageUrl(book.cover_id) : undefined, book.cover_url, fallbackArt]
    .find((source) => source && !failedUrls.includes(source));
  if (!url) return <div className="bk-cover bk-cover-placeholder" style={{ background: `linear-gradient(0deg,#ffc993 ${progress}%,#fff1d3 ${progress}%)` }}>
    <span aria-hidden="true">📖</span>{!hideTitle && <strong>{book.title}</strong>}
  </div>;
  return <div className="bk-cover">
    <img src={url} alt="" className="bk-cover-muted" referrerPolicy="no-referrer" onError={() => setFailedUrls((failed) => [...failed, url])} />
    <img src={url} alt="" referrerPolicy="no-referrer" className="bk-cover-color" style={{ clipPath: `inset(${100 - progress}% 0 0)` }} />
    {!hideTitle && <strong>{book.title}</strong>}
  </div>;
}

export function BookStats({ home = false }: { home?: boolean }) {
  const { data } = useBookku();
  const { days, pages, completed } = summarize(data);
  const attended = days.has(localDay());
  const [attendanceIcon, pagesIcon, starIcon] = homeIcons.stats;
  const values = home
    ? [[attendanceIcon, "오늘 출석", attended ? "완료" : "아직"], [pagesIcon, "읽은 페이지", pages.toLocaleString("ko-KR") + " p"], [starIcon, "완독한 책", completed.toLocaleString("ko-KR") + " 권"]]
    : [[pagesIcon, "누적 페이지", pages + " p"], [openBookIcon, "읽는 중", (data.books.length - completed) + " 권"], [starIcon, "완독한 책", completed + " 권"]];
  return <div className="bk-stats bk-book-stats">{values.map(([icon, label, value]) =>
    <div key={label}>
      <img className="bk-stat-icon" alt="" src={icon} />
      <div>{label}<strong>{home && label === "오늘 출석" && attended
        ? <span className="bk-home-attended" role="img" aria-label={value}>✓</span>
        : value}</strong></div>
    </div>)}</div>;
}

const booksPerShelfPage = 9;

export function Bookshelf() {
  const { data } = useBookku();
  const [filter, setFilter] = useState("전체");
  const [page, setPage] = useState(0);
  const [adding, setAdding] = useState(false);
  const books = data.books.filter((book) => filter === "전체" || (filter === "완독") === (book.current_page === book.total_pages));
  const max = filter === "전체"
    ? Math.floor(books.length / booksPerShelfPage)
    : Math.max(0, Math.ceil(books.length / booksPerShelfPage) - 1);
  const current = Math.min(max, page);
  const visibleBooks = books.slice(current * booksPerShelfPage, (current + 1) * booksPerShelfPage);
  return <>
    <BookStats />
    <div className="bk-tabs bk-bookshelf-tabs" role="group" aria-label="책장 필터">
      <span className="bk-bookshelf-tabs-accent" aria-hidden="true" />
      {["전체", "읽는 중", "완독"].map((name) =>
      <button type="button" key={name} aria-pressed={filter === name} onClick={() => { setFilter(name); setPage(0); }}>{name}</button>)}</div>
    <div className="bk-shelf-frame"><div className="bk-shelf">
      <div className="bk-book-grid">{Array.from({ length: booksPerShelfPage }, (_, index) => {
        const book = visibleBooks[index];
        return book ? <Link key={book.id} to={`/books/${book.id}`} className="bk-book" aria-label={book.title}>
          <BookCover book={book} hideTitle />
          <span className="bk-shelf-progress">
            <span>{book.current_page} / {book.total_pages}쪽</span>
            <span aria-hidden="true">·</span>
            <strong>{bookPercent(book)}%</strong>
          </span>
        </Link> : <button key={`empty-${index}`} type="button" className="bk-home-add bk-book-rest" onClick={() => setAdding(true)} aria-label={`${index + 1}번 빈 칸에 책 추가`}>
          <span aria-hidden="true">+</span><span className="bk-home-add-label">책 추가</span>
        </button>;
      })}</div>
    </div></div>
    <div className="bk-pager bk-bookshelf-pager" role="group" aria-label="책장 페이지 이동">
      {max > 0 && <button type="button" className="bk-round" disabled={!current} onClick={() => setPage(current - 1)} aria-label="이전 책장" />}
      <span aria-live="polite">{current + 1} / {max + 1}</span>
      {max > 0 && <button type="button" className="bk-round" disabled={current === max} onClick={() => setPage(current + 1)} aria-label="다음 책장" />}
    </div>
    {adding && <NewBook onClose={() => setAdding(false)} onSaved={() => {
      setFilter("전체");
      setPage(0);
      setAdding(false);
    }} />}
  </>;
}

export function NewBook({ onClose, onSaved }: { onClose?: () => void; onSaved?: (id: string) => void } = {}) {
  const { save } = useBookku();
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const [id] = useState(() => crypto.randomUUID());
  const formId = useId();
  const [cover, setCover] = useState("");
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [pages, setPages] = useState("");

  function selectBook(book: BookSearchResult) {
    setTitle(book.title.slice(0, 150));
    setAuthor(book.author.slice(0, 100));
    setPages(book.pages === null ? "" : String(book.pages));
    setCover("");
    setCoverUrl(book.coverUrl);
  }
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || uploading) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await save("books", { id, title: fields.get("title"), author: fields.get("author"), pages: Number(fields.get("pages")), cover, coverUrl });
      if (onSaved) onSaved(id);
      else navigate((query.get("next") === "record" ? "/record/" : "/books/") + id, { replace: true });
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const submitButton = <button type="submit" form={formId}
    className={onClose ? "bk-button overlay-large-action" : "bk-button"} disabled={busy || uploading}>
    {busy ? "저장 중…" : "책 등록하기"}
  </button>;
  const form = <div className={onClose ? "bk-form" : "bk-card bk-form"}>
    <BookSearch onSelect={selectBook} disabled={busy || uploading} />
    <form id={formId} className="bk-form" onSubmit={submit}>
      <label><span className="overlay-subtitle">책 제목</span><input name="title" required maxLength={150} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <div className={onClose ? "bk-book-form-details" : "contents"}>
        <label><span className="overlay-subtitle">저자</span><input name="author" maxLength={100} value={author} onChange={(event) => setAuthor(event.target.value)} /></label>
        <label><span className="overlay-subtitle">전체 쪽수</span><input name="pages" type="number" inputMode="numeric" min={1} max={100000} required value={pages} onChange={(event) => setPages(event.target.value)} /></label>
      </div>
      <label><span className="overlay-subtitle">책 표지</span><input type="file" accept="image/*" disabled={uploading || busy} onChange={async (event) => {
        const file = event.currentTarget.files?.[0];
        if (!file) return;
        event.currentTarget.value = "";
        setUploading(true);
        setError("");
        try { setCover(await preparePhoto(file)); } catch (cause) { setError((cause as Error).message); }
        finally { setUploading(false); }
      }} /></label>
      {(cover || coverUrl) && <><img key={cover || coverUrl} className="bk-preview-image" src={cover || coverUrl || undefined}
        alt="책 표지 미리보기" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />
        <button type="button" className="bk-chip" disabled={busy || uploading} onClick={() => { setCover(""); setCoverUrl(null); }}>표지 지우기</button></>}
      {error && <p role="alert">{error}</p>}
      {!onClose && submitButton}
    </form>
  </div>;
  return onClose ? <Overlay size="large" title="새 책 등록하기" onClose={onClose}
    busy={busy || uploading} footer={submitButton}>{form}</Overlay> : form;
}

export function ReadingCard({ record, book, edit = false }: { record: Reading; book?: Book; edit?: boolean }) {
  const [zoom, setZoom] = useState<{ source: string; label: string }>();
  const media = [[record.drawing_id, "그림"], [record.photo_id, "사진"]];
  return <article className="bk-card bk-reading-card">
    <header><strong>{book?.title}</strong><time dateTime={record.day}>{record.day}</time></header>
    {record.last_page !== null && <p>{record.pages_read}쪽 읽었어요 · 마지막 {record.last_page}쪽</p>}
    {record.text && <p className="bk-note">{record.text}</p>}
    {record.mood && <p>♡ {record.mood}</p>}
    <div className="bk-record-media">{media.map(([id, label]) => id && label && <button key={id} type="button" aria-label={label + " 확대"} onClick={() => setZoom({ source: imageUrl(id), label })}><img loading="lazy" src={imageUrl(id)} alt={label} /></button>)}</div>
    {edit && <Link className="bk-chip" to={`/record/${record.book_id}?edit=${record.id}`}>기록 수정</Link>}
    {zoom && <Overlay title={zoom.label} onClose={() => setZoom(undefined)}><img src={zoom.source} alt={zoom.label} /></Overlay>}
  </article>;
}

export function BookDetail() {
  const { id } = useParams();
  const { data } = useBookku();
  const [choosing, setChoosing] = useState(false);
  const book = data.books.find((item) => item.id === id);
  if (!book) return <MissingBook />;
  const records = data.records.filter((record) => record.book_id === book.id);
  return <>
    <div className="bk-detail-cover"><BookCover book={book} /><span className="bk-coin">{bookPercent(book)}%</span></div>
    <section className="bk-card bk-book-summary"><h2>{book.title}</h2>{book.author && <p>{book.author}</p>}
      <p>읽은 쪽수 <strong>{book.current_page} / {book.total_pages}쪽</strong></p>
      <progress aria-label="독서 진행률" value={book.current_page} max={book.total_pages} />
      <p>시작한 날 {new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium" }).format(new Date(book.created_at))}</p>
      <button className="bk-chip" type="button" onClick={() => setChoosing(true)}>대표 책 변경</button>
    </section>
    <section className="bk-section"><h2>이 책에 남긴 이야기</h2>{records.length ? records.map((record) => <ReadingCard key={record.id} record={record} edit />) : <p className="bk-card">아직 남긴 이야기가 없어요.</p>}</section>
    <Link className="bk-button" to={`/record/${book.id}?mode=pages`}>📖 오늘 읽은 페이지 기록하기</Link>
    <Link className="bk-button bk-button-light" to={`/record/${book.id}?mode=thoughts`}>✏️ 독서 감상 남기기</Link>
    {choosing && <FeaturedBookPicker onClose={() => setChoosing(false)} />}
  </>;
}

export function MissingBook() {
  return <p className="bk-card">책이나 기록을 찾을 수 없어요. <Link className="bk-chip" to="/books">내 책장</Link></p>;
}

export function FeaturedBookPicker({ onClose }: { onClose: () => void }) {
  const { data, save } = useBookku();
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const nextSlot = featuredSlots.find((slot) => !data.books.some((book) => book.featured_slot === slot));

  async function change(book: Book) {
    const slot = book.featured_slot ?? nextSlot;
    if (!slot || busy) return;
    setBusy(true);
    try { await save("featured", { slot, book: book.featured_slot ? null : book.id }); }
    catch (cause) { toast.error((cause as Error).message); }
    finally { setBusy(false); }
  }

  return <ChooseBook title="대표 책 고르기" className="bk-featured-book-modal"
    onClose={onClose} onPick={(book) => void change(book)} busy={busy} canPickMore={nextSlot !== undefined} />;
}

export function ChooseBook({ onClose, onPick, busy = false, canPickMore = true, className, title = "오늘 읽은 책 고르기" }: {
  onClose: () => void; onPick?: (book: Book) => void; busy?: boolean; canPickMore?: boolean; title?: string; className?: string;
}) {
  const { data } = useBookku();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const hasBooks = data.books.length > 0;
  const description = hasBooks
    ? onPick ? "최대 3권까지 고를 수 있어요." : "어떤 책을 읽었나요? 책을 골라 주세요."
    : "오늘 읽은 책을 먼저 등록해요.";
  return <><Overlay title={title} size={hasBooks ? "default" : "small"} description={description}
    className={[hasBooks && "bk-choose-modal", className].filter(Boolean).join(" ")}
    centerWithin={hasBooks ? ".bk-shell" : undefined}
    onClose={onClose} historyEntry={!!onPick} busy={busy}
    footer={!hasBooks && <button type="button" className="overlay-small-action" onClick={() => setAdding(true)}>＋ 새 책 등록하기</button>}>
    {hasBooks && <div className="bk-choose-list">
      {data.books.map((book) => {
        const slot = book.featured_slot;
        const content = <>
          <BookCover book={book} hideTitle />
          <span className="bk-choose-book-info">
            <strong>{book.title}</strong>
            <small>{book.current_page}/{book.total_pages}쪽 · {bookPercent(book)}%</small>
          </span>
          {onPick ? <span className="bk-choose-slot" aria-hidden={!slot} aria-label={slot ? `진열 ${slot}번` : undefined}>{slot}</span>
            : <span className="bk-choose-arrow" aria-hidden="true" />}
        </>;
        return onPick ? <button className="bk-choose-book" type="button" key={book.id} aria-pressed={!!slot}
          disabled={busy || (!slot && !canPickMore)} onClick={() => onPick(book)}>{content}</button>
          : <Link className="bk-choose-book" key={book.id} to={`/record/${book.id}`} replace>{content}</Link>;
      })}
    </div>}
  </Overlay>
    {adding && <NewBook onClose={() => setAdding(false)} onSaved={(id) => navigate((onPick ? "/books/" : "/record/") + id, { replace: true })} />}
  </>;
}

export function RecordEntry({ background }: { background: ReactNode }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  return <>{state?.fromCafe === true && background}<ChooseBook onClose={() => {
    if (state?.fromCafe && window.history.state?.idx > 0) navigate(-1);
    else navigate("/", { replace: true });
  }} /></>;
}
