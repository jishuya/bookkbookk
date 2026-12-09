import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export function MediaCarousel({ slides, trackClassName, revealSlide }: {
  slides: { label: string; content: ReactNode }[];
  trackClassName: string;
  revealSlide?: { index: number };
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (track && revealSlide) {
      track.scrollTo({ left: revealSlide.index * track.clientWidth, behavior: "instant" });
    }
  }, [revealSlide]);

  return <>
    <div ref={trackRef} className={`bk-media-carousel-track ${trackClassName}`}
      onScroll={({ currentTarget }) => setCurrent(Math.round(currentTarget.scrollLeft / currentTarget.clientWidth))}>
      {slides.map(({ label, content }) => <div key={label} className="bk-media-carousel-slide">{content}</div>)}
    </div>
    {slides.length > 1 && <div className="bk-review-attachment-pages" role="group" aria-label="첨부 이미지 선택">
      {slides.map(({ label }, index) => <button key={label} type="button"
        aria-label={label + " 보기"} aria-pressed={current === index} onClick={() => {
          const track = trackRef.current;
          if (track) track.scrollTo({ left: index * track.clientWidth });
        }} />)}
    </div>}
  </>;
}
