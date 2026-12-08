import { useEffect } from "react";
import cover from "../../design/concepts/cloud/cloud-book-cover.webp";
import spine from "../../design/concepts/cloud/cloud-book-spine.webp";
import displayShelf from "./assets/bookku/decorate/catalog/basic/shelf-basic/shelf-basic-room.webp";
import finishedShelf from "./assets/bookku/decorate/catalog/basic/shelf-basic/shelf-basic-finished.png";
import sofa from "./assets/bookku/decorate/catalog/basic/sofa-basic/sofa-basic-room.webp";
import table from "./assets/bookku/decorate/catalog/basic/table-basic/table-basic-room.webp";
import wallpaper from "./assets/bookku/decorate/catalog/basic/wall-basic/wall-basic-room.png";
import rug from "./assets/bookku/decorate/catalog/basic/rug-basic/rug-basic-room.webp";
import character from "./assets/bookku/decorate/catalog/basic/decor-basic/decor-basic-room.webp";
import awning from "./assets/bookku/decorate/catalog/basic/awning-basic/awning-basic-room.webp";
import sign from "./assets/bookku/decorate/catalog/basic/signboard-basic/signboard-basic-room.webp";
import floor from "./assets/bookku/decorate/catalog/basic/floor-basic/floor-basic-room.webp";
import { categories, type Category, type Furniture } from "./bookku-data";
import { shopFurnitureImage } from "./furniture-images";
import hiddenShopSamples from "./hidden-shop-samples.json";

const samples = [
  { name: "책표지", src: cover, width: 400, height: 536 },
  { name: "책등", src: spine, width: 83, height: 540 },
  { name: "대표책장", src: displayShelf, width: 1199, height: 1312 },
  { name: "완독책장", src: finishedShelf, width: 1199, height: 1312 },
  { name: "소파", src: sofa, width: 480, height: 447 },
  { name: "테이블", src: table, width: 480, height: 390 },
  { name: "벽지", src: wallpaper, width: 1049, height: 1500 },
  { name: "러그", src: rug, width: 480, height: 278 },
  { name: "캐릭터", src: character, width: 375, height: 480 },
  { name: "어닝", src: awning, width: 900, height: 276 },
  { name: "간판", src: sign, width: 650, height: 244 },
  { name: "바닥", src: floor, width: 274, height: 187 },
];

const hiddenItems = hiddenShopSamples as Omit<Furniture, "owned">[];
const hiddenCategories = (Object.keys(categories) as Category[]).map((category) => ({
  category,
  name: categories[category][1],
  items: hiddenItems.filter((item) => item.category === category),
})).filter(({ items }) => items.length > 0);

export default function AssetSamples() {
  useEffect(() => {
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, []);

  return <main className="min-h-dvh bg-[#f7f0e5] px-4 py-8 text-[#493127] sm:px-8 sm:py-12">
    <div className="mx-auto max-w-6xl">
      <h1 className="text-3xl font-bold tracking-tight">북카페 이미지 샘플</h1>
      <a href="#hidden-shop" className="mt-3 inline-block font-semibold underline">상점 숨김 아이템 {hiddenItems.length}개 보기</a>
      <p className="mt-2 text-sm text-[#6d5244]">원본 캔버스 크기는 가로 × 세로 px입니다.</p>
      <ul className="mt-6 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {samples.map(({ name, src, width, height }) => <li key={name} className="rounded-xl border border-[#e0cdb7] bg-[#fffaf4] p-3">
          <figure>
            <a href={src} aria-label={`${name} 원본 이미지 열기`} className="grid h-38 place-items-center rounded-lg bg-white p-3 sm:h-48">
              <img src={src} alt={name} width={width} height={height} className="h-full min-h-0 w-full min-w-0 object-contain" />
            </a>
            <figcaption className="mt-3">
              <h2 className="font-bold">{name}</h2>
              <p className="text-sm text-[#6d5244] tabular-nums">{width} × {height} px</p>
            </figcaption>
          </figure>
        </li>)}
      </ul>
      <section id="hidden-shop" className="mt-12 scroll-mt-4" aria-labelledby="hidden-shop-title">
        <h2 id="hidden-shop-title" className="text-2xl font-bold">상점 숨김 아이템</h2>
        <nav aria-label="숨김 아이템 카테고리" className="mt-4 flex flex-wrap gap-2">
          {hiddenCategories.map(({ category, name, items }) => <a key={category} href={`#hidden-${category}`}
            className="rounded-full border border-[#d9c3ab] bg-[#fffaf4] px-3 py-1.5 text-sm font-semibold">
            {name} <span className="tabular-nums">{items.length}</span>
          </a>)}
        </nav>
        {hiddenCategories.map(({ category, name, items }) => <section key={category} id={`hidden-${category}`} className="mt-8 scroll-mt-4">
          <h3 className="text-xl font-bold">{name}</h3>
          <ul className="mt-3 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((item) => {
              const src = shopFurnitureImage(item.id);
              return <li key={item.id} className="rounded-xl border border-[#e0cdb7] bg-[#fffaf4] p-3">
                {src ? <a href={src} aria-label={`${item.name} 원본 이미지 열기`}
                  className="grid h-36 place-items-center rounded-lg bg-white p-3 sm:h-44">
                  <img src={src} alt="" loading="lazy" className="h-full min-h-0 w-full min-w-0 object-contain" />
                </a> : <div className="grid h-36 place-items-center rounded-lg bg-white p-3 text-center text-sm sm:h-44">
                  {item.id === "ornament-none" ? "소품 미배치" : <>
                    <span aria-hidden="true" className="h-16 w-full rounded-md" style={{ backgroundColor: item.color }} />
                    <span>등록된 이미지 없음</span>
                  </>}
                </div>}
                <h4 className="mt-2 font-bold">{item.name}</h4>
                <p className="text-sm text-[#6d5244]">{item.attendance_required ? `누적 출석 ${item.attendance_required}일 보상` : `${item.price}코인`}</p>
                <code className="block text-xs break-all text-[#6d5244]">{item.id}</code>
              </li>;
            })}
          </ul>
        </section>)}
      </section>
    </div>
  </main>;
}
