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

async function searchData4Library(key: string, query: string, page: number) {
  let isbn = query.replace(/[\s-]/g, "");
  if (/^\d{9}[\dXx]$/.test(isbn)) {
    const prefix = `978${isbn.slice(0, 9)}`;
    const sum = Array.from(prefix).reduce((total, digit, index) =>
      total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
    isbn = prefix + (10 - sum % 10) % 10;
  }
  const url = new URL("https://data4library.kr/api/srchBooks");
  url.search = new URLSearchParams({
    authKey: key, format: "json", pageNo: String(page), pageSize: "10",
  }).toString();
  if (/^\d{13}$/.test(isbn)) url.searchParams.set("isbn13", isbn);
  else url.searchParams.set("title", query);

  const response = await fetch(url, { signal: AbortSignal.timeout(4000), redirect: "error" });
  if (!response.ok) throw new Error("Data4Library request failed");
  const data = (await response.json())?.response;
  const count = data?.numFound;
  const total = typeof count === "string" && /^\d+$/.test(count) ? Number(count) : count;
  if (data?.error || !Number.isSafeInteger(total) || total < 0 ||
    (total > (page - 1) * 10 && !Array.isArray(data.docs))) {
    throw new Error("Invalid Data4Library response");
  }
  const rows: ({ doc?: Record<string, unknown> } | null)[] = Array.isArray(data.docs) ? data.docs : [];
  const books = rows.flatMap((row) => {
    const book = row?.doc;
    const title = field(book?.bookname);
    if (!book || !title) return [];
    return [{
      title, author: field(book.authors), publisher: field(book.publisher),
      edition: "", format: "", isbn: field(book.isbn13), pages: null,
      coverUrl: libraryCoverUrl(field(book.bookImageURL).replace(/^http:\/\/image\.aladin\.co\.kr(?=\/)/i, "https://image.aladin.co.kr")),
    }];
  });
  return { books, hasMore: page * 10 < total };
}

async function searchNationalLibrary(key: string, query: string, page: number) {
  const isbn = query.replace(/[\s-]/g, "");
  const isIsbn = /^(?:\d{9}[\dXx]|\d{13})$/.test(isbn);
  const url = new URL("https://www.nl.go.kr/seoji/SearchApi.do");
  const params = new URLSearchParams({
    cert_key: key, result_style: "json", page_no: String(page), page_size: "10",
  });
  params.set(isIsbn ? "isbn" : "title", isIsbn ? isbn.toUpperCase() : query);
  url.search = params.toString();

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(4000), redirect: "error" });
    if (!response.ok) throw new Error("ISBN API request failed");
    const data = await response.json();
    const count = data?.TOTAL_COUNT;
    const total = typeof count === "string" && /^\d+$/.test(count) ? Number(count) : count;
    if (!Number.isSafeInteger(total) || total < 0 || (total > 0 && !Array.isArray(data.docs))) {
      throw new Error("Invalid ISBN API response");
    }
    const rows: (Record<string, unknown> | null)[] = Array.isArray(data.docs) ? data.docs : [];
    const books = rows.flatMap((row) => {
      if (!row) return [];
      const title = field(row.TITLE);
      if (!title) return [];
      const pageText = field(row.PAGE);
      const pages = /^\d+\s*(?:쪽|p\.?)?$/i.test(pageText) ? parseInt(pageText, 10) : 0;
      return [{
        title, author: field(row.AUTHOR), publisher: field(row.PUBLISHER),
        edition: field(row.EDITION_STMT), format: field(row.FORM), isbn: field(row.EA_ISBN),
        pages: pages >= 1 && pages <= 100000 ? pages : null,
        coverUrl: libraryCoverUrl(row.TITLE_URL),
      }];
    });
    return { books, hasMore: page * 10 < total };
  } catch {
    throw new ApiError(502, "BOOK_SEARCH_FAILED", "도서관 검색에 연결하지 못했어요. 다시 검색하거나 직접 등록해 주세요.");
  }
}

export async function searchBooks(query: string, page: number) {
  const data4LibraryKey = process.env.DATA4LIBRARY_API_KEY?.trim();
  const nationalLibraryKey = process.env.NLK_ISBN_API_KEY?.trim();
  if (data4LibraryKey) {
    try {
      const result = await searchData4Library(data4LibraryKey, query, page);
      if (result.books.length || page > 1 || !nationalLibraryKey) return result;
    } catch {
      if (!nationalLibraryKey) {
        throw new ApiError(502, "BOOK_SEARCH_FAILED", "도서관 검색에 연결하지 못했어요. 다시 검색하거나 직접 등록해 주세요.");
      }
    }
  }
  if (nationalLibraryKey) return searchNationalLibrary(nationalLibraryKey, query, page);
  throw new ApiError(503, "BOOK_SEARCH_UNAVAILABLE", "지금은 책 검색을 사용할 수 없어요. 직접 등록할 수 있어요.");
}
