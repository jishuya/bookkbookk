import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiExample } from "./ApiExample";
import { Overlay, LoadingOverlay } from "./Overlay";
import { useFeedback } from "./feedback";
import { Badge, Button, Card, Check, Divider, Field, Input, Select, Textarea } from "./ui";

export default function Examples() {
  const [overlay, setOverlay] = useState<"modal" | "sheet" | "fullscreen" | "loading" | null>(null);
  const promptScope = useRef(new AbortController());
  useEffect(() => {
    const controller = new AbortController();
    promptScope.current = controller;
    return () => controller.abort();
  }, []);
  const [memo, setMemo] = useState("");
  const loadingTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(loadingTimer.current), []);
  const { toast, showAlert, askConfirm, showSuccess } = useFeedback();
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function closeExample() {
    if (overlay === "modal" && memo && !await askConfirm({
      title: "메모를 닫을까요?",
      message: "입력한 내용은 사라집니다.",
      confirmText: "닫기",
    }, promptScope.current.signal)) return;
    setMemo("");
    setOverlay(null);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (timer.current !== undefined) return;
    setStatus("idle");
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email")).trim();
    const password = String(data.get("password"));
    const next = {
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? undefined : "이메일 주소를 확인하세요.",
      password: password.length >= 8 ? undefined : "8자 이상 입력하세요.",
    };
    setErrors(next);
    const firstInvalid = next.email ? "email" : next.password ? "password" : null;
    if (firstInvalid) {
      const form = event.currentTarget;
      requestAnimationFrame(() => (form.elements.namedItem(firstInvalid) as HTMLInputElement | null)?.focus());
      return;
    }
    setStatus("saving");
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      setStatus("saved");
    }, 600);
  }

  return (
    <div className="space-y-6">
      <ApiExample />
      <Card>
        <h2 className="text-xl font-semibold">오버레이</h2>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setOverlay("modal")}>입력 모달</Button>
          <Button onClick={() => setOverlay("sheet")}>바텀시트</Button>
          <Button onClick={() => setOverlay("fullscreen")}>전체 화면</Button>
          <Button onClick={() => {
            setOverlay("loading");
            loadingTimer.current = window.setTimeout(() => setOverlay(null), 900);
          }}>로딩</Button>
        </div>
      </Card>
      {overlay === "loading" && <LoadingOverlay />}
      {overlay && overlay !== "loading" && (
        <Overlay kind={overlay} title={{ modal: "입력 모달", sheet: "바텀시트", fullscreen: "전체 화면" }[overlay]}
          onClose={() => void closeExample()}
          footer={<Button onClick={() => void closeExample()}>완료</Button>}>
          {overlay === "modal" && <Field label="메모">{(attributes) => <Textarea {...attributes} rows={4} data-unsaved={!!memo} value={memo} onChange={(event) => setMemo(event.target.value)} />}</Field>}
          {overlay === "sheet" && <ol className="list-decimal space-y-3 pl-6">
            {Array.from({ length: 24 }, (_, index) => <li key={index}>스크롤할 수 있는 예제 항목</li>)}
          </ol>}
          {overlay === "fullscreen" && <p>전체 화면 패널의 본문입니다.</p>}
        </Overlay>
      )}
      <Card>
        <h2 className="text-xl font-semibold">알림</h2>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => toast.success("저장했어요.")}>성공</Button>
          <Button onClick={() => toast.error("처리 중 오류가 발생했어요.")}>오류</Button>
          <Button onClick={() => toast.warning("변경 내용을 확인하세요.")}>주의</Button>
          <Button onClick={() => toast.info("첫 번째 줄\n두 번째 줄")}>안내</Button>
          <Button variant="secondary" onClick={() => void showAlert({
            title: "요청 출처를 확인할 수 없습니다.", message: "다시 시도해 주세요.",
          }, promptScope.current.signal)}>알림창</Button>
          <Button variant="danger" onClick={async () => {
            const { signal } = promptScope.current;
            const accepted = await askConfirm({ title: "삭제할까요?", confirmText: "삭제" }, signal);
            if (signal.aborted) return;
            if (accepted) toast.success("삭제를 선택했어요.");
            else toast.info("삭제를 취소했어요.");
          }}>확인창</Button>
          <Button variant="secondary" onClick={() => void showSuccess({
            title: "인증 이메일을 보냈어요!", message: "이메일함을 확인해 주세요.",
          }, promptScope.current.signal)}>완료창</Button>
        </div>
      </Card>
      <Card>
        <h2 className="text-xl font-semibold">버튼</h2>
        <div className="flex flex-wrap gap-2">
          <Button>기본</Button><Button variant="secondary">보조</Button>
          <Button variant="danger">위험</Button><Button disabled>비활성</Button><Button loading>로딩</Button>
        </div>
        <Divider />
        <Badge>개발 예제</Badge>
      </Card>
      <Card>
        <h2 className="text-xl font-semibold">입력 폼</h2>
        <form noValidate onSubmit={submit} className="space-y-4">
          <Field label="이메일" error={errors.email}>
            {(attributes) => <Input {...attributes} name="email" type="email" autoComplete="email" required />}
          </Field>
          <Field label="비밀번호" hint="8자 이상 입력하세요." error={errors.password}>
            {(attributes) => <Input {...attributes} name="password" type="password" autoComplete="new-password" required />}
          </Field>
          <Field label="소개">{(attributes) => <Textarea {...attributes} name="description" rows={3} />}</Field>
          <Field label="분류">{(attributes) => <Select {...attributes} name="category"><option>일반</option><option>기타</option></Select>}</Field>
          <Check label="확인란 예제" name="agreement" />
          <Check label="스위치 예제" name="notifications" toggle />
          <Button type="submit" loading={status === "saving"}>예제 제출</Button>
          <p role="status" className="text-sm text-muted">{status === "saved" ? "예제 제출을 완료했습니다." : ""}</p>
        </form>
      </Card>
    </div>
  );
}
