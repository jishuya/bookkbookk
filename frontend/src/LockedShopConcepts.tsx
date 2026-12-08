import { categories, type Category } from "./bookku-data";

const concepts = [
  { id: "aladdin", name: "알라딘" },
  { id: "cloud", name: "콩나물" },
  { id: "cookie", name: "과자" },
  { id: "emerald", name: "에메랄드" },
  { id: "forest", name: "브레멘 음악대의 숲" },
  { id: "mermaid", name: "인어공주의 바닷속 책방" },
  { id: "midnight", name: "한밤중의 북카페" },
  { id: "petal", name: "꽃잎 도서관" },
  { id: "pinocchio", name: "피노키오" },
  { id: "planet", name: "어린 왕자의 작은 별" },
  { id: "rabbit", name: "토끼와 티파티" },
  { id: "rose", name: "라푼젤의 장미 탑" },
];

const previews = import.meta.glob<string>("./assets/bookku/decorate/locked-concepts/*/*.webp", {
  eager: true, query: "?url", import: "default",
});

export function LockedShopConcepts({ category }: { category: Category }) {
  return <>{concepts.map(({ id, name }) => {
    const preview = previews[`./assets/bookku/decorate/locked-concepts/${id}/${category}.webp`];
    if (!preview) return null;
    return <article key={id} className="bk-card bk-product bk-product-locked">
      <h2 className="bk-product-title">{name} {categories[category][1]}</h2>
      <div className="bk-product-locked-art">
        <img className="bk-furniture-art" src={preview} alt="" loading="lazy" />
        <span className="bk-product-lock" aria-hidden="true" />
      </div>
      <p className="bk-product-status">잠김</p>
    </article>;
  })}</>;
}
