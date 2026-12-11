import { useEffect, useState } from "react";
import { request } from "./api";
import { useAuth } from "./auth";
import { BookkuContext, coinLabels, growthStages, localDay, type BookkuData, type CoinReward } from "./bookku-data";
import { BookStats } from "./Books";
import { CafeRoom, Coin } from "./Cafe";

const scenarios = ["빈 책장", "오늘 첫 출석", "글귀만 저장", "첫 완독", "코인 부족", "성장 단계 달성", "미접속 알림"] as const;

export function DeveloperMode() {
  const { state, session } = useAuth();
  const admin = state.kind === "user" && state.user.role === "admin";
  const [check, setCheck] = useState("확인 중…");
  const [granted, setGranted] = useState(false);
  const [scenario, setScenario] = useState<(typeof scenarios)[number]>("빈 책장");
  const [threshold, setThreshold] = useState("3");
  const day = localDay();
  useEffect(() => {
    if (!admin) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([session, controller.signal]);
    request("/api/auth/admin", { signal }).then(() => setGranted(true)).catch((error: Error) => { if (!signal.aborted) setCheck(error.message); });
    return () => controller.abort();
  }, [admin, session]);
  if (!admin) return <p className="bk-card" role="alert">관리자 권한이 필요해요.</p>;
  if (!granted) return <p className="bk-card" role="status">{check}</p>;
  const data: BookkuData = { books: [], records: [], room: {}, furniture: [], coins: 0, earnedDays: 0 };
  const previews = {
    "오늘 첫 출석": [{ kind: "attendance", coins: 5 }, { kind: "pages", coins: 8 }],
    "글귀만 저장": [{ kind: "reflection", coins: 5 }],
    "첫 완독": [{ kind: "attendance", coins: 5 }, { kind: "pages", coins: 50 }, { kind: "completion", coins: 5 }],
  } satisfies Record<string, CoinReward[]>;
  const rewards = scenario in previews ? previews[scenario as keyof typeof previews] : [];
  data.coins = rewards.reduce((sum, reward) => sum + reward.coins, 0);
  data.earnedDays = rewards.some(({ kind }) => kind === "attendance") ? 1 : 0;
  if (rewards.length) {
    const pages = scenario === "첫 완독" ? 80 : scenario === "오늘 첫 출석" ? 8 : 0;
    data.books.push({ id: "demo", title: "별빛 도서관", author: "테스트", total_pages: 80, current_page: pages, featured_slot: 1, cover_id: null, created_at: day });
    data.records.push({ id: "demo", book_id: "demo", day, last_page: pages || null, pages_read: pages, text: "",
      quote: scenario === "글귀만 저장" ? "별빛이 길을 비췄다." : "", mood: "", photo_id: null, drawing_id: null });
  }
  return <>
    <div className="bk-card bk-form"><label>테스트 상태
      <select value={scenario} onChange={(event) => setScenario(event.target.value as typeof scenario)}>
        {scenarios.map((item) => <option key={item}>{item}</option>)}
      </select>
    </label><p>테스트 계정의 예시 화면</p></div>
    {scenario === "미접속 알림" ? <section className="bk-card bk-form">
      <label>미접속 기간<select value={threshold} onChange={(event) => setThreshold(event.target.value)}>
        {[3, 7, 14, 30].map((days) => <option key={days} value={days}>{days}일</option>)}
      </select></label>
      <div role="status"><strong>{threshold}일 알림 미리보기 · 북끄북끄</strong><p>오늘은 어떤 책을 읽었나요? 북카페에 이야기를 남겨 봐요.</p></div>
    </section> : <BookkuContext.Provider value={{ data, save: async () => undefined }}>
      <Coin value={data.coins} /><BookStats home /><CafeRoom interactive={false} />
      {rewards.length > 0 && <p className="bk-card" role="status">+{data.coins}코인 · {rewards.map(({ kind, coins }) => `${coinLabels[kind]} +${coins}`).join(" · ")}</p>}
      {scenario === "코인 부족" && <p className="bk-card" role="status">장미 화분을 사려면 60코인이 더 필요해요.</p>}
      {scenario === "성장 단계 달성" && <p className="bk-card" role="status">{growthStages[1].name} 달성 · 독서 3/3일 · 감상 1/1일</p>}
    </BookkuContext.Provider>}
  </>;
}
