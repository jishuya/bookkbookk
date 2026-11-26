import { lazy, Suspense } from "react";
import { Link, Outlet, Route, Routes, useLocation, useMatch } from "react-router";
import { AccountPage, AuthPage, ProtectedPage } from "./AuthPages";
import { EmailPage } from "./EmailPage";
import { DeveloperMode } from "./DeveloperMode";
import { BookkuLayout, ReadingData } from "./BookkuLayout";
import { Bookshelf, BookDetail, NewBook, RecordEntry } from "./Books";
import { Cafe, Decorate } from "./Cafe";
import { Journal } from "./Journal";
import { RecordPage } from "./RecordPage";
import { MyPage } from "./MyPage";

const Examples = import.meta.env.DEV ? lazy(() => import("./Examples")) : null;

function BookStoryBackground() {
  const { state } = useLocation();
  const story = useMatch("/books/:id");
  const home = useMatch("/");
  return <>
    {home || (story && state?.bookStoryFrom === "/") ? <Cafe /> : <Bookshelf />}
    <Outlet />
  </>;
}

export function AppRoutes() {
  return <Routes>
    <Route element={<BookkuLayout />}>
      <Route path="/login" element={<AuthPage key="login" />} />
      <Route path="/register" element={<AuthPage key="register" register />} />
      <Route path="/verify-email" element={<EmailPage key="verify" kind="verify" />} />
      <Route path="/forgot-password" element={<EmailPage key="forgot" kind="forgot" />} />
      <Route path="/reset-password" element={<EmailPage key="reset" kind="reset" />} />
      <Route path="/account" element={<ProtectedPage><AccountPage /></ProtectedPage>} />
      <Route path="/admin" element={<ProtectedPage><DeveloperMode /></ProtectedPage>} />
      <Route element={<ProtectedPage><ReadingData /></ProtectedPage>}>
        <Route path="/settings" element={<MyPage />} />
        <Route element={<BookStoryBackground />}>
          <Route index element={null} />
          <Route path="/books" element={null} />
          <Route path="/books/:id" element={<BookDetail />} />
        </Route>
        <Route path="/books/new" element={<NewBook />} />
        <Route path="/record" element={<RecordEntry background={<Cafe />} />} />
        <Route path="/record/:bookId" element={<RecordPage />} />
        <Route path="/decorate" element={<Decorate key="editor" />} />
        <Route path="/decorate/shop" element={<Decorate key="shop" shop />} />
        <Route path="/journal" element={<Journal />} />
      </Route>
      {Examples && <Route path="/dev/components" element={<Suspense fallback={<p role="status">불러오는 중…</p>}><Examples /></Suspense>} />}
      <Route path="*" element={<Link className="bk-button" to="/">북카페로 돌아가기</Link>} />
    </Route>
  </Routes>;
}
