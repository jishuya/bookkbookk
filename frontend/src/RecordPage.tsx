import { useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { type Book, type Reading, type RecordSaveResult, coinLabels, imageUrl, preparePhoto, useBookku } from "./bookku-data";
import { BookCover, MissingBook } from "./Books";
import { Drawing } from "./Drawing";
import { useFeedback } from "./feedback";
import { Overlay } from "./Overlay";
import bookIcon from "../../screen/icon/book2.png";
import cameraIcon from "../../screen/icon/camera.png";
import clipIcon from "../../screen/icon/clip.png";
import pencilIcon from "../../screen/icon/pencil.png";
import heartIcon from "../../screen/icon/heart.png";
import starIcon from "../../screen/icon/star.png";
import noteIcon from "../../screen/icon/note.png";
import happyIcon from "../../screen/logreading/happy.png";
import angryIcon from "../../screen/logreading/angry.png";
import curiousIcon from "../../screen/logreading/curious.png";
import sadIcon from "../../screen/logreading/sad.png";
import scaredIcon from "../../screen/logreading/scared.png";

const feelings = [[happyIcon, "신나요"], [angryIcon, "화나요"], [curiousIcon, "궁금해요"],
  [sadIcon, "슬퍼요"], [scaredIcon, "무서워요"]];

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

function pickThoughtQuestions(excluded: string[] = []) {
  const remaining = thoughtQuestions.filter((question) => !excluded.includes(question));
  return Array.from({ length: 3 }, () => {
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
  return <Editor key={record?.id ?? book.id} book={book} record={record} previous={previous}
    lastAllowedPage={following ?? book.total_pages} mode={query.get("mode")} />;
}

function Editor({ book, record, previous, lastAllowedPage, mode }: {
  book: Book; record?: Reading; previous: number; lastAllowedPage: number; mode: string | null;
}) {
  const { save } = useBookku();
  const { toast } = useFeedback();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [id] = useState(() => record?.id ?? crypto.randomUUID());
  const photoInput = useRef<HTMLInputElement>(null);
  const [showDrawing, setShowDrawing] = useState(false);
  const [questions, setQuestions] = useState(pickThoughtQuestions);
  const [showMoreQuestions, setShowMoreQuestions] = useState(false);
  const [page, setPage] = useState(record?.last_page?.toString() ?? "");
  const [text, setText] = useState(record?.text ?? "");
  const [quote, setQuote] = useState(record?.quote ?? "");
  const [mood, setMood] = useState(record?.mood ?? "");
  const [photo, setPhoto] = useState<string | null>();
  const [drawing, setDrawing] = useState<string | null>();
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const photoSource = photo === undefined && record?.photo_id ? imageUrl(record.photo_id) : photo;
  const drawingSource = drawing === undefined && record?.drawing_id ? imageUrl(record.drawing_id) : drawing;
  const selectedMood = mood === "기뻐요" ? "신나요" : mood;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || uploading) return;
    setSaving(true);
    setError("");
    try {
      const result = await save<RecordSaveResult>("records", { id, book: book.id, edit: !!record, lastPage: page === "" ? null : Number(page), text, quote, mood, photo, drawing });
      if (result?.rewards?.length) {
        const totals = new Map<string, number>();
        for (const reward of result.rewards) {
          const label = coinLabels[reward.kind];
          totals.set(label, (totals.get(label) ?? 0) + reward.coins);
        }
        const earned = [...totals.values()].reduce((sum, amount) => sum + amount, 0);
        const details = [...totals].map(([label, amount]) => `${label} +${amount}`).join(" · ");
        toast.success(`+${earned}코인 · ${details} · 보유 ${result.coins}코인`);
      } else {
        toast.success("독서 기록을 저장했어요.");
      }
      if (!record && state?.fromBookStory && window.history.state?.idx > 0) navigate(-1);
      else navigate(record ? "/journal?day=" + record.day : "/books/" + book.id, { replace: true });
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const firstAllowedPage = Math.max(1, previous);
  const enteredPage = page === "" ? previous : Number(page);

  function stepPage(offset: number) {
    setPage((value) => {
      const next = (value === "" ? previous : Number(value)) + offset;
      const wholePage = offset > 0 ? Math.floor(next) : Math.ceil(next);
      return String(Math.min(lastAllowedPage, Math.max(firstAllowedPage, wholePage)));
    });
  }

  const bookSummary = <div className="bk-review-book-summary">
    <BookCover book={book} hideTitle />
    <div className="bk-review-book-details">
      <div className="bk-review-book-title">
        <strong>{book.title}</strong>
        <span>{book.current_page === book.total_pages ? "완독" : "읽는 중"}</span>
      </div>
      {book.author && <p>{book.author} 저</p>}
      <p className="bk-review-book-prompt"><img className="bk-review-icon" src={starIcon} alt="" /> 책을 읽고 어떤 생각이 들었나요?</p>
    </div>
  </div>;

  return <form className="bk-form bk-review" onSubmit={submit}>
    <div className="bk-card bk-selected-book bk-review-book">
      {bookSummary}
      <div className="bk-review-pages">
        <div className="bk-review-page-heading">
          <label htmlFor="review-last-page">오늘 마지막으로 읽은 쪽</label>
          <p>전체 <strong>{book.total_pages.toLocaleString("ko-KR")}쪽</strong></p>
        </div>
        <div className="bk-review-page-stepper">
          <button type="button" className="bk-chip" aria-label="읽은 쪽수 1쪽 줄이기"
            disabled={enteredPage <= firstAllowedPage} onClick={() => stepPage(-1)}>−</button>
          <input id="review-last-page" type="number" inputMode="numeric" min={firstAllowedPage} max={lastAllowedPage}
            value={page} autoFocus={mode === "pages"} placeholder={`지난번 ${previous}쪽`}
            onChange={(event) => setPage(event.target.value)} />
          <button type="button" className="bk-chip" aria-label="읽은 쪽수 1쪽 늘리기"
            disabled={page !== "" && enteredPage >= lastAllowedPage} onClick={() => stepPage(1)}>+</button>
        </div>
        {page !== "" && <p>새로 읽은 쪽수 <strong>{Math.max(0, enteredPage - previous)}쪽</strong></p>}
      </div>
    </div>
    <section className="bk-card bk-review-note" aria-labelledby="review-note-title">
      <div className="bk-review-note-heading">
        <h2 id="review-note-title"><img className="bk-review-icon" src={noteIcon} alt="" /> 생각 노트</h2>
        <button type="button" className="action-button action-text bk-review-prompts-toggle" aria-expanded={showMoreQuestions}
          aria-controls="review-prompts" onClick={() => setShowMoreQuestions(!showMoreQuestions)}>
          {showMoreQuestions ? "질문 접기" : "질문 보기"}
          <span aria-hidden="true">{showMoreQuestions ? "▴" : "▾"}</span>
        </button>
      </div>
      <div id="review-prompts" hidden={!showMoreQuestions}>
        <ul className="bk-review-prompts" aria-live="polite" aria-atomic="true">
          {questions.map((question, index) => <li key={question}>
            <span aria-hidden="true">{["⭐", "🌱", "🪻"][index]} </span>{question}
          </li>)}
        </ul>
        <button type="button" className="action-button action-text bk-review-prompts-refresh" onClick={() => setQuestions(pickThoughtQuestions(questions))}>
          <span aria-hidden="true">↻</span> 다른 질문 보기
        </button>
      </div>
      <div className="bk-review-paper">
        <textarea autoFocus={mode === "reflection"} aria-label="책을 읽고 어떤 느낌이 들었나요?" value={text} onChange={(event) => setText(event.target.value)}
          maxLength={6000} rows={4} placeholder="오늘의 이야기를 남겨 봐요." />
        <span aria-hidden="true">🐻</span>
      </div>
      <details className="bk-review-quote" open={Boolean(record?.quote)}>
        <summary>글귀 남기기 <small>(선택)</small></summary>
        <label htmlFor="review-quote">인상 깊은 글귀</label>
        <div className="bk-review-paper">
          <textarea id="review-quote" value={quote} onChange={(event) => setQuote(event.target.value)}
            maxLength={6000} rows={3} placeholder="책에서 기억하고 싶은 문장을 적어 봐요." />
        </div>
      </details>
      <p className="bk-review-attachment-label"><img className="bk-review-icon" src={clipIcon} alt="" /> 사진이나 그림을 덧붙여도 좋아요 <small>(선택)</small></p>
      <div className="bk-review-actions">
        <button type="button" className="action-button" disabled={uploading || saving} onClick={() => photoInput.current?.click()}>
          <img className="bk-review-icon" src={cameraIcon} alt="" /> <span>{uploading ? "사진 준비 중…" : "사진 첨부"}</span>
        </button>
        <button type="button" className="action-button" aria-haspopup="dialog" onClick={() => setShowDrawing(true)}>
          <img className="bk-review-icon" src={pencilIcon} alt="" /> <span>그림 그리기</span>
        </button>
      </div>
      <input ref={photoInput} type="file" accept="image/*" aria-label="독서 사진" hidden disabled={uploading || saving} onChange={async (event) => {
        const file = event.currentTarget.files?.[0];
        if (!file) return;
        event.currentTarget.value = "";
        setUploading(true);
        setError("");
        try { setPhoto(await preparePhoto(file)); } catch (cause) { setError((cause as Error).message); }
        finally { setUploading(false); }
      }} />
      {(photoSource || drawingSource) && <div className="bk-review-attachments">
        {photoSource && <div><img src={photoSource} alt="첨부 사진" /><strong>사진 첨부됨</strong>
          <button type="button" aria-label="사진 지우기" disabled={saving} onClick={() => setPhoto(null)}>×</button></div>}
        {drawingSource && <div className="bk-review-attachment-drawing"><img src={drawingSource} alt="첨부 그림" /><strong>그림 완성됨</strong>
          <button type="button" aria-label="그림 편집" aria-haspopup="dialog" onClick={() => setShowDrawing(true)}>✏️</button></div>}
      </div>}
    </section>
    {showDrawing && <Overlay backButton kind="sheet" title="그림 그리기" className="bk-drawing-sheet"
      onClose={() => setShowDrawing(false)}>
      <div className="bk-card bk-selected-book bk-review-book">{bookSummary}</div>
      <Drawing initial={drawingSource ?? undefined} onAttach={(result) => {
        if (result !== undefined) setDrawing(result);
        setShowDrawing(false);
      }} />
    </Overlay>}
    <section className="bk-card bk-review-feelings">
      <h2><img className="bk-review-icon" src={heartIcon} alt="" /> 책을 읽고 어떤 기분이 들었나요? <img className="bk-review-icon" src={heartIcon} alt="" /></h2>
      <div className="bk-moods">{feelings.map(([face, name]) =>
        <button type="button" key={name} className="bk-chip" aria-pressed={selectedMood === name} onClick={() => setMood(selectedMood === name ? "" : name)}>
          <img src={face} alt="" />{name}
        </button>)}</div>
      <p><img className="bk-review-icon" src={starIcon} alt="" /> 글이 부담스러운 날엔 기분만 골라도 좋아요!</p>
    </section>
    {error && <p className="bk-card" role="alert">{error}</p>}
    <footer className="bk-review-save">
      <button type="submit" className="bk-button bk-review-save-button" disabled={saving || uploading}>
        <img className="bk-review-icon" src={bookIcon} alt="" /> {saving ? "저장 중…" : "독서 일기 저장하기"}
      </button>
    </footer>
  </form>;
}
