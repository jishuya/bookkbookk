import { useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { type Book, type Reading, imageUrl, preparePhoto, useBookku } from "./bookku-data";
import { BookCover, MissingBook } from "./Books";
import { Drawing } from "./Drawing";

const feelings = [["😊", "기뻐요"], ["🤩", "신나요"], ["🤔", "궁금해요"], ["🥺", "슬퍼요"]];

export function RecordPage() {
  const { bookId } = useParams();
  const [query] = useSearchParams();
  const { data } = useBookku();
  const book = data.books.find((item) => item.id === bookId);
  const editId = query.get("edit");
  const record = editId ? data.records.find((item) => item.id === editId && item.book_id === bookId) : undefined;
  if (!book || (editId && !record)) return <MissingBook />;
  const earlier = record ? data.records.slice(data.records.indexOf(record) + 1) : [];
  const previous = record ? earlier.find((item) => item.book_id === book.id && item.last_page !== null)?.last_page ?? 0 : book.current_page;
  return <Editor key={record?.id ?? book.id} book={book} record={record} previous={previous} mode={query.get("mode")} />;
}

function Editor({ book, record, previous, mode }: { book: Book; record?: Reading; previous: number; mode: string | null }) {
  const { save } = useBookku();
  const navigate = useNavigate();
  const [id] = useState(() => record?.id ?? crypto.randomUUID());
  const [tab, setTab] = useState("글 쓰기");
  const [page, setPage] = useState(record?.last_page?.toString() ?? "");
  const [text, setText] = useState(record?.text ?? "");
  const [mood, setMood] = useState(record?.mood ?? "");
  const [photo, setPhoto] = useState<string | null>();
  const [drawing, setDrawing] = useState<string | null>();
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const photoSource = photo === undefined && record?.photo_id ? imageUrl(record.photo_id) : photo;
  const hasDrawing = drawing === undefined ? !!record?.drawing_id : !!drawing;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || uploading) return;
    setSaving(true);
    setError("");
    try {
      await save("records", { id, book: book.id, edit: !!record, lastPage: page === "" ? null : Number(page), text, mood, photo, drawing });
      navigate(record ? "/journal?day=" + record.day : "/books/" + book.id, { replace: true });
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return <>
    <div className="bk-card bk-selected-book"><BookCover book={book} /><div><strong>{book.title}</strong><p>지난번 마지막 쪽수 · {previous}쪽</p></div></div>
    <form className="bk-form" onSubmit={submit}>
      <div className="bk-card"><label>오늘 마지막으로 읽은 쪽
        <input type="number" inputMode="numeric" min={Math.max(1, previous)} max={book.total_pages} value={page} autoFocus={mode === "pages"}
          onChange={(event) => setPage(event.target.value)} placeholder={`${book.total_pages}쪽까지 입력할 수 있어요`} />
      </label>{page && <p>새로 읽은 쪽수 <strong>{Math.max(0, Number(page) - previous)}쪽</strong></p>}</div>
      <div className="bk-tabs" aria-label="감상 입력 방식">{["글 쓰기", "그림 그리기", "사진 첨부"].map((name, index) =>
        <button type="button" key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{["✏️", "🎨", "📷"][index]} {name}</button>)}</div>
      <div className="bk-card" hidden={tab !== "글 쓰기"}><label>책을 읽고 어떤 느낌이 들었나요?
        <textarea autoFocus={mode === "thoughts"} value={text} onChange={(event) => setText(event.target.value)} maxLength={6000} rows={6} placeholder="오늘의 이야기를 남겨 봐요." />
      </label></div>
      <div className="bk-card" hidden={tab !== "그림 그리기"}><Drawing initial={record?.drawing_id ? imageUrl(record.drawing_id) : undefined} onChange={setDrawing} /></div>
      <div className="bk-card" hidden={tab !== "사진 첨부"}>
        <label>독서 사진<input type="file" accept="image/*" disabled={uploading || saving} onChange={async (event) => {
          const file = event.currentTarget.files?.[0];
          if (!file) return;
          event.currentTarget.value = "";
          setUploading(true);
          setError("");
          try { setPhoto(await preparePhoto(file)); } catch (cause) { setError((cause as Error).message); }
          finally { setUploading(false); }
        }} /></label>
        {photoSource && <><img className="bk-preview-image" src={photoSource} alt="첨부 사진" /><button type="button" className="bk-chip" onClick={() => setPhoto(null)}>사진 지우기</button></>}
      </div>
      {(hasDrawing || photoSource) && <p className="bk-card" role="status">{[hasDrawing && "그림 1장", photoSource && "사진 1장"].filter(Boolean).join(" · ")}을 함께 저장해요.</p>}
      <section className="bk-card"><h2>어떤 기분이었나요?</h2><div className="bk-moods">{feelings.map(([face, name]) =>
        <button type="button" key={name} className="bk-chip" aria-pressed={mood === name} onClick={() => setMood(mood === name ? "" : name)}>
          <span aria-hidden="true">{face}</span>{name}
        </button>)}</div></section>
      {error && <p className="bk-card" role="alert">{error}</p>}
      <button type="submit" className="bk-button" disabled={saving || uploading}>{saving ? "저장 중…" : "내 독서 일기 저장하기"}</button>
    </form>
  </>;
}
