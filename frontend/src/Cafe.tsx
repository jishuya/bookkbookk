import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Link, useLocation } from "react-router";
import { BookCover, bookPercent, BookStats, FeaturedBookPicker, featuredSlots } from "./Books";
import { categories, type BookkuData, type Category, type Furniture, type FurniturePosition, useBookku } from "./bookku-data";
import { useFeedback } from "./feedback";
import floor from "./assets/bookku/decorate/floor.webp";
import counter from "./assets/bookku/decorate/counter-compact.webp";
import brush from "./assets/bookku/decorate/brush.webp";
import homeAwning from "./assets/bookku/room/awning.webp";
import homeSignboard from "./assets/bookku/room/sign.webp";
import star from "./assets/bookku/decorate/star.webp";
import rightLeaf from "./assets/bookku/decorate/title-leaf-right.webp";
import pinkShelf from "./assets/bookku/shelf-pink.webp";
import coinIcon from "./assets/bookku/home-icon-coin.webp";
import booksIcon from "./assets/bookku/nav-books.webp";
import shopIcon from "./assets/bookku/nav-shop.webp";
import meadowCover from "./assets/bookku/home-cover-meadow.webp";
import forestCover from "./assets/bookku/home-cover-forest.webp";
import spaceCover from "./assets/bookku/home-cover-space.webp";
import dinosaurCover from "./assets/bookku/home-cover-dinosaur.webp";
import oceanCover from "./assets/bookku/home-cover-ocean.webp";
import moonCover from "./assets/bookku/home-cover-moon.webp";
import "./cafe-home.css";

const furnitureImages = import.meta.glob<string>("./assets/bookku/decorate/*.webp", { eager: true, query: "?url", import: "default" });
const catalogImages = import.meta.glob<string>("./assets/bookku/decorate/catalog/*.webp", { eager: true, query: "?url", import: "default" });
const categoryIcons = import.meta.glob<string>("./assets/bookku/decorate/tabs/*.webp", { eager: true, query: "?url", import: "default" });
const categorySamples: Record<Category, string> = {
  shelf: "shelf-basic", sofa: "sofa-basic", table: "table-basic", plant: "plant-basic",
  wall: "wall-basic", rug: "rug-basic", decor: "decor-basic",
  awning: "awning-basic", signboard: "signboard-basic", floor: "floor-basic",
  background: "background-home", button: "button-home", ornament: "light-basic",
};
const floorObjects = ["rug", "sofa", "table", "plant", "decor", "ornament"] as const;
const shelfOrder = new Map(["shelf-basic", "shelf-pink", "shelf-green", "shelf-blue", "shelf-purple"].map((id, index) => [id, index]));
const hiddenShopItems = new Set(["awning-pink", "background-home", "decor-home", "ornament-none", "sofa-basic"]);
const fixedCategories: Category[] = ["shelf", "awning", "signboard"];
const surfaceCategories: Category[] = ["wall", "floor", "background"];
const defaultPosition = { x: 0, y: 0 };
type RoomChange = { item: string; visible: boolean; position?: FurniturePosition };
type PositionBounds = { left: number; right: number; top: number; bottom: number };

function canMove(item: Furniture) {
  return !fixedCategories.includes(item.category) && item.id !== "ornament-none";
}

function getPositionBounds(frame: HTMLDivElement, art: Element | null, start: FurniturePosition): PositionBounds {
  if (!art) return { left: -40, right: 40, top: -40, bottom: 40 };
  const scene = frame.getBoundingClientRect();
  const item = art.getBoundingClientRect();
  const x = item.left + item.width / 2;
  const y = item.top + item.height / 2;
  const units = 100 / frame.clientWidth;
  return {
    left: Math.min(start.x, Math.max(-40, start.x + (scene.left - x) * units)),
    right: Math.max(start.x, Math.min(40, start.x + (scene.right - x) * units)),
    top: Math.min(start.y, Math.max(-40, start.y + (scene.top - y) * units)),
    bottom: Math.max(start.y, Math.min(40, start.y + (scene.bottom - y) * units)),
  };
}

function catalogImage(id?: string) {
  return id ? catalogImages[`./assets/bookku/decorate/catalog/${id}.webp`] : undefined;
}

function furnitureImage(id: string) {
  const source = { "plant-rose": "plant-basic", "light-star": "light-basic" }[id] ?? id;
  if (source === "shelf-pink") return pinkShelf;
  if (source === "decor-star") return star;
  return catalogImage(id) ?? furnitureImages[`./assets/bookku/decorate/${source}.webp`];
}

function roomArt(room: Partial<Record<Category, string>>, positions?: BookkuData["roomPositions"]) {
  const styles: Record<string, string> = {};
  for (const category of ["shelf", "sofa", "table", "wall", "background", "floor", "button", "decor"] as const) {
    const id = room[category];
    const image = id && (["sofa", "table", "decor"].includes(category) ? furnitureImage(id) : catalogImage(id));
    if (image) styles[`--selected-${category}-art`] = `url("${image}")`;
  }
  for (const [category, position] of Object.entries(positions ?? {})) {
    styles[`--room-${category}-x`] = `${position.x}cqi`;
    styles[`--room-${category}-y`] = `${position.y}cqi`;
    if (position.scale !== undefined) styles[`--room-${category}-scale`] = String(position.scale);
  }
  return styles as CSSProperties;
}

const defaultRoomTrim = { awning: homeAwning, signboard: homeSignboard };

function RoomTrim({ room, hidden, showDefaults = false }: {
  room: Partial<Record<Category, string>>;
  hidden?: Category[];
  showDefaults?: boolean;
}) {
  return <>{(["awning", "signboard"] as const).map((category) => {
    if (hidden?.includes(category)) return null;
    const selectedArt = catalogImage(room[category]);
    const src = selectedArt ?? (showDefaults ? defaultRoomTrim[category] : undefined);
    const isBasic = room[category] === categorySamples[category];
    return src && <img key={category}
      data-furniture={showDefaults ? room[category] ?? categorySamples[category] : undefined}
      data-room-selectable={showDefaults || undefined}
      className={`bk-room-trim bk-room-trim-${category}${selectedArt ? "" : " bk-room-trim--default"}${isBasic ? " bk-room-trim--basic" : ""}`}
      src={src} alt="" />;
  })}</>;
}
const coverArt = [meadowCover, forestCover, spaceCover, dinosaurCover, oceanCover, moonCover];
const spineHues = [0, 30, 55, 115, 145, 175, 205, 230, 255, 320, null, 285];
const spineFilters = spineHues.map((hue) => hue === null
  ? "grayscale(1) brightness(1.14)"
  : `hue-rotate(${hue}deg) saturate(.55) brightness(1.12)`);
const spinesPerRow = 6;

export function Coin({ value }: { value: number }) {
  return <span className="bk-coin"><img src={coinIcon} alt="보유 코인" /><strong>{value.toLocaleString("ko-KR")}</strong></span>;
}

export function CafeRoom({ draftRoom, hidden, interactive = true, showBooks = true }: {
  draftRoom?: BookkuData["room"]; hidden?: Category[]; interactive?: boolean; showBooks?: boolean;
}) {
  const { data } = useBookku();
  const room = draftRoom ?? data.room;
  const hiddenCategories = hidden ?? data.roomHidden ?? [];
  const [page, setPage] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const books = showBooks ? data.books : [];
  const featured = Array.from({ length: 3 }, (_, index) => books.find((book) => book.featured_slot === index + 1));
  const complete = books.filter((book) => !book.featured_slot && book.current_page === book.total_pages);
  const max = Math.max(0, Math.ceil(complete.length / 10) - 1);
  const current = Math.min(page, max);
  function roomItem(category: Category) {
    return room[category] ?? categorySamples[category];
  }

  const shelfImage = furnitureImage(roomItem("shelf")) ?? furnitureImage(categorySamples.shelf);
  const wall = roomItem("wall");
  const ornament = roomItem("ornament");
  const wallColor = data.furniture.find((item) => item.id === wall)?.color;
  const owns = (id: string) => data.furniture.some((item) => item.id === id && item.owned);

  return <section className="bk-cafe bk-wall-pattern" aria-label="북카페 책장"
    data-hide-wall={hiddenCategories.includes("wall") || undefined}
    data-hide-background={hiddenCategories.includes("background") || undefined}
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
    <RoomTrim room={room} hidden={hiddenCategories} showDefaults />
    {!hiddenCategories.includes("ornament") && ornament.startsWith("light-") &&
      <FurnitureArt id={ornament} movable={owns(ornament)} className="bk-room-art bk-room-art-light bk-room-art-ornament-light" />}
    {!hiddenCategories.includes("shelf") && <div className="bk-room-shelf" data-furniture={roomItem("shelf")} data-room-selectable
      style={shelfImage ? { "--shelf-image": `url("${shelfImage}")` } as CSSProperties : undefined}>
      <div className="bk-room-featured">{featured.map((book, index) => <div key={index}>
        {book && (interactive ? <Link className="bk-room-cover" to={`/books/${book.id}`} state={{ bookStoryFrom: "/" }}><BookCover book={book} /><span className="bk-room-progress">{bookPercent(book)}%</span></Link> : <div className="bk-room-cover"><BookCover book={book} /></div>)}
      </div>)}</div>
      <div className="bk-spines">{complete.slice(current * 10, (current + 1) * 10).map((book, index) => {
        const spineStyle = { "--spine": ["#8da66b", "#d98174", "#77a7bb", "#e2ac57", "#b28bb7"][index % 5] } as CSSProperties;
        return interactive
          ? <Link style={spineStyle} to={`/books/${book.id}`} state={{ bookStoryFrom: "/" }} key={book.id} title={book.title}>{book.title}</Link>
          : <span style={spineStyle} key={book.id} title={book.title}>{book.title}</span>;
      })}</div>
    </div>}
    {!hiddenCategories.includes("shelf") && max > 0 && <div className="bk-pager"><button className="bk-round" disabled={!current} onClick={() => setPage(current - 1)} aria-label="이전 책장">‹</button>{current + 1}/{max + 1}<button className="bk-round" disabled={current === max} onClick={() => setPage(current + 1)} aria-label="다음 책장">›</button></div>}
    <div className="bk-room-floor">
      {!hiddenCategories.includes("floor") && <img className="bk-room-floor-art" src={catalogImage(room.floor) ?? floor} alt="" />}
      {floorObjects.map((category) => {
        if (hiddenCategories.includes(category)) return null;
        const id = roomItem(category);
        if (category === "ornament" && id.startsWith("light-")) return null;
        return <FurnitureArt key={category} id={id} movable={owns(id)} className={`bk-room-art bk-room-art-${category}`} />;
      })}
    </div>
  </section>;
}

function hashText(text: string) {
  const hash = Array.from(text).reduce((sum, character) => Math.imul(sum, 31) + character.charCodeAt(0), 0);
  return hash >>> 0;
}

function HomeRoom({ onPick }: { onPick: (slot: number) => void }) {
  const { data } = useBookku();
  const hidden = data.roomHidden ?? [];
  const [page, setPage] = useState(0);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const booksById = new Map(data.books.filter((book) => !book.featured_slot && book.current_page >= book.total_pages).map((book) => [book.id, book]));
  const recentIds = new Set([...data.records.map((record) => record.book_id), ...booksById.keys()]);
  const books = Array.from(recentIds).flatMap((id) => {
    const book = booksById.get(id);
    return book ? [book] : [];
  });
  const spinesPerPage = spinesPerRow * 2;
  const pages = Math.max(1, Math.ceil(books.length / spinesPerPage));
  const current = Math.min(page, pages - 1);
  const wallColor = data.furniture.find((item) => item.id === data.room.wall)?.color;
  const rug = data.room.rug;
  const ornament = data.room.ornament;
  const isLight = ornament?.startsWith("light-");
  const featured = featuredSlots.map((slot) => data.books.find((book) => book.featured_slot === slot));
  const visibleBooks = books.slice(current * spinesPerPage, (current + 1) * spinesPerPage);
  const spineRows = [visibleBooks.slice(0, spinesPerRow), visibleBooks.slice(spinesPerRow)];

  return <section className="bk-home-room" aria-label="북카페 책장" style={{ "--room-wall": wallColor } as CSSProperties}
    data-shelf={data.room.shelf} data-sofa={data.room.sofa} data-table={data.room.table} data-wall={data.room.wall}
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
    <RoomTrim room={data.room} />
    <div className="bk-home-window" aria-hidden="true" />
    {!hidden.includes("shelf") && <div className="bk-home-shelf">
      <div className="bk-home-shelf-row">
        {featured.map((book, index) => <div className="bk-home-slot" key={index}>
          {book ? <Link className="bk-home-cover bk-book-rest" to={`/books/${book.id}`} state={{ bookStoryFrom: "/" }} aria-label={`${book.title}, ${bookPercent(book)}% 읽음`}>
            <BookCover book={book} fallbackArt={coverArt[hashText(book.title) % coverArt.length]} />
            <span className="bk-room-progress" aria-hidden="true">{bookPercent(book)}%</span>
          </Link> : <button className="bk-home-add bk-home-empty-rest bk-book-rest" type="button" onClick={() => onPick(featuredSlots[index])}
              aria-label={`대표 책 ${index + 1}번 추가`}>
              <span aria-hidden="true">+</span>
              <span className="bk-home-add-label">책 추가</span>
            </button>}
        </div>)}
      </div>
      {spineRows.map((row, rowIndex) => <div className="bk-home-spine-row" key={rowIndex}>
        {row.map((book) => {
          const colorIndex = hashText(book.id) % spineFilters.length;
          return <Link className="bk-home-spine" key={book.id} to={`/books/${book.id}`} state={{ bookStoryFrom: "/" }} title={book.title}
            style={{
              width: `${6 + 5 * Math.min(book.total_pages / 600, 1)}cqi`,
              "--spine-filter": spineFilters[colorIndex],
            } as CSSProperties}>
            <span>{book.title}</span>
          </Link>;
        })}
      </div>)}
    </div>}
    <div className="bk-home-furniture" aria-hidden="true">
      {rug && <FurnitureArt id={rug} className="bk-room-art bk-room-art-rug" />}
      {!hidden.includes("sofa") && <><div className="bk-home-chair" /><div className="bk-home-sofa" /></>}
      {!hidden.includes("decor") && <div className="bk-home-bear" />}
      {!hidden.includes("table") && <div className="bk-home-table" />}
      {data.room.plant && <FurnitureArt id={data.room.plant} className="bk-room-art bk-room-art-plant" />}
      {ornament && !isLight && <FurnitureArt id={ornament} className="bk-room-art bk-room-art-ornament" />}
    </div>
    {ornament && isLight && <FurnitureArt id={ornament} className="bk-room-art bk-room-art-light bk-room-art-ornament-light" />}
    {!hidden.includes("shelf") && pages > 1 && <div className="bk-home-pager">
      <button className="bk-round" disabled={current === 0} onClick={() => setPage(current - 1)} aria-label="이전 책장">‹</button>
      <span aria-live="polite">{current + 1}/{pages}</span>
      <button className="bk-round" disabled={current === pages - 1} onClick={() => setPage(current + 1)} aria-label="다음 책장">›</button>
    </div>}
  </section>;
}

export function Cafe() {
  const { data } = useBookku();
  const hidden = data.roomHidden ?? [];
  const [choosing, setChoosing] = useState<number | null>(null);
  return <div className="bk-home" style={roomArt(data.room, data.roomPositions)}
    data-hide-awning={hidden.includes("awning") || undefined} data-hide-signboard={hidden.includes("signboard") || undefined}
    data-hide-floor={hidden.includes("floor") || undefined}>
    <div className="bk-home-summary">
      <BookStats home />
    </div>
    <div className="bk-home-scene">
      {data.books.some((book) => book.featured_slot) &&
        <button className="bk-chip bk-home-featured-edit" type="button" onClick={() => setChoosing(0)}>
          <img src={booksIcon} alt="" />
          대표 책 변경
        </button>}
      <div className="bk-home-scene-frame"><HomeRoom onPick={setChoosing} /></div>
    </div>
    <div className="bk-home-action">
      {!hidden.includes("button") && <Link className="bk-button bk-home-read" to="/record" state={{ fromCafe: true }}>오늘도 책 읽기</Link>}
    </div>
    {choosing !== null && <FeaturedBookPicker initialSlot={choosing || undefined} onClose={() => setChoosing(null)} />}
  </div>;
}

export function FurnitureArt({ id, className = "bk-furniture-art", color, movable }: {
  id: string; className?: string; color?: string; movable?: boolean;
}) {
  if (id === "ornament-none") return null;
  const image = furnitureImage(id);
  if (image) return <img className={className} data-furniture={id} data-room-movable={movable || undefined} src={image} alt="" draggable={false} />;
  return <span className={`${className} bk-wall-pattern`} style={{ "--wall-color": color } as CSSProperties} aria-hidden="true" />;
}

export function Decorate({ shop = false }: { shop?: boolean }) {
  const { data, save } = useBookku();
  const { askConfirm, toast } = useFeedback();
  const location = useLocation();
  const initialItem = shop ? undefined : data.furniture.find((item) => item.owned && item.id === location.state?.previewItem);
  const [category, setCategory] = useState<Category>(initialItem?.category ?? "shelf");
  const [draft, setDraft] = useState<Partial<Record<Category, RoomChange>>>(
    initialItem ? { [initialItem.category]: { item: initialItem.id, visible: true } } : {},
  );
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
  const draftRoom = { ...data.room };
  const positions = { ...data.roomPositions };
  const hidden = new Set(data.roomHidden ?? []);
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
    const art = event.target.closest("[data-room-movable], [data-room-selectable], .bk-editor-read-preview[data-furniture]");
    const item = art
      ? data.furniture.find((entry) => entry.owned && entry.id === art.getAttribute("data-furniture"))
      : surface ? selected : undefined;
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
  }, []);

  function scrollCategories(direction: -1 | 1) {
    const list = categoryList.current;
    if (!list) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollBy({ left: direction * list.clientWidth * .75, behavior: reduceMotion ? "instant" : "smooth" });
  }

  function openCategory(key: Category) {
    setCategory(key);
    if (!shop && surfaceCategories.includes(key) && !hidden.has(key)) {
      const id = draftRoom[key] ?? categorySamples[key];
      setSelected(data.furniture.find((item) => item.id === id && item.owned));
    }
  }

  const entries = data.furniture.filter((item) => item.category === category &&
    (shop ? !hiddenShopItems.has(item.id) && (category !== "decor" || item.attendance_required === 0) : item.owned));
  if (category === "shelf") entries.sort((left, right) =>
    (shelfOrder.get(left.id) ?? shelfOrder.size) - (shelfOrder.get(right.id) ?? shelfOrder.size));

  async function buy(item: Furniture) {
    if (busy) return;
    setBusy(true);
    try {
      const remaining = data.coins - item.price;
      if (remaining < 0) {
        toast.info(`${Math.abs(remaining)}코인이 더 필요해요.`);
        return;
      }
      if (!await askConfirm({ title: "가구를 구매할까요?", message: `${item.name} · ${item.price}코인 · 구매 후 ${remaining}코인`, confirmText: "구매하기" })) return;
      await save("furniture/buy", { item: item.id });
      toast.success("내 가구에 추가했어요.");
    } catch (cause) { toast.error((cause as Error).message); }
    finally { setBusy(false); }
  }

  async function saveRoom() {
    const changes = Object.values(draft);
    if (busy || !changes.length) return;
    setBusy(true);
    try {
      await save("furniture/apply", { changes });
      setDraft({});
      toast.success("북카페를 꾸몄어요.");
    } catch (cause) { toast.error((cause as Error).message); }
    finally { setBusy(false); }
  }

  const categoryTabs = (
    <div className="bk-category-tabs" role="group" aria-label="가구 종류">
      <button type="button" className="bk-category-arrow" aria-label="이전 가구 종류" disabled={!canScrollBack} onClick={() => scrollCategories(-1)}>‹</button>
      <div className="bk-category-list" ref={categoryList}>
        {(Object.keys(categories) as Category[]).filter((key) => !shop || key !== "button").map((key) =>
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
      <Link className="bk-chip bk-editor-shop" to="/decorate/shop">
        <img src={shopIcon} alt="" />
        상점
      </Link>
      <div className="bk-editor-scene" ref={sceneRef} data-selected-category={activeItem?.category}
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
        <CafeRoom draftRoom={draftRoom} hidden={[...hidden]} interactive={false} showBooks={false} />
        <div className="bk-editor-selection-status" role="status">
          {fixed && <span>이동 불가</span>}
        </div>
        {!hidden.has("button") && (draftRoom.button || selected?.category === "button") &&
          <span className="bk-editor-read-preview" data-furniture={draftRoom.button ?? selected?.id}>오늘도 책 읽기</span>}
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
      </div>
    </div>
    <section className="bk-editor-inventory" aria-label="보유한 가구 선택">
      {categoryTabs}
      {entries.length > 0 && <>
        <div className="bk-editor-inventory-heading">
          <h2>보유한 가구</h2>
          <span>보유 {entries.length}종</span>
        </div>
        <div className="bk-editor-items">{entries.map((item) => {
          const placed = !hidden.has(category) && item.id === (draftRoom[category] ?? categorySamples[category]);
          return <button key={item.id} type="button" aria-pressed={placed} disabled={busy} onClick={() => setPlacement(item, !placed)}>
            <FurnitureArt id={item.id} color={item.color} />
            <span>{item.name}</span>
          </button>;
        })}</div>
      </>}
      {(entries.length > 0 || Object.keys(draft).length > 0) &&
        <button className="bk-button bk-editor-save" type="button" disabled={busy || !Object.keys(draft).length}
          onClick={() => void saveRoom()}>지금 모습 저장하기</button>}
    </section>
  </div>;

  return <>
    <div className="bk-cafe-greeting bk-shop-greeting">
      <img className="bk-counter" src={counter} alt="" />
      <p className="bk-shop-greeting-message">우리 카페를 꾸며볼까?</p>
      <span className="bk-coin"><img src={coinIcon} alt="보유 코인" /><strong>{data.coins.toLocaleString("ko-KR")}</strong></span>
    </div>
    {categoryTabs}
    <div className="bk-shop-grid">{entries.map((item) =>
      <article key={item.id} className={`bk-card bk-product${item.attendance_required ? " bk-product-reward" : ""}`}>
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
          <FurnitureArt id={item.id} color={item.color} />
        </div> : <FurnitureArt id={item.id} color={item.color} />}
        {(item.owned || !item.attendance_required) && <div className="bk-product-actions">
          <p className="bk-product-status">{item.owned ? "✓ 보유 중" : <><img src={coinIcon} alt="" />{item.price}</>}</p>
          {item.owned ? <Link className="bk-chip" to="/decorate" state={{ previewItem: item.id }}>미리보기</Link> :
            <button type="button" className="bk-chip" disabled={busy}
              onClick={() => void buy(item)}>{data.coins < item.price ? `${item.price - data.coins}코인 더 필요` : "구매하기"}</button>}
        </div>}
      </article>)}</div>
    <Link className="action-button bk-shop-decorate" to="/decorate">
      <img src={brush} alt="" />
      내 북카페 꾸미기
    </Link>
  </>;
}
