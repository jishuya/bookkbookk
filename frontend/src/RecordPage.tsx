import { useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { type Book, type Reading, type RecordSaveResult, coinLabels, imageUrl, isBookCompleted, localDay, maximumBookPages, preparePhoto, readingPhotoIds, readingStatus, useBookku } from "./bookku-data";
import { bookPercent, BookStory, BookSummary, BookTotalPages, MissingBook, StoryCalendar } from "./Books";
import { useLibraryBookDetails } from "./BookSearch";
import { Drawing } from "./Drawing";
import { useFeedback } from "./feedback";
import { Overlay } from "./Overlay";
import { Button } from "./ui";
import coinIcon from "./assets/bookku/reading/icons/home-icon-coin.webp";
import { MediaCarousel } from "./MediaCarousel";
import { readingMoods } from "./reading-moods";
import calendarIcon from "./assets/bookku/reading/icons/home-icon-attendance.webp";
import bookIcon from "./assets/bookku/reading/icons/book2.png";
import cameraIcon from "./assets/bookku/reading/icons/camera.png";
import pencilIcon from "./assets/bookku/reading/icons/pencil.png";
import noteIcon from "./assets/bookku/reading/icons/note.png";

const maximumRecordPhotos = 5;

type PageRange = [number, number];

function readingRanges(entry: Reading): PageRange[] {
  return entry.last_page ? [[1, entry.last_page]] : entry.page_ranges ?? [];
}

function describeRanges(ranges: PageRange[]) {
  return ranges.map(([first, last]) => first === last ? `${first}쪽` : `${first}~${last}쪽`).join(", ");
}

function mergeRanges(ranges: PageRange[]) {
  const merged: PageRange[] = [];
  for (const [first, last] of ranges.sort(([a], [b]) => a - b)) {
    const previous = merged.at(-1);
    if (previous && first <= previous[1] + 1) previous[1] = Math.max(previous[1], last);
    else merged.push([first, last]);
  }
  return merged;
}

function countPages(ranges: PageRange[]) {
  return ranges.reduce((sum, [first, last]) => sum + last - first + 1, 0);
}

function missingRanges(saved: PageRange[], total: number) {
  const missing: PageRange[] = [];
  let start = 1;
  for (const [first, last] of saved) {
    if (first > start) missing.push([start, first - 1]);
    start = last + 1;
  }
  if (start <= total) missing.push([start, total]);
  return missing;
}

function ProgressTrack({ coverage, total }: { coverage: PageRange[]; total: number }) {
  return <div className="bk-review-progress-track" role="img"
    aria-label={coverage.length ? `읽은 구간 ${describeRanges(coverage)}` : "저장된 읽은 구간 없음"}>
    {coverage.map(([first, last]) => <span key={first} style={{
      insetInlineStart: `${(first - 1) / total * 100}%`,
      inlineSize: `${(last - first + 1) / total * 100}%`,
    }} />)}
  </div>;
}

type RangeSelection = {
  saved: PageRange[];
  drafts: PageRange[];
  onResize: (ranges: PageRange[]) => void;
};

type Handle = { index: number; edge: 0 | 1; min: number; max: number };

function EditableTrack({ total, coverage, selection }: {
  total: number; coverage: PageRange[]; selection: RangeSelection;
}) {
  const { saved, drafts, onResize } = selection;
  const gesture = useRef<{ id: number; x: number; page: number; handle?: Handle; moved: boolean } | undefined>(undefined);
  const [preview, setPreview] = useState<{ index: number; range: PageRange }>();
  const handles: Handle[] = [];
  // Only expose outer edges of the visible bars that belong to this record.
  coverage.forEach(([first, last], i) => {
    drafts.forEach(([from, to], index) => {
      if (i > 0 && from === first && !saved.some(([start]) => start === first)) {
        handles.push({ index, edge: 0, min: coverage[i - 1][1] + 1, max: to });
      }
      if (to === last && !saved.some(([, end]) => end === last)) {
        handles.push({ index, edge: 1, min: from, max: (coverage[i + 1]?.[0] ?? total + 1) - 1 });
      }
    });
  });

  function replace(index: number, range: PageRange) {
    return drafts.map((draft, i) => i === index ? range : draft);
  }

  function resize({ index, edge, min, max }: Handle, page: number, commit: boolean) {
    const range: PageRange = [...drafts[index]];
    range[edge] = Math.max(min, Math.min(max, page));
    if (!commit) return setPreview({ index, range });
    if (range[edge] !== drafts[index][edge]) onResize(mergeRanges(replace(index, range)));
  }

  function pageAt(event: React.PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    return Math.max(1, Math.min(total, 1 + Math.floor((event.clientX - left) / width * total)));
  }

  function move(event: React.PointerEvent<HTMLDivElement>, commit: boolean) {
    const start = gesture.current;
    if (!start || start.id !== event.pointerId) return;
    if (Math.abs(event.clientX - start.x) >= 4) start.moved = true;
    if (commit) {
      gesture.current = undefined;
      setPreview(undefined);
    }
    if (!start.moved && !commit) return;
    const page = start.moved ? pageAt(event) : start.page;
    // Blank space accepts a tap to extend an existing end, never a drag to draw.
    let handle = start.moved ? start.handle : handles.find(({ edge, min, max }) =>
      edge === 1 && min <= page && page <= max);
    // A one-page interval has both handles at the same position.
    if (handle?.edge === 0 && page > handle.max) {
      const { index } = handle;
      if (drafts[index][0] === drafts[index][1]) {
        handle = handles.find((candidate) => candidate.index === index && candidate.edge === 1);
      }
    }
    if (handle) resize(handle, page, commit);
  }

  if (!handles.length) return <ProgressTrack coverage={coverage} total={total} />;
  const shown = preview ? mergeRanges([...saved, ...replace(preview.index, preview.range)]) : coverage;
  return <div className="bk-range-picker">
    <div className="bk-range-surface">
      <ProgressTrack coverage={shown} total={total} />
      <div className="bk-range-slider"
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const page = pageAt(event);
          const { left, width } = event.currentTarget.getBoundingClientRect();
          let nearest = Infinity;
          let handle: Handle | undefined;
          for (const candidate of handles) {
            const range = drafts[candidate.index];
            const distance = Math.abs(left + (range[candidate.edge] - .5) / total * width - event.clientX);
            if (distance < nearest && (distance <= 8 || (range[0] <= page && page <= range[1]))) {
              nearest = distance;
              handle = candidate;
            }
          }
          gesture.current = { id: event.pointerId, x: event.clientX, page, handle, moved: false };
        }}
        onPointerMove={(event) => move(event, false)}
        onPointerUp={(event) => move(event, true)}
        onLostPointerCapture={(event) => {
          if (gesture.current?.id === event.pointerId) {
            gesture.current = undefined;
            setPreview(undefined);
          }
        }}>
        {handles.map((handle) => {
          const { index, edge, min, max } = handle;
          const value = (preview?.index === index ? preview.range : drafts[index])[edge];
          return <span key={index + "-" + edge} className="bk-range-handle" role="slider" tabIndex={0}
            aria-label={`${index + 1}번 구간 ${edge ? "끝" : "시작"} 쪽 조절`}
            aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={`${value}쪽`}
            style={{ left: `${(value - .5) / total * 100}%` }}
            onKeyDown={(event) => {
              const change = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
              if (!change && event.key !== "Home" && event.key !== "End") return;
              event.preventDefault();
              resize(handle, event.key === "Home" ? min : event.key === "End" ? max : value + (change ?? 0), true);
            }} />;
        })}
      </div>
    </div>
    {preview && <small>{describeRanges([preview.range])}</small>}
  </div>;
}

function ProgressMeter({ book, coverage, pages, editor, selection }: {
  book: Book; coverage: PageRange[]; pages: number; editor?: { draftEnd: number; disabled: boolean };
  selection?: RangeSelection;
}) {
  const total = book.total_pages;
  if (total === null) return null;
  return <>
    <div className="bk-review-meter">
      <span>완독률 <strong>{bookPercent(book, pages)}%</strong></span>
      <div className="bk-review-page-value">
        {pages} / {editor ? <BookTotalPages book={book} inline {...editor} /> : `${total}쪽`}
      </div>
    </div>
    {selection ? <EditableTrack total={total} coverage={coverage} selection={selection} />
      : <ProgressTrack coverage={coverage} total={total} />}
  </>;
}

const thoughtQuestions = [
  "가장 기억에 남는 장면은?",
  "어떤 등장인물이 좋았나요?",
  "처음 웃음이 난 부분은 어디였나요?",
  "가장 놀라웠던 부분은 어디였나요?",
  "조금 무서웠던 장면이 있었나요?",
  "마음이 따뜻해진 순간은 언제였나요?",
  "나와 닮은 등장인물이 있었나요?",
  "내가 주인공이라면 어떻게 했을까요?",
  "등장인물에게 어떤 말을 해 주고 싶나요?",
  "등장인물에게 무엇을 물어보고 싶나요?",
  "누구와 친구가 되고 싶나요?",
  "책 속에서 어디에 가 보고 싶나요?",
  "책 속에서 무엇을 가져오고 싶나요?",
  "어떤 문장을 기억하고 싶나요?",
  "새롭게 알게 된 것은 무엇인가요?",
  "읽다가 더 궁금해진 것은 무엇인가요?",
  "읽기 전과 읽은 뒤에 생각이 달라졌나요?",
  "표지를 보고 어떤 이야기일 줄 알았나요?",
  "이 책에 새 제목을 붙인다면?",
  "책 표지를 새로 그린다면 무엇을 넣을까요?",
  "어떤 장면을 그림으로 남기고 싶나요?",
  "책 속에서 어떤 소리가 들릴 것 같나요?",
  "친구에게 어떤 부분을 읽어 주고 싶나요?",
  "이 책을 누구에게 추천하고 싶나요?",
  "다시 읽는다면 어느 부분부터 펼칠까요?",
  "읽다가 떠오른 내 경험이 있나요?",
  "읽기 전과 읽은 뒤에 기분이 달라졌나요?",
  "책에서 배운 것 중 무엇을 해 보고 싶나요?",
  "이 책을 한 단어로 표현한다면?",
  "이 책의 다음 장을 쓴다면?",
];

function pickThoughtQuestions(excluded: string[] = [], count = 2) {
  const remaining = thoughtQuestions.filter((question) => !excluded.includes(question));
  return Array.from({ length: count }, () => {
    const index = Math.floor(Math.random() * remaining.length);
    return remaining.splice(index, 1)[0];
  });
}

export function BookStoryPage() {
  const { id } = useParams();
  const { data } = useBookku();
  const book = data.books.find((item) => item.id === id);
  const library = useLibraryBookDetails(book?.isbn ?? null, !book?.cover_url && !book?.cover_id);
  const navigate = useNavigate();
  const { state } = useLocation();
  function close() {
    if (state?.bookStoryFrom && window.history.state?.idx > 0) navigate(-1);
    else navigate(state?.bookStoryFrom === "/settings" ? "/settings" : "/books", { replace: true });
  }
  if (!book) return <MissingBook />;
  const saved = mergeRanges(data.records.filter((item) => item.book_id === id).flatMap(readingRanges));
  return <Overlay title="책 이야기" size="large" className="bk-book-story" historyEntry={false} onClose={close}>
    <BookStory book={book} library={library} onClose={close} progress={book.total_pages === null
      ? <strong>{book.current_page}쪽 읽음</strong>
      : <ProgressMeter book={book} coverage={saved} pages={book.current_page} />} />
  </Overlay>;
}

export function RecordPage() {
  const { bookId } = useParams();
  const [query] = useSearchParams();
  const { data } = useBookku();
  const book = data.books.find((item) => item.id === bookId);
  const editId = query.get("edit");
  const requestedDay = query.get("day") ?? "";
  const parsedDay = new Date(requestedDay + "T00:00:00Z");
  const initialDay = /^\d{4}-\d{2}-\d{2}$/u.test(requestedDay) && requestedDay <= localDay() &&
    Number.isFinite(parsedDay.getTime()) && parsedDay.toISOString().slice(0, 10) === requestedDay ? requestedDay : undefined;
  const record = editId ? data.records.find((item) => item.id === editId && item.book_id === bookId) : undefined;
  if (!book || (editId && !record)) return <MissingBook />;
  const recordIndex = record ? data.records.indexOf(record) : -1;
  const hasPage = (item: Reading) => item.book_id === book.id && item.last_page !== null;
  const previous = record ? data.records.slice(recordIndex + 1).find(hasPage)?.last_page ?? 0 : book.current_page;
  const following = record ? data.records.slice(0, recordIndex).reverse().find(hasPage)?.last_page : null;
  return <Editor key={record?.id ?? book.id} book={book} record={record} initialDay={initialDay} minimumPage={previous}
    lastAllowedPage={following ?? book.total_pages ?? maximumBookPages} mode={query.get("mode")} />;
}

function Editor({ book, record, initialDay, minimumPage, lastAllowedPage, mode }: {
  book: Book; record?: Reading; initialDay?: string; minimumPage: number; lastAllowedPage: number; mode: string | null;
}) {
  const { data, save } = useBookku();
  const { toast, showAlert, askConfirm } = useFeedback();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [id] = useState(() => record?.id ?? crypto.randomUUID());
  const photoInput = useRef<HTMLInputElement>(null);
  const [showDrawing, setShowDrawing] = useState(false);
  const [questions, setQuestions] = useState(pickThoughtQuestions);
  const [showNote, setShowNote] = useState(() =>
    mode === "reflection" || Boolean(record?.text || record?.mood || record?.drawing_id || readingPhotoIds(record).length));
  const [showMoreQuestions, setShowMoreQuestions] = useState(false);
  const library = useLibraryBookDetails(book.isbn ?? null, !book.cover_url && !book.cover_id);
  const usesLegacyPage = record?.last_page != null;
  const usesReflectionPage = !record?.page_ranges?.length &&
    record?.reflection_page != null;
  const usesRanges = !usesLegacyPage && !usesReflectionPage;
  const today = localDay();
  const [showReadCalendar, setShowReadCalendar] = useState(false);
  const [reopenStart, setReopenStart] = useState<string>();
  const reopening = reopenStart !== undefined;
  const [finishBook, setFinishBook] = useState(false);
  const [readOn, setReadOn] = useState(record?.day ?? initialDay ?? today);
  const [ranges, setRanges] = useState<{ key: number; first?: string; last: string; autoLast?: boolean }[]>(() => record?.page_ranges?.length
    ? record.page_ranges.map(([first, last], key) => ({ key, first: String(first), last: String(last) }))
    : [{ key: 0, first: undefined, last: "" }]);
  const nextRangeKey = useRef(ranges.length);
  const [page, setPage] = useState((record?.reflection_page ?? record?.last_page)?.toString() ?? "");
  const [text, setText] = useState(record?.text ?? "");
  const [mood, setMood] = useState(record?.mood ?? "");
  const [photos, setPhotos] = useState(() => readingPhotoIds(record));
  const [revealedAttachment, setRevealedAttachment] = useState<{ index: number }>();
  const [drawing, setDrawing] = useState<string | null>();
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reward, setReward] = useState<RecordSaveResult>();
  const [error, setError] = useState("");
  const drawingSource = drawing === undefined && record?.drawing_id ? imageUrl(record.drawing_id) : drawing;
  const selectedMood = mood === "기뻐요" ? "신나요" : mood;

  function showPhotoLimit() {
    void showAlert({ title: `사진은 최대 ${maximumRecordPhotos}장까지 선택할 수 있어요.` });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || uploading) return;
    const lastPage = page === "" ? null : Number(page);
    if (lastPage !== null && (!/^[0-9]+$/u.test(page) || lastPage < firstAllowedPage || lastPage > pageLimit)) {
      setError(`${firstAllowedPage}~${pageLimit}쪽 사이의 숫자를 입력해 주세요.`);
      return;
    }
    if (usesRanges && (!readOn || readOn > today)) {
      setError("읽은 날을 확인해 주세요.");
      return;
    }
    if (usesRanges && pageRanges.some(([first, last]) => !Number.isInteger(first) || !Number.isInteger(last) ||
      first < 1 || last < first || last > maximumPage)) {
      setError(`시작 쪽과 끝 쪽을 1~${maximumPage.toLocaleString("ko-KR")}쪽 사이로 입력해 주세요.`);
      return;
    }
    if (photos.reduce((size, photo) => size + photo.length, drawing?.length ?? 0) > 5.9 * 1024 * 1024) {
      setError("첨부 용량이 너무 커요. 사진을 줄여서 다시 저장해 주세요.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (usesRanges && duplicatePages > 0 && !finishing) {
        const repeated = pageRanges.filter(([first, last]) =>
          historyRanges.some(([start, end]) => start <= first && end >= last) &&
          !(record?.day === readOn && record.page_ranges?.some(([start, end]) => start === first && end === last)));
        if (repeated.length) {
          const [first, last] = repeated[0];
          const priorDay = repeated.length === 1 && bookRecords
            .filter((entry) => entry.day <= readOn && readingRanges(entry).some(([a, b]) => a <= first && b >= last))
            .map((entry) => entry.day).sort()[0];
          const when = priorDay ? priorDay.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, "$1년 $2월 $3일에") : "이전에";
          const gaps = unread.length ? ` 아직 읽지 않은 구간은 ${describeRanges(unread.slice(0, 3))}${unread.length > 3 ? " 등" : ""}이에요.` : "";
          const confirmed = await askConfirm({
            title: "이미 읽은 구간이에요",
            message: `${describeRanges(mergeRanges(repeated))}은 ${when} 읽었어요. 다시 기록해도 완독률과 쪽수 코인에는 한 번만 반영돼요.${gaps}`,
            cancelText: "다시 입력하기",
            confirmText: "그대로 기록하기",
          });
          if (!confirmed) return;
        }
      }
      const reading = usesRanges ? { readOn, pageRanges: mergedPreview,
        reopenAt: reopening && !fullyRead ? book.total_pages : undefined } : usesReflectionPage ? { reflectionPage: lastPage } : { lastPage };
      const result = await save<RecordSaveResult>("records", { id, book: book.id, edit: !!record, ...reading, text, mood, photos, drawing });
      if (result?.rewards?.length || result?.furnitureReward) {
        setReward(result);
        return;
      }
      toast.success("독서 기록을 저장했어요.");
      finishSave();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function finishSave() {
    if (state?.fromBookStory && window.history.state?.idx > 0) navigate(-1);
    else navigate(record ? "/journal?day=" + (usesRanges ? readOn : record.day) : "/books/" + book.id, { replace: true });
  }

  const maximumPage = book.total_pages ?? maximumBookPages;
  const firstAllowedPage = usesReflectionPage ? 1 : Math.max(1, minimumPage);
  const pageLimit = usesReflectionPage ? maximumPage : lastAllowedPage;

  const bookRecords = data.records.filter((entry) =>
    entry.book_id === book.id && (entry.id !== record?.id || usesReflectionPage));
  const completed = isBookCompleted(book);
  function savedThrough(entries: Reading[]) {
    const saved = mergeRanges(entries.flatMap(readingRanges));
    if (!reopening || book.current_page !== book.total_pages) return saved;
    return saved.filter(([first]) => first < maximumPage)
      .map(([first, last]): PageRange => [first, Math.min(last, maximumPage - 1)]);
  }
  const savedRanges = savedThrough(bookRecords);

  function rangesThrough(date: string) {
    return date === today ? savedRanges : savedThrough(bookRecords.filter((entry) => entry.day <= date));
  }

  function getSuggestedStart(history: PageRange[]) {
    if (record) return "";
    const end = history.at(-1)?.[1] ?? 0;
    if (end < maximumPage) return String(end + 1);
    return String(missingRanges(history, maximumPage)[0]?.[0] ?? maximumPage);
  }

  const historyRanges = rangesThrough(readOn);
  const suggestedStart = reopenStart ?? getSuggestedStart(historyRanges);
  const finishing = finishBook && book.total_pages !== null;
  const drafts = ranges.filter(({ first, last }) => first || last).map(({ first, last }): PageRange => {
    const start = parsePage(first ?? suggestedStart);
    return [start, Math.max(start, parsePage(last))];
  });
  const pageRanges: PageRange[] = finishing
    ? mergeRanges([...missingRanges(savedRanges, maximumPage), ...(record?.page_ranges ?? [])])
    : drafts;
  const legacyPage = parsePage(page);
  const preview: PageRange[] = usesRanges
    ? pageRanges.filter(([first, last]) => first >= 1 && last <= maximumPage)
    : usesLegacyPage && legacyPage >= firstAllowedPage && legacyPage <= pageLimit ? [[1, legacyPage]] : [];
  const coverage = mergeRanges([...savedRanges, ...preview]);
  const previousPages = countPages(savedRanges);
  const progress = countPages(coverage);
  const status = readingStatus({ ...book, current_page: progress, manually_completed_on: reopening ? null : book.manually_completed_on });
  const fullyRead = status === "complete";
  const locked = finishing || (completed && !record && !reopening);
  const draftEnd = coverage.at(-1)?.[1] ?? 0;
  const addedPages = usesRanges ? progress - previousPages : 0;
  const unread = usesRanges && !fullyRead
    ? coverage.slice(1).map(([first], index): PageRange => [coverage[index][1] + 1, first - 1])
    : [];
  const mergedPreview = mergeRanges([...preview]);
  const duplicatePages = usesRanges ? countPages(mergedPreview) - addedPages : 0;
  const displayedRanges = finishing && pageRanges.length > 0
    ? [{ key: 0, first: String(pageRanges[0][0]), last: String(pageRanges[0][1]) }]
    : ranges;
  const percent = bookPercent(book, progress);
  const [, month, day] = readOn.split("-");
  const dateLabel = readOn === today ? `오늘 (${Number(month)}월 ${Number(day)}일)` : readOn.replaceAll("-", ".");

  function parsePage(value: string) {
    return /^[0-9]+$/u.test(value) ? Number(value) : NaN;
  }

  function updateRange(key: number, field: "first" | "last", value: string) {
    if (parsePage(value) > maximumPage) {
      if (fullyRead) return showFinishedAlert();
      value = String(maximumPage);
    }
    setRanges((current) => current.map((span) => {
      if (span.key !== key) return span;
      if (field === "last") return { ...span, last: value, autoLast: false };
      const first = parsePage(value);
      const last = parsePage(span.last);
      if (span.autoLast || (first >= 1 && first <= maximumPage && (!span.last || last < first))) {
        return { ...span, first: value, last: value, autoLast: true };
      }
      return { ...span, first: value };
    }));
  }

  const activeRange = ranges[ranges.length - 1];
  const previousLast = parsePage(ranges.at(-2)?.last ?? "");
  const quickStart = activeRange.first === "" && !activeRange.last
    ? (Number.isNaN(previousLast) ? 1 : previousLast + 1)
    : parsePage(activeRange.first ?? suggestedStart);
  const quickBase = activeRange.last && !activeRange.autoLast ? parsePage(activeRange.last) : quickStart - 1;

  function decreaseStart(index: number, current: number) {
    const first = String(Math.max(1, current - 1));
    if (finishing) {
      setFinishBook(false);
      const original = ranges[0];
      if (current > 1 && !original.last) {
        setRanges(ranges.map((span, i) => i === 0 ? { ...span, first, last: first, autoLast: true } : span));
      }
      return;
    }
    if (completed && !record && !reopening) {
      setReopenStart(first);
      return;
    }
    // Decreasing a start alone expands coverage. Reopen the last newly covered page too.
    const lastNew = missingRanges(savedRanges, maximumPage).at(-1)?.[1];
    if (!lastNew) return;
    const next = ranges.flatMap((span, i) => {
      const start = i === index ? first : span.first;
      const from = parsePage(start ?? suggestedStart);
      const end = parsePage(span.last);
      if (!(from <= lastNew && end >= lastNew)) return [{ ...span, first: start }];
      if (from === lastNew) return [];
      return [{ ...span, first: start, last: String(lastNew - 1), autoLast: false }];
    });
    setRanges(next.length ? next : [{ key: 0, first: undefined, last: "" }]);
  }

  function showFinishedAlert() {
    void showAlert({
      title: "이미 완독해서 더 추가할 수 없어요.",
      message: finishing ? "완독 버튼을 다시 누르면 구간이나 쪽수를 추가할 수 있어요."
        : completed && !record ? "기존 기록은 내 독서 기록에서 수정할 수 있어요."
        : "읽은 구간을 수정하면 쪽수를 다시 추가할 수 있어요.",
    });
  }

  function resizeRanges(next: PageRange[]) {
    const empty = ranges.filter(({ first, last }) => !first && !last);
    const filled = ranges.filter(({ first, last }) => first || last);
    setRanges([...next.map(([first, last], index) => ({
      key: filled[index].key, first: String(first), last: String(last),
    })), ...empty]);
  }

  function fillUnread([first, last]: PageRange) {
    const values = { first: String(first), last: String(last) };
    const target = ranges.find((span) => !span.first && !span.last);
    if (target) {
      setRanges(ranges.map((span) => span === target ? { key: span.key, ...values } : span));
    } else {
      setRanges([...ranges, { key: nextRangeKey.current++, ...values }]);
    }
  }

  function addPages(amount: number) {
    const last = String(Math.min(maximumPage, quickBase + amount));
    setRanges((current) => current.map((span) => span.key === activeRange.key
      ? { ...span, first: span.first === "" ? String(quickStart) : span.first, last, autoLast: false }
      : span));
  }

  return <form className="bk-form bk-review" onSubmit={submit}>
    <div className="bk-card bk-review-book">
      <BookSummary book={book} library={library} status={status} previewPercent={fullyRead ? 100 : percent ?? undefined} />
    </div>
    <section className="bk-card bk-review-pages" aria-label="읽은 날과 쪽수">
      {usesRanges ? <>
        <div className="bk-review-page-row">
          <span>읽은 날짜</span>
          <button type="button" className="bk-story-date-trigger" aria-label={`읽은 날 ${readOn}`}
            aria-haspopup="dialog" disabled={saving} onClick={() => setShowReadCalendar(true)}>
            <img src={calendarIcon} alt="" /><time dateTime={readOn}>{dateLabel}</time><span aria-hidden="true">⌄</span>
          </button>
        </div>
        {showReadCalendar && <StoryCalendar label="읽은 날" value={readOn} max={today}
          onClose={() => setShowReadCalendar(false)} onSelect={(day) => {
            const start = reopenStart ?? getSuggestedStart(rangesThrough(day));
            setRanges((current) => current.map((span) => span.first === undefined && parsePage(span.last) < parsePage(start)
              ? { ...span, last: start, autoLast: true } : span));
            setReadOn(day);
            setShowReadCalendar(false);
          }} />}
        {finishing && pageRanges.length > 1 && <div className="bk-review-missing">
          <strong>남은 구간 {pageRanges.length}개</strong>
          <span>{describeRanges(pageRanges)}</span>
        </div>}
        <fieldset aria-label="읽은 쪽" disabled={saving}>
          {displayedRanges.map(({ key, first, last }, index) => {
            const start = first ?? suggestedStart;
            const from = parsePage(start);
            function pageControl(field: "first" | "last", value: string, label: string, initial: number) {
              const current = parsePage(value);
              const minimum = field === "last" && from >= 1 && from <= maximumPage ? from : 1;
              const step = (change: number) => updateRange(key, field,
                String(Math.max(minimum, Math.min(maximumPage, Number.isNaN(current) ? initial : current + change))));
              const undo = field === "first" && fullyRead && Number.isFinite(current) && (locked || previousPages < maximumPage);
              const name = `${index + 1}번 ${label} 쪽`;
              const inputId = `review-${key}-${field}`;
              return <div className="bk-review-page-control" data-field={field}>
                {index === 0 && <label htmlFor={inputId}>{label} 쪽</label>}
                <div className="bk-review-page-stepper">
                  <button type="button" aria-label={`${index + 1}번 범위 ${label} 쪽 줄이기`} disabled={!undo && (locked || !(current > minimum))}
                    onClick={() => undo ? decreaseStart(index, current) : step(-1)}>−</button>
                  <input id={inputId} type="text" inputMode="numeric" maxLength={6} aria-label={name} value={value} data-digits={value.length} placeholder="–"
                    readOnly={locked} onClick={locked ? showFinishedAlert : undefined}
                    onChange={(event) => updateRange(key, field, event.target.value)}
                    onBlur={() => {
                      if (field === "last" && current < minimum) updateRange(key, field, String(minimum));
                    }} />
                  <button type="button" aria-label={`${index + 1}번 범위 ${label} 쪽 늘리기`} disabled={!fullyRead && current >= maximumPage}
                    onClick={() => locked || (fullyRead && field === "last") ? showFinishedAlert() : step(1)}>+</button>
                </div>
              </div>;
            }
            return <div className="bk-review-range" key={key}>
              {pageControl("first", start, "시작", 1)}
              <span aria-hidden="true">~</span>
              {pageControl("last", last, "끝", from || 1)}
              {index > 0 && <button type="button" className="bk-review-remove-range" aria-label={`${index + 1}번 범위 삭제`}
                onClick={() => setRanges((current) => current.filter((span) => span.key !== key))}>×</button>}
            </div>;
          })}
        </fieldset>
        <div className="bk-review-range-actions" role="group" aria-label="읽은 구간 조절">
          <button type="button" className="bk-review-add-range" disabled={saving} onClick={() => {
            if (fullyRead) return showFinishedAlert();
            const newKey = nextRangeKey.current++;
            setRanges((current) => [...current, { key: newKey, first: "", last: "" }]);
          }}>+ 구간 추가</button>
          {[5, 10, 20, 30].map((amount) =>
            <button key={amount} type="button" className="bk-review-quick"
              disabled={saving || (!fullyRead && !(quickStart >= 1 && quickBase >= quickStart - 1 && quickBase < maximumPage))}
              onClick={() => fullyRead ? showFinishedAlert() : addPages(amount)}>+{amount}</button>)}
          <button type="button" className="bk-review-finish"
            disabled={saving || (fullyRead && !finishing) || book.total_pages === null} aria-pressed={fullyRead}
            onClick={() => {
              if (reopening) {
                setReopenStart(undefined);
                setRanges([{ key: 0, last: "" }]);
              } else setFinishBook(!finishing);
            }}>완독</button>
        </div>
      </> : <label>{usesReflectionPage ? "감상을 남길 쪽" : "이전 기록의 마지막 쪽"}
        <input type="text" inputMode="numeric" value={page} onChange={(event) => setPage(event.target.value)} disabled={saving} />
      </label>}
      <div className="bk-review-progress">
        {reopening && !fullyRead && <small>{book.total_pages !== null && book.current_page === book.total_pages
          ? `저장하면 기존 기록에서 마지막 ${book.total_pages}쪽을 제외하고 완독을 해제해요.`
          : "저장하면 완독을 해제해요."}</small>}
        {duplicatePages > 0 && <small>이미 기록한 {duplicatePages}쪽은 추가 분량에서 제외했어요.</small>}
        {book.total_pages !== null ? <ProgressMeter book={book} coverage={coverage} pages={progress}
          selection={usesRanges && !locked && !saving && preview.length === drafts.length && preview.length > 0 ? {
            saved: savedRanges, drafts: mergedPreview, onResize: resizeRanges,
          } : undefined}
          editor={{ draftEnd, disabled: saving || finishing || reopening }} /> : <div className="bk-review-page-row">
          <strong>읽은 쪽수</strong>
          <BookTotalPages book={book} draftEnd={draftEnd} disabled={saving} />
        </div>}
        {unread.length > 0 && <div className="bk-review-unread" role="group" aria-labelledby="unread-title">
          <strong id="unread-title">아직 읽지 않은 구간</strong>
          <div>{unread.map((range) => <button key={range[0]} type="button" className="bk-chip" disabled={saving}
            onClick={() => fillUnread(range)}>{describeRanges([range])}</button>)}</div>
        </div>}
        {usesRanges && !record && book.total_pages === null &&
          <button type="button" className="bk-chip" disabled={saving} onClick={async () => {
            setSaving(true);
            try {
              await save("books/completion", { book: book.id, completed: !completed });
              toast.success(completed ? "완독을 취소했어요." : "완독으로 표시했어요.");
            } catch (cause) { toast.error((cause as Error).message); }
            finally { setSaving(false); }
          }}>{completed ? "완독 취소" : "쪽수 없이 완독"}</button>}
      </div>
    </section>
    <div className="bk-card bk-review-note-disclosure">
      <button type="button" className="bk-review-option" aria-expanded={showNote} aria-controls="review-note"
        onClick={() => setShowNote(!showNote)}>
        <img className="bk-review-icon" src={noteIcon} alt="" />
        <span className="bk-review-option-label">생각노트</span>
        <span className="bk-review-option-arrow" aria-hidden="true">▾</span>
      </button>
      <div id="review-note" className="bk-review-note-fold" hidden={!showNote}>
        <div className="bk-review-note-fold-inner">
          <section className="bk-review-note-content" aria-label="생각노트">
            <div className="bk-review-note-heading">
              <button type="button" className="action-button action-text bk-review-prompts-toggle" aria-expanded={showMoreQuestions}
                aria-controls="review-prompts" onClick={() => setShowMoreQuestions(!showMoreQuestions)}>
                <span className="bk-review-prompt-icon" aria-hidden="true">🐻</span>
                <span className="bk-review-prompt-label">{showMoreQuestions ? "질문 접기" : "무엇을 쓸지 모르겠다면?"}</span>
              </button>
            </div>
            <div id="review-prompts" className="bk-review-prompts-panel" hidden={!showMoreQuestions}>
              <ul className="bk-review-prompts" aria-live="polite" aria-atomic="true">
                {questions.map((question, index) => <li key={index}>
                  <span><span aria-hidden="true">{index === 0 ? "⭐" : "🌱"} </span>{question}</span>
                  <button type="button" aria-label={`${index + 1}번 질문 새로고침`}
                    onClick={() => setQuestions((current) => {
                      const [replacement] = pickThoughtQuestions(current, 1);
                      return current.map((item, position) => position === index ? replacement : item);
                    })}>
                    <span aria-hidden="true">↻</span>
                  </button>
                </li>)}
              </ul>
            </div>
            <div className="bk-review-entry">
              {(photos.length > 0 || drawingSource) && <MediaCarousel trackClassName="bk-review-attachments"
                revealSlide={revealedAttachment} slides={[
                ...photos.map((photo, index) => {
                  const label = photos.length === 1 ? "사진" : `사진 ${index + 1}`;
                  return { label, content: <figure>
                    <img src={photo.startsWith("data:") ? photo : imageUrl(photo)} alt={`첨부 ${label}`} />
                    <button type="button" aria-label={`${label} 지우기`} disabled={uploading || saving}
                      onClick={() => {
                        setPhotos((current) => current.filter((_, position) => position !== index));
                        setRevealedAttachment({ index: Math.max(0, Math.min(index, photos.length - (drawingSource ? 1 : 2))) });
                      }}>×</button>
                  </figure> };
                }),
                ...(drawingSource ? [{ label: "그림", content: <figure>
                  <img src={drawingSource} alt="첨부 그림" />
                  <button type="button" aria-label="그림 편집" aria-haspopup="dialog" onClick={() => setShowDrawing(true)}>
                    <img className="bk-review-icon" src={pencilIcon} alt="" />
                  </button>
                </figure> }] : []),
              ]} />}
              <div className="bk-review-paper">
                <textarea autoFocus={mode === "reflection" && showNote} aria-label="책을 읽고 어떤 느낌이 들었나요?" value={text} onChange={(event) => setText(event.target.value)}
                  maxLength={6000} rows={4} placeholder="오늘의 이야기를 남겨 봐요. #책추천처럼 해시태그를 쓸 수 있어요." />
                <span aria-hidden="true">🌱</span>
              </div>
            </div>
            <div className="bk-review-actions">
              <button type="button" className="action-button" disabled={uploading || saving} onClick={() => {
                if (photos.length >= maximumRecordPhotos) showPhotoLimit();
                else photoInput.current?.click();
              }}>
                <img className="bk-review-icon" src={cameraIcon} alt="" /> <span>{uploading ? "사진 준비 중…" : "사진 첨부"}</span>
              </button>
              <button type="button" className="action-button" aria-haspopup="dialog" onClick={() => setShowDrawing(true)}>
                <img className="bk-review-icon" src={pencilIcon} alt="" /> <span>그림 그리기</span>
              </button>
            </div>
            <div className="bk-review-feelings" role="group" aria-label="감정 선택">
              <div className="bk-moods">{readingMoods.map(([face, name]) =>
                <button type="button" key={name} className="bk-chip" aria-pressed={selectedMood === name} disabled={saving}
                  onClick={() => setMood(selectedMood === name ? "" : name)}>
                  <img src={face} alt="" />{name}
                </button>)}</div>
            </div>
            <input ref={photoInput} type="file" accept="image/*" multiple aria-label="독서 사진" hidden disabled={uploading || saving} onChange={async (event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = "";
              if (files.length === 0) return;
              if (photos.length + files.length > maximumRecordPhotos) {
                showPhotoLimit();
                return;
              }
              setUploading(true);
              setError("");
              try {
                const prepared: string[] = [];
                for (const file of files) prepared.push(await preparePhoto(file));
                setPhotos((current) => [...current, ...prepared]);
                setRevealedAttachment({ index: photos.length });
              } catch (cause) {
                setError((cause as Error).message);
              } finally {
                setUploading(false);
              }
            }} />
          </section>
        </div>
      </div>
    </div>
    {showDrawing && <Overlay kind="sheet" title="그림 그리기" className="bk-drawing-sheet"
      onClose={() => setShowDrawing(false)}>
      <Drawing initial={drawingSource ?? undefined} onAttach={(result) => {
        if (result !== undefined) setDrawing(result);
        if (result === null) setRevealedAttachment({ index: Math.max(0, photos.length - 1) });
        else if (result || drawingSource) setRevealedAttachment({ index: photos.length });
        setShowDrawing(false);
      }} />
    </Overlay>}
    {error && <p className="bk-card" role="alert">{error}</p>}
    <footer className="bk-review-save">
      <button type="submit" className="bk-button bk-review-save-button" disabled={saving || uploading}>
        <img className="bk-review-icon" src={bookIcon} alt="" /> {saving ? "저장 중…" : "독서 기록 저장하기"}
      </button>
    </footer>
    {reward && <CoinRewardDialog reward={reward} onClose={finishSave} />}
  </form>;
}

function CoinRewardDialog({ reward, onClose }: { reward: RecordSaveResult; onClose: () => void }) {
  const totals = new Map<string, number>();
  for (const { kind, coins } of reward.rewards) {
    const label = coinLabels[kind];
    totals.set(label, (totals.get(label) ?? 0) + coins);
  }
  const earned = reward.rewards.reduce((sum, { coins }) => sum + coins, 0);

  return <Overlay title={earned ? "코인을 받았어요!" : "가구를 받았어요!"} className="coin-reward-modal" closeButton={false}
    backdrop={false} historyEntry={false} onClose={onClose}
    illustration={earned ? <img className="coin-reward-art" src={coinIcon} alt="" /> : undefined}
    footer={<>
      {reward.furnitureReward && <Link className="bk-chip" to="/decorate"
        state={{ previewItem: reward.furnitureReward.id }}>내 가구 보기</Link>}
      <Button type="button" autoFocus onClick={onClose}>확인</Button>
    </>}>
    {reward.furnitureReward && <p className="bk-collection-reward-name">{reward.furnitureReward.name} 받았어요.</p>}
    {earned > 0 && <>
      <p className="coin-reward-total">+{earned.toLocaleString("ko-KR")}코인</p>
      <dl className="coin-reward-details">
        {[...totals].map(([label, coins]) => <div key={label}>
          <dt>{label}</dt><dd>+{coins.toLocaleString("ko-KR")}</dd>
        </div>)}
        <div className="coin-reward-balance">
          <dt>보유 코인</dt><dd>{reward.coins.toLocaleString("ko-KR")}코인</dd>
        </div>
      </dl>
    </>}
  </Overlay>;
}
