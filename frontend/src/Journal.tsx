import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { coinLabels, hasReflection, localDay, shiftMonth, summarize, useBookku } from "./bookku-data";
import { ReadingCard } from "./Books";
import { FurnitureArt } from "./Cafe";
import { Overlay } from "./Overlay";
import { homeIcons } from "./home-icons";
import "./journal.css";
import bear from "./assets/bookku/stickers/bear.webp";
import blossom from "./assets/bookku/stickers/blossom.webp";
import gift from "./assets/bookku/stickers/gift.webp";
import sprout from "./assets/bookku/stickers/sprout.webp";
import journalIcon from "./assets/bookku/home-icon-journal.webp";
import openBook from "./assets/bookku/stat-icon-open-book.webp";
import pencil from "./assets/bookku/home-icon-pencil.webp";
import coin from "./assets/bookku/home-icon-coin.webp";

export function Journal() {
  const { data } = useBookku();
  const [query, setQuery] = useSearchParams();
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash.startsWith("#reading-")) return;
    const frame = requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView({ block: "center" }));
    return () => cancelAnimationFrame(frame);
  }, [hash]);
  const today = localDay();
  const thisMonth = today.slice(0, 7);
  const requestedDay = query.get("day") ?? "";
  const parsedDay = new Date(requestedDay + "T00:00:00Z");
  const selected = /^\d{4}-\d{2}-\d{2}$/.test(requestedDay) && requestedDay >= "0001-01-01" && requestedDay <= today &&
    Number.isFinite(parsedDay.getTime()) && parsedDay.toISOString().slice(0, 10) === requestedDay ? requestedDay : today;
  const month = selected.slice(0, 7);
  const [rewardPreview, setRewardPreview] = useState<number>();
  const { days } = summarize(data);
  const attendance = new Set(data.attendanceDays ?? days);
  const [year, number] = month.split("-").map(Number);
  const first = new Date(month + "-01T00:00:00Z").getUTCDay();
  const last = new Date(shiftMonth(month, 1) + "-01T00:00:00Z");
  last.setUTCDate(0);
  const count = last.getUTCDate();
  const dailyPages = new Map<string, number>();
  const reflectionDays = new Set<string>();
  for (const record of data.records) {
    if (hasReflection(record)) reflectionDays.add(record.day);
    dailyPages.set(record.day, (dailyPages.get(record.day) ?? 0) + record.pages_read);
  }
  const monthDays = [...dailyPages].filter(([day, total]) => day.startsWith(month) && total > 0);
  const monthPages = monthDays.reduce((sum, [, total]) => sum + total, 0);
  const bestDay = monthDays.reduce<(typeof monthDays)[number] | undefined>(
    (best, day) => !best || day[1] > best[1] ? day : best, undefined);
  const monthCompleted = data.books.filter((book) => book.current_page === book.total_pages &&
    data.records.find((record) => record.book_id === book.id && record.last_page === book.total_pages && record.pages_read > 0)?.day.startsWith(month)).length;
  const monthAttendance = [...attendance].filter((day) => day.startsWith(month)).length;
  const entries = data.records.filter((record) => record.day === selected);
  const rewards = data.furniture.filter((item) => item.attendance_required > 0)
    .sort((left, right) => left.attendance_required - right.attendance_required);
  const milestones = [...new Set(rewards.map((item) => item.attendance_required))];
  const nextReward = rewards.find((item) => !item.owned);
  const target = nextReward ?? rewards.at(-1);
  const remaining = nextReward ? Math.max(0, nextReward.attendance_required - data.earnedDays) : 0;
  const progress = target ? Math.min(100, Math.floor(data.earnedDays / target.attendance_required * 100)) : 0;
  const selectedPages = dailyPages.get(selected) ?? 0;
  const selectedRewards = new Map<keyof typeof coinLabels, number>();
  for (const reward of data.coinHistory ?? []) {
    if (reward.day === selected) selectedRewards.set(reward.kind, (selectedRewards.get(reward.kind) ?? 0) + reward.coins);
  }
  const selectedDate = `${number}월 ${Number(selected.slice(-2))}일`;
  const previewItems = rewards.filter((item) => item.attendance_required === rewardPreview);
  const selectDay = (day: string) => setQuery(day === today ? {} : { day }, { replace: true });
  const move = (offset: number) => {
    const next = shiftMonth(month, offset);
    selectDay(next === thisMonth ? today : next + "-01");
  };

  return <div className="bk-journal">
    <dl className="bk-stats bk-book-stats bk-journal-totals">
      {[
        [homeIcons.stats[0], month === thisMonth ? "이번 달 출석" : `${number}월 출석`, `${monthAttendance}일`],
        [homeIcons.stats[1], "이달 읽은 쪽수", `${monthPages.toLocaleString("ko-KR")}쪽`],
        [homeIcons.stats[2], "이달 완독한 책", `${monthCompleted}권`],
      ].map(([icon, label, value]) => <div key={label}>
        <dt><img className="bk-stat-icon" src={icon} alt="" />{label}</dt><dd><strong>{value}</strong></dd>
      </div>)}
    </dl>
    <section className="bk-journal-panel bk-journal-calendar" aria-labelledby="journal-month">
      <img className="bk-journal-bear" src={bear} alt="" />
      <header>
        <img className="bk-journal-icon" src={sprout} alt="" />
        <button type="button" aria-label="이전 달" disabled={month === "0001-01"} onClick={() => move(-1)}><span aria-hidden="true" /></button>
        <h2 id="journal-month" aria-live="polite">{year}년 {number}월</h2>
        <button type="button" aria-label="다음 달" disabled={month === thisMonth} onClick={() => move(1)}><span aria-hidden="true" /></button>
        <img className="bk-journal-icon" src={sprout} alt="" />
      </header>
      <div className="bk-journal-week" aria-hidden="true">
        {["일", "월", "화", "수", "목", "금", "토"].map((day) => <span key={day}>{day}</span>)}
      </div>
      <div className="bk-journal-dates">
        {Array.from({ length: first }, (_, index) => <span key={index} />)}
        {Array.from({ length: count }, (_, index) => {
          const day = `${month}-${String(index + 1).padStart(2, "0")}`;
          const hasRecord = dailyPages.has(day);
          const attended = attendance.has(day);
          const reflected = reflectionDays.has(day);
          return <button type="button" key={day} disabled={day > today} aria-pressed={selected === day}
            aria-current={day === today ? "date" : undefined}
            aria-label={day + (attended ? " 출석" : "") + (reflected ? " 감상" : !attended && hasRecord ? " 기록 있음" : "")}
            onClick={() => selectDay(day)}>
            {index + 1}<span className="bk-journal-day-icons">
              {attended && <img className="bk-journal-icon" src={homeIcons.stats[2]} alt="" />}
              {(reflected || (!attended && hasRecord)) && <img className="bk-journal-icon" src={journalIcon} alt="" />}
            </span>
          </button>;
        })}
      </div>
      <div className="bk-journal-day-result">
        <p aria-live="polite"><img className="bk-journal-icon" src={openBook} alt="" />{selectedDate} · {selectedPages > 0
          ? <><strong>{selectedPages.toLocaleString("ko-KR")}쪽</strong>을 읽었어요! <img className="bk-journal-icon" src={homeIcons.stats[2]} alt="" /></>
          : dailyPages.has(selected) ? "독서 일기를 남겼어요!" : "남긴 기록이 없어요."}</p>
      </div>
      {selectedRewards.size > 0 && <section className="bk-journal-coins" aria-labelledby="journal-coins">
        <div className="bk-journal-coin-total">
          <img className="bk-journal-icon" src={coin} alt="" />
          <h3 id="journal-coins">획득 코인</h3>
          <strong>+{[...selectedRewards.values()].reduce((sum, value) => sum + value, 0)}</strong>
        </div>
        <dl>
          {(Object.keys(coinLabels) as (keyof typeof coinLabels)[]).map((kind) => {
            const coins = selectedRewards.get(kind) ?? 0;
            return <div key={kind}>
              <dt>{coinLabels[kind]}</dt><dd>{coins > 0 ? `+${coins}` : coins}</dd>
            </div>;
          })}
        </dl>
      </section>}
      {month !== thisMonth && <button type="button" className="bk-chip bk-journal-today" onClick={() => selectDay(today)}>오늘로</button>}
    </section>
    <dl className="bk-journal-panel bk-journal-month-stats">
      <div><span><img className="bk-journal-icon" src={homeIcons.stats[1]} alt="" /></span><dt>{month === thisMonth ? "이번 달" : `${number}월`}</dt><dd>{monthPages.toLocaleString("ko-KR")}쪽</dd></div>
      <div><span><img className="bk-journal-icon" src={homeIcons.stats[2]} alt="" /></span><dt>가장 많이 읽은 날</dt><dd>{bestDay ? `${number}.${Number(bestDay[0].slice(-2))} · ${bestDay[1].toLocaleString("ko-KR")}쪽` : "기록 없음"}</dd></div>
      <div className="bk-journal-progress"><dt><img className="bk-journal-icon" src={homeIcons.stats[0]} alt="" /> 출석 목표 달성률</dt><dd>{target ? `${progress}%` : "—"}</dd>
        {target && <progress max={100} value={progress} aria-label={`출석 ${target.attendance_required}일 목표 달성률`} />}
      </div>
      <div><span><img className="bk-journal-icon" src={openBook} alt="" /></span><dt>이달 완독 권수</dt><dd>{monthCompleted}권</dd></div>
    </dl>
    <section className="bk-journal-panel bk-journal-rewards" aria-labelledby="journal-rewards">
      <header>
        <span className="bk-journal-gift"><img className="bk-journal-icon" src={gift} alt="" /></span>
        <div><h2 id="journal-rewards">모은 출석</h2><strong>{data.earnedDays.toLocaleString("ko-KR")}일 달성!</strong></div>
        {nextReward && <p><img className="bk-journal-icon" src={homeIcons.stats[2]} alt="" /> 다음 선물까지 <strong>{remaining}일</strong></p>}
      </header>
      {milestones.length > 0 && <ol className="bk-journal-milestones" aria-label="출석 보상 단계">
        {milestones.map((day, index) => <li key={day} data-reached={data.earnedDays >= day}
          data-previous-reached={index > 0 && data.earnedDays >= milestones[index - 1]}>
          <button type="button" aria-haspopup="dialog" aria-label={`${day}일 출석 보상 ${data.earnedDays >= day ? "달성" : "미달성"} 미리보기`}
            onClick={() => setRewardPreview(day)}>
            <span aria-hidden="true">{data.earnedDays >= day ? "✓" : <img className="bk-journal-icon" src={gift} alt="" />}</span>{day}일
          </button>
        </li>)}
      </ol>}
      {target && <div className="bk-journal-next">
        <FurnitureArt id={target.id} color={target.color} className="bk-journal-reward-icon" />
        <div><strong>{target.name}</strong><p>{target.attendance_required}일 출석 선물</p></div>
        <button type="button" className="action-button" aria-haspopup="dialog" onClick={() => setRewardPreview(target.attendance_required)}>미리보기</button>
      </div>}
      {rewards.length > 0 && <p className="bk-journal-reward-note"><img className="bk-journal-icon" src={blossom} alt="" /> 쉬어 가도 모은 선물은 사라지지 않아요! <img className="bk-journal-icon" src={blossom} alt="" /></p>}
    </section>
    <section className="bk-section" aria-labelledby="journal-entries">
      <h2 id="journal-entries">{selectedDate} 독서 기록</h2>
      {entries.length > 0 ? entries.map((record) => <ReadingCard edit key={record.id} record={record} book={data.books.find((book) => book.id === record.book_id)} />)
        : <div className="bk-journal-empty">
          <img className="bk-journal-icon" src={journalIcon} alt="" />
          <p>이날 남긴 독서 기록이 없어요.</p>
        </div>}
      {selected === today && <Link className="bk-button bk-journal-prompt-action" to="/record">
        <img className="bk-journal-icon" src={pencil} alt="" /> 읽은 책 기록하기
      </Link>}
    </section>
    {previewItems.length > 0 && <Overlay title={previewItems.length === 1 ? previewItems[0].name : `${rewardPreview}일 출석 선물`}
      onClose={() => setRewardPreview(undefined)}>
      {previewItems.map((item) => <div className="bk-journal-reward-preview" key={item.id}>
        <FurnitureArt id={item.id} color={item.color} />
        <p>{item.name} · {item.owned ? "받은 선물" : `${item.attendance_required}일 출석 선물`}</p>
        {item.owned && <Link className="bk-chip" to="/decorate" state={{ previewItem: item.id }} replace>
          북카페에 배치하기
        </Link>}
      </div>)}
    </Overlay>}
  </div>;
}
