import { useEffect, useState } from "react";
import { Field, Select } from "./ui";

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

export function ThemeSetting() {
  const [theme, setTheme] = useState(getTheme);
  useEffect(() => {
    const detect = (event: StorageEvent) => { if (event.key === key || !event.key) setTheme(getTheme()); };
    window.addEventListener("storage", detect);
    return () => window.removeEventListener("storage", detect);
  }, []);

  return <Field label="테마">{(attributes) => <Select {...attributes} value={theme} onChange={(event) => {
    const next = event.target.value as Theme;
    setTheme(next);
    syncTheme(next);
    try {
      if (next === "system") localStorage.removeItem(key);
      else localStorage.setItem(key, next);
    } catch { /* The theme remains active for the current page. */ }
  }}>
    <option value="system">시스템</option><option value="light">라이트</option><option value="dark">다크</option>
  </Select>}</Field>;
}
