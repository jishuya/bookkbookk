import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { imageUrl, localDay, summarize, useBookku } from "./bookku-data";
import { ReadingCard } from "./Books";
import { Coin } from "./Cafe";
import { Overlay } from "./Overlay";
import journalIcon from "./assets/bookku/home-icon-journal.webp";

function shiftMonth(month: string, offset: number) {
  const [year, number] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, number - 1 + offset, 1));
  return next.toISOString().slice(0, 7);
}

export function Journal() {
  const { data } = useBookku();
  const [query] = useSearchParams();
  const navigate = useNavigate();
  const today = localDay();
  const initial = query.get("day");
  const [selected, setSelected] = useState(initial && /^\d{4}-\d\d-\d\d$/.test(initial) ? initial : today);
  const [month, setMonth] = useState(selected.slice(0, 7));
  const [view, setView] = useState("달력");
  const [empty, setEmpty] = useState(false);
  const { days, pages, completed } = summarize(data);
  const [year, number] = month.split("-").map(Number);
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const first = new Date(Date.UTC(year, number - 1, 1)).getUTCDay();
  const thisMonth = [...days].filter((day) => day.startsWith(month)).length;
  const daysWithRecords = new Set(data.records.map((record) => record.day));
  const entries = view === "달력" ? data.records.filter((record) => record.day === selected) : data.records;
  const rewards = data.furniture.filter((item) => item.attendance_required > 0);
  const nextReward = rewards.find((item) => !item.owned);
  const recent = data.records.find((record) => record.drawing_id || record.photo_id);
  const move = (offset: number) => { const next = shiftMonth(month, offset); setMonth(next); setSelected(next + "-01"); };

  return <>
    <div className="bk-cafe-greeting bk-journal-summary"><span>출석 {data.earnedDays}일</span><Coin value={data.coins} /></div>
    <div className="bk-tabs">{["일기 모아보기", "달력"].map((item) =>
      <button type="button" key={item} aria-pressed={view === item} onClick={() => setView(item)}>{item}</button>)}</div>
    <div className="bk-stats">{[["📆", "이번 달 출석", thisMonth + "일"], ["📚", "누적 페이지", pages + " p"], ["⭐", "완독", completed + "권"]].map(([icon, label, value]) =>
      <div key={label}><span aria-hidden="true">{icon}</span><div>{label}<strong>{value}</strong></div></div>)}</div>
    {view === "달력" && <section className="bk-card bk-calendar">
      <header><button className="bk-round" aria-label="이전 달" onClick={() => move(-1)}>‹</button><h2>{year}년 {number}월</h2><button className="bk-round" aria-label="다음 달" onClick={() => move(1)}>›</button></header>
      <div className="bk-calendar-grid">{["일", "월", "화", "수", "목", "금", "토"].map((day) => <span key={day}>{day}</span>)}
        {Array.from({ length: first }, (_, index) => <span key={"blank" + index} />)}
        {Array.from({ length: count }, (_, index) => {
          const day = `${month}-${String(index + 1).padStart(2, "0")}`;
          return <button type="button" key={day} aria-pressed={selected === day} aria-current={day === today ? "date" : undefined}
            aria-label={day + (days.has(day) ? " 출석" : daysWithRecords.has(day) ? " 기록 있음" : "")}
            onClick={() => { setSelected(day); if (!daysWithRecords.has(day) && day === today) setEmpty(true); }}>
            {index + 1}<span aria-hidden="true">{days.has(day) ? "⭐" : daysWithRecords.has(day) ? "·" : ""}</span>
          </button>;
        })}
      </div>
    </section>}
    <section className="bk-section"><h2>{view === "달력" ? selected + " 독서 기록" : "내 독서 일기"}</h2>
      {entries.length ? entries.map((record) => <ReadingCard edit key={record.id} record={record} book={data.books.find((book) => book.id === record.book_id)} />)
        : <p className="bk-card">남긴 기록이 없어요.</p>}
    </section>
    <section className="bk-card bk-growth"><h2>나의 독서 성장</h2>
      <p>누적 출석 {data.earnedDays}일 · 완독 {completed}권</p>
      {nextReward && <><meter min={0} max={nextReward.attendance_required} value={data.earnedDays} aria-label="다음 출석 선물까지 진행률" />
        <p>다음 선물까지 {Math.max(0, nextReward.attendance_required - data.earnedDays)}일</p></>}
      {recent && <img src={imageUrl((recent.drawing_id ?? recent.photo_id)!)} alt="최근 독서 감상" loading="lazy" />}
      <ul>{rewards.map((item) => <li key={item.id}>⭐ {item.attendance_required}일 · {item.name} {item.owned && "✓"}</li>)}</ul>
    </section>
    {empty && <Overlay title="나의 독서 기록" onClose={() => setEmpty(false)}
      footer={<button type="button" className="bk-button bk-journal-prompt-action" onClick={() => { setEmpty(false); setTimeout(() => navigate("/record"), 0); }}>✏️ 읽은 책 기록하기</button>}>
      <div className="bk-journal-prompt">
        <img src={journalIcon} alt="" />
        <strong>오늘의 이야기를 남겨 볼까요?</strong>
        <p>책을 고르고 읽은 쪽수를 기록하면<br />여기에 차곡차곡 모여요.</p>
      </div>
    </Overlay>}
  </>;
}
