import { useState } from "react";
import { Link } from "react-router";
import { useAuth } from "./auth";
import { LogoutButton } from "./AuthPages";
import { growthStages, summarize, useBookku } from "./bookku-data";
import { Overlay } from "./Overlay";
import { PwaSettings } from "./PwaSettings";
import { PushSettings } from "./PushSettings";
import { ThemeSetting } from "./ThemeSetting";
import avatar from "./assets/bookku/home-avatar.webp";
import cafe from "./assets/bookku/nav-home.webp";
import sprout from "./assets/bookku/stickers/sprout.webp";
import book from "./assets/bookku/stat-icon-open-book.webp";
import star from "./assets/bookku/home-icon-star.webp";
import pencil from "./assets/bookku/home-icon-pencil.webp";
import attendance from "./assets/bookku/home-icon-attendance.webp";
import heart from "./assets/bookku/my-page/heart.webp";
import bookmark from "./assets/bookku/my-page/bookmark.webp";
import journalPencil from "./assets/bookku/my-page/pencil.webp";
import theme from "./assets/bookku/nav-shop.webp";
import faq from "./assets/bookku/my-page/helpdesk.webp";
import logout from "./assets/bookku/my-page/logout.webp";
import bell from "./assets/bookku/my-page/bell.webp";
import profile from "./assets/bookku/my-page/profile.webp";
import setting from "./assets/bookku/my-page/setting.webp";
import "./my-page.css";

const panels = {
  favorites: [heart, "좋아한 책"],
  scraps: [bookmark, "스크랩한 문장"],
  alerts: [bell, "알림"],
  app: [setting, "앱 설정"],
  theme: [theme, "테마 설정"],
  help: [faq, "고객센터 및 FAQ"],
} as const;
type Panel = keyof typeof panels;

function MenuLabel({ icon, label, value, bareIcon }: { icon: string; label: string; value?: string; bareIcon?: boolean }) {
  return <>
    <span className={bareIcon ? "bk-my-icon bk-my-icon-bare" : "bk-my-icon"}><img src={icon} alt="" /></span>
    <span className="bk-my-label">{label}</span>
    {value && <span className="bk-my-badge">{value}</span>}
    <span className="bk-my-arrow" aria-hidden="true" />
  </>;
}

export function MyPage() {
  const auth = useAuth();
  const { data } = useBookku();
  const [panel, setPanel] = useState<Panel>();
  if (auth.state.kind !== "user") return null;
  const user = auth.state.user;
  const { completed } = summarize(data);
  const read = new Set(data.records.filter((record) => record.pages_read > 0).map((record) => record.book_id));
  const started = data.books.filter((item) => item.current_page > 0 || read.has(item.id)).length;
  const stage = data.growth?.stage ?? 0;
  const next = growthStages[stage + 1];
  const reflections = data.growth?.reflectionDays ?? 0;
  const favorites = data.books.filter((item) => item.favorite);
  const quotes = data.records.filter((record) => record.quote);
  const stats = [
    { icon: book, label: "읽은 책", value: started, unit: "권" },
    { icon: star, label: "완독한 책", value: completed, unit: "권" },
    { icon: pencil, label: "남긴 기록", value: data.records.length, unit: "개" },
    { icon: attendance, label: "모은 출석", value: data.earnedDays, unit: "일" },
  ];

  function panelButton(id: Panel) {
    const [icon, label] = panels[id];
    return <button key={id} type="button" className="bk-my-row" aria-haspopup="dialog" onClick={() => setPanel(id)}>
      <MenuLabel icon={icon} label={label} bareIcon={id === "favorites" || id === "scraps" || id === "help"} />
    </button>;
  }

  return <div className="bk-my-page">
    <section className="bk-my-card bk-my-profile" aria-labelledby="my-profile">
      <div className="bk-my-profile-top">
        <img className="bk-my-avatar" src={avatar} alt="" />
        <div>
          <div className="bk-my-name">
            <h2 id="my-profile">{user.display_name}의 작은 북카페</h2>
            <Link to="/account" aria-label="프로필 수정"><img src={pencil} alt="" /></Link>
          </div>
          <p>오늘도 책 한 권이<br /><strong>작은 행복을 선물해요!</strong></p>
        </div>
        <img className="bk-my-cafe" src={cafe} alt="" />
      </div>
      <dl className="bk-my-stats">
        {stats.map(({ icon, label, value, unit }) => <div key={label}>
          <dt><img src={icon} alt="" />{label}</dt>
          <dd>{value.toLocaleString("ko-KR")}<small>{unit}</small></dd>
        </div>)}
      </dl>
    </section>

    <Link className="bk-my-card bk-my-growth" to="/journal">
      <span className="bk-my-icon"><img src={sprout} alt="" /></span>
      <span className="bk-my-growth-title">
        <strong>{growthStages[stage].name} <span className="bk-my-badge">Lv.{stage + 1}</span></strong>
        <small>북카페 성장</small>
      </span>
      <span className="bk-my-progress">
        {next ? <>다음 단계까지
          <b>독서 {Math.min(data.earnedDays, next.read)}/{next.read}일</b>
          <b>감상 {Math.min(reflections, next.reflect)}/{next.reflect}일</b></>
          : "모든 성장 단계 달성!"}
      </span>
      <span className="bk-my-arrow" aria-hidden="true" />
    </Link>

    <section className="bk-my-section" aria-labelledby="my-activity">
      <header><h2 id="my-activity">나의 서재 활동</h2><Link to="/journal?view=all">기록 모아보기</Link></header>
      <div className="bk-my-activity">
        <Link className="bk-my-row" to="/journal?view=all">
          <MenuLabel icon={journalPencil} label="내가 쓴 기록" bareIcon value={`${data.records.length.toLocaleString("ko-KR")}개`} />
        </Link>
        {(["favorites", "scraps", "alerts"] as const).map(panelButton)}
      </div>
    </section>

    <section className="bk-my-section" aria-labelledby="my-support">
      <header><h2 id="my-support">설정 및 지원</h2></header>
      <div className="bk-my-card bk-my-support">
        {panelButton("app")}
        <Link className="bk-my-row" to="/account"><MenuLabel icon={profile} label="프로필 수정" /></Link>
        {panelButton("theme")}
        {panelButton("help")}
        {user.role === "admin" && <Link className="bk-my-row" to="/admin"><MenuLabel icon={setting} label="개발자 모드" /></Link>}
        <LogoutButton className="bk-my-row bk-my-logout"><MenuLabel icon={logout} label="로그아웃" bareIcon /></LogoutButton>
      </div>
    </section>

    {panel && <Overlay backButton title={panels[panel][1]} kind="sheet" onClose={() => setPanel(undefined)}>
      {panel === "favorites" && (favorites.length ? <ul className="bk-section">
        {favorites.map((item) => <li key={item.id}><Link className="bk-chip" to={`/books/${item.id}`}
          state={{ bookStoryFrom: "/settings" }} replace>{item.title}</Link></li>)}
      </ul> : <p>책 상세에서 좋아요를 누른 책이 여기에 모여요.</p>)}
      {panel === "scraps" && (quotes.length ? <ul className="bk-section">
        {quotes.map((record) => <li className="bk-card" key={record.id}>
          <strong>{data.books.find((item) => item.id === record.book_id)?.title}</strong>
          <blockquote className="bk-note">{record.quote}</blockquote>
          <Link className="bk-chip" to={`/journal?day=${record.day}#reading-${record.id}`} replace>원래 기록 보기</Link>
        </li>)}
      </ul> : <p>독서 기록에 글귀를 남기면 여기에 모여요.</p>)}
      {panel === "alerts" && (auth.features?.push ? <PushSettings key={user.id} /> : <p>현재 사용할 수 있는 알림 설정이 없어요.</p>)}
      {panel === "app" && <PwaSettings />}
      {panel === "theme" && <ThemeSetting />}
      {panel === "help" && <div className="bk-section">
        <details><summary>독서 기록은 어디에서 볼 수 있나요?</summary><p>하단의 내 기록에서 날짜별 독서 기록을 볼 수 있어요.</p></details>
        <details><summary>대표 책은 어디에서 바꾸나요?</summary><p>북카페에서 책 오른쪽 위의 둥근 수정 버튼을 눌러 그 자리에 놓을 책을 고를 수 있어요.</p></details>
        <details><summary>앱을 홈 화면에 어떻게 추가하나요?</summary><p>마이페이지의 앱 설정에서 설치 가능 여부와 방법을 확인할 수 있어요.</p></details>
      </div>}
    </Overlay>}
  </div>;
}
