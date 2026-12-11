import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router";
import { BookCover, bookPercent, BookStats, FeaturedBookPicker, featuredSlots, storyRecommendationText } from "./Books";
import { PastExhibitions } from "./CafeExhibitions";
import { useAuth } from "./auth";
import { categories, isBookCompleted, type BookkuData, type Category, type Furniture, type FurniturePosition, useBookku } from "./bookku-data";
import { renderLockedShopConcepts } from "./LockedShopConcepts";
import { useFeedback } from "./feedback";
import { Overlay } from "./Overlay";
import { Button } from "./ui";
import { catalogImage, isStorybookFurniture, shopFurnitureImage } from "./furniture-images";
import floor from "./assets/bookku/decorate/floor.webp";
import counter from "./assets/bookku/decorate/counter-compact.webp";
import brush from "./assets/bookku/decorate/brush.webp";
import homeAwning from "./assets/bookku/decorate/catalog/basic/awning-basic/awning-basic-room.webp";
import homeSignboard from "./assets/bookku/decorate/catalog/basic/signboard-basic/signboard-basic-room.webp";
import star from "./assets/bookku/decorate/star.webp";
import rightLeaf from "./assets/bookku/decorate/title-leaf-right.webp";
import coinIcon from "./assets/bookku/reading/icons/home-icon-coin.webp";
import shopIcon from "./assets/bookku/navigation/nav-shop.webp";
import openBookIcon from "./assets/bookku/reading/icons/stat-icon-open-book.webp";
import furniturePurchaseArt from "./assets/bookku/feedback/modal-furniture-purchase.webp";
import basicFinishedShelf from "./assets/bookku/decorate/catalog/basic/shelf-basic/shelf-basic-finished.png";
import basicLight from "./assets/bookku/decorate/catalog/shared/light-basic/light-basic-room.png";
import basicDisplayShelf from "./assets/bookku/decorate/catalog/basic/shelf-basic/shelf-basic-room.webp";
import "./cafe-home.css";

const categoryIcons = import.meta.glob<string>("./assets/bookku/decorate/tabs/*.webp", { eager: true, query: "?url", import: "default" });
const defaultFurniture = {
  shelf: "shelf-basic", sofa: "sofa-basic", table: "table-basic",
  wall: "wall-basic", rug: "rug-basic", decor: "decor-basic",
  awning: "awning-basic", signboard: "signboard-basic", floor: "floor-basic",
  background: "background-home", button: "button-home",
};
const categorySamples: Record<Category, string> = { ...defaultFurniture, plant: "decor-basic", ornament: "light-basic" };
const defaultRoomTrim = { awning: homeAwning, signboard: homeSignboard };
function placedFurniture(room: BookkuData["room"], category: Category) {
  if (category === "plant" || category === "ornament") return room[category];
  return room[category] ?? defaultFurniture[category];
}

const floorObjects = ["rug", "sofa", "table", "plant", "decor", "ornament"] as const;
function displayShelfImage(id: string) {
  return catalogImage(id) ?? basicDisplayShelf;
}

const shelfOrder = new Map(["shelf-basic", "shelf-purple"].map((id, index) => [id, index]));
const shopPageSize = 8;
const hiddenShopItems = new Set([
  "background-home", "light-antique-lantern",
  "light-basic", "light-star", "light-wall", "ornament-none",
]);
const fixedCategories: Category[] = ["shelf", "awning", "signboard"];
const surfaceCategories: Category[] = ["wall", "floor", "background"];
const defaultPosition = { x: 0, y: 0 };
const defaultFurniturePositions: NonNullable<BookkuData["roomPositions"]> = {
  sofa: { x: 2.53, y: -2.89, scale: 1.13 },
  table: { x: 9.03, y: -1.45 },
  decor: { x: 3.61, y: -3.62, scale: 1.04 },
};
type RoomChange = { item: string; visible: boolean; position?: FurniturePosition };
type PositionBounds = { left: number; right: number; top: number; bottom: number };

function canMove(item: Furniture) {
  return !fixedCategories.includes(item.category) && item.id !== "ornament-none";
}

function getPositionBounds(frame: HTMLDivElement, art: Element | null, start: FurniturePosition): PositionBounds {
  if (!art) return { left: -40, right: 40, top: -40, bottom: 40 };
  const scene = (frame.querySelector(".bk-room-interior") ?? frame).getBoundingClientRect();
  const item = art.getBoundingClientRect();
  const x = item.left + item.width / 2;
  const units = 100 / frame.clientWidth;
  const upperLimit = Math.max(-100, Math.min(100, start.y + (scene.top - item.top) * units));
  return {
    left: Math.min(start.x, Math.max(-100, start.x + (scene.left - x) * units)),
    right: Math.max(start.x, Math.min(100, start.x + (scene.right - x) * units)),
    top: upperLimit,
    bottom: Math.max(upperLimit, Math.min(100, start.y + (scene.bottom - item.bottom) * units)),
  };
}

function furnitureImage(id: string) {
  return catalogImage(id, "detail") ?? catalogImage(id);
}

function roomArt(room: Partial<Record<Category, string>>, positions?: BookkuData["roomPositions"]) {
  const styles: Record<string, string> = {};
  for (const category of ["wall", "background", "button"] as const) {
    const id = category === "wall" ? placedFurniture(room, category) : room[category];
    const image = catalogImage(id);
    if (image) styles[`--selected-${category}-art`] = `url("${image}")`;
    if (image && category === "button" && id !== "button-home") styles["--reading-button-art"] = `url("${image}")`;
  }
  for (const [category, position] of Object.entries(positions ?? {})) {
    styles[`--room-${category}-x`] = `${position.x}cqi`;
    styles[`--room-${category}-y`] = `${position.y}cqi`;
    if (position.scale !== undefined) styles[`--room-${category}-scale`] = String(position.scale);
  }
  return styles as CSSProperties;
}

function RoomTrim({ room, hidden, showDefaults = false }: {
  room: Partial<Record<Category, string>>;
  hidden?: Category[];
  showDefaults?: boolean;
}) {
  return <>{(["awning", "signboard"] as const).map((category) => {
    if (hidden?.includes(category)) return null;
    const id = room[category];
    // The home heading already draws the default artwork with its text layout.
    const selectedArt = id === defaultFurniture[category] ? undefined : catalogImage(id);
    const src = selectedArt ?? (showDefaults ? defaultRoomTrim[category] : undefined);
    const usesBasicLayout = isStorybookFurniture(id);
    return src && <img key={category}
      data-furniture={showDefaults ? room[category] ?? defaultFurniture[category] : undefined}
      data-room-selectable={showDefaults || undefined}
      className={`bk-room-trim bk-room-trim-${category}${selectedArt ? "" : " bk-room-trim--default"}${usesBasicLayout ? " bk-room-trim--basic" : ""}`}
      src={src} alt="" />;
  })}</>;
}
const spineHues = [0, 30, 55, 115, 145, 175, 205, 230, 255, 320, null, 285];
const spineFilters = spineHues.map((hue) => hue === null
  ? "grayscale(1) brightness(1.04)"
  : `hue-rotate(${hue}deg) saturate(.55) brightness(1.04)`);
const spineRowsPerShelf = 3;
// The shelf is 90.5cqi wide at scale .9, with 12% insets on both sides.
const defaultSpinePages = 300;
const spineRowWidth = 90.5 / .9 * .76;

export function Coin({ value }: { value: number }) {
  return <span className="bk-coin"><img src={coinIcon} alt="보유 코인" /><strong>{value.toLocaleString("ko-KR")}</strong></span>;
}

export function CafeRoom({ draftRoom, hidden, interactive = true, showBooks = true, homeShelf, finishedShelf = false, showTrim = true }: {
  draftRoom?: BookkuData["room"]; hidden?: Category[]; interactive?: boolean; showBooks?: boolean; homeShelf?: ReactNode; finishedShelf?: boolean; showTrim?: boolean;
}) {
  const { data } = useBookku();
  const room = draftRoom ?? data.room;
  const hiddenCategories = hidden ?? data.roomHidden ?? [];
  const [page, setPage] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const books = showBooks ? data.books : [];
  const featured = Array.from({ length: 3 }, (_, index) => books.find((book) => book.featured_slot === index + 1));
  const complete = books.filter((book) => !book.featured_slot && isBookCompleted(book));
  const max = Math.max(0, Math.ceil(complete.length / 10) - 1);
  const current = Math.min(page, max);
  const shelfId = room.shelf ?? defaultFurniture.shelf;
  const shelfImage = finishedShelf
    ? catalogImage(shelfId, "finished") ?? basicFinishedShelf
    : displayShelfImage(shelfId);
  const wall = room.wall ?? defaultFurniture.wall;
  const floorId = room.floor ?? defaultFurniture.floor;
  const ornament = room.ornament;
  const wallColor = data.furniture.find((item) => item.id === wall)?.color;
  const owns = (id: string) => data.furniture.some((item) => item.id === id && item.owned);

  return <section className="bk-cafe bk-wall-pattern" aria-label={homeShelf === undefined ? "북카페 책장" : undefined}
    data-hide-wall={hiddenCategories.includes("wall") || undefined}
    data-hide-background={hiddenCategories.includes("background") || undefined}
    data-room-background={room.background || undefined}
    style={{ ...roomArt(room), "--wall-color": wallColor } as CSSProperties}
    onTouchStart={(event) => { const touch = event.touches[0]; if (touch) start.current = { x: touch.clientX, y: touch.clientY }; }}
    onTouchEnd={(event) => {
      const touch = event.changedTouches[0];
      if (!touch || !start.current) return;
      const dx = touch.clientX - start.current.x;
      const dy = touch.clientY - start.current.y;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) setPage(Math.max(0, Math.min(max, current + (dx < 0 ? 1 : -1))));
      start.current = null;
    }}>
    {showTrim && <RoomTrim room={room} hidden={hiddenCategories} showDefaults />}
    {!finishedShelf && !hiddenCategories.includes("ornament") && ornament?.startsWith("light-") &&
      <FurnitureArt id={ornament} movable={owns(ornament)} className="bk-room-art bk-room-art-light bk-room-art-ornament-light" />}
    {!hiddenCategories.includes("shelf") && <div className={homeShelf === undefined ? "bk-room-shelf" : "bk-room-shelf bk-home-shelf"} data-furniture={shelfId} data-room-selectable
      style={shelfImage ? { "--shelf-image": `url("${shelfImage}")` } as CSSProperties : undefined}>
      {!finishedShelf && <div className="bk-shelf-lights" aria-hidden="true">
        {[1, 2].map((row) => <div className="bk-shelf-light-row" key={row}>
          {[1, 2, 3].map((light) => <span className="bk-shelf-light" key={light}><img src={basicLight} alt="" draggable={false} /></span>)}
        </div>)}
      </div>}
      {homeShelf ?? <><div className="bk-room-featured">{featured.map((book, index) => <div key={index}>
        {book && (interactive ? <Link className="bk-room-cover" to={`/books/${book.id}`} state={{ bookStoryFrom: "/" }}><BookCover book={book} />{book.total_pages !== null && <span className="bk-room-progress">{bookPercent(book)}%</span>}</Link> : <div className="bk-room-cover"><BookCover book={book} /></div>)}
      </div>)}</div>
      <div className="bk-spines">{complete.slice(current * 10, (current + 1) * 10).map((book, index) => {
        const spineStyle = { "--spine": ["#8da66b", "#d98174", "#77a7bb", "#e2ac57", "#b28bb7"][index % 5] } as CSSProperties;
        return interactive
          ? <Link style={spineStyle} to={`/books/${book.id}`} state={{ bookStoryFrom: "/" }} key={book.id} title={book.title}>{book.title}</Link>
          : <span style={spineStyle} key={book.id} title={book.title}>{book.title}</span>;
      })}</div></>}
    </div>}
    {!hiddenCategories.includes("shelf") && max > 0 && <div className="bk-pager"><button className="bk-round" disabled={!current} onClick={() => setPage(current - 1)} aria-label="이전 책장">‹</button>{current + 1}/{max + 1}<button className="bk-round" disabled={current === max} onClick={() => setPage(current + 1)} aria-label="다음 책장">›</button></div>}
    <div className="bk-room-floor">
      {!hiddenCategories.includes("floor") && <img className="bk-room-floor-art" data-floor={floorId}
        data-floor-standard={floorId === defaultFurniture.floor || isStorybookFurniture(floorId) || undefined}
        src={catalogImage(floorId) ?? floor} alt="" />}
      {floorObjects.map((category) => {
        if (hiddenCategories.includes(category)) return null;
        const id = placedFurniture(room, category);
        if (!id || (category === "ornament" && id.startsWith("light-"))) return null;
        return <FurnitureArt key={category} id={id} movable={owns(id)} className={`bk-room-art bk-room-art-${category}`} />;
      })}
    </div>
  </section>;
}

function hashText(text: string) {
  const hash = Array.from(text).reduce((sum, character) => Math.imul(sum, 31) + character.charCodeAt(0), 0);
  return hash >>> 0;
}

function FinishedBookTitle({ book, anchor, onClose }: {
  book: BookkuData["books"][number];
  anchor: HTMLButtonElement;
  onClose: () => void;
}) {
  const bubble = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const panel = bubble.current!;
    panel.showPopover();

    const position = () => {
      const spine = anchor.getBoundingClientRect();
      const sign = anchor.closest(".bk-home-shelf")?.querySelector(".bk-home-shelf-sign")?.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = panel;
      const center = spine.left + spine.width / 2;
      const margin = 12;
      const gap = 10;
      const left = Math.max(margin, Math.min(center - width / 2, document.documentElement.clientWidth - width - margin));
      const above = spine.top - height - gap;
      const overlapsSign = sign && left < sign.right && left + width > sign.left
        && above < sign.bottom + gap && spine.top > sign.top;
      const below = above < margin || Boolean(overlapsSign);
      panel.dataset.side = below ? "below" : "above";
      panel.style.left = `${left}px`;
      panel.style.top = `${below ? spine.bottom + gap : above}px`;
      panel.style.setProperty("--bk-title-tail", `${Math.max(14, Math.min(center - left, width - 14))}px`);
    };
    const fitTitle = () => {
      const text = title.current!;
      text.style.removeProperty("width");

      const range = document.createRange();
      range.selectNodeContents(text);
      const width = range.getBoundingClientRect().width;
      const height = text.offsetHeight;
      text.style.width = `${Math.ceil(width)}px`;
      if (text.offsetHeight > height) text.style.removeProperty("width");
      position();
    };
    const dismissOutside = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Node && !anchor.contains(event.target) && !panel.contains(event.target)) onClose();
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      anchor.focus();
      onClose();
    };

    fitTitle();
    const observer = new ResizeObserver(position);
    observer.observe(panel);
    observer.observe(anchor);
    window.addEventListener("resize", fitTitle);
    document.fonts.addEventListener("loadingdone", fitTitle);
    window.addEventListener("scroll", position, true);
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fitTitle);
      document.fonts.removeEventListener("loadingdone", fitTitle);
      window.removeEventListener("scroll", position, true);
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape);
      panel.hidePopover();
    };
  }, [anchor, book.title, onClose]);

  return <div className="bk-home-spine-title" id="bk-finished-book-title" popover="manual" ref={bubble}>
    <p ref={title}>{book.title}</p>
    <Link to={`/books/${book.id}`} state={{ bookStoryFrom: "/" }} onClick={onClose} aria-label="책 상세 열기">
      <img src={openBookIcon} alt="" />
    </Link>
  </div>;
}

function HomeRoom({ onPick, onHistory }: { onPick: (slot: number) => void; onHistory: () => void }) {
  const { data } = useBookku();
  const { state } = useAuth();
  const name = state.kind === "user" ? state.user.display_name : "나";
  const hidden = data.roomHidden ?? [];
  const [page, setPage] = useState(0);
  const [recommendedBookId, setRecommendedBookId] = useState<string>();
  const [selectedSpine, setSelectedSpine] = useState<{ id: string; anchor: HTMLButtonElement }>();
  const closeSpine = useCallback(() => setSelectedSpine(undefined), []);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const completedBooks = data.books.filter(isBookCompleted);
  const booksById = new Map(completedBooks.map((book) => [book.id, book]));
  const completionDays = new Map<string, string>();
  // Reading records arrive newest first. Keep each book's first completion.
  for (const record of data.records.slice().reverse()) {
    const book = booksById.get(record.book_id);
    if (book && book.total_pages !== null && record.last_page !== null && record.last_page >= book.total_pages && !completionDays.has(book.id)) {
      completionDays.set(book.id, record.day);
    }
  }
  for (const book of completedBooks) {
    const completion = book.manually_completed_on ?? completionDays.get(book.id) ?? book.range_completed_on;
    if (completion) completionDays.set(book.id, completion);
  }
  // Fall back to registration order for books without a completion date.
  const booksWithoutCompletion = completedBooks.filter((book) => !completionDays.has(book.id))
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const books = [...booksWithoutCompletion, ...[...completionDays].sort(([, first], [, second]) => first.localeCompare(second)).map(([id]) => booksById.get(id)!)];
  const rows: { book: (typeof books)[number]; width: number }[][] = [[]];
  let remainingWidth = 100;
  for (const book of books) {
    const width = (6 + 5 * Math.min((book.total_pages ?? defaultSpinePages) / 600, 1)) / spineRowWidth * 100;
    if (width > remainingWidth) {
      rows.push([]);
      remainingWidth = 100;
    }
    rows[rows.length - 1].push({ book, width });
    remainingWidth -= width;
  }
  const shelfPages = Math.max(2, Math.ceil(rows.length / spineRowsPerShelf));
  // Odd-numbered shelves extend right and even-numbered shelves extend left.
  const leftmostPage = -Math.floor(shelfPages / 2);
  const rightmostPage = Math.ceil(shelfPages / 2);
  const current = Math.max(leftmostPage, Math.min(page, rightmostPage));
  const isDisplay = current === 0;
  const shelfNumber = current < 0 ? -2 * current : 2 * current - 1;
  const shelfVisible = !hidden.includes("shelf");
  const turn = (direction: number) => {
    setRecommendedBookId(undefined);
    closeSpine();
    setPage(Math.max(leftmostPage, Math.min(rightmostPage, current + direction)));
  };
  const firstRow = (shelfNumber - 1) * spineRowsPerShelf;
  const spineRows = Array.from({ length: spineRowsPerShelf }, (_, index) => rows[firstRow + index] ?? []);

  return <section className="bk-home-room bk-room-scene bk-room-interior" aria-label="북카페 책장"
    data-shelf={data.room.shelf ?? defaultFurniture.shelf}
    data-shelf-page={isDisplay ? "display" : "finished"}
    onTouchStart={(event) => {
      const touch = event.touches[0];
      swipe.current = shelfVisible && event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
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
        turn(dx < 0 ? 1 : -1);
      }
    }}>
    <CafeRoom interactive={false} showBooks={false} showTrim={false} finishedShelf={!isDisplay} homeShelf={<>
      {isDisplay ? <>
        {[1, 2].map((row) => <div className="bk-home-shelf-row" data-rail={row} key={row} role="group" aria-label={`추천 책장 ${row}단`}>
          {featuredSlots.slice((row - 1) * 3, row * 3).map((slot) => {
            const book = data.books.find((entry) => entry.featured_slot === slot);
            const recommendation = book ? storyRecommendationText(book) : "";
            const expanded = Boolean(book && recommendedBookId === book.id);
            const reasonId = `home-book-recommendation-${slot}`;
            return <div className="bk-home-slot" key={slot}>
              {book ? <>
                <Link className="bk-home-add bk-book-rest bk-home-featured-book" to={`/books/${book.id}`}
                  state={{ bookStoryFrom: "/" }} aria-label={book.total_pages === null ? book.title : `${book.title}, ${bookPercent(book)}% 읽음`}>
                  <BookCover book={book} hideTitle />
                </Link>
                {recommendation && <div className="bk-home-recommendation" data-expanded={expanded}>
                  <button className="bk-home-book-recommendation" type="button"
                    aria-label={`${book.title} 추천사`} aria-expanded={expanded} aria-controls={reasonId}
                    onClick={() => setRecommendedBookId(expanded ? undefined : book.id)}
                    onKeyDown={(event) => {
                      if (expanded && event.key === "Escape") setRecommendedBookId(undefined);
                    }}>
                    <span className="bk-home-scroll-grip">추천사</span>
                  </button>
                  <div className="bk-home-recommendation-roll" id={reasonId} inert={!expanded}>
                    <div className="bk-home-recommendation-paper">
                      <p className="bk-home-recommendation-text">{recommendation}</p>
                    </div>
                  </div>
                </div>}
                <button className="bk-home-book-edit" type="button" onClick={() => onPick(slot)} aria-label={`${book.title} 수정하기`}>
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 9a8 8 0 0 1 14-3l2 2m0-5v5h-5M20 15a8 8 0 0 1-14 3l-2-2m0 5v-5h5" />
                  </svg>
                </button>
              </> : <button className="bk-home-add bk-book-rest" type="button" onClick={() => onPick(slot)}
                aria-label={`대표 책 ${slot}번 추가`}>
                <span aria-hidden="true">+</span>
                <span className="bk-home-add-label">대표책추가</span>
              </button>}
            </div>;
          })}
        </div>)}
      </> : spineRows.map((row, rowIndex) => <div className="bk-home-spine-row" data-rail={rowIndex + 1} key={rowIndex}
        role="group" aria-label={`완독 책장 ${rowIndex + 1}단`}>
        {row.map(({ book, width }) => {
          const colorIndex = hashText(book.id) % spineFilters.length;
          const selection = selectedSpine?.id === book.id ? selectedSpine : undefined;
          return <Fragment key={book.id}>
            <button className="bk-home-spine" type="button" aria-label={book.title} aria-expanded={Boolean(selection)}
              aria-controls={selection ? "bk-finished-book-title" : undefined}
              onClick={(event) => setSelectedSpine(selection ? undefined : { id: book.id, anchor: event.currentTarget })}
              style={{
                width: `${width}%`,
                "--spine-filter": spineFilters[colorIndex],
              } as CSSProperties}>
              <BookCover book={book} spine />
            </button>
            {selection && <FinishedBookTitle book={book} anchor={selection.anchor} onClose={closeSpine} />}
          </Fragment>;
        })}
      </div>)}
      <h2 className="bk-home-shelf-sign">
        <small>{name}의</small>
        <span>{isDisplay ? "추천도서" : "완독도서들"}</span>
      </h2>
      {isDisplay && <button className="bk-home-exhibition-history" type="button" onClick={onHistory}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="m7 8 5-4 5 4" />
          <rect x="3" y="8" width="18" height="13" rx="2" fill="#fff7e5" />
          <path d="M8 12c1.5-.5 3-.2 4 .7 1-.9 2.5-1.2 4-.7v5c-1.5-.5-3-.2-4 .7-1-.9-2.5-1.2-4-.7zm4 .7v5" />
        </svg>
        지난 전시
      </button>}
      {!isDisplay && spineRows[0].length === 0 && <p className="bk-home-shelf-empty">끝까지 읽은 책이 여기에 꽂혀요.</p>}
      <div className="bk-home-pager">
        <button className="bk-round" type="button" hidden={current === leftmostPage} onClick={() => turn(-1)} aria-label="왼쪽 책장" />
        <button className="bk-round" type="button" hidden={current === rightmostPage} onClick={() => turn(1)} aria-label="오른쪽 책장" />
      </div>
    </>} />
    {!hidden.includes("button") && <Link className="bk-room-reading-button bk-reading-button" to="/record" state={{ fromCafe: true }}><ReadingButtonContent /></Link>}
    {shelfVisible && <span className={isDisplay ? "sr-only" : "bk-home-page-status"} aria-live="polite">
      {isDisplay ? "추천 책장" : `완독책장 ${shelfNumber}/${shelfPages}`}
    </span>}
  </section>;
}

function ReadingButtonContent() {
  return <>
    <span className="bk-reading-sparkles" aria-hidden="true"><span>✦</span><span>✦</span></span>
    <img className="bk-reading-book" src={openBookIcon} alt="" />
    오늘도 책 읽기
    <span className="bk-reading-sparkles" aria-hidden="true"><span>✦</span><span>✦</span></span>
  </>;
}

export function Cafe() {
  const { data } = useBookku();
  const hidden = data.roomHidden ?? [];
  const heading = document.querySelector(".bk-shell > .bk-page-heading");
  const [choosing, setChoosing] = useState<number | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const floorId = data.room.floor;
  return <div className="bk-home" style={{
    ...roomArt(data.room, { ...defaultFurniturePositions, ...data.roomPositions }),
    "--wall-color": data.furniture.find((item) => item.id === placedFurniture(data.room, "wall"))?.color,
    "--room-floor-fill": isStorybookFurniture(floorId) ? data.furniture.find((item) => item.id === floorId)?.color : undefined,
  } as CSSProperties}
    data-hide-awning={hidden.includes("awning") || undefined} data-hide-signboard={hidden.includes("signboard") || undefined}
    data-hide-wall={hidden.includes("wall") || undefined} data-hide-background={hidden.includes("background") || undefined}
    data-room-background={data.room.background || undefined}>
    {heading && createPortal(<RoomTrim room={data.room} hidden={hidden} />, heading)}
    <div className="bk-home-summary">
      <BookStats home />
    </div>
    <div className="bk-home-scene">
      <div className="bk-home-scene-frame"><HomeRoom onPick={setChoosing} onHistory={() => setHistoryOpen(true)} /></div>
    </div>
    {choosing !== null && <FeaturedBookPicker initialSlot={choosing} onClose={() => setChoosing(null)} />}
    {historyOpen && <PastExhibitions onClose={() => setHistoryOpen(false)} />}
  </div>;
}

function FurnitureArt({ id, className = "bk-furniture-art", color, movable, image = furnitureImage(id) }: {
  id: string; className?: string; color?: string; movable?: boolean; image?: string;
}) {
  if (id === "ornament-none") return null;
  if (image) return <img className={className} data-furniture={id} data-room-movable={movable || undefined} src={image} alt="" draggable={false} />;
  return <span data-furniture={id} className={`${className} bk-wall-pattern`} style={{ "--wall-color": color } as CSSProperties} aria-hidden="true" />;
}

export function Decorate({ shop = false }: { shop?: boolean }) {
  const { data, save } = useBookku();
  const { askConfirm, toast } = useFeedback();
  const location = useLocation();
  const navigate = useNavigate();
  const initialItem = shop ? undefined : data.furniture.find((item) => item.owned && item.id === location.state?.previewItem);
  const [selectedCategory, setCategory] = useState<Category>(initialItem?.category ?? location.state?.ownedCategory ?? "shelf");
  const [shopPage, setShopPage] = useState(1);
  const [purchasedItem, setPurchasedItem] = useState<Furniture>();
  const shopGrid = useRef<HTMLDivElement>(null);
  const availableFurniture = data.furniture.filter((item) => shop
    ? !item.collection && (item.shop_archived === false || (item.shop_archived === undefined &&
      (item.category === "ornament" || Object.values(defaultFurniture).includes(item.id)))) &&
      !hiddenShopItems.has(item.id) &&
      !["button", "background", "plant"].includes(item.category) &&
      (item.category !== "decor" || item.attendance_required === 0)
    : item.owned);
  const availableCategories = new Set(availableFurniture.map((item) => item.category));
  const visibleCategories = (Object.keys(categories) as Category[]).filter((key) => availableCategories.has(key));
  const category = visibleCategories.includes(selectedCategory) ? selectedCategory : visibleCategories[0] ?? "shelf";
  const [draft, setDraft] = useState<Partial<Record<Category, RoomChange>>>(
    initialItem ? { [initialItem.category]: { item: initialItem.id, visible: true } } : {},
  );
  const [resetRoom, setResetRoom] = useState(false);
  const [selected, setSelected] = useState<Furniture | undefined>(initialItem);
  const [busy, setBusy] = useState(false);
  const sceneRef = useRef<HTMLDivElement>(null);
  const [controlAnchor, setControlAnchor] = useState<{ id: string; x: number; top: number; bottom: number }>();
  const resizeDrag = useRef<{ pointer: number; x: number; y: number; scale: number; width: number; height: number } | null>(null);
  const drag = useRef<{ pointer: number; x: number; y: number; width: number; start: FurniturePosition; item: Furniture; bounds: PositionBounds } | null>(null);
  const categoryList = useRef<HTMLDivElement>(null);
  const categoryScrollTrack = useRef<HTMLDivElement>(null);
  const [canScrollBack, setCanScrollBack] = useState(false);
  const [canScrollForward, setCanScrollForward] = useState(false);
  const draftRoom = resetRoom ? {} : { ...data.room };
  const positions = { ...defaultFurniturePositions, ...(resetRoom ? {} : data.roomPositions) };
  const hidden = new Set(resetRoom ? [] : data.roomHidden ?? []);
  for (const [key, change] of Object.entries(draft) as [Category, RoomChange][]) {
    if (change.visible) {
      draftRoom[key] = change.item;
      hidden.delete(key);
    } else {
      delete draftRoom[key];
      hidden.add(key);
    }
    if (change.position) positions[key] = change.position;
  }
  const activeItem = selected && !hidden.has(selected.category) ? selected : undefined;
  const hasDraftChanges = resetRoom || Object.keys(draft).length > 0;
  const hasSavedLayout = Object.keys(data.roomPositions ?? {}).length > 0
    || Object.keys(data.room).length > 0 || Boolean(data.roomHidden?.length);
  const fixed = activeItem && fixedCategories.includes(activeItem.category);
  const movable = activeItem && canMove(activeItem);
  const surface = movable && surfaceCategories.includes(activeItem.category);
  const resizable = movable && !surface;
  const activeId = activeItem?.id;
  const activePosition = activeItem ? positions[activeItem.category] : undefined;
  const scale = activePosition?.scale ?? 1;

  useLayoutEffect(() => {
    const frame = sceneRef.current;
    if (!frame || !activeId) return;
    const art = frame.querySelector(`[data-furniture="${CSS.escape(activeId)}"]`);
    if (!art) return;
    const measure = () => {
      const frameBox = frame.getBoundingClientRect();
      const box = art.getBoundingClientRect();
      const keepInside = (value: number, limit: number) => Math.round(Math.max(16, Math.min(limit - 16, value)));
      const x = keepInside(box.right - frameBox.left - frame.clientLeft, frame.clientWidth);
      const top = keepInside(box.top - frameBox.top - frame.clientTop, frame.clientHeight);
      const bottom = keepInside(box.bottom - frameBox.top - frame.clientTop, frame.clientHeight);
      setControlAnchor((previous) => previous?.id === activeId && previous.x === x && previous.top === top && previous.bottom === bottom
        ? previous : { id: activeId, x, top, bottom });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(art);
    measure();
    return () => observer.disconnect();
  }, [activeId, activePosition?.x, activePosition?.y, scale]);

  function resizeItem(item: Furniture, requestedScale: number) {
    const position = positions[item.category] ?? defaultPosition;
    const nextScale = Math.min(1.5, Math.max(0.5, Math.round(requestedScale * 100) / 100));
    if (nextScale === scale) return;
    setDraft((previous) => ({ ...previous, [item.category]: { item: item.id, visible: true, position: { ...position, scale: nextScale } } }));
  }

  function startResize(event: PointerEvent<HTMLButtonElement>) {
    if (!activeId || busy || event.button !== 0 || resizeDrag.current) return;
    const art = sceneRef.current?.querySelector(`[data-furniture="${CSS.escape(activeId)}"]`);
    if (!art) return;
    const box = art.getBoundingClientRect();
    resizeDrag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, scale,
      width: box.width / (2 * scale), height: box.height / (2 * scale) };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function setPlacement(item: Furniture, visible: boolean) {
    setDraft((previous) => ({ ...previous, [item.category]: { ...previous[item.category], item: item.id, visible } }));
    setSelected(visible ? item : undefined);
  }

  function movePosition(item: Furniture, start: FurniturePosition, dx: number, dy: number, bounds: PositionBounds) {
    const clamp = (value: number, min: number, max: number) => Math.round(Math.max(min, Math.min(max, value)) * 100) / 100;
    const position = { x: clamp(start.x + dx, bounds.left, bounds.right), y: clamp(start.y + dy, bounds.top, bounds.bottom) };
    setDraft((previous) => {
      const current = previous[item.category]?.position ?? positions[item.category] ?? defaultPosition;
      return position.x === current.x && position.y === current.y
        ? previous : { ...previous, [item.category]: { item: item.id, visible: true, position: { ...current, ...position } } };
    });
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (busy || event.button !== 0 || drag.current || !(event.target instanceof Element)) return;
    if (event.target.closest("a, button")) return;
    const art = event.target.closest("[data-room-movable], [data-room-selectable]");
    const item = art
      ? data.furniture.find((entry) => entry.owned && entry.id === art.getAttribute("data-furniture"))
      : surface && event.target.closest(".bk-editor-room") ? selected : undefined;
    if (!item) return;
    const frame = event.currentTarget;
    setSelected(item);
    frame.focus({ preventScroll: true });
    if (!canMove(item)) return;
    const start = positions[item.category] ?? defaultPosition;
    drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, width: frame.clientWidth,
      start, item, bounds: getPositionBounds(frame, art, start) };
    frame.setPointerCapture(event.pointerId);
  }

  useEffect(() => {
    const list = categoryList.current;
    const track = categoryScrollTrack.current;
    if (!list || !track) return;

    const updateCategoryScroll = () => {
      const { scrollLeft, scrollWidth, clientWidth } = list;
      const maxScroll = scrollWidth - clientWidth;
      setCanScrollBack(scrollLeft > 1);
      setCanScrollForward(maxScroll - scrollLeft > 1);
      const position = maxScroll > 0 ? Math.max(0, Math.min(1, scrollLeft / maxScroll)) : 0;
      track.style.setProperty("--scroll-position", `${position * 100}%`);
    };

    const observer = new ResizeObserver(updateCategoryScroll);
    observer.observe(list);
    list.addEventListener("scroll", updateCategoryScroll, { passive: true });
    updateCategoryScroll();
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", updateCategoryScroll);
    };
  }, [visibleCategories.length]);

  function scrollCategories(direction: -1 | 1) {
    const list = categoryList.current;
    if (!list) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollBy({ left: direction * list.clientWidth * .75, behavior: reduceMotion ? "instant" : "smooth" });
  }

  function openCategory(key: Category) {
    setCategory(key);
    if (key !== category) setShopPage(1);
    if (!shop && surfaceCategories.includes(key) && !hidden.has(key)) {
      const id = placedFurniture(draftRoom, key);
      setSelected(data.furniture.find((item) => item.id === id && item.owned));
    }
  }

  const entries = availableFurniture.filter((item) => item.category === category);
  if (category === "shelf") entries.sort((left, right) =>
    (shelfOrder.get(left.id) ?? shelfOrder.size) - (shelfOrder.get(right.id) ?? shelfOrder.size));

  async function buy(item: Furniture) {
    if (busy) return;
    setBusy(true);
    try {
      const remaining = data.coins - item.price;
      if (remaining < 0) {
        toast.info(`${Math.abs(remaining).toLocaleString("ko-KR")}코인이 더 필요해요.`);
        return;
      }
      if (!await askConfirm({
        title: "가구를 구매할까요?",
        confirmText: "구매하기",
        illustrationSrc: furniturePurchaseArt,
      })) return;
      await save("furniture/buy", { item: item.id });
      setPurchasedItem(item);
    } catch (cause) { toast.error((cause as Error).message); }
    finally { setBusy(false); }
  }

  async function saveRoom() {
    const changes = (Object.entries(draft) as [Category, RoomChange][]).map(([key, change]) =>
      defaultFurniturePositions[key] ? { ...change, position: positions[key] } : change);
    if (busy || !hasDraftChanges) return;
    setBusy(true);
    try {
      await save("furniture/apply", { changes, ...(resetRoom && { reset: true }) });
      setDraft({});
      setResetRoom(false);
      toast.success("북카페를 꾸몄어요.");
    } catch (cause) { toast.error((cause as Error).message); }
    finally { setBusy(false); }
  }

  const categoryTabs = (
    <div className="bk-category-tabs" role="group" aria-label="가구 종류">
      <button type="button" className="bk-category-arrow" aria-label="이전 가구 종류" disabled={!canScrollBack} onClick={() => scrollCategories(-1)}>‹</button>
      <div className="bk-category-list" ref={categoryList}>
        {visibleCategories.map((key) =>
          <button key={key} type="button" className="bk-chip" data-category={key} aria-pressed={key === category} onClick={() => openCategory(key)}>
            <img className="bk-category-art" alt=""
              src={categoryIcons[`./assets/bookku/decorate/tabs/${key}.webp`] ?? furnitureImage(categorySamples[key])} />
            {categories[key][1]}
          </button>)}
      </div>
      <button type="button" className="bk-category-arrow" aria-label="다음 가구 종류" disabled={!canScrollForward} onClick={() => scrollCategories(1)}>›</button>
      <div className="bk-category-scroll-track" ref={categoryScrollTrack} aria-hidden="true" />
    </div>
  );

  if (!shop) return <div className="bk-decorate-editor" style={roomArt(draftRoom, positions)}>
    <div className="bk-editor-preview">
      <h2 className="bk-editor-preview-heading">미리보기</h2>
      <Link className="bk-chip bk-editor-collection" to="/decorate/collection">컨셉 수집</Link>
      <Link className="bk-chip bk-editor-shop" to="/decorate/shop">
        <img src={shopIcon} alt="" />
        상점
      </Link>
      <div className="bk-editor-scene bk-room-scene" ref={sceneRef} data-selected-category={activeItem?.category}
        data-wall={draftRoom.wall ?? defaultFurniture.wall}
        style={{ "--wall-color": data.furniture.find((item) => item.id === (draftRoom.wall ?? defaultFurniture.wall))?.color } as CSSProperties}
        data-moving-category={movable ? activeItem.category : undefined}
        data-moving-surface={movable && surface ? "" : undefined}
        tabIndex={0} aria-label={movable ? `${activeItem.name} 위치 조정` : "가구 배치 미리보기"}
        onPointerDown={startDrag}
        onPointerMove={(event) => {
          const active = drag.current;
          if (busy || active?.pointer !== event.pointerId) return;
          movePosition(active.item, active.start, (event.clientX - active.x) * 100 / active.width,
            (event.clientY - active.y) * 100 / active.width, active.bounds);
        }}
        onLostPointerCapture={() => { drag.current = null; }}
        onKeyDown={(event) => {
          if (!movable || busy || event.target !== event.currentTarget) return;
          const offset = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
          if (!offset) return;
          event.preventDefault();
          const start = positions[activeItem.category] ?? defaultPosition;
          const art = event.currentTarget.querySelector(`[data-furniture="${CSS.escape(activeItem.id)}"]`);
          movePosition(activeItem, start, offset[0], offset[1], getPositionBounds(event.currentTarget, art, start));
        }}>
        <div className="bk-editor-trim">
          <RoomTrim room={draftRoom} hidden={[...hidden]} showDefaults />
        </div>
        <div className="bk-editor-room bk-room-interior">
          <CafeRoom draftRoom={draftRoom} hidden={[...hidden]} interactive={false} showBooks={false} showTrim={false} />
        </div>
        <button className="bk-round bk-editor-reset" type="button" aria-label="원상복구"
          title="기본 배치로 원상복구" disabled={busy || (!Object.keys(draft).length && (resetRoom || !hasSavedLayout))} onClick={() => {
            drag.current = null;
            resizeDrag.current = null;
            setSelected(undefined);
            setDraft({});
            setResetRoom(hasSavedLayout);
          }}>
          <span aria-hidden="true">↻</span>
        </button>
        <div className="bk-editor-selection-status" role="status">
          {fixed && <span>{categories[activeItem.category][1]} 고정</span>}
        </div>
        {activeItem && <>
          <button className="bk-editor-item-control bk-editor-item-remove" type="button" aria-label={`${activeItem.name} 제거`}
            style={controlAnchor?.id === activeItem.id ? { left: controlAnchor.x, top: controlAnchor.top } : undefined}
            disabled={busy} onClick={() => setPlacement(activeItem, false)}>×</button>
          {resizable && controlAnchor?.id === activeItem.id && <button
            className="bk-editor-item-control bk-editor-item-resize" type="button" role="slider"
            aria-label={`${activeItem.name} 크기 조절`} aria-valuemin={50} aria-valuemax={150} aria-valuenow={Math.round(scale * 100)}
            style={{ left: controlAnchor.x, top: controlAnchor.bottom }} disabled={busy}
            onPointerDown={startResize}
            onPointerMove={(event) => {
              const active = resizeDrag.current;
              if (busy || active?.pointer !== event.pointerId) return;
              const delta = ((event.clientX - active.x) * active.width + (event.clientY - active.y) * active.height) /
                (active.width ** 2 + active.height ** 2);
              resizeItem(activeItem, active.scale + delta);
            }}
            onLostPointerCapture={() => { resizeDrag.current = null; }}
            onKeyDown={(event) => {
              const amount = { ArrowLeft: -0.05, ArrowDown: -0.05, ArrowRight: 0.05, ArrowUp: 0.05 }[event.key];
              if (amount === undefined && event.key !== "Home" && event.key !== "End") return;
              event.preventDefault();
              resizeItem(activeItem, event.key === "Home" ? 0.5 : event.key === "End" ? 1.5 : scale + (amount ?? 0));
            }} />}
        </>}
        <button className="bk-button bk-editor-save" type="button" disabled={busy || !hasDraftChanges}
          onClick={() => void saveRoom()}>지금 모습 저장하기</button>
      </div>
    </div>
    {visibleCategories.length > 0 && <section className="bk-editor-inventory" aria-label="보유한 가구 선택">
      {categoryTabs}
      {entries.length > 0 && <>
        <div className="bk-editor-inventory-heading">
          <h2>보유한 가구</h2>
          <span>보유 {entries.length}종</span>
        </div>
        <div className="bk-editor-items">{entries.map((item) => {
          const placed = !hidden.has(category) && item.id === placedFurniture(draftRoom, category);
          return <button key={item.id} type="button" aria-pressed={placed} disabled={busy} onClick={() => setPlacement(item, !placed)}>
            <FurnitureArt id={item.id} color={item.color} image={category === "shelf" ? displayShelfImage(item.id) : undefined} />
            <span>{item.name}</span>
          </button>;
        })}</div>
      </>}
    </section>}
  </div>;

  const starlightShelf = availableFurniture.find((item) => item.id === "shelf-purple" && item.attendance_required > 0);
  const renderProduct = (item: Furniture) => {
    const image = shopFurnitureImage(item.id) ?? (item.category === "shelf" ? basicDisplayShelf : undefined);
    return <article key={item.id} className={`bk-card bk-product${item.attendance_required ? " bk-product-reward" : ""}`}>
        {!!item.attendance_required && <p className="bk-product-reward-badge">
          <img src={star} alt="" />누적 출석 {item.attendance_required}일 선물
        </p>}
        <h2 className="bk-product-title">
          <span className="bk-product-leaf"><img src={rightLeaf} alt="" /></span>
          <span>{item.name}</span>
          <span className="bk-product-leaf"><img src={rightLeaf} alt="" /></span>
        </h2>
        {!!item.attendance_required && <p className="bk-product-reward-description">
          {item.owned ? "꾸미기에서 이 가구를 배치할 수 있어요." : "출석 조건을 채우면 내 가구에 자동으로 추가돼요."}
        </p>}
        {item.attendance_required ? <div className="bk-product-reward-art">
          <FurnitureArt id={item.id} color={item.color} image={image} />
        </div> : <FurnitureArt id={item.id} color={item.color} image={image} />}
        {(item.owned || !item.attendance_required) && <div className="bk-product-actions">
          <p className="bk-product-status">{item.owned ? "✓ 보유 중" : <><img src={coinIcon} alt="" />{item.price.toLocaleString("ko-KR")}</>}</p>
          {item.owned ? <Link className="bk-chip" to="/decorate" state={{ previewItem: item.id }}>미리보기</Link> :
            <button type="button" className="bk-chip" disabled={busy}
              onClick={() => void buy(item)}>{data.coins < item.price ? `${(item.price - data.coins).toLocaleString("ko-KR")}코인 더 필요` : "구매하기"}</button>}
        </div>}
      </article>;
  };

  const products = [
    ...entries.filter((item) => item !== starlightShelf).map(renderProduct),
    ...renderLockedShopConcepts(category, new Set(data.furniture.flatMap((item) => item.collection ? [item.collection] : []))),
  ];
  const pageCount = Math.max(1, Math.ceil(products.length / shopPageSize));
  const currentPage = Math.min(shopPage, pageCount);
  const pageStart = (currentPage - 1) * shopPageSize;

  function changeShopPage(page: number) {
    if (page === currentPage) return;
    setShopPage(page);
    shopGrid.current?.scrollIntoView({ block: "start" });
  }

  return <>
    <div className="bk-cafe-greeting bk-shop-greeting">
      <img className="bk-counter" src={counter} alt="" />
      <Link className="bk-shop-greeting-message" to="/decorate">
        내 북카페 꾸미기로 GO!
      </Link>
      <span className="bk-coin"><img src={coinIcon} alt="보유 코인" /><strong>{data.coins.toLocaleString("ko-KR")}</strong></span>
    </div>
    {categoryTabs}
    <div className="bk-shop-grid" ref={shopGrid}>
      {products.slice(pageStart, pageStart + shopPageSize)}
    </div>
    {pageCount > 1 && <nav className="bk-shop-pagination" aria-label="상점 페이지">
      {Array.from({ length: pageCount }, (_, index) => {
        const page = index + 1;
        return <button key={page} type="button" className="bk-chip"
          aria-current={currentPage === page ? "page" : undefined}
          onClick={() => changeShopPage(page)}>{page}</button>;
      })}
    </nav>}
    {starlightShelf && renderProduct(starlightShelf)}
    {purchasedItem && <Overlay title="가구 구매 완료" className="bk-purchase-complete" closeButton={false}
      historyEntry={false} onClose={() => setPurchasedItem(undefined)}
      description="내 가구에서 확인하세요."
      illustration={<img className="bk-purchase-complete-art"
        src={furniturePurchaseArt} alt="" />}
      footer={<>
        <Button variant="secondary" onClick={() => setPurchasedItem(undefined)}>쇼핑 더하기</Button>
        <Button autoFocus onClick={() => navigate("/decorate", { state: { ownedCategory: purchasedItem.category } })}>내 북카페 꾸미기</Button>
      </>} />}
    <Link className="action-button bk-shop-decorate" to="/decorate">
      <img src={brush} alt="" />
      내 북카페 꾸미기
    </Link>
  </>;
}
