import { useContext, createContext } from "react";

export const maximumBookPages = 100000;

export type Book = {
  id: string;
  title: string;
  author: string;
  publisher?: string;
  total_pages: number | null;
  current_page: number;
  legacy_page?: number;
  range_pages?: number;
  range_completed_on?: string | null;
  cover_url?: string | null;
  isbn?: string | null;
  favorite?: boolean;
  rating?: number;
  cover_id: string | null;
  featured_slot: number | null;
  featured_reason?: string;
  story_recommendation?: string | null;
  story_ribbon?: number | null;
  reading_started_on?: string | null;
  reading_ended_on?: string | null;
  manually_completed_on?: string | null;
  created_at: string;
};

export type Reading = {
  id: string;
  book_id: string;
  day: string;
  last_page: number | null;
  page_ranges?: [number, number][];
  reflection_page?: number | null;
  pages_read: number;
  text: string;
  quote?: string;
  mood: string;
  drawing_id: string | null;
  photo_id: string | null;
  photo_ids?: string[];
};

export const categories = {
  shelf: ["📚", "책장"], sofa: ["🛋️", "소파"], table: ["🪵", "테이블"],
  plant: ["🪴", "화분"], wall: ["🏠", "벽지"],
  rug: ["🧶", "러그"], decor: ["🧸", "캐릭터"],
  awning: ["⛱️", "어닝"], signboard: ["🪧", "간판"], floor: ["🪵", "바닥"],
  background: ["🌿", "배경"], button: ["🔘", "버튼"], ornament: ["✨", "소품"],
};
export type Category = keyof typeof categories;
export type FurniturePosition = { x: number; y: number; scale?: number };

export type Furniture = {
  id: string;
  category: Category;
  name: string;
  color: string;
  price: number;
  attendance_required: number;
  shop_archived?: boolean;
  collection?: string | null;
  collection_position?: number | null;
  owned: boolean;
};

export const coinLabels = { attendance: "오늘 첫 독서", pages: "읽은 쪽수", reflection: "오늘 첫 감상", completion: "첫 완독" };
export type CoinReward = { kind: keyof typeof coinLabels; coins: number };
export type RecordSaveResult = { rewards: CoinReward[]; coins: number; furnitureReward?: Pick<Furniture, "id" | "name"> };

export function readingPhotoIds(record?: Reading) {
  return record?.photo_ids ?? (record?.photo_id ? [record.photo_id] : []);
}

export function hasReflection(record: Reading) {
  return Boolean(record.text || record.quote || record.drawing_id || readingPhotoIds(record).length);
}

export const growthStages = [
  { name: "문을 연 북카페", read: 0, reflect: 0 },
  { name: "새싹 북카페", read: 3, reflect: 1 },
  { name: "잎이 자란 북카페", read: 7, reflect: 3 },
  { name: "꽃이 핀 북카페", read: 15, reflect: 6 },
  { name: "정원이 된 북카페", read: 30, reflect: 12 },
  { name: "이야기가 쌓인 북카페", read: 60, reflect: 24 },
];

export type BookkuData = {
  books: Book[];
  records: Reading[];
  furniture: Furniture[];
  room: Partial<Record<Category, string>>;
  roomHidden?: Category[];
  roomPositions?: Partial<Record<Category, FurniturePosition>>;
  coins: number;
  earnedDays: number;
  attendanceDays?: string[];
  growth?: { stage: number; reflectionDays: number };
  collection?: { nextPosition: number; steps: number; awardedToday: boolean };
  coinHistory?: (CoinReward & { day: string })[];
};

export const BookkuContext = createContext<{
  data: BookkuData;
  save: <T = void>(endpoint: string, body: object) => Promise<T | undefined>;
} | null>(null);

export function useBookku() {
  const value = useContext(BookkuContext);
  if (!value) throw new Error("독서 데이터를 불러오지 못했어요.");
  return value;
}

export function findReflectionTags(text = "") {
  return [...new Set(text.match(/#[\p{L}\p{M}\p{N}_]+/gu) ?? [])];
}

export function shiftMonth(month: string, offset: number) {
  const next = new Date(month + "-01T00:00:00Z");
  next.setUTCMonth(next.getUTCMonth() + offset);
  return next.toISOString().slice(0, 7);
}

export function localDay(date = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export function imageUrl(id: string) {
  return "/api/bookku/images/" + id;
}

export function isBookCompleted(book: Book) {
  return !!book.manually_completed_on || (book.total_pages !== null && book.current_page >= book.total_pages);
}

export function readingStatus(book: Book) {
  if (isBookCompleted(book)) return "complete";
  return book.current_page > 0 ? "reading" : "unstarted";
}

export function summarize(data: BookkuData) {
  const days = new Set(data.records.filter((record) => record.pages_read > 0).map((record) => record.day));
  const pages = data.records.reduce((sum, record) => sum + record.pages_read, 0);
  const completed = data.books.filter(isBookCompleted).length;
  return { days, pages, completed };
}

export async function preparePhoto(file: File) {
  if (file.size > 25 * 1024 * 1024) throw new Error("25MB 이하의 사진을 골라 주세요.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const ratio = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("사진을 불러올 수 없어요.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } catch {
    throw new Error("사진을 열 수 없어요. JPEG, PNG 또는 기기에서 열 수 있는 사진을 골라 주세요.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
