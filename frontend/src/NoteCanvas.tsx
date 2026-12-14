import { useEffect, useRef, useState } from "react";
import { fetchJSON } from "./api";

type Pt = { x: number; y: number }; // 百分比坐标（相对内容区）
type Stroke = { points: Pt[]; w?: number }; // w=线宽（旧数据无 w 用默认）

const WIDTHS = [8, 14, 22]; // 三档线宽：细 / 中 / 粗

// 记号笔涂鸦层：
// - 右侧悬浮 ✏️ 开关；点开进入画笔模式，底部弹出操作栏（清除/撤回/完成 + 三档线宽）
// - 画笔模式锁定本区域滚动，完成退出恢复
// - 坐标存百分比，按 tip_id 持久化（同一语法跨日期共享）
export default function NoteCanvas({ tipId }: { tipId: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const currentRef = useRef<Stroke | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [drawing, setDrawing] = useState(false); // 画笔模式
  const [lineWidth, setLineWidth] = useState(WIDTHS[1]); // 当前档位（中）
  const [hasNote, setHasNote] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [strokeCount, setStrokeCount] = useState(0); // 触发按钮态刷新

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
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const drawStroke = (s: Stroke) => {
      if (s.points.length < 1) return;
      ctx.lineWidth = s.w ?? 14;
      ctx.beginPath();
      s.points.forEach((p, i) => {
        const x = (p.x / 100) * w;
        const y = (p.y / 100) * h;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      if (s.points.length === 1) {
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
        setStrokeCount(strokesRef.current.length);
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
      setStrokeCount(strokesRef.current.length);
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
    currentRef.current = { points: [toPct(e)], w: lineWidth };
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

  // 撤回：去掉最后一笔
  const undo = () => {
    strokesRef.current.pop();
    setStrokeCount(strokesRef.current.length);
    redraw();
    scheduleSave();
  };

  // 清除：全部抹掉
  const clearAll = () => {
    strokesRef.current = [];
    setStrokeCount(0);
    redraw();
    scheduleSave();
  };

  // 完成：退出画笔模式
  const finish = () => setDrawing(false);

  return (
    <>
      {/* 涂鸦画布（覆盖内容区） */}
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
      </div>

      {/* 右侧悬浮开关（始终可见） */}
      <button
        onClick={() => setDrawing(!drawing)}
        className={`absolute right-1 top-2 z-10 rounded-full w-8 h-8 shadow-md border flex items-center justify-center text-sm pointer-events-auto ${
          drawing
            ? "bg-yellow-300 border-yellow-400"
            : hasNote
              ? "bg-white border-yellow-300"
              : "bg-white border-slate-200 text-slate-500"
        }`}
        title={drawing ? "完成标记" : "标记"}
      >
        ✏️
      </button>

      {/* 底部操作栏（画笔模式时悬浮显示） */}
      {drawing && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1 rounded-full bg-white shadow-lg border border-slate-200 px-2 py-1.5">
          {/* 三档线宽 */}
          {WIDTHS.map((w) => (
            <button
              key={w}
              onClick={() => setLineWidth(w)}
              className={`w-9 h-9 rounded-full flex items-center justify-center ${
                lineWidth === w ? "bg-yellow-100" : "hover:bg-slate-50"
              }`}
              title={`线宽 ${w}px`}
            >
              <span
                className="rounded-full bg-yellow-500 block"
                style={{ width: w * 0.7, height: w * 0.7, opacity: lineWidth === w ? 1 : 0.45 }}
              />
            </button>
          ))}
          <div className="w-px h-6 bg-slate-200 mx-0.5" />
          {/* 撤回 */}
          <button
            onClick={undo}
            disabled={strokeCount === 0}
            className="px-3 h-9 rounded-full text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-30"
          >
            ↶ 撤回
          </button>
          {/* 清除 */}
          <button
            onClick={clearAll}
            disabled={strokeCount === 0}
            className="px-3 h-9 rounded-full text-sm text-red-500 hover:bg-red-50 disabled:opacity-30"
          >
            清除
          </button>
          {/* 完成 */}
          <button
            onClick={finish}
            className="px-4 h-9 rounded-full text-sm font-medium bg-yellow-300 text-yellow-900 hover:bg-yellow-400"
          >
            完成
          </button>
        </div>
      )}
    </>
  );
}
