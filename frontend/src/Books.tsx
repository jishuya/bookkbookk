import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { imageUrl, localDay, preparePhoto, summarize, useBookku, type Book, type Reading } from "./bookku-data";
import { BookSearch, type BookSearchResult } from "./BookSearch";
import { Overlay } from "./Overlay";
import { useFeedback } from "./feedback";
import { homeIcons } from "./home-icons";
import openBookIcon from "./assets/bookku/stat-icon-open-book.webp";
import heartIcon from "../../screen/icon/heart.png";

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
  const today = localDay();
  const attended = data.attendanceDays?.includes(today) ?? days.has(today);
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
        return book ? <Link key={book.id} to={`/books/${book.id}`} state={{ bookStoryFrom: "/books" }} className="bk-book" aria-label={book.title}>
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
  const { toast } = useFeedback();
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const [id] = useState(() => crypto.randomUUID());
  const formId = useId();
  const [cover, setCover] = useState("");
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [isbn, setIsbn] = useState("");
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [pages, setPages] = useState("");

  function selectBook(book: BookSearchResult) {
    setTitle(book.title.slice(0, 150));
    setAuthor(book.author.slice(0, 100));
    setPages(book.pages === null ? "" : String(book.pages));
    setCover("");
    setCoverUrl(book.coverUrl);
    const identifier = (book.isbn ?? "").replace(/[\s-]/g, "").toUpperCase();
    setIsbn(/^(?:\d{9}[0-9X]|\d{13})$/.test(identifier) ? identifier : "");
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
      const saved = await save<{ id: string }>("books", { id, title: fields.get("title"), author: fields.get("author"), pages: Number(fields.get("pages")), cover, coverUrl, isbn });
      const savedId = saved?.id ?? id;
      if (savedId !== id) toast.info("이미 내 책장에 있는 책이에요.");
      if (onSaved) onSaved(savedId);
      else navigate((query.get("next") === "record" ? "/record/" : "/books/") + savedId, { replace: true });
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const submitButton = <button type="submit" form={formId}
    className="bk-button" disabled={busy || uploading}>
    {busy ? "저장 중…" : "책 등록하기"}
  </button>;
  const form = <div className={onClose ? "bk-form" : "bk-card bk-form"}>
    <BookSearch onSelect={selectBook} disabled={busy || uploading} />
    <form id={formId} className="bk-form" onSubmit={submit}>
      <label><span className="overlay-subtitle">책 제목</span><input name="title" required maxLength={150} value={title} onChange={(event) => { setTitle(event.target.value); setIsbn(""); }} /></label>
      <div className={onClose ? "bk-book-form-details" : "contents"}>
        <label><span className="overlay-subtitle">저자</span><input name="author" maxLength={100} value={author} onChange={(event) => { setAuthor(event.target.value); setIsbn(""); }} /></label>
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
  return onClose ? <Overlay backButton size="large" title="새 책 등록하기" onClose={onClose}
    busy={busy || uploading} footer={submitButton}>{form}</Overlay> : form;
}

export function ReadingCard({ record, book, edit = false }: { record: Reading; book?: Book; edit?: boolean }) {
  const [zoom, setZoom] = useState<{ source: string; label: string }>();
  const media = [[record.drawing_id, "그림"], [record.photo_id, "사진"]];
  return <article id={`reading-${record.id}`} className="bk-card bk-reading-card">
    <header><strong>{book?.title}</strong><time dateTime={record.day}>{record.day}</time></header>
    {record.last_page !== null && <p>{record.pages_read}쪽 읽었어요 · 마지막 {record.last_page}쪽</p>}
    {record.text && <p className="bk-note">{record.text}</p>}
    {record.quote && <figure className="bk-reading-quote">
      <figcaption>인상 깊은 글귀</figcaption>
      <blockquote className="bk-note">{record.quote}</blockquote>
    </figure>}
    {record.mood && <p><img className="bk-reading-mood-icon" src={heartIcon} alt="" /> {record.mood}</p>}
    <div className="bk-record-media">{media.map(([id, label]) => id && label && <button key={id} type="button" aria-label={label + " 확대"} onClick={() => setZoom({ source: imageUrl(id), label })}><img loading="lazy" src={imageUrl(id)} alt={label} /></button>)}</div>
    {edit && <Link className="bk-chip" to={`/record/${record.book_id}?edit=${record.id}`}>기록 수정</Link>}
    {zoom && <Overlay title={zoom.label} onClose={() => setZoom(undefined)}><img src={zoom.source} alt={zoom.label} /></Overlay>}
  </article>;
}

export function BookDetail() {
  const { id } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const { data, save } = useBookku();
  const { toast } = useFeedback();
  const [savingFavorite, setSavingFavorite] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const book = data.books.find((item) => item.id === id);
  const close = () => {
    if (state?.bookStoryFrom && window.history.state?.idx > 0) navigate(-1);
    else navigate("/books", { replace: true });
  };
  const records = data.records.filter((record) => record.book_id === id);
  const hasReview = (record: Reading) => record.text || record.quote || record.mood || record.photo_id || record.drawing_id;
  const reviews = records.filter(hasReview);
  const pageRecords = records.filter((record) => !hasReview(record));
  const percent = book ? bookPercent(book) : 0;
  const started = book?.created_at ? localDay(new Date(book.created_at)) : "";

  return <>
    <Overlay backButton title="책 이야기" size="large" className="bk-book-story" historyEntry={false} onClose={close}
      footer={book && <div className="bk-detail-actions">
        <Link className="bk-button" to={`/record/${book.id}?mode=pages`} state={{ fromBookStory: true }}>읽은 쪽수 기록하기</Link>
        <Link className="action-button" to={`/record/${book.id}?mode=reflection`} state={{ fromBookStory: true }}>감상 남기기</Link>
      </div>}>
      {book ? <div className="bk-story-content">
        <div className="bk-detail-cover">
          <BookCover book={book} hideTitle />
          <span className="bk-story-status">{percent}% {book.current_page >= book.total_pages ? "완독" : "읽는 중"}</span>
        </div>
        <section className="bk-card bk-book-summary">
          <span className="bk-story-pages">{book.total_pages}쪽 분량</span>
          <h3>{book.title}</h3>
          {book.author && <p>{book.author}</p>}
          <button className="bk-chip" type="button" aria-pressed={!!book.favorite} disabled={savingFavorite}
            onClick={async () => {
              setSavingFavorite(true);
              try { await save("favorites", { book: book.id, favorite: !book.favorite }); }
              catch (cause) { toast.error((cause as Error).message); }
              finally { setSavingFavorite(false); }
            }}>좋아요</button>
          <div className="bk-story-progress">
            <div className="bk-story-progress-heading">
              <strong><img src={openBookIcon} alt="" /> 독서 진척도</strong>
              <span><b>{book.current_page}</b> / {book.total_pages}쪽 <small>{percent}%</small></span>
            </div>
            <progress aria-label="독서 진행률" value={book.current_page} max={book.total_pages} />
            <div className="bk-story-progress-footer">
              {started && <time dateTime={started}>{started.replaceAll("-", ". ")}. 시작</time>}
              <button className="bk-chip" type="button" onClick={() => setChoosing(true)}><span aria-hidden="true">⇄</span> 대표 책 변경</button>
            </div>
          </div>
        </section>
        <section className="bk-story-reviews">
          <header><h3>독서감상</h3><span>{reviews.length}편 기록됨</span></header>
          {reviews.length ? reviews.map((record) => <ReadingCard key={record.id} record={record} edit />)
            : <div className="bk-story-empty">
              <span aria-hidden="true">❞</span>
              <strong>아직 작성된 독서감상이 없어요</strong>
              <p>마음을 울린 첫 구절을 기록해 보세요 ✨</p>
            </div>}
        </section>
        {pageRecords.length > 0 && <section className="bk-story-reviews">
          <header><h3>읽은 페이지 기록</h3></header>
          {pageRecords.map((record) => <ReadingCard key={record.id} record={record} edit />)}
        </section>}
      </div> : <MissingBook />}
    </Overlay>
    {choosing && <FeaturedBookPicker onClose={() => setChoosing(false)} />}
  </>;
}

export function MissingBook() {
  return <p className="bk-card">책이나 기록을 찾을 수 없어요. <Link className="bk-chip" to="/books">내 책장</Link></p>;
}

export function FeaturedBookPicker({ onClose, initialSlot }: { onClose: () => void; initialSlot?: number }) {
  const { data, save } = useBookku();
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState(initialSlot);
  const nextSlot = featuredSlots.find((slot) => !data.books.some((book) => book.featured_slot === slot));

  async function change(book: Book) {
    const slot = selectedSlot ?? book.featured_slot ?? nextSlot;
    if (!slot || busy) return;
    setBusy(true);
    try { await save("featured", { slot, book: book.featured_slot === slot ? null : book.id }); }
    catch (cause) { toast.error((cause as Error).message); }
    finally { setBusy(false); }
  }

  return <ChooseBook title="대표 책 고르기" className="bk-featured-book-modal"
    onClose={onClose} onPick={(book) => void change(book)} busy={busy} canPickMore={selectedSlot !== undefined || nextSlot !== undefined}
    controls={<label className="bk-featured-slot-select">교체할 자리
      <select value={selectedSlot ?? ""} disabled={busy} onChange={(event) => setSelectedSlot(Number(event.target.value) || undefined)}>
        <option value="">{nextSlot ? "빈 자리 채우기" : "교체할 자리 선택"}</option>
        {featuredSlots.map((slot) => <option key={slot} value={slot}>
          {slot}번 · {data.books.find((book) => book.featured_slot === slot)?.title ?? "빈 자리"}
        </option>)}
      </select>
    </label>} />;
}

export function ChooseBook({ onClose, onPick, busy = false, canPickMore = true, className, controls, title = "오늘 읽은 책 고르기" }: {
  onClose: () => void; onPick?: (book: Book) => void; busy?: boolean; canPickMore?: boolean; title?: string; className?: string; controls?: ReactNode;
}) {
  const { data } = useBookku();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const hasBooks = data.books.length > 0;
  const description = hasBooks
    ? onPick ? "최대 3권까지 고를 수 있어요." : "어떤 책을 읽었나요? 책을 골라 주세요."
    : "오늘 읽은 책을 먼저 등록해요.";
  return <><Overlay backButton={!!onPick} title={title} size={hasBooks ? "default" : "small"} description={description}
    className={[hasBooks && "bk-choose-modal", className].filter(Boolean).join(" ")}
    centerWithin={hasBooks ? ".bk-shell" : undefined}
    onClose={onClose} historyEntry={!!onPick} busy={busy}
    footer={!hasBooks && <button type="button" className="action-button action-primary" onClick={() => setAdding(true)}>＋ 새 책 등록하기</button>}>
    {hasBooks && controls}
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

const readingStatuses = [
  { id: "all", label: "전체" },
  { id: "reading", label: "읽는 중" },
  { id: "complete", label: "완독한 책" },
  { id: "unstarted", label: "시작 전" },
] as const;

function readingStatus(book: Book) {
  if (book.current_page >= book.total_pages) return "complete";
  return book.current_page > 0 ? "reading" : "unstarted";
}

function ReadingBookPicker({ onClose, fromCafe }: { onClose: () => void; fromCafe: boolean }) {
  const { data } = useBookku();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<typeof readingStatuses[number]["id"]>("all");
  const query = search.trim().toLowerCase();
  const groups = { all: data.books, reading: [] as Book[], complete: [] as Book[], unstarted: [] as Book[] };
  for (const book of data.books) groups[readingStatus(book)].push(book);
  const books = groups[filter].filter((book) =>
    book.title.toLowerCase().includes(query) || (book.author ?? "").toLowerCase().includes(query));

  return <>
    <Overlay backButton={fromCafe} kind="sheet" title="오늘 읽은 책 고르기" titleAside={<span className="bk-reading-count">총 {data.books.length}권</span>}
      className="bk-reading-picker" onClose={onClose} historyEntry={false}
      footer={<>
        <button type="button" className="action-button bk-reading-add" onClick={() => setAdding(true)}>
          <span aria-hidden="true">＋</span> {data.books.length ? "내 서재에 없는 새 책 등록하고 기록하기" : "새 책 등록하기"}
        </button>
        <p><span aria-hidden="true">☕</span> 책을 선택하면 오늘 읽은 페이지와 한 줄 생각을 바로 적을 수 있어요.</p>
      </>}>
      <div className="bk-reading-controls">
        <div className="bk-reading-search">
          <span aria-hidden="true">🔍</span>
          <input type="text" inputMode="search" aria-label="책 제목이나 저자 검색"
            placeholder="책 제목이나 저자 검색" value={search} onChange={(event) => setSearch(event.target.value)} />
          <button type="button" aria-label="검색어 지우기" disabled={!search} onClick={() => setSearch("")}>×</button>
        </div>
        <div className="bk-reading-filters" role="group" aria-label="독서 상태">
          {readingStatuses.map(({ id, label }) => <button type="button" className="bk-chip" key={id} aria-pressed={filter === id}
            onClick={() => setFilter(id)}>{label} ({groups[id].length})</button>)}
        </div>
      </div>
      <div className="bk-choose-list bk-reading-list" key={filter + ":" + query}>
        {books.map((book) => {
          const status = readingStatus(book);
          const percent = bookPercent(book);
          return <Link key={book.id} className="bk-choose-book" data-status={status} to={`/record/${book.id}`}>
            <span className="bk-reading-cover" aria-hidden="true"><BookCover book={book} hideTitle /></span>
            <span className="bk-choose-book-info">
              {(book.author || status === "complete") && <span className="bk-reading-meta">
                {status === "complete" && <span>완독</span>}{book.author}
              </span>}
              <strong>{book.title}</strong>
              <span className="bk-reading-progress">
                <progress value={book.current_page} max={book.total_pages} aria-hidden="true" />
                <small>{book.current_page}/{book.total_pages}쪽 <b>({status === "complete" ? "완독 축하!" : `${percent}%`})</b></small>
              </span>
            </span>
            <span className="bk-choose-arrow" aria-hidden="true" />
          </Link>;
        })}
        {!books.length && <p role="status">{data.books.length ? "조건에 맞는 책이 없어요." : "오늘 읽은 책을 먼저 등록해요."}</p>}
      </div>
    </Overlay>
    {adding && <NewBook onClose={() => setAdding(false)} onSaved={(id) => navigate("/record/" + id, { replace: true })} />}
  </>;
}

export function RecordEntry({ background }: { background: ReactNode }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  return <>{state?.fromCafe === true && background}<ReadingBookPicker fromCafe={state?.fromCafe === true} onClose={() => {
    if (state?.fromCafe && window.history.state?.idx > 0) navigate(-1);
    else navigate("/", { replace: true });
  }} /></>;
}
