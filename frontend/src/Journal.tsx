import { useEffect } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { localDay, shiftMonth, summarize, useBookku } from "./bookku-data";
import { ReadingCard } from "./Books";
import { homeIcons } from "./home-icons";
import openBook from "./assets/bookku/reading/icons/stat-icon-open-book.webp";
import bear from "./assets/bookku/stickers/bear.webp";
import sprout from "./assets/bookku/stickers/sprout.webp";
import journalIcon from "./assets/bookku/reading/icons/home-icon-journal.webp";
import "./journal.css";

const weekdays = ["일", "월", "화", "수", "목", "금", "토"];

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
  const { days } = summarize(data);
  const attendance = new Set(data.attendanceDays ?? days);
  const [year, number] = month.split("-").map(Number);
  const first = new Date(month + "-01T00:00:00Z").getUTCDay();
  const last = new Date(shiftMonth(month, 1) + "-01T00:00:00Z");
  last.setUTCDate(0);
  const count = last.getUTCDate();
  const dailyPages = new Map<string, number>();
  for (const record of data.records) {
    dailyPages.set(record.day, (dailyPages.get(record.day) ?? 0) + record.pages_read);
  }
  const monthPages = [...dailyPages].reduce((sum, [day, pages]) => day.startsWith(month) ? sum + pages : sum, 0);
  const monthCompleted = data.books.filter((book) => (book.manually_completed_on ?? book.range_completed_on ??
    (book.current_page === book.total_pages
      ? data.records.find((record) => record.book_id === book.id && record.last_page === book.total_pages && record.pages_read > 0)?.day
      : undefined))?.startsWith(month)).length;
  const monthAttendance = [...attendance].filter((day) => day.startsWith(month)).length;
  const entries = data.records.filter((record) => record.day === selected);
  const selectedPages = dailyPages.get(selected) ?? 0;
  const selectedDate = new Date(selected + "T00:00:00Z");
  const lastRecordedDay = [...dailyPages.keys()].reduce((latest, day) => day < today && day > latest ? day : latest, "");
  const selectDay = (day: string) => setQuery(day === today ? {} : { day }, { replace: true });
  const move = (offset: number) => {
    const next = shiftMonth(month, offset);
    selectDay(next === thisMonth ? today : next + "-01");
  };

  return <div className="bk-journal">
    <dl className="bk-journal-month-summary" aria-label={`${year}년 ${number}월 독서 요약`}>
      <div>
        <img src={homeIcons.stats[0]} alt="" />
        <dt>{month === thisMonth ? "이번 달 출석" : `${number}월 출석`}</dt><dd>{monthAttendance}일</dd>
      </div>
      <div><img src={homeIcons.stats[1]} alt="" /><dt>읽은 쪽수</dt><dd>{monthPages.toLocaleString("ko-KR")}쪽</dd></div>
      <div><img src={openBook} alt="" /><dt>완독한 책</dt><dd>{monthCompleted}권</dd></div>
    </dl>
    <section className="bk-journal-panel bk-journal-calendar" aria-labelledby="journal-month">
      <img className="bk-journal-bear" src={bear} alt="" />
      <header>
        <div className="bk-journal-month-nav">
          <button type="button" aria-label="이전 달" disabled={month === "0001-01"} onClick={() => move(-1)}><span aria-hidden="true" /></button>
          <h2 id="journal-month" aria-live="polite">{year}년 {number}월</h2>
          <button type="button" aria-label="다음 달" disabled={month === thisMonth} onClick={() => move(1)}><span aria-hidden="true" /></button>
        </div>
        {selected !== today && <button type="button" className="bk-chip bk-journal-today" onClick={() => selectDay(today)}>오늘로</button>}
        {selected === today && <img className="bk-journal-sprout" src={sprout} alt="" />}
      </header>
      <div className="bk-journal-week" aria-hidden="true">
        {weekdays.map((day) => <span key={day}>{day}</span>)}
      </div>
      <div className="bk-journal-dates">
        {Array.from({ length: first }, (_, index) => <span key={index} />)}
        {Array.from({ length: count }, (_, index) => {
          const day = `${month}-${String(index + 1).padStart(2, "0")}`;
          const hasRecord = dailyPages.has(day);
          return <button type="button" key={day} disabled={day > today} aria-pressed={selected === day}
            aria-current={day === today ? "date" : undefined}
            aria-label={day + (hasRecord ? " 기록 있음" : "")}
            data-has-record={hasRecord} onClick={() => selectDay(day)}>
            <span className="bk-journal-day-number">{index + 1}</span>
          </button>;
        })}
      </div>
    </section>
    <section className="bk-journal-entries bk-story-reviews" aria-labelledby="journal-entries">
      <header className="bk-journal-entries-heading">
        <div className="bk-journal-entries-label" aria-live="polite">
          <h2 id="journal-entries">
            <img src={journalIcon} alt="" />
            <time dateTime={selected}>{number}월 {selectedDate.getUTCDate()}일</time>{" "}독서기록
            {selectedPages > 0 && <span className="bk-journal-pages-total">· 총 {selectedPages.toLocaleString("ko-KR")}쪽</span>}
          </h2>
        </div>
        <Link className="bk-chip bk-story-add-review" to={`/record?day=${selected}`}>
          <span aria-hidden="true">+</span> 기록하기
        </Link>
      </header>
      {entries.length > 0 ? entries.map((record) => <ReadingCard key={record.id}
        record={record} book={data.books.find((book) => book.id === record.book_id)} fromBookStory showBookTitle />)
        : <div className="bk-journal-empty">
          <p>{selected === today ? "아직 오늘의 독서 기록이 없어요." : "이날 남긴 독서 기록이 없어요."}</p>
          {selected === today && <div className="bk-journal-empty-actions">
            <Link className="bk-button" to="/record">독서 기록하기</Link>
            {lastRecordedDay && <button type="button" className="bk-chip" onClick={() => selectDay(lastRecordedDay)}>최근 기록 보기</button>}
          </div>}
        </div>}
    </section>
  </div>;
}
