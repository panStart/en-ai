import { useEffect, useRef, useState } from "react";
import { HiCheck, HiReply, HiTrash } from "react-icons/hi";
import { fetchJSON } from "./api";

type Pt = { x: number; y: number }; // 百分比坐标（相对内容区）
type Stroke = { points: Pt[]; w?: number }; // w=线宽（旧数据无 w 用默认）

const WIDTHS = [8, 14, 22]; // 三档线宽：细 / 中 / 粗

// 记号笔涂鸦层：
// - 右侧悬浮 ✏️ 开关；点开进入画笔模式，底部弹出操作栏（清除/撤回/完成 + 三档线宽）
// - 画笔模式锁定本区域滚动，完成退出恢复
// - 坐标存百分比，按 tip_id 持久化（同一语法跨日期共享）
type Props = { tipId: string; drawing: boolean; setDrawing: (v: boolean) => void };

export default function NoteCanvas({ tipId, drawing, setDrawing }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const currentRef = useRef<Stroke | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [lineWidth, setLineWidth] = useState(WIDTHS[1]); // 当前档位（中）
  const [loaded, setLoaded] = useState(false);
  const [strokeCount, setStrokeCount] = useState(0); // 触发按钮态刷新
  const twoFingerY = useRef<number | null>(null); // 双指滚动：记录双指中心 Y
  // 右侧滚动滑块（画笔模式下显示，拖动=滚动页面，避免与画线误触）
  const trackRef = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState({ top: 0, height: 40 }); // 滑块位置与高度（px）
  const draggingRef = useRef(false);

  const getScroller = (): HTMLElement | null =>
    (wrapRef.current?.closest("main") as HTMLElement) ?? null;

  // 根据滚动位置更新滑块
  const syncThumb = () => {
    const main = getScroller();
    const track = trackRef.current;
    if (!main || !track) return;
    const trackH = track.clientHeight;
    const maxScroll = main.scrollHeight - main.clientHeight;
    if (maxScroll <= 0) {
      setThumb({ top: 0, height: trackH });
      return;
    }
    const ratio = main.scrollTop / maxScroll;
    const h = Math.max(36, (main.clientHeight / main.scrollHeight) * trackH);
    setThumb({ top: ratio * (trackH - h), height: h });
  };

  // 画笔模式开启时：同步滑块 + 监听页面滚动
  useEffect(() => {
    if (!drawing) return;
    syncThumb();
    const main = getScroller();
    main?.addEventListener("scroll", syncThumb);
    window.addEventListener("resize", syncThumb);
    return () => {
      main?.removeEventListener("scroll", syncThumb);
      window.removeEventListener("resize", syncThumb);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing, loaded]);

  // 拖动滑块 → 反算滚动位置
  const onThumbDown = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    draggingRef.current = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onThumbMove = (e: React.PointerEvent) => {
    if (!draggingRef.current) return;
    const main = getScroller();
    const track = trackRef.current;
    if (!main || !track) return;
    const rect = track.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const trackH = track.clientHeight;
    const maxScroll = main.scrollHeight - main.clientHeight;
    const ratio = Math.min(1, Math.max(0, (y - thumb.height / 2) / (trackH - thumb.height)));
    main.scrollTop = ratio * maxScroll;
  };
  const onThumbUp = () => {
    draggingRef.current = false;
  };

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
    if (!drawing || !e.isPrimary) return; // 双指时第二触点不画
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

  // 双指滚动：画笔模式下两指上下滑 = 滚动页面（单指=画线，绘画 App 标准手势）
  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      currentRef.current = null; // 双指出现时中断当前笔画
      twoFingerY.current = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      redraw();
    }
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (twoFingerY.current === null || e.touches.length < 2) return;
    e.preventDefault();
    const y = (e.touches[0].clientY + e.touches[1].clientY) / 2;
    const main = (e.currentTarget as HTMLElement).closest("main");
    if (main) main.scrollTop -= y - twoFingerY.current;
    twoFingerY.current = y;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) twoFingerY.current = null;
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
      {/* 右侧滚动滑块（画笔模式下显示，z 高于画布，拖动只滚动不画线） */}
      {drawing && (
        <div
          ref={trackRef}
          className="absolute right-0.5 top-1 bottom-1 w-5 z-30 pointer-events-auto flex justify-center touch-none"
        >
          <div className="w-1 rounded-full bg-slate-200/60 h-full relative">
            <div
              onPointerDown={onThumbDown}
              onPointerMove={onThumbMove}
              onPointerUp={onThumbUp}
              onPointerCancel={onThumbUp}
              className="absolute left-1/2 -translate-x-1/2 w-2 rounded-full bg-slate-500/80 shadow touch-none"
              style={{ top: thumb.top, height: thumb.height }}
            />
          </div>
        </div>
      )}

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
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
        />
      </div>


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
          {/* 撤回 / 清除 / 完成（纯 icon） */}
          <button
            onClick={undo}
            disabled={strokeCount === 0}
            title="撤回"
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-30"
          >
            <HiReply className="text-lg" />
          </button>
          <button
            onClick={clearAll}
            disabled={strokeCount === 0}
            title="清除"
            className="w-9 h-9 rounded-full flex items-center justify-center text-red-500 hover:bg-red-50 disabled:opacity-30"
          >
            <HiTrash className="text-lg" />
          </button>
          <button
            onClick={finish}
            title="完成"
            className="w-9 h-9 rounded-full flex items-center justify-center bg-yellow-300 text-yellow-900 hover:bg-yellow-400"
          >
            <HiCheck className="text-lg" />
          </button>
        </div>
      )}
    </>
  );
}
