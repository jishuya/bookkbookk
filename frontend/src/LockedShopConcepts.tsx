import { categories, type Category } from "./bookku-data";
import titleLeaf from "./assets/bookku/decorate/title-leaf-right.webp";
import coinIcon from "./assets/bookku/reading/icons/home-icon-coin.webp";

const lockedShelfPrice = 180;

const concepts = [
  { id: "aladdin", name: "알라딘", characterName: "아라비안 고양이" },
  { id: "cloud", name: "콩나물", characterName: "콩나무 토끼" },
  { id: "cookie", name: "과자", characterName: "쿠키 곰돌이" },
  { id: "emerald", name: "에메랄드", characterName: "에메랄드 사자" },
  { id: "forest", name: "브레멘 음악대의 숲", characterName: "브레멘 여우" },
  { id: "mermaid", name: "인어공주의 바닷속 책방", characterName: "보라 물범" },
  { id: "midnight", name: "한밤중의 북카페", characterName: "별빛 토끼" },
  { id: "petal", name: "꽃잎 도서관", characterName: "꽃잎 토끼" },
  { id: "pinocchio", name: "피노키오", characterName: "피노키오" },
  { id: "planet", name: "어린 왕자의 작은 별", characterName: "작은 별 토끼" },
  { id: "rabbit", name: "토끼와 티파티", characterName: "이상한 나라의 토끼" },
  { id: "rose", name: "라푼젤의 장미 탑", characterName: "장미탑 토끼" },
];

const previews = import.meta.glob<string>("./assets/bookku/decorate/locked-concepts/*/*.webp", {
  eager: true, query: "?url", import: "default",
});

export function renderLockedShopConcepts(category: Category, availableCollections: ReadonlySet<string>) {
  return concepts.flatMap(({ id, name, characterName }) => {
    const preview = previews[`./assets/bookku/decorate/locked-concepts/${id}/${category}.webp`];
    if (!preview || availableCollections.has(id)) return [];
    return <article key={id} className="bk-card bk-product bk-product-locked">
      <h2 className="bk-product-title">
        {category === "shelf" && <span className="bk-product-leaf"><img src={titleLeaf} alt="" /></span>}
        <span>{category === "decor" ? characterName : `${name} ${categories[category][1]}`}</span>
        {category === "shelf" && <span className="bk-product-leaf"><img src={titleLeaf} alt="" /></span>}
      </h2>
      <div className="bk-product-locked-art">
        <img className="bk-furniture-art" src={preview} alt="" loading="lazy" />
        <span className="bk-product-lock" aria-hidden="true" />
      </div>
      <div className="bk-product-actions">
        {category === "shelf" && <p className="bk-product-status">
          <img src={coinIcon} alt="" />{lockedShelfPrice}<span className="sr-only">코인</span>
        </p>}
        <button type="button" className="bk-chip" disabled>잠김</button>
      </div>
    </article>;
  });
}
