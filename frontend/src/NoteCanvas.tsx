import { useEffect, useRef, useState } from "react";
import { fetchJSON } from "./api";

type Pt = { x: number; y: number }; // 百分比坐标（相对内容区）
type Stroke = { points: Pt[] };

// 记号笔涂鸦层：覆盖在语法卡片内容上
// - 默认不拦截触摸（不挡滚动）；点 ✏️ 进入画笔模式（锁定本区域滚动）
// - 坐标存百分比，字体/换行变化后重绘不跑偏
// - 按 tip_id 持久化（同一语法跨日期共享笔记）
export default function NoteCanvas({ tipId }: { tipId: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const currentRef = useRef<Stroke | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [drawing, setDrawing] = useState(false); // 画笔模式
  const [hasNote, setHasNote] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const redraw = () => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const dpr = window.devicePixelRatio || 1;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(250, 204, 21, 0.45)"; // 半透明荧光黄
    ctx.lineWidth = 14;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const drawStroke = (s: Stroke) => {
      if (s.points.length < 1) return;
      ctx.beginPath();
      s.points.forEach((p, i) => {
        const x = (p.x / 100) * w;
        const y = (p.y / 100) * h;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      if (s.points.length === 1) {
        // 单点：画个圆点
        const p = s.points[0];
        ctx.moveTo((p.x / 100) * w + 0.1, (p.y / 100) * h);
        ctx.lineTo((p.x / 100) * w, (p.y / 100) * h);
      }
      ctx.stroke();
    };
    strokesRef.current.forEach(drawStroke);
    if (currentRef.current) drawStroke(currentRef.current);
  };

  // 载入已有笔记
  useEffect(() => {
    setLoaded(false);
    fetchJSON<{ strokes: Stroke[] }>(`/api/notes?tip_id=${tipId}`)
      .then((d) => {
        strokesRef.current = d.strokes ?? [];
        setHasNote(strokesRef.current.length > 0);
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, [tipId]);

  useEffect(() => {
    if (!loaded) return;
    redraw();
    const onResize = () => redraw();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const scheduleSave = () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      fetchJSON("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tip_id: tipId, strokes: strokesRef.current }),
      }).catch(() => {});
      setHasNote(strokesRef.current.length > 0);
    }, 600);
  };

  const toPct = (e: React.PointerEvent): Pt => {
    const wrap = wrapRef.current!;
    const r = wrap.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * 100,
      y: ((e.clientY - r.top) / r.height) * 100,
    };
  };

  const onDown = (e: React.PointerEvent) => {
    if (!drawing) return;
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    currentRef.current = { points: [toPct(e)] };
    redraw();
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drawing || !currentRef.current) return;
    e.preventDefault();
    currentRef.current.points.push(toPct(e));
    redraw();
  };
  const onUp = () => {
    if (!currentRef.current) return;
    strokesRef.current.push(currentRef.current);
    currentRef.current = null;
    redraw();
    scheduleSave();
  };

  const clearAll = () => {
    strokesRef.current = [];
    redraw();
    scheduleSave();
  };

  return (
    <div ref={wrapRef} className="absolute inset-0 pointer-events-none">
      <canvas
        ref={canvasRef}
        className="absolute inset-0"
        style={{
          pointerEvents: drawing ? "auto" : "none",
          touchAction: drawing ? "none" : "auto",
          cursor: drawing ? "crosshair" : "auto",
        }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      />
      {/* 控制按钮（始终可点，不受画布影响） */}
      <div className="absolute bottom-2 right-2 flex gap-1.5 pointer-events-auto">
        {drawing && (
          <button
            onClick={clearAll}
            className="rounded-full bg-white/90 border border-red-200 px-2.5 py-1 text-xs text-red-500 shadow-sm"
          >
            清除
          </button>
        )}
        <button
          onClick={() => setDrawing(!drawing)}
          className={`rounded-full px-2.5 py-1 text-xs shadow-sm border ${
            drawing
              ? "bg-yellow-300 border-yellow-400 text-yellow-900 font-medium"
              : hasNote
                ? "bg-white/90 border-yellow-300 text-yellow-600"
                : "bg-white/90 border-slate-200 text-slate-500"
          }`}
        >
          {drawing ? "✓ 完成" : hasNote ? "✏️ 画笔" : "✏️ 标记"}
        </button>
      </div>
    </div>
  );
}
