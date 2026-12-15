import { Button } from "./ui";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { findReflectionTags, hasReflection, imageUrl, isBookCompleted, localDay, maximumBookPages, preparePhoto, readingPhotoIds, readingStatus, shiftMonth, summarize, useBookku, type Book, type Reading } from "./bookku-data";
import { BookIntroduction, BookSearch, LibraryBookDetails, LibraryBookDetailsContent, useLibraryBookDetails, type BookSearchResult } from "./BookSearch";
import { Overlay } from "./Overlay";
import { MediaCarousel } from "./MediaCarousel";
import { readingMoodImage } from "./reading-moods";
import { useFeedback } from "./feedback";
import { homeIcons } from "./home-icons";
import openBookIcon from "./assets/bookku/reading/icons/stat-icon-open-book.webp";
import pencilIcon from "./assets/bookku/reading/icons/home-icon-pencil.webp";
import journalIcon from "./assets/bookku/reading/icons/home-icon-journal.webp";
import trashIcon from "./assets/bookku/reading/icons/trash.png";

const conceptCoverImages = import.meta.glob<string>("../../design/concepts/*/*-cover.{png,webp}", {
  eager: true, import: "default", query: "?url",
});
const conceptSpineImages = import.meta.glob<string>("../../design/concepts/*/*-spine.{png,webp}", {
  eager: true, import: "default", query: "?url",
});
const conceptBindings = Object.keys(conceptCoverImages).sort().map((path) => ({
  cover: conceptCoverImages[path],
  spine: conceptSpineImages[path.replace(/-cover(?=\.)/, "-spine")] ?? conceptCoverImages[path],
}));

export const bookPercent = (book: Book, page = book.current_page) =>
  book.total_pages === null ? null : page >= book.total_pages ? 100 : Math.min(99, Math.round(page / book.total_pages * 100));
const bookPageLabel = (book: Book) => book.total_pages === null
  ? `${book.current_page}쪽 읽음`
  : `${book.current_page} / ${book.total_pages}쪽`;
export const featuredSlots = [1, 2, 3, 4, 5, 6];

export function BookCover({ book, hideTitle = false, spine = false, previewPercent }: {
  book: Book; hideTitle?: boolean; spine?: boolean; previewPercent?: number;
}) {
  const progress = previewPercent ?? bookPercent(book) ?? 100;
  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  const url = [book.cover_id ? imageUrl(book.cover_id) : undefined, book.cover_url]
    .find((source) => source && !failedUrls.includes(source));
  const markFailed = (source: string) => setFailedUrls((failed) => [...failed, source]);
  // Derive a stable selection so the same book has matching art on every screen.
  let index = 0;
  for (const character of book.id) index = (index * 31 + character.charCodeAt(0)) % conceptBindings.length;
  const sample = conceptBindings[index];
  if (spine) {
    return <img src={url ?? sample.spine} alt="" loading="lazy"
      className={url ? "bk-home-spine-cover" : "bk-home-spine-cover bk-home-spine-sample"}
      referrerPolicy="no-referrer" onError={url ? () => markFailed(url) : undefined} />;
  }
  const source = url ?? sample.cover;
  const showProgress = !!url || previewPercent !== undefined;
  return <div className={url ? "bk-cover" : "bk-cover bk-sample-cover"}>
    <img src={source} alt="" className={showProgress ? "bk-cover-muted" : undefined}
      referrerPolicy="no-referrer" onError={url ? () => markFailed(url) : undefined} />
    {showProgress && <img src={source} alt="" referrerPolicy="no-referrer" className="bk-cover-color"
      style={{ clipPath: `inset(${100 - progress}% 0 0)` }} />}
    {(!url || !hideTitle) && <strong aria-hidden={hideTitle || undefined}>{book.title}</strong>}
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
        ? <span className="bk-home-attended">{value}<span aria-hidden="true">✦</span></span>
        : value}</strong></div>
    </div>)}</div>;
}

const booksPerShelfPage = 9;

export function Bookshelf() {
  const { data } = useBookku();
  const { removing, removeBook } = useBookRemoval();
  const [filter, setFilter] = useState("전체");
  const [page, setPage] = useState(0);
  const [adding, setAdding] = useState(false);
  const books = data.books.filter((book) => filter === "전체" || (filter === "완독") === isBookCompleted(book));
  const max = Math.floor(books.length / booksPerShelfPage);
  const current = Math.min(max, page);
  const firstBook = current * booksPerShelfPage - 1;
  return <>
    <BookStats />
    <div className="bk-tabs bk-bookshelf-tabs" role="group" aria-label="책장 필터">
      <span className="bk-bookshelf-tabs-accent" aria-hidden="true" />
      {["전체", "읽는 중", "완독"].map((name) =>
        <button type="button" key={name} aria-pressed={filter === name} onClick={() => { setFilter(name); setPage(0); }}>{name}</button>)}
    </div>
    <div className="bk-shelf-frame"><div className="bk-shelf">
      <div className="bk-book-grid">{Array.from({ length: booksPerShelfPage }, (_, index) => {
        const book = books[firstBook + index];
        return book ? <div className="bk-shelf-book-slot" key={book.id}>
          <div className="bk-shelf-cover-slot">
            <Link to={`/books/${book.id}`} state={{ bookStoryFrom: "/books" }} className="bk-book" aria-label={book.title}>
              <BookCover book={book} hideTitle />
            </Link>
            <button className="bk-shelf-remove" type="button" aria-label={`${book.title} 삭제하기`}
              disabled={removing} onClick={() => void removeBook(book)}><span aria-hidden="true">×</span></button>
          </div>
          {book.total_pages !== null && <strong className="bk-shelf-percent">{bookPercent(book)}%</strong>}
          <span className="bk-shelf-progress">{bookPageLabel(book)}</span>
        </div> : <button key={`empty-${index}`} type="button" className="bk-home-add bk-book-rest" onClick={() => setAdding(true)} aria-label={`${index + 1}번 빈 칸에 책 추가`}>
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
  const [hasSelectedBook, setHasSelectedBook] = useState(false);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [coverPhoto, setCoverPhoto] = useState<string | null>(null);
  const [preparingCover, setPreparingCover] = useState(false);
  const coverInput = useRef<HTMLInputElement>(null);
  const [isbn, setIsbn] = useState("");
  const [publisher, setPublisher] = useState("");
  const [publicationYear, setPublicationYear] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [pages, setPages] = useState("");

  const titleInput = useRef<HTMLInputElement>(null);
  const pagesInput = useRef<HTMLInputElement>(null);
  const editedPages = useRef(false);
  const [checkingPages, setCheckingPages] = useState(false);
  const fillPages = useCallback((count: number | null) => {
    if (count !== null && !editedPages.current) setPages((current) => current || String(count));
    setCheckingPages(false);
  }, []);

  function selectBook(book: BookSearchResult) {
    setHasSelectedBook(true);
    setTitle(book.title.slice(0, 150));
    setAuthor(book.author.slice(0, 100));
    const identifier = (book.isbn ?? "").replace(/[\s-]/g, "").toUpperCase();
    const nextIsbn = /^(?:\d{9}[0-9X]|\d{13})$/.test(identifier) ? identifier : "";
    if (!nextIsbn || nextIsbn !== isbn) {
      editedPages.current = false;
      setPages(book.pages == null ? "" : String(book.pages));
      setCheckingPages(!!nextIsbn && book.pages == null);
    }
    setCoverUrl(book.coverUrl);
    setCoverPhoto(null);
    setPublisher(book.publisher.slice(0, 150));
    setPublicationYear(book.publicationYear);
    setIsbn(nextIsbn);
    setError("");
    const nextInput = book.pages === null ? pagesInput : titleInput;
    requestAnimationFrame(() => nextInput.current?.focus());
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function clearEdition() {
    if (isbn && !editedPages.current) setPages("");
    setCheckingPages(false);
    setIsbn("");
    setPublicationYear(null);
  }

  async function addCover(file: File) {
    setPreparingCover(true);
    setError("");
    try {
      setCoverPhoto(await preparePhoto(file));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setPreparingCover(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || checkingPages || preparingCover) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const saved = await save<{ id: string }>("books", { id, title: fields.get("title"), author: fields.get("author"), publisher,
        pages: pages === "" ? null : Number(pages), coverUrl: coverPhoto ? null : coverUrl, cover: coverPhoto, isbn });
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
    className="bk-button" disabled={busy || checkingPages || preparingCover}>
    {busy ? "저장 중…" : "책 등록하기"}
  </button>;
  const form = <div className={onClose ? "bk-form" : "bk-card bk-form"}>
    <BookSearch onSelect={selectBook} disabled={busy || preparingCover} />
    <form id={formId} className="bk-form" onSubmit={submit}>
      <label><span className="overlay-subtitle">책 제목</span><input ref={titleInput} name="title" required maxLength={150} value={title} onChange={(event) => { setTitle(event.target.value); clearEdition(); }} /></label>
      <div className={onClose ? "bk-book-form-details" : "contents"}>
        <label><span className="overlay-subtitle">저자</span><input name="author" maxLength={100} value={author} onChange={(event) => { setAuthor(event.target.value); clearEdition(); }} /></label>
        <label><span className="overlay-subtitle">전체 쪽수 <small aria-hidden="true">(선택)</small></span><input ref={pagesInput} name="pages" type="number" inputMode="numeric" min={1} max={maximumBookPages} value={pages} onChange={(event) => { editedPages.current = true; setCheckingPages(false); setPages(event.target.value); }} /></label>
      </div>
      {hasSelectedBook && <>
        <label><span className="overlay-subtitle">출판사</span><input name="publisher"
          maxLength={150} value={publisher} onChange={(event) => setPublisher(event.target.value)} /></label>
        <input ref={coverInput} type="file" accept="image/*" hidden aria-label="책 표지 이미지" onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void addCover(file);
        }} />
        <LibraryBookDetails key={isbn} isbn={isbn} showAlternateCover={!coverUrl} onPages={fillPages}
          registration={{ coverUrl: coverPhoto || coverUrl, publicationYear, coverActions: (hasCover) =>
            (!hasCover || coverPhoto) && <div className="bk-registration-cover-actions">
              {!hasCover && <button type="button" disabled={busy || preparingCover} onClick={() => coverInput.current?.click()}>
                {preparingCover ? "이미지 준비 중…" : "표지 추가"}
              </button>}
              {coverPhoto && <button type="button" disabled={busy || preparingCover} onClick={() => setCoverPhoto(null)}>추가한 표지 지우기</button>}
            </div>,
          }} />
      </>}
      {error && <p role="alert">{error}</p>}
      {!onClose && submitButton}
    </form>
  </div>;
  return onClose ? <Overlay size="large" className="bk-new-book-modal" title="새 책 등록하기" onClose={onClose}
    busy={busy} footer={submitButton}>{form}</Overlay> : form;
}

function RecordActions({ record, editUrl, fromBookStory = false }: { record: Reading; editUrl: string; fromBookStory?: boolean }) {
  const { save } = useBookku();
  const { askConfirm, toast } = useFeedback();
  const trigger = useRef<HTMLButtonElement>(null);
  const actionsId = useId();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  function closeActions() {
    setOpen(false);
    trigger.current?.focus();
  }

  async function removeRecord() {
    closeActions();
    try {
      const confirmed = await askConfirm({
        title: "이 독서 기록을 삭제할까요?",
        message: "이 기록의 쪽수와 감상, 첨부가 삭제돼요. 다른 기록과 책은 남아요.",
        confirmText: "삭제",
        danger: true,
      });
      if (!confirmed) return;
      setDeleting(true);
      await save("records/remove", { id: record.id, book: record.book_id });
      toast.success("독서 기록을 삭제했어요.");
    } catch (cause) {
      toast.error((cause as Error).message);
    } finally {
      setDeleting(false);
    }
  }

  return <div className="bk-story-record-actions" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={(event) => {
    if (open && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeActions();
    }
  }}>
    <button ref={trigger} type="button" className="bk-story-edit" aria-label="기록 메뉴"
      aria-expanded={open} aria-controls={open ? actionsId : undefined} disabled={deleting} onClick={() => setOpen(!open)}>
      <span className="bk-story-edit-dots" aria-hidden="true">⋮</span>
    </button>
    {open && <div id={actionsId} className="bk-story-record-action-list">
      <Link to={editUrl} state={fromBookStory ? { fromBookStory: true } : undefined}>수정하기</Link>
      <button type="button" disabled={deleting} onClick={() => void removeRecord()}>삭제하기</button>
    </div>}
  </div>;
}

export function ReadingCard({ record, book, fromBookStory = false, showBookTitle = false }: {
  record: Reading; book?: Book; fromBookStory?: boolean; showBookTitle?: boolean;
}) {
  const [zoom, setZoom] = useState<{ source: string; label: string }>();
  const [noteExpanded, setNoteExpanded] = useState(false);
  const photos = readingPhotoIds(record);
  const media: [string | null, string][] = [
    [record.drawing_id, "그림"],
    ...photos.map((id, index): [string, string] => [id, photos.length === 1 ? "사진" : `사진 ${index + 1}`]),
  ];
  const slides = media.flatMap(([id, label]) => {
    if (!id) return [];
    const source = imageUrl(id);
    return [{ label, content: <button type="button" aria-label={label + " 확대"} onClick={() => setZoom({ source, label })}>
      <img loading="lazy" src={source} alt={label} />
    </button> }];
  });
  const editUrl = `/record/${record.book_id}?edit=${record.id}`;
  const tags = findReflectionTags(record.text);
  const moodImage = fromBookStory ? undefined : readingMoodImage(record.mood);
  const date = <time dateTime={record.day}>{record.day.replaceAll("-", ". ")}</time>;
  const rangeLabel = record.page_ranges?.map(([first, last]) =>
    first === last ? `${first}쪽` : `${first}~${last}쪽`).join(", ");
  const pageLabel = rangeLabel || (record.reflection_page != null ? `${record.reflection_page}쪽 · 감상`
    : record.last_page !== null ? `(${record.last_page}쪽)` : "");
  const storyLastPage = record.last_page ?? record.page_ranges?.at(-1)?.[1];
  const pages = pageLabel && <span className="bk-story-record-page">{pageLabel}</span>;
  const journalPageLabel = rangeLabel ? `${rangeLabel} 읽었어요` : record.last_page != null ? `${record.last_page.toLocaleString("ko-KR")}쪽까지 읽었어요`
    : record.reflection_page != null ? `${record.reflection_page.toLocaleString("ko-KR")}쪽에 남긴 감상` : "";
  const notes = <>
    {record.text && <div className={`bk-story-note-wrap${noteExpanded ? " is-expanded" : ""}`}>
      {fromBookStory ? <button type="button" className="bk-note bk-story-note-toggle"
        aria-expanded={noteExpanded} onClick={() => setNoteExpanded(!noteExpanded)}>{record.text}</button>
        : <p className="bk-note">{record.text}</p>}
    </div>}
    {record.quote && <figure className="bk-reading-quote">
      <figcaption>인상 깊은 글귀</figcaption>
      <blockquote className="bk-note">{record.quote}</blockquote>
    </figure>}
  </>;
  const emotion = moodImage && <div className={`bk-journal-record-emotion${fromBookStory ? " bk-story-mood-stamp" : ""}`}>
    <img className="bk-journal-record-mood" src={moodImage} alt={fromBookStory ? record.mood : ""} />
    {!fromBookStory && <span>{record.mood}</span>}
  </div>;
  const attachments = slides.length > 0 && <MediaCarousel trackClassName="bk-story-attachments"
    key={slides.map(({ label }) => label).join(",")} slides={slides} />;
  return <article id={`reading-${record.id}`} className="bk-card bk-reading-card">
    <header>
      {fromBookStory ?
        <div className="bk-story-record-heading">
          {showBookTitle && book && <span className="bk-story-record-title-text">{book.title}</span>}
          <div className="bk-story-record-meta-line">
            <div className="bk-story-record-date">{date}{pages && <span className="bk-story-record-page">
              {storyLastPage != null ? `(${storyLastPage.toLocaleString("ko-KR")}쪽 읽음)` : pageLabel}
            </span>}</div>
          </div>
        </div>
      : <div className="bk-journal-record-meta">
        <Link to={editUrl} className="bk-journal-record-title">
          <span aria-hidden="true">📔</span><span>{book?.title ?? "독서 기록 수정"}</span>
        </Link>
        {journalPageLabel && <span className="bk-journal-page-bookmark">{journalPageLabel}</span>}
        <div className="bk-story-record-meta-line"><div className="bk-story-record-date">{date}{pages}</div></div>
      </div>}
      <RecordActions record={record} editUrl={editUrl} fromBookStory={fromBookStory} />
    </header>
    {attachments && emotion ? <div className="bk-journal-record-media">{attachments}{emotion}</div> : attachments}
    {fromBookStory ? <>{notes}{emotion}</> : (record.text || record.quote || (!attachments && emotion)) &&
      <div className="bk-journal-record-notes">{notes}{!attachments && emotion}</div>}
    {tags.length > 0 && <footer className="bk-story-record-footer">
      <ul aria-label="감상 태그">{tags.map((tag, index) => <li key={index}>{tag}</li>)}</ul>
    </footer>}
    {zoom && <Overlay title={zoom.label} onClose={() => setZoom(undefined)}><img src={zoom.source} alt={zoom.label} /></Overlay>}
  </article>;
}

export function StoryCalendar({ label, value, min, max, onSelect, onClose }: {
  label: string; value: string; min?: string; max?: string; onSelect: (day: string) => void; onClose: () => void;
}) {
  const [month, setMonth] = useState(() => (min && value < min ? min : value).slice(0, 7));
  const today = localDay();
  const [year, monthNumber] = month.split("-").map(Number);
  const first = new Date(month + "-01T00:00:00Z");
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const monthStart = min?.slice(0, 7) ?? "0001-01";

  return <Overlay title={label + " 선택"} className="bk-story-calendar" onClose={onClose}>
    <div className="bk-story-calendar-month">
      <button type="button" aria-label="이전 달" disabled={month === monthStart}
        onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
      <strong aria-live="polite">{year}년 {monthNumber}월</strong>
      <button type="button" aria-label="다음 달" disabled={month === (max?.slice(0, 7) ?? "9999-12")}
        onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
    </div>
    <div className="bk-story-calendar-grid">
      {["일", "월", "화", "수", "목", "금", "토"].map((day) =>
        <span className="bk-story-calendar-weekday" key={day} aria-hidden="true">{day}</span>)}
      {Array.from({ length: first.getUTCDay() }, (_, index) => <span key={index} aria-hidden="true" />)}
      {Array.from({ length: last.getUTCDate() }, (_, index) => {
        const day = `${month}-${String(index + 1).padStart(2, "0")}`;
        return <button key={day} type="button" aria-label={day} aria-pressed={day === value}
          aria-current={day === today ? "date" : undefined} disabled={(!!min && day < min) || (!!max && day > max)}
          onClick={() => onSelect(day)}>{index + 1}</button>;
      })}
    </div>
    <button className="bk-chip bk-story-calendar-today" type="button" disabled={(!!min && today < min) || (!!max && today > max)}
      onClick={() => onSelect(today)}>오늘</button>
  </Overlay>;
}

export function storyRecommendationText(book: Book) {
  return (book.story_recommendation ?? book.featured_reason ?? "").trim();
}

function StoryRecommendation({ book }: { book: Book }) {
  const { save } = useBookku();
  const { askConfirm, toast } = useFeedback();
  const recommendation = storyRecommendationText(book);
  const rating = book.rating ?? 0;
  const [draft, setDraft] = useState<{ text: string; rating: number }>();
  const [saving, setSaving] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const empty = !recommendation && !rating && draft === undefined;

  function edit() {
    setMenuOpen(false);
    setDraft({ text: recommendation, rating });
  }

  function closeMenu() {
    setMenuOpen(false);
    menuTrigger.current?.focus();
  }

  async function removeRecommendation() {
    closeMenu();
    const confirmed = await askConfirm({
      title: "한줄평을 삭제할까요?",
      message: "저장된 한줄평과 별점이 함께 삭제돼요.",
      confirmText: "삭제",
      danger: true,
    });
    if (!confirmed) return;
    setSaving(true);
    try {
      await save("story-recommendation", { book: book.id, recommendation: "", rating: 0 });
      toast.success("한줄평을 삭제했어요.");
    } catch (cause) {
      toast.error(`한줄평을 삭제하지 못했어요. ${(cause as Error).message}`);
    } finally {
      setSaving(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft === undefined || saving) return;
    const text = draft.text.trim();
    if ((!text && !draft.rating) || (text === recommendation && draft.rating === rating)) {
      setDraft(undefined);
      return;
    }
    setSaving(true);
    try {
      await save("story-recommendation", {
        book: book.id,
        recommendation: text,
        rating: draft.rating || undefined,
      });
      setDraft(undefined);
      toast.success("한줄평을 저장했어요.");
    } catch (cause) {
      toast.error(`한줄평을 저장하지 못했어요. ${(cause as Error).message}`);
    } finally {
      setSaving(false);
    }
  }

  const saved = !empty && draft === undefined;
  return <section className="bk-story-feature" data-empty={empty} data-saved={saved}>
    <div className="bk-story-feature-paper">
      {empty ? <>
        <span className="bk-story-quote-icon" aria-hidden="true">❞</span>
        <p className="bk-story-feature-empty-description">이 책을 읽고 느낀 점을 한줄평으로 남겨보세요<span aria-hidden="true"> ✨</span></p>
        <button type="button" className="action-button bk-story-feature-start" onClick={edit}>
          <img src={pencilIcon} alt="" />한줄평 남기기
        </button>
      </> : draft === undefined
        ? <>
            <div className="bk-story-band-heading">
              {recommendation && <span className="bk-story-band-label"><span aria-hidden="true" />책방지기 추천</span>}
              <div className="bk-story-feature-menu" onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
              }} onKeyDown={(event) => {
                if (menuOpen && event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  closeMenu();
                }
              }}>
                <button ref={menuTrigger} type="button" className="bk-story-edit" aria-label="한줄평 메뉴"
                  aria-expanded={menuOpen} aria-controls={menuOpen ? menuId : undefined} disabled={saving}
                  onClick={() => setMenuOpen(!menuOpen)}><span className="bk-story-edit-dots" aria-hidden="true">⋮</span></button>
                {menuOpen && <div id={menuId} className="bk-story-record-action-list">
                  <button type="button" onClick={edit}>수정</button>
                  <button type="button" onClick={() => void removeRecommendation()}>삭제</button>
                </div>}
              </div>
            </div>
            <button type="button" className="bk-story-feature-note" data-quote={!!recommendation}
              disabled={saving} onClick={edit}>{recommendation || "한줄평 남기기"}</button>
            {rating > 0 && <div className="bk-story-feature-footer">
              <span className="bk-story-saved-rating" role="img" aria-label={`별점 5점 만점에 ${rating}점`}>
                <span>{"★".repeat(rating)}{"☆".repeat(5 - rating)}</span>
              </span>
            </div>}
          </>
        : <form className="bk-story-recommendation-editor" onSubmit={submit} aria-busy={saving}>
            <textarea className="bk-story-feature-note" aria-label="한줄평 입력" placeholder="한줄평을 남겨보세요" autoFocus
              rows={2} maxLength={240} value={draft.text} disabled={saving}
              onChange={(event) => setDraft({ ...draft, text: event.target.value })} />
            <div className="bk-story-recommendation-actions">
              <fieldset className="bk-story-rating" aria-label="별점" disabled={saving}>
                <span className="bk-story-rating-label" aria-hidden="true">별점:</span>
                {[1, 2, 3, 4, 5].map((value) => <label key={value}>
                  <input type="radio" name="rating" className="sr-only" aria-label={`${value}점`}
                    checked={draft.rating === value} onChange={() => setDraft({ ...draft, rating: value })} />
                  <span aria-hidden="true">{value <= draft.rating ? "★" : "☆"}</span>
                </label>)}
              </fieldset>
              <div className="bk-story-recommendation-buttons">
                <button type="button" disabled={saving} onClick={() => setDraft(undefined)}>취소</button>
                <button type="submit" disabled={saving}>{saving ? "저장 중…" : "저장"}</button>
              </div>
            </div>
          </form>}
    </div>
  </section>;
}

function useBookRemoval() {
  const { save } = useBookku();
  const { askConfirm, toast } = useFeedback();
  const [removing, setRemoving] = useState(false);

  async function removeBook(book: Book) {
    if (removing) return false;
    setRemoving(true);
    try {
      const confirmed = await askConfirm({
        title: "책을 삭제할까요?",
        message: "독서 기록도 함께 삭제돼요",
        confirmText: "삭제",
        danger: true,
      });
      if (!confirmed) return false;
      await save("books/remove", { book: book.id });
      toast.success("책을 삭제했어요.");
      return true;
    } catch (cause) {
      toast.error((cause as Error).message);
      return false;
    } finally {
      setRemoving(false);
    }
  }

  return { removing, removeBook };
}

export function BookTotalPages({ book, inline = false, disabled = false, draftEnd = 0 }: {
  book: Book; inline?: boolean; disabled?: boolean; draftEnd?: number;
}) {
  const { data, save } = useBookku();
  const { toast } = useFeedback();
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const saveTimer = useRef<number | undefined>(undefined);

  const highestPage = data.records.reduce((highest, entry) => entry.book_id === book.id
    ? Math.max(highest, entry.last_page ?? 0, entry.reflection_page ?? 0, entry.page_ranges?.at(-1)?.[1] ?? 0)
    : highest, Math.max(book.current_page, draftEnd));
  const minimum = Math.max(1, highestPage);
  useEffect(() => () => window.clearTimeout(saveTimer.current), [minimum, disabled]);
  const isValid = (value: string) => /^\d+$/.test(value) && Number(value) >= minimum && Number(value) <= maximumBookPages;

  function explainLimit(value: string) {
    if (/^\d+$/.test(value) && Number(value) < highestPage) {
      toast.error(`전체 쪽수는 읽은 쪽수(${highestPage}쪽) 이상이어야 해요.`);
      return;
    }
    toast.error(`전체 쪽수는 ${minimum}~${maximumBookPages}쪽 사이로 입력해 주세요.`);
  }

  async function savePages() {
    if (disabled || saving || !input.current) return;
    const value = input.current.value.trim();
    const pages = Number(value);
    if (!isValid(value)) {
      explainLimit(value);
      input.current.focus();
      return;
    }
    setSaving(true);
    try {
      if (pages !== book.total_pages) await save("books/total-pages", { book: book.id, pages });
      const restoreFocus = inline && document.activeElement === input.current;
      setEditing(false);
      if (restoreFocus) requestAnimationFrame(() => trigger.current?.focus());
      if (details.current) details.current.open = false;
    } catch (cause) {
      toast.error((cause as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (inline) return <span className="bk-story-total-pages-inline">
    {editing ? <>
      <input ref={input} className="bk-story-total-pages-value" type="text" aria-label="전체 쪽수" defaultValue={book.total_pages ?? ""}
        inputMode="numeric" disabled={disabled} readOnly={saving} autoFocus onFocus={(event) => event.currentTarget.select()}
        onBlur={(event) => {
          const value = event.currentTarget.value.trim();
          if (!saving && !isValid(value)) {
            explainLimit(value);
            setEditing(false);
          }
        }}
        onChange={(event) => {
          window.clearTimeout(saveTimer.current);
          const value = event.currentTarget.value.trim();
          if (isValid(value) && Number(value) !== book.total_pages) {
            saveTimer.current = window.setTimeout(() => void savePages(), 900);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            window.clearTimeout(saveTimer.current);
            void savePages();
          }
          if (event.key === "Escape" && !saving) {
            event.preventDefault();
            window.clearTimeout(saveTimer.current);
            setEditing(false);
            requestAnimationFrame(() => trigger.current?.focus());
          }
        }} />
      <span>쪽</span>
    </> : <><button ref={trigger} type="button" disabled={disabled} className="bk-story-total-pages-value"
      aria-label={`전체 쪽수 ${book.total_pages}쪽 수정`} onClick={() => setEditing(true)}>{book.total_pages}</button>쪽</>}
  </span>;

  return <details className="bk-story-total-pages" ref={details}>
    <summary>{book.total_pages === null ? "전체 쪽수 입력" : "전체 쪽수 수정"}</summary>
    <div className="bk-form bk-story-total-pages-controls">
      <label>전체 쪽수<input key={book.total_pages} ref={input} type="text"
        defaultValue={book.total_pages ?? ""} inputMode="numeric" disabled={saving} onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          void savePages();
        }} /></label>
      <button className="bk-chip" type="button" disabled={saving} onClick={() => void savePages()}>쪽수 저장</button>
    </div>
  </details>;
}

const statusLabels = { unstarted: "시작 전", reading: "읽는 중", complete: "완독" };

export function BookSummary({ book, library, status, previewPercent, annualPosition, children }: {
  book: Book; library: ReturnType<typeof useLibraryBookDetails>; status: ReturnType<typeof readingStatus>;
  previewPercent?: number; annualPosition?: number; children?: ReactNode;
}) {
  const story = annualPosition !== undefined;
  const completed = status === "complete";
  const year = library.details?.publicationDate?.slice(0, 4);
  const percent = bookPercent(book);
  return <section className={story ? "bk-book-summary" : "bk-book-summary bk-review-book-summary"}>
    <span className={story ? "bk-story-reading-state" : "bk-review-reading-state"}
      data-status={status} data-completed={completed} aria-live="polite">{statusLabels[status]}</span>
    <div className="bk-detail-cover">
      <BookCover book={book} hideTitle previewPercent={previewPercent} />
      {story && completed && <div className="bk-story-milestone-corner">
        <span className="bk-story-milestone"><span aria-hidden="true">★</span> 완독{annualPosition > 0 && ` ${annualPosition}권째`}</span>
      </div>}
      {story && percent !== null && <span className="bk-story-status" data-completed={completed}>{percent}%</span>}
    </div>
    <div className="bk-summary-details">
      <h3>{book.title}</h3>
      {(year || book.author) && (story ? <p>
        {year && <time className="bk-story-publication-year" dateTime={year}>{year}년</time>}
        {year && book.author && " "}
        {book.author}
      </p> : <dl className="bk-review-book-info">
        {year && <><dt>출판연도</dt><dd><time dateTime={year}>{year}</time></dd></>}
        {book.author && <><dt>저자</dt><dd>{book.author}</dd></>}
      </dl>)}
      {children}
    </div>
  </section>;
}

export function BookStory({ book, library, progress, onClose }: {
  library: ReturnType<typeof useLibraryBookDetails>;
  book: Book; progress: ReactNode; onClose: () => void;
}) {
  const id = book.id;
  const { data, save } = useBookku();
  const { toast } = useFeedback();
  const { removing, removeBook } = useBookRemoval();
  const [savingFavorite, setSavingFavorite] = useState(false);
  const records = data.records.filter((record) => record.book_id === id).sort((a, b) => b.day.localeCompare(a.day));
  const days = [...new Set(records.filter((item) => item.last_page || item.page_ranges?.length).map((item) => item.day))].reverse();
  const reviews = records;
  const recordLink = <Link className="bk-chip bk-story-add-review" to={`/record/${book.id}`} state={{ fromBookStory: true }}>
    <span aria-hidden="true">+</span> 기록하기
  </Link>;
  const status = readingStatus(book);
  const completed = status === "complete";
  const finished = completed ? book.manually_completed_on ?? book.range_completed_on ?? book.reading_ended_on ??
    records.filter((item) => item.last_page === book.total_pages).at(-1)?.day ?? days.at(-1) : undefined;
  let annualPosition = 0;
  if (finished) {
    const year = finished.slice(0, 4);
    const books = new Map(data.books.map((item) => [item.id, item]));
    const completionDays = new Map<string, string>();
    for (const record of [...data.records].reverse()) {
      const item = books.get(record.book_id);
      if (item && isBookCompleted(item) && record.last_page !== null &&
        record.last_page === item.total_pages && !completionDays.has(record.book_id)) {
        completionDays.set(record.book_id, item.reading_ended_on ?? record.day);
      }
    }
    for (const item of data.books) {
      const completion = item.manually_completed_on ?? completionDays.get(item.id) ?? item.range_completed_on;
      if (completion) completionDays.set(item.id, completion);
    }
    completionDays.set(id, finished);
    const completedThisYear = [...completionDays].filter(([, day]) => day.startsWith(year));
    completedThisYear.sort(([, first], [, second]) => first.localeCompare(second));
    annualPosition = completedThisYear.findIndex(([bookId]) => bookId === id) + 1;
  }

  return <div className="bk-story-content">
    <BookSummary book={book} library={library} status={status} annualPosition={annualPosition}>
      <div className="bk-story-summary-actions">
        <button className="bk-story-like" type="button" aria-pressed={!!book.favorite} disabled={savingFavorite}
          onClick={async () => {
            setSavingFavorite(true);
            try { await save("favorites", { book: book.id, favorite: !book.favorite }); }
            catch (cause) { toast.error((cause as Error).message); }
            finally { setSavingFavorite(false); }
          }}><span className="bk-story-like-heart" aria-hidden="true" />좋아요</button>
      </div>
    </BookSummary>
    <section className="bk-story-progress bk-review-progress" aria-label="독서 현황">
      {progress}
      {days.length > 0 && <dl className="bk-story-days">
        <dt>첫 독서일</dt><dd>{days[0].replaceAll("-", ".")}</dd>
        <dt>{finished ? "완독일" : "최근 독서일"}</dt><dd>{(finished ?? days.at(-1)!).replaceAll("-", ".")}</dd>
        <dt>총 독서일수</dt><dd>{days.length}일</dd>
      </dl>}
      {library.introduction && <BookIntroduction description={library.introduction} />}
      <LibraryBookDetailsContent key={book.id} {...library} publisher={book.publisher} />
    </section>
    {book.featured_slot !== null && <StoryRecommendation key={book.id} book={book} />}
    <section className="bk-story-reviews">
      <header>
        <h3><img src={journalIcon} alt="" />독서기록</h3>
        {reviews.length > 0 && recordLink}
      </header>
      {reviews.length ? reviews.map((record) => <ReadingCard key={record.id} record={record} fromBookStory />)
        : <div className="bk-story-empty">
          <span className="bk-story-quote-icon" aria-hidden="true">❞</span>
          <strong>아직 독서기록이 없어요</strong>
          {recordLink}
        </div>}
    </section>
    <footer className="bk-story-delete">
      <Button variant="danger" disabled={removing} onClick={async () => {
        if (await removeBook(book)) onClose();
      }}><img src={trashIcon} alt="" /> 책 삭제하기</Button>
    </footer>
  </div>;
}

export function MissingBook() {
  return <p className="bk-card">책이나 기록을 찾을 수 없어요. <Link className="bk-chip" to="/books">내 책장</Link></p>;
}

const hangulInitials = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";

export function FeaturedBookPicker({ onClose, initialSlot }: { onClose: () => void; initialSlot?: number }) {
  const { data, save } = useBookku();
  const { toast } = useFeedback();
  const navigate = useNavigate();
  const [pendingChange, setPendingChange] = useState<{ bookId: string | null } | null>(null);
  const busy = pendingChange !== null;
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const query = search.normalize("NFC").toLowerCase().replace(/\s/g, "");
  const hasBooks = data.books.length > 0;
  const books = data.books.filter(({ title }) => {
    const text = title.normalize("NFC").toLowerCase().replace(/\s/g, "");
    const initials = text.replace(/[가-힣]/g, (letter) => hangulInitials[Math.floor((letter.charCodeAt(0) - 0xac00) / 588)]);
    return text.includes(query) || initials.includes(query);
  });
  const targetSlot = initialSlot ?? featuredSlots.find((slot) => !data.books.some((book) => book.featured_slot === slot));
  const canClear = initialSlot !== undefined && data.books.some((book) => book.featured_slot === initialSlot);

  async function change(book: Book | null) {
    if (busy || !targetSlot || (!book && !canClear)) return;
    if (book?.featured_slot) {
      toast.info("이미 대표책으로 지정된 책이에요. 다른 책을 골라 주세요.");
      return;
    }
    const bookId = book?.id ?? null;
    setPendingChange({ bookId });
    const highlight = book && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? new Promise<void>((resolve) => setTimeout(resolve, 360))
      : Promise.resolve();
    try {
      await save("featured", { slot: targetSlot, book: bookId });
      await highlight;
      onClose();
    } catch (cause) {
      setPendingChange(null);
      toast.error((cause as Error).message);
    }
  }

  return <>
    <Overlay title="대표책 고르기" className="bk-choose-modal bk-featured-book-modal"
      centerWithin=".bk-shell" onClose={onClose} busy={busy}
      footer={canClear
        ? <button type="button" className="action-button" disabled={busy} onClick={() => void change(null)}>이 자리 비우기</button>
        : !hasBooks && <button type="button" className="action-button action-primary" onClick={() => setAdding(true)}>＋ 새 책 등록하기</button>}>
      {hasBooks && <><div className="bk-featured-search">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="10.5" cy="10.5" r="5.5" />
          <path d="m15 15 5 5" />
        </svg>
        <input ref={searchInput} type="search" aria-label="책 제목 또는 초성 검색"
          placeholder="책 제목 또는 초성 검색" value={search} onChange={(event) => setSearch(event.target.value)} />
        {search && <button type="button" className="bk-featured-search-clear" aria-label="검색어 지우기" onClick={() => {
          setSearch("");
          searchInput.current?.focus();
        }}>
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="m4 4 8 8m0-8-8 8" />
          </svg>
        </button>}
      </div>
      <div className="bk-choose-list">
        {books.map((book) => <button className="bk-choose-book" type="button" key={book.id}
          data-selected={Boolean(book.featured_slot) || book.id === pendingChange?.bookId || undefined}
          data-selecting={book.id === pendingChange?.bookId || undefined}
          disabled={busy || (!targetSlot && book.featured_slot === null)}
          onClick={() => void change(book)}>
          <BookCover book={book} hideTitle />
          <span className="bk-choose-book-info">
            <strong>{book.title}</strong>
            <small>{bookPageLabel(book)}{book.total_pages !== null && ` · ${bookPercent(book)}%`}</small>
          </span>
        </button>)}
        {books.length === 0 && <p role="status">검색 결과가 없어요.</p>}
      </div></>}
    </Overlay>
    {adding && <NewBook onClose={() => setAdding(false)} onSaved={(id) => navigate("/books/" + id, { replace: true })} />}
  </>;
}

const readingStatuses = [
  { id: "all", label: "전체" },
  { id: "reading", label: "읽는 중" },
  { id: "complete", label: "완독한 책" },
  { id: "unstarted", label: "시작 전" },
] as const;

export function ReadingBookSearch({ search, onChange }: { search: string; onChange: (value: string) => void }) {
  return <div className="bk-reading-search">
    <span aria-hidden="true">🔍</span>
    <input type="text" inputMode="search" aria-label="책 제목이나 저자 검색"
      placeholder="책 제목이나 저자 검색" value={search} onChange={(event) => onChange(event.target.value)} />
    <button type="button" aria-label="검색어 지우기" disabled={!search} onClick={() => onChange("")}>
      <span aria-hidden="true">×</span>
    </button>
  </div>;
}

export function ReadingBookRow({ book, to, fromFavorites = false }: {
  book: Book; to: string; fromFavorites?: boolean;
}) {
  const status = readingStatus(book);
  const percent = bookPercent(book);
  return <Link className="bk-choose-book" data-status={status} to={to}
    state={fromFavorites ? { bookStoryFrom: "/settings" } : undefined} replace={fromFavorites}>
    <span className="bk-reading-cover" aria-hidden="true">
      <BookCover book={book} hideTitle />
      {status === "complete" && <span className="bk-reading-celebration" />}
    </span>
    <span className="bk-choose-book-info">
      {(book.author || status === "complete") && <span className="bk-reading-meta">
        {status === "complete" && <span>완독</span>}{book.author}
      </span>}
      <strong>{book.title}</strong>
      <span className="bk-reading-progress">
        {book.total_pages !== null && <progress value={book.current_page} max={book.total_pages} aria-hidden="true" />}
        <small>{bookPageLabel(book)} {percent !== null && status !== "complete" && <b>({percent}%)</b>}</small>
      </span>
    </span>
    <span className="bk-choose-arrow" aria-hidden="true" />
  </Link>;
}

export function matchesBookSearch(book: Book, query: string) {
  return book.title.toLowerCase().includes(query) || (book.author ?? "").toLowerCase().includes(query);
}

function ReadingBookPicker({ onClose }: { onClose: () => void }) {
  const { data } = useBookku();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedDay = searchParams.get("day");
  const recordSuffix = requestedDay ? `?day=${encodeURIComponent(requestedDay)}` : "";
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<typeof readingStatuses[number]["id"]>("all");
  const query = search.trim().toLowerCase();
  const groups = { all: data.books, reading: [] as Book[], complete: [] as Book[], unstarted: [] as Book[] };
  for (const book of data.books) groups[readingStatus(book)].push(book);
  const books = groups[filter].filter((book) => matchesBookSearch(book, query));

  return <>
    <Overlay kind="sheet" title="오늘 읽은 책 고르기" titleAside={<span className="bk-reading-count">총 {data.books.length}권</span>}
      className="bk-reading-picker bk-today-picker" onClose={onClose} historyEntry={false}
      footer={<p><span aria-hidden="true">☕</span> 책을 고르면 쪽수와 생각을 남길 수 있어요.</p>}>
      <button type="button" className="action-button bk-reading-add" onClick={() => setAdding(true)}>
        <span className="bk-reading-add-icon" aria-hidden="true"><img src={openBookIcon} alt="" /></span>
        <span>새 책 등록하기</span>
        <span className="bk-reading-add-arrow" aria-hidden="true" />
      </button>
      <div className="bk-reading-controls">
        <ReadingBookSearch search={search} onChange={setSearch} />
        <div className="bk-reading-filters" role="group" aria-label="독서 상태">
          {readingStatuses.map(({ id, label }) => <button type="button" className="bk-chip" key={id} aria-pressed={filter === id}
            onClick={() => setFilter(id)}>{label} <span>({groups[id].length})</span></button>)}
        </div>
      </div>
      <div className="bk-choose-list bk-reading-list" key={filter + ":" + query}>
        {books.map((book) => <ReadingBookRow key={book.id} book={book} to={`/record/${book.id}${recordSuffix}`} />)}
        {!books.length && <p role="status">{data.books.length ? "조건에 맞는 책이 없어요." : "오늘 읽은 책을 먼저 등록해요."}</p>}
      </div>
    </Overlay>
    {adding && <NewBook onClose={() => setAdding(false)} onSaved={(id) => navigate(`/record/${id}${recordSuffix}`, { replace: true })} />}
  </>;
}

export function RecordEntry({ background }: { background: ReactNode }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  return <>{state?.fromCafe === true && background}<ReadingBookPicker onClose={() => {
    if (state?.fromCafe && window.history.state?.idx > 0) navigate(-1);
    else navigate("/", { replace: true });
  }} /></>;
}
