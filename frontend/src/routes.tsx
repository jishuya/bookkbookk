import { lazy, Suspense } from "react";
import { LoadingState } from "./page-state";
import { Link, Outlet, Route, Routes, useLocation, useMatch } from "react-router";
import { AuthPage, ProtectedPage } from "./AuthPages";
import { EmailPage } from "./EmailPage";
import { DeveloperMode } from "./DeveloperMode";
import { BookkuLayout, ReadingData } from "./BookkuLayout";
import { Bookshelf, NewBook, RecordEntry } from "./Books";
import { Cafe, Decorate } from "./Cafe";
import { ConceptCollection } from "./ConceptCollection";
import { Journal } from "./Journal";
import { BookStoryPage, RecordPage } from "./RecordPage";
import { MyPage } from "./MyPage";

const AssetSamples = import.meta.env.DEV ? lazy(() => import("./AssetSamples")) : null;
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
    {AssetSamples && <Route path="/dev/asset-samples" element={<Suspense fallback={<LoadingState />}><AssetSamples /></Suspense>} />}
    <Route element={<BookkuLayout />}>
      <Route path="/login" element={<AuthPage key="login" />} />
      <Route path="/register" element={<AuthPage key="register" register />} />
      <Route path="/verify-email" element={<EmailPage key="verify" kind="verify" />} />
      <Route path="/forgot-password" element={<EmailPage key="forgot" kind="forgot" />} />
      <Route path="/reset-password" element={<EmailPage key="reset" kind="reset" />} />
      <Route path="/admin" element={<ProtectedPage><DeveloperMode /></ProtectedPage>} />
      <Route element={<ProtectedPage><ReadingData /></ProtectedPage>}>
        <Route path="/settings" element={<MyPage />} />
        <Route path="/account" element={<MyPage accountRoute />} />
        <Route element={<BookStoryBackground />}>
          <Route index element={null} />
          <Route path="/books" element={null} />
          <Route path="/books/:id" element={<BookStoryPage />} />
        </Route>
        <Route path="/books/new" element={<NewBook />} />
        <Route path="/record" element={<RecordEntry background={<Cafe />} />} />
        <Route path="/record/:bookId" element={<RecordPage />} />
        <Route path="/decorate" element={<Decorate key="editor" />} />
        <Route path="/decorate/collection" element={<ConceptCollection />} />
        <Route path="/decorate/shop" element={<Decorate key="shop" shop />} />
        <Route path="/journal" element={<Journal />} />
      </Route>
      {Examples && <Route path="/dev/components" element={<Suspense fallback={<LoadingState />}><Examples /></Suspense>} />}
      <Route path="*" element={<Link className="bk-button" to="/">북카페로 돌아가기</Link>} />
    </Route>
  </Routes>;
}
