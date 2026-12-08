import { ApiError } from "./api-error.js";

export function bookCoverUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function field(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function libraryCoverUrl(value: unknown) {
  const coverUrl = bookCoverUrl(field(value).replace(/^http:\/\/(www\.)?nl\.go\.kr(?=\/)/i, "https://$1nl.go.kr"));
  if (!coverUrl) return null;
  const { hostname, pathname } = new URL(coverUrl);
  // This ISBN API image returns the library logo for ISBN 9788955823509.
  if ((hostname === "www.nl.go.kr" || hostname === "nl.go.kr") &&
    pathname === "/seoji/fu/ecip/dbfiles/CIP_FILES_TBL/5337362_3.jpg") return null;
  return coverUrl;
}

export function isbn13(value: string) {
  const isbn = value.replace(/[\s-]/g, "");
  if (/^\d{9}[\dXx]$/.test(isbn)) {
    const prefix = `978${isbn.slice(0, 9)}`;
    const sum = Array.from(prefix).reduce((total, digit, index) =>
      total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
    return prefix + (10 - sum % 10) % 10;
  }
  return /^\d{13}$/.test(isbn) ? isbn : null;
}

async function data4Library(endpoint: "srchBooks" | "srchDtlList", params: Record<string, string>) {
  const key = process.env.DATA4LIBRARY_API_KEY?.trim();
  if (!key) {
    throw new ApiError(503, "BOOK_SEARCH_UNAVAILABLE", "지금은 도서관 정보를 불러올 수 없어요.");
  }
  const url = new URL(`https://data4library.kr/api/${endpoint}`);
  url.search = new URLSearchParams({ authKey: key, format: "json", ...params }).toString();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(4000), redirect: "error" });
    if (!response.ok) throw new Error("Data4Library request failed");
    const data = (await response.json())?.response;
    if (!data || typeof data !== "object" || data.error) throw new Error("Invalid Data4Library response");
    return data;
  } catch {
    throw libraryRequestFailed();
  }
}

function libraryRequestFailed() {
  return new ApiError(502, "BOOK_SEARCH_FAILED", "도서관 정보를 불러오지 못했어요. 다시 시도해 주세요.");
}

function publicationYear(value: unknown) {
  const year = typeof value === "number" ? String(value) : field(value);
  return /^[1-9]\d{3}$/.test(year) ? year : null;
}

export async function searchBooks(query: string, page: number) {
  const isbn = isbn13(query);
  const data = await data4Library("srchBooks", {
    pageNo: String(page), pageSize: "10", ...(isbn ? { isbn13: isbn } : { title: query }),
  });
  const count = data?.numFound;
  const total = typeof count === "string" && /^\d+$/.test(count) ? Number(count) : count;
  if (!Number.isSafeInteger(total) || total < 0 ||
    (total > (page - 1) * 10 && !Array.isArray(data.docs))) {
    throw libraryRequestFailed();
  }
  const rows: ({ doc?: Record<string, unknown> } | null)[] = Array.isArray(data.docs) ? data.docs : [];
  const books = rows.flatMap((row) => {
    const book = row?.doc;
    const title = field(book?.bookname);
    if (!book || !title) return [];
    return [{
      title, author: field(book.authors), publisher: field(book.publisher),
      publicationYear: publicationYear(book.publication_year),
      edition: "", format: "", isbn: field(book.isbn13), pages: null,
      coverUrl: libraryCoverUrl(field(book.bookImageURL).replace(/^http:\/\/image\.aladin\.co\.kr(?=\/)/i, "https://image.aladin.co.kr")),
    }];
  });
  return { books, hasMore: page * 10 < total };
}

async function getLibraryBookDetails(isbn: string) {
  const data = await data4Library("srchDtlList", { isbn13: isbn, loaninfoYN: "N" });
  if (!Array.isArray(data.detail)) throw libraryRequestFailed();
  const rows: ({ book?: Record<string, unknown> } | null)[] = data.detail;
  const book = rows.find((row) => field(row?.book?.isbn13) === isbn)?.book;
  const date = field(book?.publication_date).replace(/^(\d{4})(\d{2})(\d{2})?$/, (_, year, month, day) =>
    day ? `${year}-${month}-${day}` : `${year}-${month}`);
  return {
    publicationDate: /^[1-9]\d{3}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?$/.test(date)
      ? date
      : publicationYear(book?.publication_year),
    description: field(book?.description) || null,
  };
}

async function getYes24Book(isbn: string, includePages: boolean) {
  const key = process.env.YES24_API_KEY?.trim();
  if (!key) return null;

  const url = new URL("https://apis.yes24.com/v1/goods/itemDetail");
  url.search = new URLSearchParams({ searchType: "ISBN13", query: isbn, detail: includePages ? "Y" : "N" }).toString();
  const response = await fetch(url, {
    headers: { "X-Api-Key": key },
    signal: AbortSignal.timeout(3500),
    redirect: "error",
  });
  if (!response.ok) return null;
  const data = await response.json();
  if (data?.success !== true || !Array.isArray(data.data?.items)) return null;
  const items: (Record<string, unknown> | null)[] = data.data.items;
  const book = items.find((item) => item?.isbn13 === isbn);
  const productUrl = bookCoverUrl(book?.link);
  if (!productUrl || !["yes24.com", "www.yes24.com", "m.yes24.com"].includes(new URL(productUrl).hostname)) return null;

  const cover = bookCoverUrl(book?.cover);
  const coverUrl = cover && new URL(cover).hostname === "image.yes24.com" ? cover : null;
  const pages = book?.pages;
  return {
    coverUrl,
    productUrl,
    pages: includePages && typeof pages === "number" && Number.isInteger(pages) && pages >= 1 && pages <= 100000
      ? pages : null,
  };
}

export async function getBookDetails(isbn: string, includeAlternateCover = false, includePages = true) {
  const [library, yes24] = await Promise.allSettled([
    getLibraryBookDetails(isbn), includePages || includeAlternateCover ? getYes24Book(isbn, includePages) : null,
  ]);
  const product = yes24.status === "fulfilled" ? yes24.value : null;
  const pages = product?.pages ?? null;
  const alternateCover = includeAlternateCover ? product?.coverUrl ?? null : null;
  if (library.status === "rejected" && pages === null && !alternateCover) throw library.reason;
  return {
    ...(library.status === "fulfilled" ? library.value : { publicationDate: null, description: null }),
    pages,
    yes24: product && { coverUrl: alternateCover, productUrl: product.productUrl },
  };
}
