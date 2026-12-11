import { useEffect, useRef, useState } from "react";
import { Link, matchPath, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { request } from "./api";
import { authWrite, useAuth } from "./auth";
import { BookkuContext, type BookkuData } from "./bookku-data";
import { BackButton } from "./ui";
import { LoadingState, OfflineNotice, PageBoundary } from "./page-state";
import { clearStaleOverlayEntry } from "./overlay-history";
import homeIcon from "./assets/bookku/navigation/nav-home.webp";
import booksIcon from "./assets/bookku/navigation/nav-books.webp";
import recordIcon from "./assets/bookku/navigation/nav-record.webp";
import shopIcon from "./assets/bookku/navigation/nav-shop.webp";
import journalIcon from "./assets/bookku/navigation/nav-journal.webp";
import coffee from "./assets/bookku/stickers/coffee.webp";
import settingsIcon from "./assets/bookku/navigation/settings.png";

const tabs = [
  ["/", homeIcon, "북카페"], ["/books", booksIcon, "내 책장"], ["/record", recordIcon, "기록하기"],
  ["/decorate", shopIcon, "꾸미기"], ["/journal", journalIcon, "내 기록"],
];

const pageTitles = [
  ["/login", "로그인"], ["/register", "회원가입"], ["/verify-email", "이메일 확인"],
  ["/forgot-password", "비밀번호 재설정"], ["/reset-password", "비밀번호 재설정"],
  ["/settings", "마이페이지"], ["/account", "마이페이지"], ["/admin", "개발자 모드"],
  ["/books", "내 책장"], ["/books/new", "새 책 등록하기"],
  ["/record", "독서 기록하기"], ["/decorate", "북카페 꾸미기"], ["/decorate/shop", "꾸미기 상점"], ["/decorate/collection", "컨셉 수집"], ["/journal", "내 독서 기록"],
  ...(import.meta.env.DEV ? [["/dev/components", "UI 예제"]] : []),
];

export function BookkuLayout() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const reviewScreen = !!matchPath("/record/:bookId", location.pathname);
  const journalScreen = !!matchPath("/journal", location.pathname);
  const loginScreen = !!matchPath("/login", location.pathname);
  const bookStory = !!matchPath("/books/:id", location.pathname) && location.pathname !== "/books/new";
  const storyFromHome = bookStory && location.state?.bookStoryFrom === "/";
  const bookshelfScreen = !!matchPath("/books", location.pathname) || (bookStory && !storyFromHome);
  const decorateScreen = !!matchPath("/decorate/*", location.pathname);
  const shopScreen = !!matchPath("/decorate/shop", location.pathname);
  const homeRoute = !!matchPath("/", location.pathname);
  const homeScreen = homeRoute || storyFromHome || (!!matchPath("/record", location.pathname) && location.state?.fromCafe === true);
  const backTo = reviewScreen ? "/record" : (shopScreen || location.pathname === "/decorate/collection") ? "/decorate"
    : location.pathname === "/books/new" ? "/books"
    : location.pathname === "/admin" ? "/settings"
    : ["/settings", "/account"].includes(location.pathname) ? "/" : undefined;
  const publicScreen = /^\/(login|register|verify-email|forgot-password|reset-password)(\/|$)/i.test(location.pathname);
  const main = useRef<HTMLElement>(null);
  const query = new URLSearchParams(location.search);
  const name = auth.state.kind === "user" ? auth.state.user.display_name : "나";
  const title = homeScreen ? `${name}의 작은 북카페`
    : reviewScreen
      ? query.get("edit") ? "독서 기록 수정" : query.get("mode") === "pages" ? "독서 기록" : "독서 기록하기"
      : bookshelfScreen ? "내 책장" : pageTitles.find(([path]) => matchPath(path, location.pathname))?.[1] ?? "페이지를 찾을 수 없습니다";
  const screenKey = bookStory || bookshelfScreen || homeRoute ? homeScreen ? "/" : "/books"
    : loginScreen || journalScreen ? location.pathname : location.key;
  useEffect(() => {
    clearStaleOverlayEntry();
    window.scrollTo(0, 0);
    if (!document.querySelector("dialog[open]") && document.activeElement === document.body) main.current?.focus({ preventScroll: true });
  }, [screenKey, title]);

  const userId = auth.state.kind === "user" ? auth.state.user.id : null;
  const session = auth.session;
  useEffect(() => {
    if (!userId) return;
    function visit() {
      if (document.visibilityState === "visible") void authWrite("/api/bookku/visit", {}, session).catch(() => {});
    }
    visit();
    const heartbeat = window.setInterval(visit, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", visit);
    return () => { window.clearInterval(heartbeat); document.removeEventListener("visibilitychange", visit); };
  }, [session, userId]);

  return <div className="bk-shell" data-route={loginScreen ? "login" : homeScreen ? "home" : bookshelfScreen ? "bookshelf" : reviewScreen ? "review" : decorateScreen ? "decorate" : journalScreen ? "journal" : undefined}>
    {!loginScreen && <header className={reviewScreen ? "bk-page-heading bk-review-heading" : shopScreen ? "bk-page-heading bk-shop-heading" : "bk-page-heading"}>
      {backTo && <BackButton onClick={() => {
        if (window.history.state?.idx > 0) navigate(-1);
        else navigate(backTo, { replace: true });
      }} />}
      <h1>{title}</h1>
      {(homeRoute || storyFromHome) && auth.state.kind === "user" && <Link className="bk-round bk-home-settings" to="/settings" aria-label="설정">
        <img src={settingsIcon} alt="" />
      </Link>}
    </header>}
    <main ref={main} tabIndex={-1} className="bk-content">
      <OfflineNotice />
      <PageBoundary><Outlet /></PageBoundary>
    </main>
    {!publicScreen && auth.state.kind === "user" && <nav className="bk-nav" aria-label="주 메뉴">
      {tabs.map(([path, icon, label]) => <NavLink key={path} to={path} end={path === "/"}>
        <img src={icon} alt="" />
        <span>{label}</span>
      </NavLink>)}
    </nav>}
  </div>;
}

export function ReadingData() {
  const { session } = useAuth();
  const [data, setData] = useState<BookkuData>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const reload = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([session, controller.signal]);
    request<BookkuData>("/api/bookku", { signal }).then(setData).catch((cause: Error) => {
      if (!signal.aborted) setError(cause.message);
    });
    return () => controller.abort();
  }, [session, attempt]);


  if (!data) return error
    ? <div className="bk-reading-error">
      <section className="bk-reading-error-card" aria-labelledby="bk-reading-error-title">
        <div className="bk-reading-error-illustration"><img src={coffee} alt="" /></div>
        <div role="alert">
          <h2 id="bk-reading-error-title">북카페를 열지 못했어요</h2>
          <p>
            {error.replace(/\s*잠시 후 다시 시도하세요\.$/u, "")}
            <span className="block">잠시 후 다시 시도해 주세요.</span>
          </p>
        </div>
        <button className="action-button" type="button" onClick={() => {
          setError("");
          setAttempt((previous) => previous + 1);
        }}>다시 시도</button>
      </section>
    </div>
    : <LoadingState className="bk-card" hideLabel>북카페를 열고 있어요…</LoadingState>;

  return <BookkuContext.Provider value={{ data, save: async <T,>(endpoint: string, body: object) => {
    const result = await request<T>(`/api/bookku/${endpoint}`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Starter-Request": "1" },
      body: JSON.stringify(body), signal: session, timeout: 20000,
    });
    const revision = ++reload.current;
    const next = await request<BookkuData>("/api/bookku", { signal: session });
    if (revision === reload.current) setData(next);
    return result;
  } }}><Outlet /></BookkuContext.Provider>;
}
