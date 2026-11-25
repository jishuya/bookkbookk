import { useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { BookCover, bookPercent, BookStats, FeaturedBookPicker, featuredSlots } from "./Books";
import { categories, type Category, type Furniture, useBookku } from "./bookku-data";
import { useFeedback } from "./feedback";
import floor from "./assets/bookku/cafe-floor.webp";
import counter from "./assets/bookku/shop-counter.webp";
import meadowCover from "./assets/bookku/home-cover-meadow.webp";
import forestCover from "./assets/bookku/home-cover-forest.webp";
import spaceCover from "./assets/bookku/home-cover-space.webp";
import dinosaurCover from "./assets/bookku/home-cover-dinosaur.webp";
import oceanCover from "./assets/bookku/home-cover-ocean.webp";
import moonCover from "./assets/bookku/home-cover-moon.webp";
import "./cafe-home.css";

const shelfImages = import.meta.glob<string>("./assets/bookku/shelf-*.webp", { eager: true, query: "?url", import: "default" });
const defaultRoom = Object.keys(categories);
const coverArt = [meadowCover, forestCover, spaceCover, dinosaurCover, oceanCover, moonCover];
const spineHues = [0, 30, 55, 115, 145, 175, 205, 230, 255, 320, null, 285];
const spineFilters = spineHues.map((hue) => hue === null
  ? "grayscale(1) brightness(1.14)"
  : `hue-rotate(${hue}deg) saturate(.55) brightness(1.12)`);
const spinesPerRow = 6;

export function Coin({ value }: { value: number }) {
  return <span className="bk-coin">🪙 <strong>{value.toLocaleString("ko-KR")}</strong></span>;
}

export function CafeRoom({ preview, interactive = true }: { preview?: Furniture; interactive?: boolean }) {
  const { data } = useBookku();
  const [page, setPage] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const featured = Array.from({ length: 3 }, (_, index) => data.books.find((book) => book.featured_slot === index + 1));
  const complete = data.books.filter((book) => !book.featured_slot && book.current_page === book.total_pages);
  const max = Math.max(0, Math.ceil(complete.length / 10) - 1);
  const current = Math.min(page, max);
  const room = Object.fromEntries(defaultRoom.map((category) => [
    category, preview?.category === category ? preview.color : data.furniture.find((item) => item.id === data.room[category as Category])?.color,
  ]));
  const shelfId = preview?.category === "shelf" ? preview.id : data.room.shelf ?? "shelf-basic";
  const shelfImage = shelfImages[`./assets/bookku/${shelfId}.webp`];
  const custom = Object.fromEntries(Object.entries(room).filter(([, color]) => color).map(([category, color]) => ["--room-" + category, color])) as CSSProperties;

  return <section className="bk-cafe" aria-label="북카페 책장" style={custom}
    onTouchStart={(event) => { const touch = event.touches[0]; if (touch) start.current = { x: touch.clientX, y: touch.clientY }; }}
    onTouchEnd={(event) => {
      const touch = event.changedTouches[0];
      if (!touch || !start.current) return;
      const dx = touch.clientX - start.current.x;
      const dy = touch.clientY - start.current.y;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) setPage(Math.max(0, Math.min(max, current + (dx < 0 ? 1 : -1))));
      start.current = null;
    }}>
    <div className="bk-room-shelf" style={shelfImage ? { "--shelf-image": `url("${shelfImage}")` } as CSSProperties : undefined}>
      <div className="bk-room-featured">{featured.map((book, index) => <div key={index}>
        {book && (interactive ? <Link className="bk-room-cover" to={`/books/${book.id}`}><BookCover book={book} /><span className="bk-room-progress">{bookPercent(book)}%</span></Link> : <div className="bk-room-cover"><BookCover book={book} /></div>)}
      </div>)}</div>
      <div className="bk-spines">{complete.slice(current * 10, (current + 1) * 10).map((book, index) =>
        <Link style={{ "--spine": ["#8da66b", "#d98174", "#77a7bb", "#e2ac57", "#b28bb7"][index % 5] } as CSSProperties} to={`/books/${book.id}`} key={book.id} title={book.title}>{book.title}</Link>)}</div>
    </div>
    {max > 0 && <div className="bk-pager"><button className="bk-round" disabled={!current} onClick={() => setPage(current - 1)} aria-label="이전 책장">‹</button>{current + 1}/{max + 1}<button className="bk-round" disabled={current === max} onClick={() => setPage(current + 1)} aria-label="다음 책장">›</button></div>}
    <div className="bk-room-floor">
      <img src={floor} alt="" />
      {(["sofa", "table", "plant", "light", "rug", "decor"] as const).map((category) => room[category] && <span key={category} className={`bk-room-object bk-room-${category}`} aria-label={categories[category][1]} />)}
    </div>
  </section>;
}

function hashText(text: string) {
  const hash = Array.from(text).reduce((sum, character) => Math.imul(sum, 31) + character.charCodeAt(0), 0);
  return hash >>> 0;
}

function HomeRoom({ onPick }: { onPick: () => void }) {
  const { data } = useBookku();
  const [page, setPage] = useState(0);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const booksById = new Map(data.books.filter((book) => !book.featured_slot).map((book) => [book.id, book]));
  const recentIds = new Set([...data.records.map((record) => record.book_id), ...booksById.keys()]);
  const books = Array.from(recentIds).flatMap((id) => {
    const book = booksById.get(id);
    return book ? [book] : [];
  });
  const spinesPerPage = spinesPerRow * 2;
  const pages = Math.max(1, Math.ceil(books.length / spinesPerPage));
  const current = Math.min(page, pages - 1);
  const room = Object.fromEntries(data.furniture.filter((item) => data.room[item.category] === item.id)
    .map((item) => ["--room-" + item.category, item.color])) as CSSProperties;
  const featured = featuredSlots.map((slot) => data.books.find((book) => book.featured_slot === slot));
  const visibleBooks = books.slice(current * spinesPerPage, (current + 1) * spinesPerPage);
  const spineRows = [visibleBooks.slice(0, spinesPerRow), visibleBooks.slice(spinesPerRow)];

  return <section className="bk-home-room" aria-label="북카페 책장" style={room} data-shelf={data.room.shelf} data-sofa={data.room.sofa} data-table={data.room.table}
    onTouchStart={(event) => {
      const touch = event.touches[0];
      swipe.current = pages > 1 && event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
    }}
    onTouchCancel={() => { swipe.current = null; }}
    onTouchEnd={(event) => {
      const start = swipe.current;
      swipe.current = null;
      if (!start) return;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
        setPage(Math.min(pages - 1, Math.max(0, current + (dx < 0 ? 1 : -1))));
      }
    }}>
    <div className="bk-home-window" aria-hidden="true" />
    <div className="bk-home-lamp" aria-hidden="true" />
    <div className="bk-home-shelf">
      {featured.some(Boolean) && <button className="bk-chip bk-home-featured-edit" type="button" onClick={onPick}>대표 책 변경</button>}
      <div className="bk-home-shelf-row">
        {featured.map((book, index) => <div className="bk-home-slot" key={index}>
          {book ? <Link className="bk-home-cover bk-book-rest" to={`/books/${book.id}`} aria-label={`${book.title}, ${bookPercent(book)}% 읽음`}>
            <BookCover book={book} fallbackArt={coverArt[hashText(book.title) % coverArt.length]} /><span className="bk-room-progress">{bookPercent(book)}%</span>
          </Link> : <button className="bk-home-add bk-home-empty-rest bk-book-rest" type="button" onClick={onPick}
              aria-label={`대표 책 ${index + 1}번 추가`}>
              <span aria-hidden="true">+</span>
              <span className="bk-home-add-label">책 추가</span>
            </button>}
        </div>)}
      </div>
      {spineRows.map((row, rowIndex) => <div className="bk-home-spine-row" key={rowIndex}>
        {row.map((book) => {
          const colorIndex = hashText(book.id) % spineFilters.length;
          return <Link className="bk-home-spine" key={book.id} to={`/books/${book.id}`} title={book.title}
            style={{
              width: `${6 + 5 * Math.min(book.total_pages / 600, 1)}cqi`,
              "--spine-filter": spineFilters[colorIndex],
            } as CSSProperties}>
            <span>{book.title}</span>
          </Link>;
        })}
      </div>)}
    </div>
    <div className="bk-home-furniture" aria-hidden="true">
      <div className="bk-home-chair" />
      <div className="bk-home-sofa" />
      <div className="bk-home-bear" />
      <div className="bk-home-table" />
    </div>
    {(["plant", "light", "decor"] as const).map((category) => data.room[category] && !data.room[category]?.endsWith("-basic") && <span
      key={category} className={`bk-room-object bk-room-${category}`} aria-label={categories[category][1]} />)}
    {pages > 1 && <div className="bk-home-pager">
      <button className="bk-round" disabled={current === 0} onClick={() => setPage(current - 1)} aria-label="이전 책장">‹</button>
      <span aria-live="polite">{current + 1}/{pages}</span>
      <button className="bk-round" disabled={current === pages - 1} onClick={() => setPage(current + 1)} aria-label="다음 책장">›</button>
    </div>}
  </section>;
}

export function Cafe() {
  const [choosing, setChoosing] = useState(false);
  return <div className="bk-home">
    <BookStats home />
    <div className="bk-home-scene">
      <div className="bk-home-scene-frame"><HomeRoom onPick={() => setChoosing(true)} /></div>
    </div>
    <div className="bk-home-action">
      <Link className="bk-button bk-home-read" to="/record" state={{ fromCafe: true }}>오늘도 책 읽기</Link>
    </div>
    {choosing && <FeaturedBookPicker onClose={() => setChoosing(false)} />}
  </div>;
}

function FurnitureArt({ item }: { item: Furniture }) {
  const image = shelfImages[`./assets/bookku/${item.id}.webp`];
  return image ? <img className="bk-furniture-art" src={image} alt="" />
    : <div className="bk-furniture-art bk-furniture-symbol" style={{ backgroundColor: item.color }} aria-hidden="true">{categories[item.category][0]}</div>;
}

export function Decorate() {
  const { data, save } = useBookku();
  const { askConfirm, toast } = useFeedback();
  const [tab, setTab] = useState("상점");
  const [category, setCategory] = useState<Category>("shelf");
  const [preview, setPreview] = useState<Furniture>();
  const [busy, setBusy] = useState(false);
  const entries = data.furniture.filter((item) => item.category === category && (tab === "상점" || item.owned));
  const shelfOrder = ["shelf-basic", "shelf-pink", "shelf-green", "shelf-blue", "shelf-purple"];
  if (category === "shelf") entries.sort((left, right) => shelfOrder.indexOf(left.id) - shelfOrder.indexOf(right.id));

  async function apply(item: Furniture, action: "buy" | "apply") {
    if (busy) return;
    setBusy(true);
    try {
      if (action === "buy" && !await askConfirm({ title: "가구를 구매할까요?", message: `${item.name} · ${item.price}코인`, confirmText: "구매하기" })) return;
      await save("furniture/" + action, { item: item.id });
      toast.success(action === "buy" ? "내 가구에 추가했어요." : "북카페를 꾸몄어요.");
      if (action === "apply") setPreview(undefined);
    } catch (cause) { toast.error((cause as Error).message); }
    finally { setBusy(false); }
  }

  function choose(item: Furniture) {
    if (item.owned) { setTab("내 가구"); setPreview(item); }
    else void apply(item, "buy");
  }

  return <>
    <div className="bk-cafe-greeting"><img className="bk-counter" src={counter} alt="" /><Coin value={data.coins} /></div>
    <div className="bk-tabs">{["상점", "내 가구"].map((name) => <button type="button" key={name} aria-pressed={tab === name} onClick={() => { setTab(name); setPreview(undefined); }}>{name}</button>)}</div>
    {tab === "내 가구" && <><CafeRoom preview={preview} />{preview && <div className="bk-card bk-preview-action"><p>미리보기 · {preview.name}</p><button className="bk-button" disabled={busy} onClick={() => void apply(preview, "apply")}>꾸미기 완료!</button><button className="bk-chip" disabled={busy} onClick={() => setPreview(undefined)}>미리보기 취소</button></div>}</>}
    <div className="bk-category-tabs" aria-label="가구 종류">{(Object.keys(categories) as Category[]).map((key) =>
      <button key={key} type="button" className="bk-chip" aria-pressed={key === category} onClick={() => { setCategory(key); setPreview(undefined); }}><span aria-hidden="true">{categories[key][0]}</span>{categories[key][1]}</button>)}</div>
    <div className="bk-shop-grid">{entries.map((item) =>
      <article key={item.id} className={`bk-card bk-product${item.attendance_required ? " bk-product-reward" : ""}`}>
        <h2>{item.name}</h2><FurnitureArt item={item} />
        <p>{item.owned ? "✓ 보유 중" : item.attendance_required ? `⭐ 누적 출석 ${item.attendance_required}일 선물` : `🪙 ${item.price}`}</p>
        {(item.owned || !item.attendance_required) && <button className={`bk-chip ${item.owned ? "" : "bk-buy"}`} disabled={busy}
          aria-pressed={item.owned ? preview?.id === item.id : undefined} onClick={() => choose(item)}>{item.owned ? "미리보기" : "구매하기"}</button>}
      </article>)}</div>
    {tab === "상점" && <button className="bk-button bk-button-light" onClick={() => setTab("내 가구")}>🖌️ 내 북카페 꾸미기</button>}
  </>;
}
