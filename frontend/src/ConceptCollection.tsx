import { Link } from "react-router";
import { type Furniture, useBookku } from "./bookku-data";
import { catalogImage } from "./furniture-images";

const collectionNames: Record<string, string> = {
  emerald: "에메랄드", aladdin: "알라딘", cloud: "콩나물", cookie: "과자",
  forest: "브레멘 음악대의 숲", mermaid: "인어공주의 바닷속 책방", midnight: "한밤중의 북카페",
  petal: "꽃잎 도서관", pinocchio: "피노키오", planet: "어린 왕자의 작은 별",
  rabbit: "토끼와 티파티", rose: "라푼젤의 장미 탑",
};

export function ConceptCollection() {
  const { data } = useBookku();
  const items = data.furniture.filter((item) => item.collection_position != null)
    .sort((a, b) => a.collection_position! - b.collection_position!);
  const collections = new Map<string, Furniture[]>();
  for (const item of items) {
    if (!item.collection) continue;
    const group = collections.get(item.collection) ?? [];
    group.push(item);
    collections.set(item.collection, group);
  }

  const nextItem = items.find((item) => item.collection_position === (data.collection?.nextPosition ?? 1));
  const steps = data.collection?.steps ?? 0;

  return <div className="bk-collection">
    {nextItem && <section className="bk-card bk-collection-next" aria-labelledby="collection-next">
      <div>
        <h2 id="collection-next">다음 가구</h2>
        <strong>{nextItem.name}</strong>
        {data.collection ? <>
          <progress value={steps} max={3} aria-label="다음 가구 진행도" />
          <span>{steps}/3칸</span>
          {data.collection.awardedToday && <p>오늘 가구를 받았어요. 다음 기록은 내일부터 반영돼요.</p>}
        </> : <>
          <progress value={Math.min(data.earnedDays, 10)} max={10} aria-label="에메랄드 해금 출석" />
          <span>누적 출석 {Math.min(data.earnedDays, 10)}/10일</span>
        </>}
      </div>
      <img src={catalogImage(nextItem.id)} alt="" />
    </section>}
    <details className="bk-card bk-collection-rules">
      <summary>가구 받는 방법</summary>
      <p>출석 10일에 에메랄드 러그를 받아요. 다음 날부터 독서 기록을 남기면 하루에 1칸씩, 감상을 남기면 남은 칸을 모두 채워요. 3칸을 채우면 가구를 받아요.</p>
      <p>하루에 가구 하나를 받을 수 있어요. 한 컨셉을 다 모으면 다음 컨셉이 열려요.</p>
    </details>
    {[...collections].map(([collection, furniture], index, all) => {
      const owned = furniture.filter((item) => item.owned).length;
      const active = nextItem?.collection === collection && Boolean(data.collection);
      const title = collectionNames[collection] ?? collection;
      const previous = all[index - 1]?.[0];
      const condition = previous ? `${collectionNames[previous] ?? previous} 가구를 모두 모으면 열려요.` : "누적 출석 10일에 열려요.";
      const gallery = <ul>
        {furniture.map((item) => <li key={item.id} data-owned={item.owned}>
          <img src={catalogImage(item.id, "shop")} alt="" loading="lazy" />
          {item.owned ? <Link to="/decorate" state={{ previewItem: item.id }}>{item.name}</Link> : <span>{item.name}</span>}
          <small>{item.owned ? "보유 중" : item.id === nextItem?.id && active ? "다음 가구" : "잠김"}</small>
        </li>)}
      </ul>;
      return !active && owned === 0 ? <details className="bk-card bk-collection-group" key={collection}>
        <summary>{title} <span>잠김</span></summary>
        <p>{condition}</p>
        {gallery}
      </details> : <section className="bk-card bk-collection-group" key={collection} aria-labelledby={`collection-${collection}`}>
        <header>
          <h2 id={`collection-${collection}`}>{title}</h2>
          <span>{owned}/{furniture.length}</span>
        </header>
        {gallery}
      </section>;
    })}
  </div>;
}
