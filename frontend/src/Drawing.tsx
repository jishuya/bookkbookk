import { useEffect, useRef, useState, type PointerEvent, type ChangeEvent } from "react";

import crayonIcon from "./assets/bookku/reading/icons/crayon.png";
import eraserIcon from "./assets/bookku/reading/icons/eraser.png";
import penIcon from "./assets/bookku/reading/icons/pen.png";
import pictureIcon from "./assets/bookku/reading/icons/picture.png";
import stickerIcon from "./assets/bookku/reading/icons/sticker.png";
import trashIcon from "./assets/bookku/reading/icons/trash.png";
import undoIcon from "./assets/bookku/reading/icons/undo.svg";

const colors = [
  ["#986443", "갈색"], ["#ed797d", "분홍"], ["#efa98f", "살구"], ["#ecc628", "노랑"],
  ["#80e4b0", "초록"], ["#61a1f3", "파랑"], ["#b680fa", "보라"], ["#354155", "검정"],
];
const tools = [
  ["pencil", crayonIcon, "크레용"], ["pen", penIcon, "굵은 펜"], ["eraser", eraserIcon, "지우개"],
  ["sticker", stickerIcon, "스티커"],
] as const;
const stickers = [
  ["star", "별"], ["moon", "달"], ["sun", "햇님"], ["cloud", "구름"], ["rainbow", "무지개"],
  ["heart", "하트"], ["blossom", "꽃"], ["sprout", "새싹"], ["clover", "네잎클로버"], ["mushroom", "버섯"],
  ["bear", "곰"], ["rabbit", "토끼"], ["cat", "고양이"], ["puppy", "강아지"], ["butterfly", "나비"],
  ["books", "책"], ["bookmark", "책갈피"], ["coffee", "커피"], ["balloon", "풍선"], ["gift", "선물"],
] as const;
const size = 700;

function crayonPattern(context: CanvasRenderingContext2D, color: string) {
  const grain = document.createElement("canvas");
  grain.width = grain.height = 32;
  const texture = grain.getContext("2d");
  if (!texture) return null;

  texture.fillStyle = color;
  texture.globalAlpha = 0.35;
  texture.fillRect(0, 0, grain.width, grain.height);
  for (let y = 0; y < grain.height; y += 2) {
    for (let x = 0; x < grain.width; x += 2) {
      texture.globalAlpha = Math.random() * 0.8;
      texture.fillRect(x, y, 2, 2);
    }
  }
  return context.createPattern(grain, "repeat");
}

export function Drawing({ initial, onAttach }: { initial?: string; onAttach: (drawing: string | null | undefined) => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const stickerImages = useRef(new Map<string, HTMLImageElement>());
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointer = useRef<number | null>(null);
  const previous = useRef({ x: 0, y: 0 });
  const crayon = useRef<{ color: string; pattern: CanvasPattern | null }>(null);
  const snapshots = useRef<ImageData[]>([]);
  const [history, setHistory] = useState({ index: 0, length: 1 });
  const [color, setColor] = useState(colors[1][0]);
  const [width, setWidth] = useState(10);
  const [tool, setTool] = useState<(typeof tools)[number][0]>("pencil");
  const [sticker, setSticker] = useState<(typeof stickers)[number][0]>(stickers[0][0]);
  const [draft, setDraft] = useState<string | null>();
  const [importing, setImporting] = useState(false);
  const [placingSticker, setPlacingSticker] = useState(false);
  const eraser = tool === "eraser";
  const [loaded, setLoaded] = useState(!initial);
  const [error, setError] = useState("");

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, size, size);
    snapshots.current = [ctx.getImageData(0, 0, size, size)];
    if (!initial) return;
    const image = new Image();
    image.onload = () => {
      ctx.drawImage(image, 0, 0, size, size);
      snapshots.current = [ctx.getImageData(0, 0, size, size)];
      setLoaded(true);
    };
    image.onerror = () => { setError("기존 그림을 불러오지 못했어요."); setLoaded(true); };
    image.src = initial;
    return () => { image.onload = null; image.onerror = null; };
  }, [initial]);

  function position(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * size / rect.width, y: (event.clientY - rect.top) * size / rect.height };
  }

  function line(current: { x: number; y: number }) {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    if (tool === "pencil" && crayon.current?.color !== color) {
      crayon.current = { color, pattern: crayonPattern(ctx, color) };
    }
    ctx.globalCompositeOperation = eraser ? "destination-out" : "source-over";
    ctx.strokeStyle = tool === "pencil" ? crayon.current?.pattern ?? color : color;
    ctx.lineWidth = tool === "pencil" ? width : width * 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(previous.current.x, previous.current.y);
    ctx.lineTo(current.x + 0.01, current.y);
    ctx.stroke();
    previous.current = current;
  }

  function publish(image: ImageData) {
    const hasDrawing = image.data.some((value, index) => index % 4 === 3 && value > 0);
    setDraft(hasDrawing ? canvas.current?.toDataURL("image/png") ?? null : null);
  }

  function commit() {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const image = ctx.getImageData(0, 0, size, size);
    snapshots.current = [...snapshots.current.slice(Math.max(0, history.index - 18), history.index + 1), image];
    setHistory({ index: snapshots.current.length - 1, length: snapshots.current.length });
    publish(image);
  }

  async function placeSticker({ x, y }: { x: number; y: number }) {
    const image = stickerImages.current.get(sticker);
    if (!image) return;
    if (!image.complete || !image.naturalWidth) {
      setPlacingSticker(true);
      try {
        await image.decode();
      } catch {
        setError("스티커를 불러오지 못했어요. 다른 스티커를 골라 주세요.");
        return;
      } finally {
        setPlacingSticker(false);
      }
    }

    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const scale = 100 / Math.max(image.naturalWidth, image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(image, x - width / 2, y - height / 2, width, height);
    ctx.restore();
    setError("");
    commit();
  }

  function restore(index: number) {
    const image = snapshots.current[index];
    if (!image) return;
    canvas.current?.getContext("2d")?.putImageData(image, 0, 0);
    setHistory({ ...history, index });
    publish(image);
  }

  function finish(event: PointerEvent<HTMLCanvasElement>) {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    commit();
  }

  async function importSketch(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setError("");
    if (file.size > 25 * 1024 * 1024) {
      setError("25MB 이하의 이미지 파일을 골라 주세요.");
      return;
    }

    const url = URL.createObjectURL(file);
    setImporting(true);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const ctx = canvas.current?.getContext("2d");
      if (!ctx) return;
      const scale = size / Math.max(image.naturalWidth, image.naturalHeight);
      const imageWidth = image.naturalWidth * scale;
      const imageHeight = image.naturalHeight * scale;
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(image, (size - imageWidth) / 2, (size - imageHeight) / 2, imageWidth, imageHeight);
      commit();
    } catch {
      setError("스케치를 불러오지 못했어요. 다른 이미지를 골라 주세요.");
    } finally {
      URL.revokeObjectURL(url);
      setImporting(false);
    }
  }

  const busy = !loaded || importing || placingSticker;

  return <div className="bk-drawing">
    <div className="bk-drawing-board">
      <canvas ref={canvas} width={size} height={size} aria-label="그림 그리기 도화지"
        onPointerDown={(event) => {
          if (busy || pointer.current !== null || event.button !== 0) return;
          const point = position(event);
          if (tool === "sticker") {
            void placeSticker(point);
            return;
          }
          event.currentTarget.setPointerCapture(event.pointerId);
          pointer.current = event.pointerId;
          previous.current = point;
          line(previous.current);
        }}
        onPointerMove={(event) => { if (pointer.current === event.pointerId) line(position(event)); }}
        onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />
      <div className="bk-drawing-history">
        <button type="button" aria-label="실행 취소" disabled={busy || history.index === 0} onClick={() => restore(history.index - 1)}>
          <img className="bk-drawing-icon" src={undoIcon} alt="" />
        </button>
        <button type="button" aria-label="다시 실행" disabled={busy || history.index + 1 >= history.length} onClick={() => restore(history.index + 1)}>
          <img className="bk-drawing-icon bk-drawing-redo-icon" src={undoIcon} alt="" />
        </button>
      </div>
    </div>
    <div className="bk-colors" role="group" aria-label="펜 색상">
      {colors.map(([item, name]) => <button type="button" key={item} style={{ backgroundColor: item }}
        aria-label={name} aria-pressed={!eraser && tool !== "sticker" && item === color}
        onClick={() => { setColor(item); if (eraser || tool === "sticker") setTool("pencil"); }} />)}
    </div>
    <div className="bk-drawing-tools">
      {tools.map(([value, icon, label]) => <button type="button" key={value} aria-pressed={tool === value} onClick={() => setTool(value)}>
        <img className="bk-drawing-icon" src={icon} alt="" />{label}
      </button>)}
      <label>굵기 <input type="range" min={3} max={45} value={width} onChange={(event) => setWidth(Number(event.target.value))} /></label>
    </div>
    {tool === "sticker" && <section className="bk-sticker-picker" aria-label="스티커 고르기">
      <p>스티커를 고르고 도화지를 눌러 붙여요.</p>
      <div className="bk-sticker-options">
        {stickers.map(([id, name]) => <button type="button" key={id} aria-label={name}
          aria-pressed={sticker === id} disabled={busy} onClick={() => {
            setSticker(id);
            canvas.current?.scrollIntoView({ block: "nearest" });
          }}>
          <img alt="" src={new URL(`./assets/bookku/stickers/${id}.webp`, import.meta.url).href}
            ref={(image) => {
              if (image) stickerImages.current.set(id, image);
              else stickerImages.current.delete(id);
            }} />
        </button>)}
      </div>
    </section>}
    <div className="bk-drawing-file-actions">
      <button type="button" className="action-button action-danger" disabled={busy} onClick={() => { canvas.current?.getContext("2d")?.clearRect(0, 0, size, size); commit(); }}>
        <img className="bk-drawing-icon" src={trashIcon} alt="" /> 전체 지우기
      </button>
      <button type="button" className="action-button" disabled={busy} onClick={() => fileInput.current?.click()}>
        <img className="bk-drawing-icon" src={pictureIcon} alt="" /> {importing ? "불러오는 중…" : "스케치 불러오기"}
      </button>
      <input ref={fileInput} type="file" accept="image/*" aria-label="스케치 파일" hidden onChange={importSketch} />
    </div>
    {error && <p role="alert">{error}</p>}
    <button type="button" className="action-button action-primary" disabled={busy} onClick={() => onAttach(draft)}>
      그림 첨부하기
    </button>
  </div>;
}
