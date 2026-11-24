import { lazy, Suspense } from "react";
import { Link, Route, Routes } from "react-router";
import { AccountPage, AuthPage, ProtectedPage } from "./AuthPages";
import { EmailPage } from "./EmailPage";
import { DeveloperMode } from "./DeveloperMode";
import { BookkuLayout, ReadingData } from "./BookkuLayout";
import { Bookshelf, BookDetail, NewBook, RecordEntry } from "./Books";
import { Cafe, Decorate } from "./Cafe";
import { Journal } from "./Journal";
import { RecordPage } from "./RecordPage";
import { useAuth } from "./auth";
import { PushSettings } from "./PushSettings";
import { PwaSettings } from "./PwaSettings";

const Examples = import.meta.env.DEV ? lazy(() => import("./Examples")) : null;

function Settings() {
  const auth = useAuth();
  if (auth.state.kind !== "user") return null;
  return <>
    <div className="bk-card space-y-3">
      <p>북끄북끄 · Bookku Bookku</p><p>책을 읽고, 나만의 방식으로 끄적여요.</p>
      <PwaSettings />
      {auth.features?.push && <PushSettings key={auth.state.user.id} />}
      <div className="flex gap-2">
        <Link className="bk-chip" to="/account">내 계정</Link>
        {auth.state.user.role === "admin" && <Link className="bk-chip" to="/admin">개발자 모드</Link>}
      </div>
    </div>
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
      <Route path="/settings" element={<ProtectedPage><Settings /></ProtectedPage>} />
      <Route path="/account" element={<ProtectedPage><AccountPage /></ProtectedPage>} />
      <Route path="/admin" element={<ProtectedPage><DeveloperMode /></ProtectedPage>} />
      <Route element={<ProtectedPage><ReadingData /></ProtectedPage>}>
        <Route index element={<Cafe />} />
        <Route path="/books" element={<Bookshelf />} />
        <Route path="/books/new" element={<NewBook />} />
        <Route path="/books/:id" element={<BookDetail />} />
        <Route path="/record" element={<RecordEntry background={<Cafe />} />} />
        <Route path="/record/:bookId" element={<RecordPage />} />
        <Route path="/decorate" element={<Decorate />} />
        <Route path="/journal" element={<Journal />} />
      </Route>
      {Examples && <Route path="/dev/components" element={<Suspense fallback={<p role="status">불러오는 중…</p>}><Examples /></Suspense>} />}
      <Route path="*" element={<Link className="bk-button" to="/">북카페로 돌아가기</Link>} />
    </Route>
  </Routes>;
}
