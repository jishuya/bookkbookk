import { useEffect, useRef, useState, type PointerEvent } from "react";

const colors = ["#ec634f", "#ffb64c", "#f5d44c", "#69a650", "#489fc7", "#9979bb", "#563a29"];
const size = 700;

export function Drawing({ initial, onChange }: { initial?: string; onChange: (drawing: string | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointer = useRef<number | null>(null);
  const previous = useRef({ x: 0, y: 0 });
  const snapshots = useRef<ImageData[]>([]);
  const [history, setHistory] = useState({ index: 0, length: 1 });
  const [color, setColor] = useState(colors[0]);
  const [width, setWidth] = useState(10);
  const [eraser, setEraser] = useState(false);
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
    ctx.globalCompositeOperation = eraser ? "destination-out" : "source-over";
    ctx.strokeStyle = color;
    ctx.lineWidth = eraser ? width * 2 : width;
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
    onChange(hasDrawing ? canvas.current?.toDataURL("image/png") ?? null : null);
  }

  function commit() {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const image = ctx.getImageData(0, 0, size, size);
    snapshots.current = [...snapshots.current.slice(Math.max(0, history.index - 18), history.index + 1), image];
    setHistory({ index: snapshots.current.length - 1, length: snapshots.current.length });
    publish(image);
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

  return <div className="bk-drawing">
    <canvas ref={canvas} width={size} height={size} aria-label="그림 그리기 도화지"
      onPointerDown={(event) => {
        if (!loaded || pointer.current !== null || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pointer.current = event.pointerId;
        previous.current = position(event);
        line(previous.current);
      }}
      onPointerMove={(event) => { if (pointer.current === event.pointerId) line(position(event)); }}
      onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />
    <div className="bk-colors" aria-label="펜 색상">{colors.map((item, index) => <button type="button" key={item} style={{ backgroundColor: item }}
      aria-label={["빨강", "주황", "노랑", "초록", "파랑", "보라", "갈색"][index]} aria-pressed={!eraser && item === color} onClick={() => { setColor(item); setEraser(false); }} />)}</div>
    <div className="bk-drawing-tools">
      <button type="button" className="bk-chip" aria-pressed={!eraser} onClick={() => setEraser(false)}>✏️ 펜</button>
      <button type="button" className="bk-chip" aria-pressed={eraser} onClick={() => setEraser(true)}>지우개</button>
      <label>굵기 <input type="range" min={3} max={45} value={width} onChange={(event) => setWidth(Number(event.target.value))} /></label>
      <button type="button" className="bk-chip" disabled={!loaded || history.index === 0} onClick={() => restore(history.index - 1)}>↶ 실행 취소</button>
      <button type="button" className="bk-chip" disabled={!loaded || history.index + 1 >= history.length} onClick={() => restore(history.index + 1)}>↷ 다시 실행</button>
      <button type="button" className="bk-chip" disabled={!loaded} onClick={() => { canvas.current?.getContext("2d")?.clearRect(0, 0, size, size); commit(); }}>전체 지우기</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </div>;
}
