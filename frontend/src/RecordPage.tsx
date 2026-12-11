import { useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { type Book, type Reading, type RecordSaveResult, coinLabels, imageUrl, isBookCompleted, localDay, maximumBookPages, preparePhoto, readingPhotoIds, useBookku } from "./bookku-data";
import { BookCover, BookTotalPages, MissingBook, StoryCalendar } from "./Books";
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

export function RecordPage() {
  const { bookId } = useParams();
  const [query] = useSearchParams();
  const { data } = useBookku();
  const book = data.books.find((item) => item.id === bookId);
  const editId = query.get("edit");
  const record = editId ? data.records.find((item) => item.id === editId && item.book_id === bookId) : undefined;
  if (!book || (editId && !record)) return <MissingBook />;
  const recordIndex = record ? data.records.indexOf(record) : -1;
  const hasPage = (item: Reading) => item.book_id === book.id && item.last_page !== null;
  const previous = record ? data.records.slice(recordIndex + 1).find(hasPage)?.last_page ?? 0 : book.current_page;
  const following = record ? data.records.slice(0, recordIndex).reverse().find(hasPage)?.last_page : null;
  return <Editor key={record?.id ?? book.id} book={book} record={record} minimumPage={previous}
    lastAllowedPage={following ?? book.total_pages ?? maximumBookPages} mode={query.get("mode")} />;
}

function Editor({ book, record, minimumPage, lastAllowedPage, mode }: {
  book: Book; record?: Reading; minimumPage: number; lastAllowedPage: number; mode: string | null;
}) {
  const { data, save } = useBookku();
  const { toast, showAlert } = useFeedback();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [id] = useState(() => record?.id ?? crypto.randomUUID());
  const photoInput = useRef<HTMLInputElement>(null);
  const [showDrawing, setShowDrawing] = useState(false);
  const [questions, setQuestions] = useState(pickThoughtQuestions);
  const [showNote, setShowNote] = useState(() =>
    mode === "reflection" || Boolean(record?.text || record?.mood || record?.drawing_id || readingPhotoIds(record).length));
  const [showMoreQuestions, setShowMoreQuestions] = useState(false);
  const usesLegacyPage = record?.last_page != null;
  const usesReflectionPage = !record?.page_ranges?.length &&
    (record?.reflection_page != null || (!usesLegacyPage && book.total_pages === null && mode === "reflection"));
  const usesRanges = !usesLegacyPage && !usesReflectionPage;
  const today = localDay();
  const [showReadCalendar, setShowReadCalendar] = useState(false);
  const [readOn, setReadOn] = useState(record?.day ?? today);
  const [ranges, setRanges] = useState<{ key: number; first?: string; last: string }[]>(() => record?.page_ranges?.length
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
    const pageRanges = ranges.filter(({ first, last }) => first || last)
      .map(({ first, last }) => {
        const start = parsePage(first ?? suggestedStart);
        return [start, Math.max(start, parsePage(last))] as const;
      });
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
      const reading = usesRanges ? { readOn, pageRanges } : usesReflectionPage ? { reflectionPage: lastPage } : { lastPage };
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
  const legacyPage = book.legacy_page ?? book.current_page;
  const summaryPage = (book.range_pages || legacyPage).toLocaleString("ko-KR");
  const bookRecords = data.records.filter(({ book_id }) => book_id === book.id);
  function getPreviousEnd(day: string) {
    let previousDay = "";
    let previousEnd = 0;
    for (const entry of bookRecords) {
      if (entry.day >= day || entry.day < previousDay) continue;
      const end = Math.max(entry.last_page ?? 0, ...(entry.page_ranges ?? []).map(([, last]) => last));
      if (!end) continue;
      previousEnd = entry.day === previousDay ? Math.max(previousEnd, end) : end;
      previousDay = entry.day;
    }
    return previousEnd;
  }
  function getSuggestedStart(previousEnd: number) {
    return !record && previousEnd < maximumPage ? String(previousEnd + 1) : "";
  }
  const previousEnd = record ? 0 : getPreviousEnd(readOn);
  const suggestedStart = getSuggestedStart(previousEnd);
  const savedRanges = bookRecords
    .flatMap(({ page_ranges }) => page_ranges ?? [])
    .sort(([first], [nextFirst]) => first - nextFirst);
  const highlightedRanges: [number, number][] = [];
  for (const [first, last] of savedRanges) {
    const previous = highlightedRanges.at(-1);
    if (previous && first <= previous[1] + 1) previous[1] = Math.max(previous[1], last);
    else highlightedRanges.push([first, last]);
  }

  function parsePage(value: string) {
    return /^[0-9]+$/u.test(value) ? Number(value) : NaN;
  }

  function updateRange(key: number, field: "first" | "last", value: string) {
    setRanges((current) => current.map((span) => {
      if (span.key !== key) return span;
      if (field === "last") return { ...span, last: value };
      const first = parsePage(value);
      const last = parsePage(span.last);
      return { ...span, first: value, last: first >= 1 && first <= maximumPage &&
        (!span.last || last < first) ? value : span.last };
    }));
  }

  const bookSummary = <div className="bk-review-book-summary">
    <BookCover book={book} hideTitle />
    <div className="bk-review-book-details">
      <strong className="bk-review-book-title">{book.title}</strong>
      {book.author && <p>{book.author} 저</p>}
    </div>
  </div>;

  return <form className="bk-form bk-review" onSubmit={submit}>
    <div className="bk-card bk-selected-book bk-review-book">
      {bookSummary}
      <div className="bk-review-progress">
        <div className="bk-review-page-value">
          <span>{book.range_pages ? "읽은 범위" : "이전 기록"}</span>
          {summaryPage}{book.total_pages === null ? "쪽" : <> / <BookTotalPages book={book} inline disabled={saving} /></>}
          {isBookCompleted(book) && <span className="bk-review-completed">완독</span>}
        </div>
        {book.total_pages !== null && <div className="bk-review-progress-track" role="img"
          aria-label={highlightedRanges.length
            ? `읽은 구간 ${highlightedRanges.map(([first, last]) => first === last ? `${first}쪽` : `${first}~${last}쪽`).join(", ")}`
            : "저장된 읽은 구간 없음"}>
          {highlightedRanges.map(([first, last]) => <span key={first} aria-hidden="true" style={{
            insetInlineStart: `${(first - 1) / maximumPage * 100}%`,
            inlineSize: `${(last - first + 1) / maximumPage * 100}%`,
          }} />)}
        </div>}
        {book.total_pages === null && <BookTotalPages book={book} disabled={saving} />}
      </div>
    </div>
    <section className="bk-card bk-review-pages" aria-label="읽은 날과 쪽수">
      {usesRanges ? <>
        <div className="bk-review-page-row">
          <span>읽은 날</span>
          <button type="button" className="bk-story-date-trigger" aria-label={`읽은 날 ${readOn}`}
            aria-haspopup="dialog" disabled={saving} onClick={() => setShowReadCalendar(true)}>
            <time dateTime={readOn}>{readOn.replaceAll("-", ".")}</time><img src={calendarIcon} alt="" />
          </button>
        </div>
        {showReadCalendar && <StoryCalendar label="읽은 날" value={readOn} max={today}
          onClose={() => setShowReadCalendar(false)} onSelect={(day) => {
            const start = record ? "" : getSuggestedStart(getPreviousEnd(day));
            setRanges((current) => current.map((span) => span.first === undefined && parsePage(span.last) < parsePage(start)
              ? { ...span, last: start } : span));
            setReadOn(day);
            setShowReadCalendar(false);
          }} />}
        {previousEnd > 0 && <p className="bk-review-previous-end">지난 기록 {previousEnd.toLocaleString("ko-KR")}쪽까지</p>}
        <div className="bk-review-page-row">
          <span id="bk-review-range-label">읽은 쪽</span>
          <fieldset aria-labelledby="bk-review-range-label" disabled={saving}>
            {ranges.map(({ key, first, last }, index) => {
              const start = first ?? suggestedStart;
              const from = parsePage(start);
              function pageControl(field: "first" | "last", value: string, label: string, initial: number) {
                const current = parsePage(value);
                const minimum = field === "last" && from >= 1 && from <= maximumPage ? from : 1;
                const step = (change: number) => updateRange(key, field,
                  String(Math.max(minimum, Math.min(maximumPage, Number.isNaN(current) ? initial : current + change))));
                const name = `${index + 1}번 ${label} 쪽`;
                return <div className="bk-review-page-stepper">
                  <button type="button" aria-label={`${index + 1}번 범위 ${label} 쪽 줄이기`} disabled={!(current > minimum)} onClick={() => step(-1)}>−</button>
                  <input type="text" inputMode="numeric" maxLength={6} aria-label={name} value={value} placeholder={label}
                    onChange={(event) => updateRange(key, field, event.target.value)}
                    onBlur={() => {
                      if (field === "last" && current < minimum) updateRange(key, field, String(minimum));
                    }} />
                  <button type="button" aria-label={`${index + 1}번 범위 ${label} 쪽 늘리기`} disabled={current >= maximumPage} onClick={() => step(1)}>+</button>
                </div>;
              }
              return <div className="bk-review-range" key={key}>
                {pageControl("first", start, "시작", 1)}
                <span aria-hidden="true">~</span>
                {pageControl("last", last, "끝", from || 1)}
                <span className="bk-review-range-unit">쪽</span>
                {index === ranges.length - 1 && ranges.length < 100 &&
                  <button className="bk-chip bk-review-add-range" type="button" onClick={() => {
                    const key = nextRangeKey.current++;
                    setRanges((current) => [...current, { key, first: "", last: "" }]);
                  }}>+ 구간</button>}
                {ranges.length > 1 && <button type="button" aria-label={`${index + 1}번 범위 삭제`}
                  onClick={() => setRanges((current) => current.filter((span) => span.key !== key))}>×</button>}
              </div>;
            })}
          </fieldset>
        </div>
      </> : <label>{usesReflectionPage ? "감상을 남길 쪽" : "이전 기록의 마지막 쪽"}
        <input type="text" inputMode="numeric" value={page} onChange={(event) => setPage(event.target.value)} disabled={saving} />
      </label>}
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
                <textarea autoFocus={mode === "reflection"} aria-label="책을 읽고 어떤 느낌이 들었나요?" value={text} onChange={(event) => setText(event.target.value)}
                  maxLength={6000} rows={4} placeholder="오늘의 이야기를 남겨 봐요. #책추천처럼 해시태그를 쓸 수 있어요." />
                <span aria-hidden="true">🌱</span>
              </div>
            </div>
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
