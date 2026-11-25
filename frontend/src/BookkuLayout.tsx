import { useEffect, useRef, useState } from "react";
import { Link, matchPath, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { request } from "./api";
import { authWrite, useAuth } from "./auth";
import { BookkuContext, type BookkuData } from "./bookku-data";
import { OfflineNotice, PageBoundary } from "./page-state";
import { clearStaleOverlayEntry } from "./overlay-history";
import homeIcon from "./assets/bookku/nav-home.webp";
import booksIcon from "./assets/bookku/nav-books.webp";
import recordIcon from "./assets/bookku/nav-record.webp";
import shopIcon from "./assets/bookku/nav-shop.webp";
import journalIcon from "./assets/bookku/nav-journal.webp";

const tabs = [
  ["/", homeIcon, "북카페"], ["/books", booksIcon, "내 책장"], ["/record", recordIcon, "기록하기"],
  ["/decorate", shopIcon, "꾸미기"], ["/journal", journalIcon, "내 기록"],
];

const pageTitles = [
  ["/login", "로그인"], ["/register", "회원가입"], ["/verify-email", "이메일 확인"],
  ["/forgot-password", "비밀번호 재설정"], ["/reset-password", "비밀번호 재설정"],
  ["/settings", "마이페이지"], ["/account", "내 계정"], ["/admin", "개발자 모드"],
  ["/books", "내 책장"], ["/books/new", "새 책 등록하기"], ["/books/:id", "책 이야기"],
  ["/record", "기록하기"], ["/decorate", "꾸미기"], ["/journal", "내 독서 기록"],
  ...(import.meta.env.DEV ? [["/dev/components", "UI 예제"]] : []),
];

export function BookkuLayout() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const loginScreen = !!matchPath("/login", location.pathname);
  const bookshelfScreen = !!matchPath("/books", location.pathname);
  const homeRoute = !!matchPath("/", location.pathname);
  const homeScreen = homeRoute || (!!matchPath("/record", location.pathname) && location.state?.fromCafe === true);
  const publicScreen = /^\/(login|register|verify-email|forgot-password|reset-password)(\/|$)/i.test(location.pathname);
  const main = useRef<HTMLElement>(null);
  const query = new URLSearchParams(location.search);
  const name = auth.state.kind === "user" ? auth.state.user.display_name : "나";
  const title = homeScreen ? `${name}의 작은 북카페`
    : matchPath("/record/:bookId", location.pathname)
      ? query.get("edit") ? "독서 기록 수정" : query.get("mode") === "pages" ? "독서 기록" : "독서 감상"
      : pageTitles.find(([path]) => matchPath(path, location.pathname))?.[1] ?? "페이지를 찾을 수 없습니다";
  const documentTitle = homeScreen ? "북끄북끄" : title + " · 북끄북끄";
  const screenKey = loginScreen ? location.pathname : location.key;
  useEffect(() => {
    clearStaleOverlayEntry();
    window.scrollTo(0, 0);
    if (!document.querySelector("dialog[open]") && document.activeElement === document.body) main.current?.focus({ preventScroll: true });
    document.title = documentTitle;
  }, [screenKey, documentTitle]);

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

  return <div className="bk-shell" data-route={loginScreen ? "login" : homeScreen ? "home" : bookshelfScreen ? "bookshelf" : undefined}>
    {!loginScreen && <header className="bk-page-heading">
      {!homeScreen && !bookshelfScreen && <button type="button" className="bk-round" aria-label="뒤로" onClick={() => {
        if (window.history.state?.idx > 0) navigate(-1);
        else navigate("/", { replace: true });
      }}>‹</button>}
      <h1>{title}</h1>
      {homeRoute && auth.state.kind === "user" && <Link className="bk-round bk-home-settings" to="/settings">
        설정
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
    ? <div className="bk-card" role="alert">{error} <button className="bk-button" onClick={() => { setError(""); setAttempt(attempt + 1); }}>다시 시도</button></div>
    : <p className="bk-card" role="status">북카페를 열고 있어요…</p>;

  return <BookkuContext.Provider value={{ data, save: async (endpoint, body) => {
    await request(`/api/bookku/${endpoint}`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Starter-Request": "1" },
      body: JSON.stringify(body), signal: session, timeout: 20000,
    });
    const revision = ++reload.current;
    const next = await request<BookkuData>("/api/bookku", { signal: session });
    if (revision === reload.current) setData(next);
  } }}><Outlet /></BookkuContext.Provider>;
}
