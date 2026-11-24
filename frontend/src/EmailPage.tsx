import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router";
import { authWrite } from "./auth";

export function EmailPage({ kind }: { kind: "verify" | "forgot" | "reset" }) {
  const { hash } = useLocation();
  const token = new URLSearchParams(hash.slice(1)).get("token");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (kind === "verify" && token) {
        await authWrite("/api/auth/verify-email", { token });
        setDone("이메일을 확인했어요. 로그인해 주세요.");
      } else if (kind === "reset") {
        await authWrite("/api/auth/reset-password", { token, password: data.get("password") });
        setDone("비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.");
      } else {
        await authWrite(kind === "verify" ? "/api/auth/resend-verification" : "/api/auth/forgot-password", { email: data.get("email") });
        setDone("해당 이메일로 요청할 수 있다면 안내 메일이 도착해요.");
      }
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }
  return <>
    <form className="bk-card bk-form" onSubmit={submit}>
      {done ? <p role="status">{done}</p> : <>
        {((kind === "verify" && !token) || kind === "forgot") && <label>이메일<input type="email" name="email" maxLength={254} autoComplete="email" required /></label>}
        {kind === "reset" && <label>새 비밀번호<input type="password" name="password" minLength={8} maxLength={128} autoComplete="new-password" required /></label>}
        {error && <p role="alert">{error}</p>}
        <button className="bk-button" disabled={busy}>{busy ? "처리 중…" : kind === "verify" && token ? "이메일 확인하기" : kind === "reset" ? "비밀번호 바꾸기" : "안내 이메일 요청"}</button>
        {error && token && <Link className="bk-chip" to={kind === "verify" ? "/verify-email" : "/forgot-password"}>새 이메일 요청</Link>}
      </>}
      <Link className="bk-chip" to="/login?method=email">로그인</Link>
    </form>
  </>;
}
