import { Fragment, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { RequestError } from "./api";
import { authWrite, useAuth, type User } from "./auth";
import { useFeedback } from "./feedback";
import { ErrorState, LoadingState } from "./page-state";
import { Button, Card, Field, Input } from "./ui";
import { Overlay } from "./Overlay";

export function internalReturn(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || (value.includes("\\") || Array.from(value).some((character) => character.charCodeAt(0) <= 32))) return "/";
  const url = new URL(value, window.location.origin);
  if (url.origin !== window.location.origin || /^\/(login|register)\/?$/.test(url.pathname)) return "/";
  return url.pathname + url.search + url.hash;
}

function LoginLanding({ canRegister }: { canRegister: boolean }) {
  const { state } = useLocation();
  const { showAlert } = useFeedback();

  function showSocialLoginNotice() {
    void showAlert({
      title: "소셜 로그인 안내",
      message: "현재 소셜 로그인을 이용할 수 없어요.\n이메일로 로그인해 주세요.",
    });
  }

  return <section className="bk-login">
    <div className="bk-login-art" role="img" aria-label="북끄북끄 Bookku Bookku. 책을 읽고, 내 스타일대로 끄적여요.">
      <div className="bk-login-artwork">
        <div className="bk-login-logo" />
        <div className="bk-login-tagline" />
        <div className="bk-login-character" />
      </div>
    </div>
    <div className="bk-login-actions">
      <button type="button" className="bk-login-option" onClick={showSocialLoginNotice}>
        <span className="bk-login-google" aria-hidden="true">G</span>Google로 계속하기
      </button>
      <button type="button" className="bk-login-option" onClick={showSocialLoginNotice}>
        <span className="bk-login-naver" aria-hidden="true">N</span>네이버로 계속하기
      </button>
      <button type="button" className="bk-login-option" onClick={showSocialLoginNotice}>
        <span className="bk-login-kakao" aria-hidden="true" />카카오로 계속하기
      </button>
      <p className="bk-login-divider">또는</p>
      <Link className="bk-login-option bk-login-email" to="?method=email" state={{ ...state, openedEmailDialog: true }}>
        <span aria-hidden="true">✉</span>이메일로 로그인
      </Link>
    </div>
    <div className="bk-login-links">
      <button type="button" disabled>가입 없이 체험하기 <span aria-hidden="true">›</span></button>
      {canRegister && <Link to="/register" state={state}>회원가입</Link>}
    </div>
    <div className="bk-login-flowers" aria-hidden="true" />
  </section>;
}

export function AuthPage({ register = false }: { register?: boolean }) {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<RequestError | null>(null);
  const target = internalReturn(location.state?.from);
  const signup = register ? undefined : location.state?.signup as
    { email: string; verificationRequired: boolean } | undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      if (register) {
        const { verificationRequired } = await authWrite<{ verificationRequired: boolean }>("/api/auth/register", { email, password, displayName: data.get("displayName") });
        navigate("/login", { replace: true, state: { from: target, signup: { email, verificationRequired } } });
      } else {
        await auth.login(email, password);
        navigate(target, { replace: true });
      }
    } catch (cause) {
      setError(cause instanceof RequestError ? cause : new RequestError({ code: "UNKNOWN", message: "요청을 처리하지 못했습니다." }));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (auth.state.kind === "checking") return <LoadingState />;
  if (register && auth.state.kind === "error" && !auth.features) return <ErrorState message="로그인 설정을 불러올 수 없습니다." retry={auth.refresh} />;
  if (auth.features && (!auth.features.auth || (register && !auth.features.registration))) return <Navigate to="/" replace />;
  if (auth.state.kind === "user") return <Navigate to={target} replace />;
  const emailForm = signup || location.state?.expired || new URLSearchParams(location.search).get("method") === "email";
  const form = <div className={register ? "bk-card space-y-4" : "bk-login-form"}>
    {location.state?.expired && <p className="bk-login-status" role="status">계속하려면 다시 로그인하세요.</p>}
    {signup && <p className="bk-login-status" role="status">{signup.verificationRequired
      ? "가입했어요. 받은 이메일의 확인 링크를 열고 로그인해 주세요."
      : "가입했어요. 로그인해 주세요."}</p>}
    <form onSubmit={submit} className="bk-form">
      {register && <Field label="표시 이름" error={error?.details.fields?.displayName}>
        {(attributes) => <Input {...attributes} name="displayName" autoComplete="nickname" required maxLength={80} />}
      </Field>}
      <Field label="이메일" error={error?.details.fields?.email}>
        {(attributes) => <Input {...attributes} name="email" type="email" autoComplete="username" defaultValue={signup?.email} placeholder={register ? undefined : "name@example.com"} required maxLength={254} />}
      </Field>
      <Field label="비밀번호" error={error?.details.fields?.password}>
        {(attributes) => register
          ? <Input {...attributes} name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} />
          : <div className="bk-login-password">
            <Input {...attributes} name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" required minLength={8} maxLength={128} />
            <button type="button" aria-label="비밀번호 표시" aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>
              <span aria-hidden="true" />
            </button>
          </div>}
      </Field>
      {error && !error.details.fields && <p role="alert" className="text-danger">{error.message}</p>}
      <button type="submit" className="bk-button" disabled={busy}>
        {!register && !busy && <span className="bk-login-book" aria-hidden="true" />}
        {busy ? "처리 중…" : register ? "회원가입" : "로그인"}
      </button>
    </form>
    {!register && <div className="bk-login-help">
      <Link to="/forgot-password"><span className="bk-login-key" aria-hidden="true" />비밀번호를 잊었어요</Link>
      <Link to="/verify-email"><span aria-hidden="true">↻</span>인증 이메일 다시 받기</Link>
    </div>}
    {!register && auth.features?.registration && <div className="bk-email-signup">
      <span>처음 오셨나요?</span>
      <Link className="bk-auth-action" to="/register" state={{ from: target }}><span className="bk-login-person" aria-hidden="true" />회원가입</Link>
    </div>}
    {register && <Link className="bk-auth-action" to="/login?method=email" state={{ from: target }}>로그인</Link>}
  </div>;

  if (register) return form;
  return <>
    <LoginLanding canRegister={!!auth.features?.registration} />
    {emailForm && <Overlay title="이메일로 로그인" className="bk-login-dialog" busy={busy} closeIcon historyEntry={false} onClose={() => {
      setError(null);
      setShowPassword(false);
      if (location.state?.openedEmailDialog) navigate(-1);
      else navigate("/login", { replace: true, state: { from: target } });
    }}>
      {form}
    </Overlay>}
  </>;
}

export function ProtectedPage({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const location = useLocation();
  const wasUser = useRef(false);
  if (auth.state.kind === "checking") return <LoadingState />;
  if (auth.features && !auth.features.auth) return <div className="bk-card"><h2>로그인을 사용할 수 없어요</h2></div>;
  if (auth.state.kind !== "user") return <Navigate to="/login" replace state={{
    from: location.pathname + location.search + location.hash, expired: wasUser.current && auth.state.kind === "guest",
  }} />;
  wasUser.current = true;
  return <Fragment key={auth.state.user.id}>{children}</Fragment>;
}

export function AccountPage() {
  const auth = useAuth();
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  if (auth.state.kind !== "user") return null;
  return <Card>
    <AccountForms user={auth.state.user} />
    <p className="text-muted">{auth.state.user.email}</p>
    <Link className="bk-chip" to="/settings">설정</Link>
    <Button variant="secondary" loading={busy} onClick={async () => {
      if (pending.current) return;
      pending.current = true;
      setBusy(true);
      try { await auth.logout(); }
      catch (error) { toast.error(error instanceof RequestError ? error.message : "로그아웃하지 못했습니다."); }
      finally { pending.current = false; setBusy(false); }
    }}>로그아웃</Button>
  </Card>;
}

function AccountForms({ user }: { user: User }) {
  const auth = useAuth();
  const { toast } = useFeedback();
  const pending = useRef(false);
  const [busy, setBusy] = useState<"profile" | "password" | null>(null);
  const [error, setError] = useState<{ scope: string; message: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>, scope: "profile" | "password") {
    event.preventDefault();
    if (pending.current) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    pending.current = true;
    setBusy(scope);
    setError(null);
    try {
      if (scope === "profile") {
        const result = await authWrite<{ user: User }>("/api/auth/profile", data, auth.session);
        if (!auth.session.aborted) auth.applyUser(result.user);
      } else {
        await authWrite("/api/auth/password", data, auth.session);
        form.reset();
      }
      if (!auth.session.aborted) toast.success(scope === "profile" ? "표시 이름을 저장했습니다." : "비밀번호를 변경했습니다.");
    } catch (cause) {
      if (!auth.session.aborted) setError({ scope, message: cause instanceof RequestError ? cause.message : "요청을 처리하지 못했습니다." });
    } finally {
      pending.current = false;
      setBusy(null);
    }
  }

  return <>
    <form className="space-y-3" onSubmit={(event) => void submit(event, "profile")}>
      <Field label="표시 이름" error={error?.scope === "profile" ? error.message : undefined}>
        {(attributes) => <Input {...attributes} name="displayName" autoComplete="nickname" defaultValue={user.display_name} required maxLength={80} />}
      </Field>
      <Button type="submit" loading={busy === "profile"} disabled={busy !== null}>이름 저장</Button>
    </form>
    <form className="space-y-3" onSubmit={(event) => void submit(event, "password")}>
      <Field label="현재 비밀번호">{(attrs) => <Input {...attrs} name="currentPassword" type="password" autoComplete="current-password" required minLength={8} maxLength={128} />}</Field>
      <Field label="새 비밀번호">{(attrs) => <Input {...attrs} name="newPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={128} />}</Field>
      {error?.scope === "password" && <p role="alert" className="text-danger">{error.message}</p>}
      <Button type="submit" loading={busy === "password"} disabled={busy !== null}>비밀번호 변경</Button>
    </form>
  </>;
}
