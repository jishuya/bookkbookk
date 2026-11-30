import { useState } from "react";
import { Overlay } from "./Overlay";
import { Button, Field, Select } from "./ui";

type Theme = "system" | "light" | "dark";
const key = `${__STORAGE_PREFIX__}.theme`;

function getTheme(): Theme {
  try {
    const saved = localStorage.getItem(key);
    if (saved === "dark" || saved === "light") return saved;
  } catch { /* Keep the system preference. */ }
  return "system";
}

export function syncTheme(theme: Theme = getTheme()) {
  const systemDark = matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = theme === "system" ? (systemDark ? "dark" : "light") : theme;
}

export function ThemeSetting({ onClose }: { onClose: () => void }) {
  const [theme, setTheme] = useState(getTheme);

  function save() {
    syncTheme(theme);
    try {
      if (theme === "system") localStorage.removeItem(key);
      else localStorage.setItem(key, theme);
    } catch { /* The theme remains active for the current page. */ }
    onClose();
  }

  return <Overlay kind="sheet" className="bk-settings-sheet bk-theme-sheet" title="화면 모드"
    onClose={onClose}
    footer={<>
      <Button variant="secondary" onClick={onClose}>취소</Button>
      <Button onClick={save}>저장</Button>
    </>}>
    <Field label="화면 모드">{(attributes) => <Select {...attributes} value={theme}
      onChange={(event) => setTheme(event.target.value as Theme)}>
      <option value="system">시스템 설정</option>
      <option value="light">밝게</option>
      <option value="dark">어둡게</option>
    </Select>}</Field>
  </Overlay>;
}
