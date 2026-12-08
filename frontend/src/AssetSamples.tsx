import cover from "./assets/bookku/sample-bindings/alice-tea-party-cover.webp";
import spine from "./assets/bookku/sample-bindings/alice-tea-party-spine.webp";
import displayShelf from "../../screen/decorate/bookshelf/shared/basic01.webp";
import finishedShelf from "../../screen/decorate/bookshelf/basic02.png";
import sofa from "./assets/bookku/decorate/sofa-basic.webp";
import table from "./assets/bookku/decorate/table-basic.webp";
import wallpaper from "../../screen/decorate/background/basic.png";
import rug from "./assets/bookku/decorate/rug-basic.webp";
import character from "./assets/bookku/decorate/decor-basic.webp";
import awning from "./assets/bookku/room/awning.webp";
import sign from "./assets/bookku/room/sign.webp";
import floor from "./assets/bookku/decorate/catalog/floor-basic.webp";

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

export default function AssetSamples() {
  return <main className="min-h-dvh bg-[#f7f0e5] px-4 py-8 text-[#493127] sm:px-8 sm:py-12">
    <div className="mx-auto max-w-6xl">
      <h1 className="text-3xl font-bold tracking-tight">북카페 이미지 샘플</h1>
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
    </div>
  </main>;
}
