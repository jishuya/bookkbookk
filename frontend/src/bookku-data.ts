import { useContext, createContext } from "react";

export type Book = {
  id: string;
  title: string;
  author: string;
  total_pages: number;
  current_page: number;
  cover_url?: string | null;
  cover_id: string | null;
  featured_slot: number | null;
  created_at: string;
};

export type Reading = {
  id: string;
  book_id: string;
  day: string;
  last_page: number | null;
  pages_read: number;
  text: string;
  mood: string;
  drawing_id: string | null;
  photo_id: string | null;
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
  owned: boolean;
};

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
};

export const BookkuContext = createContext<{
  data: BookkuData;
  save: (endpoint: string, body: object) => Promise<void>;
} | null>(null);

export function useBookku() {
  const value = useContext(BookkuContext);
  if (!value) throw new Error("독서 데이터를 불러오지 못했어요.");
  return value;
}

export function localDay(date = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export function imageUrl(id: string) {
  return "/api/bookku/images/" + id;
}

export function summarize(data: BookkuData) {
  const days = new Set(data.records.filter((record) => record.pages_read > 0).map((record) => record.day));
  const pages = data.records.reduce((sum, record) => sum + record.pages_read, 0);
  const completed = data.books.filter((book) => book.current_page === book.total_pages).length;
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
