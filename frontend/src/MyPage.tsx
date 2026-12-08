import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useAuth } from "./auth";
import { AccountDialog, LogoutButton } from "./AuthPages";
import { summarize, useBookku, type Book } from "./bookku-data";
import { matchesBookSearch, ReadingBookRow, ReadingBookSearch } from "./Books";
import { useFeedback } from "./feedback";
import { Overlay } from "./Overlay";
import { PushSettings } from "./PushSettings";
import { ThemeSetting } from "./ThemeSetting";
import { Button, Field, Input } from "./ui";
import avatar from "./assets/bookku/my-page/home-avatar.webp";
import book from "./assets/bookku/reading/icons/stat-icon-open-book.webp";
import star from "./assets/bookku/reading/icons/home-icon-star.webp";
import pencil from "./assets/bookku/reading/icons/home-icon-pencil.webp";
import attendance from "./assets/bookku/reading/icons/home-icon-attendance.webp";
import heart from "./assets/bookku/my-page/heart.webp";
import journalPencil from "./assets/bookku/my-page/pencil.webp";
import theme from "./assets/bookku/navigation/nav-shop.webp";
import helpdesk from "./assets/bookku/my-page/helpdesk.webp";
import logout from "./assets/bookku/my-page/logout.webp";
import bell from "./assets/bookku/my-page/bell.webp";
import profile from "./assets/bookku/my-page/profile.webp";
import setting from "./assets/bookku/my-page/setting.webp";
import "./my-page.css";

const panels = {
  favorites: [heart, "좋아한 책"],
  alerts: [bell, "알림"],
  theme: [theme, "테마 설정"],
  support: [helpdesk, "고객센터에 메일 보내기"],
} as const;
type Panel = keyof typeof panels;

function MenuLabel({ icon, label, bareIcon }: { icon: string; label: string; bareIcon?: boolean }) {
  return <>
    <span className={bareIcon ? "bk-my-icon bk-my-icon-bare" : "bk-my-icon"}><img src={icon} alt="" /></span>
    <span className="bk-my-label">{label}</span>
    <span className="bk-my-arrow" aria-hidden="true" />
  </>;
}

function FavoriteBookRow({ book }: { book: Book }) {
  const { save } = useBookku();
  const { toast } = useFeedback();
  const [saving, setSaving] = useState(false);

  async function removeFavorite() {
    setSaving(true);
    try {
      await save("favorites", { book: book.id, favorite: false });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "좋아요를 해제하지 못했어요.");
    } finally {
      setSaving(false);
    }
  }

  return <div className="bk-favorite-row">
    <ReadingBookRow book={book} to={`/books/${book.id}`} fromFavorites />
    <button className="bk-favorite-remove" type="button" aria-label={`${book.title} 좋아요 해제`}
      disabled={saving} aria-busy={saving} onClick={() => void removeFavorite()}>
      <span className="bk-favorite-heart" aria-hidden="true"><span className="bk-story-like-heart" /></span>
    </button>
  </div>;
}

function FavoriteBooks({ books, onClose }: { books: Book[]; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const filtered = books.filter((book) => matchesBookSearch(book, query));

  return <Overlay kind="sheet" title={panels.favorites[1]} className="bk-reading-picker"
    titleAside={<span className="bk-reading-count">총 {books.length}권</span>} onClose={onClose}>
    {books.length > 0 && <div className="bk-reading-controls">
      <ReadingBookSearch search={search} onChange={setSearch} />
    </div>}
    <div className="bk-choose-list bk-reading-list" key={query}>
      {filtered.map((book) => <FavoriteBookRow key={book.id} book={book} />)}
      {filtered.length === 0 && <p role="status">{books.length ? "검색 결과가 없어요." : "책 상세에서 좋아요를 누른 책이 여기에 모여요."}</p>}
    </div>
  </Overlay>;
}

function SupportMail({ onClose }: { onClose: () => void }) {
  const address = "jishuya3015@gmail.com";
  const subject = "북끄북끄 건의사항";
  const addressInput = useRef<HTMLInputElement>(null);
  const [copyMessage, setCopyMessage] = useState("");

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(address);
      setCopyMessage("이메일 주소를 복사했어요.");
    } catch {
      addressInput.current?.focus();
      addressInput.current?.select();
      setCopyMessage("선택된 이메일 주소를 직접 복사해 주세요.");
    }
  }

  return <Overlay kind="sheet" className="bk-settings-sheet bk-support-sheet" title="고객센터에 메일 보내기"
    onClose={onClose} footer={<>
      <Button variant="secondary" onClick={() => void copyAddress()}>주소 복사</Button>
      <a className="action-button action-primary" href={`mailto:${address}?subject=${encodeURIComponent(subject)}`}>메일 앱 열기</a>
    </>}>
    <Field label="받는 사람">{(attributes) => <Input {...attributes} ref={addressInput}
      type="text" readOnly value={address} />}</Field>
    <p role="status" className={copyMessage ? "mt-2 text-sm text-muted" : "sr-only"}>{copyMessage}</p>
  </Overlay>;
}

export function MyPage({ accountRoute = false }: { accountRoute?: boolean }) {
  const navigate = useNavigate();
  const auth = useAuth();
  const { data } = useBookku();
  const [accountOpen, setAccountOpen] = useState(false);
  const [panel, setPanel] = useState<Panel>();
  if (auth.state.kind !== "user") return null;
  const user = auth.state.user;
  const { completed } = summarize(data);
  const read = new Set(data.records.filter((record) => record.pages_read > 0).map((record) => record.book_id));
  const started = data.books.filter((item) => item.current_page > 0 || read.has(item.id)).length;
  const favorites = data.books.filter((item) => item.favorite);
  const stats = [
    { icon: book, label: "읽은 책", value: started, unit: "권" },
    { icon: star, label: "완독한 책", value: completed, unit: "권" },
    { icon: pencil, label: "남긴 기록", value: data.records.length, unit: "개" },
    { icon: attendance, label: "출석일", value: data.earnedDays, unit: "일" },
  ];

  function panelButton(id: Panel) {
    const [icon, label] = panels[id];
    return <button key={id} type="button" className="bk-my-row" aria-haspopup="dialog" onClick={() => setPanel(id)}>
      <MenuLabel icon={icon} label={label} bareIcon={id === "favorites" || id === "support"} />
    </button>;
  }

  return <div className="bk-my-page">
    <section className="bk-my-card bk-my-profile" aria-labelledby="my-profile">
      <div className="bk-my-profile-top">
        <img className="bk-my-avatar" src={avatar} alt="" />
        <div className="bk-my-name">
          <h2 id="my-profile">{user.display_name}의 작은 북카페</h2>
        </div>
      </div>
      <dl className="bk-my-stats">
        {stats.map(({ icon, label, value, unit }) => <div key={label}>
          <dt><img src={icon} alt="" />{label}</dt>
          <dd>{value.toLocaleString("ko-KR")}<small>{unit}</small></dd>
        </div>)}
      </dl>
    </section>

    <section className="bk-my-section" aria-labelledby="my-activity">
      <header><h2 id="my-activity">나의 서재 활동</h2></header>
      <div className="bk-my-activity">
        <Link className="bk-my-row" to="/journal">
          <MenuLabel icon={journalPencil} label="독서 기록" bareIcon />
        </Link>
        {panelButton("favorites")}
      </div>
    </section>

    <section className="bk-my-section" aria-labelledby="my-support">
      <header><h2 id="my-support">설정</h2></header>
      <div className="bk-my-card bk-my-support">
        <button className="bk-my-row" type="button" aria-haspopup="dialog" onClick={() => setAccountOpen(true)}>
          <MenuLabel icon={profile} label="프로필 수정" />
        </button>
        {panelButton("theme")}
        {auth.features?.push && panelButton("alerts")}
        {panelButton("support")}
        <a className="bk-my-row" href="/privacy.html"><MenuLabel icon={profile} label="개인정보처리방침" /></a>
        {user.role === "admin" && <Link className="bk-my-row" to="/admin"><MenuLabel icon={setting} label="개발자 모드" /></Link>}
        <LogoutButton className="bk-my-row bk-my-logout"><MenuLabel icon={logout} label="로그아웃" bareIcon /></LogoutButton>
      </div>
    </section>

    {(accountRoute || accountOpen) && <AccountDialog user={user} historyEntry={!accountRoute} onClose={() => {
      if (accountRoute) navigate("/settings", { replace: true });
      else setAccountOpen(false);
    }} />}

    {panel === "favorites" && <FavoriteBooks books={favorites} onClose={() => setPanel(undefined)} />}
    {panel === "support" && <SupportMail onClose={() => setPanel(undefined)} />}
    {panel === "theme" && <ThemeSetting onClose={() => setPanel(undefined)} />}
    {panel === "alerts" && auth.features?.push && <Overlay backButton title={panels.alerts[1]} kind="sheet" onClose={() => setPanel(undefined)}>
      <PushSettings key={user.id} />
    </Overlay>}
  </div>;
}
