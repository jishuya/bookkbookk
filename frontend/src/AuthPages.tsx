import { Fragment, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { RequestError } from "./api";
import { authWrite, useAuth, type User } from "./auth";
import { useFeedback } from "./feedback";
import { ErrorState, LoadingState } from "./page-state";
import { Button, Check, Field, Input } from "./ui";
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
    <h1 className="sr-only">로그인</h1>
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
        <span className="bk-login-email-icon" aria-hidden="true" />이메일로 로그인
      </Link>
    </div>
    <div className="bk-login-links">
      <Button variant="text" disabled>가입 없이 체험하기</Button>
      {canRegister && <Link className="action-button action-text" to="/register" state={state}>회원가입</Link>}
      <a className="action-button action-text" href="/privacy.html">개인정보처리방침</a>
    </div>
    <div className="bk-login-flowers" aria-hidden="true" />
  </section>;
}

const rememberedEmailKey = `${__STORAGE_PREFIX__}.remembered-email`;

function readRememberedEmail() {
  try {
    return localStorage.getItem(rememberedEmailKey) ?? "";
  } catch {
    return "";
  }
}

export function AuthPage({ register = false }: { register?: boolean }) {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberedEmail] = useState(() => register ? "" : readRememberedEmail());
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
        try {
          if (data.has("rememberEmail")) {
            localStorage.setItem(rememberedEmailKey, email);
          } else {
            localStorage.removeItem(rememberedEmailKey);
          }
        } catch { /* Login can succeed with browser storage disabled. */ }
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
        {(attributes) => <Input {...attributes} name="email" type="email" autoComplete="username" defaultValue={signup?.email ?? rememberedEmail} placeholder={register ? undefined : "name@example.com"} required maxLength={254} />}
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
      {!register && <div className="bk-remember-email">
        <Check label="아이디 기억하기" name="rememberEmail" defaultChecked={!!rememberedEmail} />
      </div>}
      {error && !error.details.fields && <p role="alert" className="text-danger">{error.message}</p>}
      <Button type="submit" className={register ? "w-full" : "w-full bk-login-submit"} loading={busy}>{register ? "회원가입" : "로그인"}</Button>
    </form>
    {!register && <div className="bk-login-help">
      <Link className="action-button action-text" to="/forgot-password">비밀번호 찾기</Link>
      {auth.features?.registration && <Link className="action-button action-text" to="/register" state={{ from: target }}>회원가입 하기</Link>}
    </div>}
    {register && <Link className="action-button" to="/login?method=email" state={{ from: target }}>로그인</Link>}
    {register && <a className="action-button action-text" href="/privacy.html">개인정보처리방침</a>}
  </div>;

  if (register) return form;
  return <>
    <LoginLanding canRegister={!!auth.features?.registration} />
    {emailForm && <Overlay title="이메일로 로그인" className="bk-login-dialog" busy={busy} historyEntry={false} onClose={() => {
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

export function LogoutButton({ className, children }: { className?: string; children?: React.ReactNode }) {
  const auth = useAuth();
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  async function logout() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try { await auth.logout(); }
    catch (error) { toast.error(error instanceof RequestError ? error.message : "로그아웃하지 못했습니다."); }
    finally { pending.current = false; setBusy(false); }
  }
  if (className) return <button type="button" className={className} disabled={busy} aria-busy={busy}
    onClick={() => void logout()}>{children}</button>;
  return <Button variant="secondary" loading={busy} onClick={() => void logout()}>로그아웃</Button>;
}

const newPasswordHint = "숫자와 특수문자를 포함해 8자 이상 입력해 주세요.";

function AccountPasswordField({ label, name, hint, autoComplete = "new-password" }: {
  label: string; name: string; hint?: string; autoComplete?: string;
}) {
  const [visible, setVisible] = useState(false);

  return <Field label={label} hint={hint}>{(attrs) => <div className="bk-account-password-field">
    <Input {...attrs} name={name} type={visible ? "text" : "password"} autoComplete={autoComplete}
      minLength={8} maxLength={128} />
    <button type="button" aria-label={`${label} 표시`} aria-pressed={visible}
      onClick={() => setVisible(!visible)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" />
        <circle cx="12" cy="12" r="2.5" />
        {visible && <path d="M4 3l16 18" />}
      </svg>
    </button>
  </div>}</Field>;
}

export function AccountDialog({ user, onClose, historyEntry = true }: { user: User; onClose: () => void; historyEntry?: boolean }) {
  const auth = useAuth();
  const { toast } = useFeedback();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const displayName = String(data.get("displayName") ?? "").trim();
    const currentPassword = String(data.get("currentPassword") ?? "");
    const newPassword = String(data.get("newPassword") ?? "");
    const changePassword = Boolean(currentPassword || newPassword);
    const changeName = displayName !== user.display_name;

    setError(undefined);
    if (!displayName) {
      setError("닉네임을 입력해 주세요.");
      return;
    }
    if (changePassword && (!currentPassword || !newPassword)) {
      setError("현재 비밀번호와 새 비밀번호를 모두 입력해 주세요.");
      return;
    }
    if (changePassword && (newPassword.length < 8 || !/[0-9]/.test(newPassword) || !/[\p{P}\p{S}]/u.test(newPassword))) {
      setError(newPasswordHint);
      return;
    }
    if (!changeName && !changePassword) {
      setError("변경할 내용을 입력해 주세요.");
      return;
    }

    pending.current = true;
    setBusy(true);
    let passwordChanged = false;
    try {
      if (changePassword) {
        await authWrite("/api/auth/password", { currentPassword, newPassword }, auth.session);
        passwordChanged = true;
        for (const name of ["currentPassword", "newPassword"]) {
          const input = form.elements.namedItem(name);
          if (input instanceof HTMLInputElement) input.value = "";
        }
      }
      if (auth.session.aborted) return;
      if (changeName) {
        const result = await authWrite<{ user: User }>("/api/auth/profile", { displayName }, auth.session);
        if (auth.session.aborted) return;
        auth.applyUser(result.user);
      }
      toast.success(changeName && changePassword ? "닉네임과 비밀번호를 변경했습니다."
        : changePassword ? "비밀번호를 변경했습니다." : "닉네임을 변경했습니다.");
      onClose();
    } catch (cause) {
      if (auth.session.aborted) return;
      const message = cause instanceof RequestError ? cause.message : "요청을 처리하지 못했습니다.";
      setError(passwordChanged ? `비밀번호는 변경됐지만 닉네임을 저장하지 못했습니다. ${message}` : message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <Overlay title="프로필 수정" kind="sheet" className="bk-settings-sheet"
    busy={busy} historyEntry={historyEntry} onClose={onClose}>
    <form onSubmit={(event) => void submit(event)}>
      <fieldset className="bk-account-form" disabled={busy}>
        <Field label="이메일">{(attributes) => <Input {...attributes} type="email" value={user.email} readOnly />}</Field>
        <Field label="닉네임">{(attributes) => <Input {...attributes} name="displayName"
          autoComplete="nickname" defaultValue={user.display_name} required maxLength={8} />}</Field>
        <AccountPasswordField label="현재 비밀번호" name="currentPassword" autoComplete="current-password" />
        <AccountPasswordField label="새 비밀번호" name="newPassword" hint={newPasswordHint} />
        {error && <p role="alert" className="text-danger">{error}</p>}
        <Button type="submit" loading={busy}>변경하기</Button>
      </fieldset>
    </form>
  </Overlay>;
}
