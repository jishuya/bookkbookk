import { useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { type Book, type Reading, type RecordSaveResult, coinLabels, imageUrl, maximumBookPages, preparePhoto, readingPhotoIds, useBookku } from "./bookku-data";
import { bookReadingDates, BookCover, BookTotalPages, MissingBook, StoryPageEntry, type ReadingSchedule } from "./Books";
import { Drawing } from "./Drawing";
import { useFeedback } from "./feedback";
import { Overlay } from "./Overlay";
import { Button } from "./ui";
import coinIcon from "./assets/bookku/reading/icons/home-icon-coin.webp";
import { MediaCarousel } from "./MediaCarousel";
import { readingMoods } from "./reading-moods";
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
  const priorPage = !record && book.current_page === book.total_pages
    ? data.records.find((item) => hasPage(item) && item.last_page !== book.total_pages)?.last_page ?? 0
    : previous;
  return <Editor key={record?.id ?? book.id} book={book} record={record} previous={previous} minimumPage={priorPage}
    lastAllowedPage={following ?? book.total_pages ?? maximumBookPages} mode={query.get("mode")} />;
}

function Editor({ book, record, previous, minimumPage, lastAllowedPage, mode }: {
  book: Book; record?: Reading; previous: number; minimumPage: number; lastAllowedPage: number; mode: string | null;
}) {
  const { data, save } = useBookku();
  const { toast, showAlert } = useFeedback();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [id] = useState(() => record?.id ?? crypto.randomUUID());
  const photoInput = useRef<HTMLInputElement>(null);
  const [showDrawing, setShowDrawing] = useState(false);
  const [questions, setQuestions] = useState(pickThoughtQuestions);
  const [showMood, setShowMood] = useState(Boolean(record?.mood));
  const [showNote, setShowNote] = useState(() =>
    mode === "reflection" || Boolean(record?.text || record?.drawing_id || readingPhotoIds(record).length));
  const [showMoreQuestions, setShowMoreQuestions] = useState(false);
  const usesReflectionPage = record?.reflection_page != null || (book.total_pages === null && (mode === "reflection" || record?.last_page === null));
  const [page, setPage] = useState((record?.reflection_page ?? record?.last_page)?.toString() ?? "");
  const [readingSchedule, setReadingSchedule] = useState<ReadingSchedule>();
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
  const hasNote = Boolean(text.trim() || photos.length || drawingSource);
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
    if (readingSchedule && readingSchedule.startedOn > readingSchedule.endedOn) {
      setError("시작일은 종료일보다 늦을 수 없어요.");
      return;
    }
    if (photos.reduce((size, photo) => size + photo.length, drawing?.length ?? 0) > 5.9 * 1024 * 1024) {
      setError("첨부 용량이 너무 커요. 사진을 줄여서 다시 저장해 주세요.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const result = await save<RecordSaveResult>("records", { id, book: book.id, edit: !!record, ...(usesReflectionPage ? { reflectionPage: lastPage } : { lastPage }), readingSchedule, text, mood, photos, drawing });
      if (result?.rewards?.length) {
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
    else navigate(record ? "/journal?day=" + record.day : "/books/" + book.id, { replace: true });
  }

  const firstAllowedPage = usesReflectionPage ? 1 : Math.max(1, minimumPage);
  const pageLimit = usesReflectionPage ? book.total_pages ?? maximumBookPages : lastAllowedPage;
  const enteredPage = /^[0-9]+$/u.test(page) ? Number(page) : NaN;
  const previewPage = usesReflectionPage ? book.current_page : Math.min(lastAllowedPage, page
    ? Math.max(firstAllowedPage, Number.isSafeInteger(enteredPage) ? enteredPage : previous)
    : previous);
  const bookSummary = <div className="bk-review-book-summary">
    <BookCover book={book} hideTitle page={previewPage} />
    <div className="bk-review-book-details">
      <div className="bk-review-book-title">
        <strong>{book.title}</strong>
        <span>{book.manually_completed_on || (record ? book.current_page : previewPage) === book.total_pages ? "완독" : "읽는 중"}</span>
      </div>
      {book.author && <p>{book.author} 저</p>}
    </div>
  </div>;

  return <form className="bk-form bk-review" onSubmit={submit}>
    <div className="bk-card bk-selected-book bk-review-book">
      {bookSummary}
      <section className="bk-story-progress">
        {usesReflectionPage ? <label>감상을 남길 쪽 <small>(선택)</small>
          <input type="text" inputMode="numeric" value={page} onChange={(event) => setPage(event.target.value)} disabled={saving} />
        </label> : <StoryPageEntry book={book} {...bookReadingDates(book, data.records)}
          minimumPage={firstAllowedPage} maximumPage={lastAllowedPage}
          draft={{ page, previewPage, fallbackPage: previous, disabled: saving, autoFocus: mode === "pages",
            onPageChange: setPage, onScheduleChange: setReadingSchedule }} />}
        {(usesReflectionPage || book.total_pages === null) && <BookTotalPages book={book} />}
      </section>
      {!usesReflectionPage && <p>마지막으로 읽은 쪽만 입력해도 저장할 수 있어요.</p>}
    </div>
    <div className="bk-review-options">
      <div>
        <button type="button" className="bk-review-option" aria-expanded={showMood} aria-controls="review-feelings"
          onClick={() => setShowMood(!showMood)}>
          <span aria-hidden="true">😊</span>
          <span>{selectedMood ? `감정 · ${selectedMood}` : "감정 추가"}</span>
          {selectedMood && <small>변경</small>}
          <span aria-hidden="true">{showMood ? "▾" : "▸"}</span>
        </button>
        <section id="review-feelings" className="bk-card bk-review-feelings" aria-label="감정" hidden={!showMood}>
          <div className="bk-moods" role="group" aria-label="감정 선택">{readingMoods.map(([face, name]) =>
            <button type="button" key={name} className="bk-chip" aria-pressed={selectedMood === name} disabled={saving}
              onClick={() => setMood(selectedMood === name ? "" : name)}>
              <img src={face} alt="" />{name}
          </button>)}</div>
        </section>
      </div>
      <div>
        <button type="button" className="bk-review-option" aria-expanded={showNote} aria-controls="review-note"
          onClick={() => setShowNote(!showNote)}>
          <img className="bk-review-icon" src={noteIcon} alt="" />
          <span>{hasNote ? "생각 노트 작성됨" : "생각 노트 추가"}</span>
          {hasNote && <small>수정</small>}
          <span aria-hidden="true">{showNote ? "▾" : "▸"}</span>
        </button>
        <section id="review-note" className="bk-card bk-review-note" aria-labelledby="review-note-title" hidden={!showNote}>
            <div className="bk-review-note-heading">
              <h2 id="review-note-title"><img className="bk-review-icon" src={noteIcon} alt="" /> 생각 노트</h2>
              <button type="button" className="action-button action-text bk-review-prompts-toggle" aria-expanded={showMoreQuestions}
                aria-controls="review-prompts" onClick={() => setShowMoreQuestions(!showMoreQuestions)}>
                {showMoreQuestions ? "질문 접기" : "질문 보기"}
                <span aria-hidden="true">{showMoreQuestions ? "▴" : "▾"}</span>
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
                <span aria-hidden="true">🐻</span>
              </div>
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

  return <Overlay title="코인을 받았어요!" className="coin-reward-modal" closeButton={false}
    backdrop={false} historyEntry={false} onClose={onClose}
    illustration={<img className="coin-reward-art" src={coinIcon} alt="" />}
    footer={<Button type="button" autoFocus onClick={onClose}>확인</Button>}>
    <p className="coin-reward-total">+{earned.toLocaleString("ko-KR")}코인</p>
    <dl className="coin-reward-details">
      {[...totals].map(([label, coins]) => <div key={label}>
        <dt>{label}</dt><dd>+{coins.toLocaleString("ko-KR")}</dd>
      </div>)}
      <div className="coin-reward-balance">
        <dt>보유 코인</dt><dd>{reward.coins.toLocaleString("ko-KR")}코인</dd>
      </div>
    </dl>
  </Overlay>;
}
