import { useEffect, useRef, useState } from "react";
import { fetchJSON } from "./api";

type Hl = { text: string; color: string };

const COLORS = [
  { key: "yellow", label: "黄", cls: "bg-yellow-300" },
  { key: "green", label: "绿", cls: "bg-green-400" },
  { key: "pink", label: "粉", cls: "bg-pink-400" },
  { key: "blue", label: "蓝", cls: "bg-blue-400" },
];
const HL_CLS: Record<string, string> = {
  yellow: "bg-yellow-200 rounded-sm px-0.5",
  green: "bg-green-200 rounded-sm px-0.5",
  pink: "bg-pink-200 rounded-sm px-0.5",
  blue: "bg-blue-200 rounded-sm px-0.5",
};

// 命令式把高亮文本包成 <mark>（React 不会重渲染已插入的 DOM）
function applyHighlights(root: HTMLElement, hls: Hl[]) {
  // 先还原旧 mark（防重复/防残留）
  root.querySelectorAll("mark[data-hl]").forEach((m) => {
    const parent = m.parentNode!;
    parent.replaceChild(document.createTextNode(m.textContent ?? ""), m);
    parent.normalize();
  });
  for (const hl of hls) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Text | null;
    while ((node = walker.nextNode() as Text | null)) {
      if (node.parentElement?.closest("mark[data-hl]")) continue; // 已高亮的跳过
      const i = node.data.indexOf(hl.text);
      if (i === -1) continue;
      const range = document.createRange();
      range.setStart(node, i);
      range.setEnd(node, i + hl.text.length);
      const mark = document.createElement("mark");
      mark.setAttribute("data-hl", "1");
      mark.className = HL_CLS[hl.color] ?? HL_CLS.yellow;
      try {
        range.surroundContents(mark);
      } catch {
        // 跨节点选区无法包裹，跳过
      }
      break; // 每条高亮只包第一次出现
    }
  }
}

// 划词高亮层：选中文字 → 弹出色条（黄/绿/粉/蓝 + 清除）→ 持久化 → 重进自动恢复
export default function HighlightLayer({
  tipId,
  children,
}: {
  tipId: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [highlights, setHighlights] = useState<Hl[]>([]);
  const [picker, setPicker] = useState<{ x: number; y: number; text: string } | null>(null);

  // 加载该语法的高亮
  useEffect(() => {
    fetchJSON<{ highlights: Hl[] }>(`/api/highlights?tip_id=${tipId}`)
      .then((d) => setHighlights(d.highlights ?? []))
      .catch(() => setHighlights([]));
  }, [tipId]);

  // 应用高亮（数据变化/内容变化时重放）
  useEffect(() => {
    if (ref.current) applyHighlights(ref.current, highlights);
  }, [highlights, tipId, children]);

  // 选区检测（mouseup/touchend 后延迟读 selection）
  const onSelEnd = () => {
    setTimeout(() => {
      const sel = window.getSelection();
      const text = (sel?.toString() ?? "").trim();
      if (!sel || sel.isCollapsed || !text || !ref.current?.contains(sel.anchorNode)) {
        setPicker(null);
        return;
      }
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      const box = ref.current.getBoundingClientRect();
      setPicker({
        x: Math.min(Math.max(rect.left - box.left + rect.width / 2, 90), box.width - 90),
        y: rect.bottom - box.top + 6,
        text: text.slice(0, 500),
      });
    }, 150);
  };

  // 选区对应的文本（在已有高亮里）
  const existing = picker ? highlights.find((h) => h.text === picker.text) : null;

  const pick = async (color: string) => {
    if (!picker) return;
    if (color === "clear") {
      if (existing) {
        await fetchJSON(`/api/highlights?tip_id=${tipId}&text=${encodeURIComponent(picker.text)}`, {
          method: "DELETE",
        }).catch(() => {});
        setHighlights((hs) => hs.filter((h) => h.text !== picker.text));
      }
    } else {
      await fetchJSON("/api/highlights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tip_id: tipId, text: picker.text, color }),
      }).catch(() => {});
      setHighlights((hs) => [
        ...hs.filter((h) => h.text !== picker.text),
        { text: picker.text, color },
      ]);
    }
    window.getSelection()?.removeAllRanges();
    setPicker(null);
  };

  return (
    <div ref={ref} className="relative" onMouseUp={onSelEnd} onTouchEnd={onSelEnd}>
      {children}

      {/* 浮动色条（选中文字后出现） */}
      {picker && (
        <div
          className="absolute z-30 flex items-center gap-1.5 rounded-full bg-white shadow-lg border border-slate-200 px-2.5 py-1.5"
          style={{ left: picker.x, top: picker.y, transform: "translateX(-50%)" }}
          onMouseDown={(e) => e.preventDefault()}
          onTouchStart={(e) => e.preventDefault()}
        >
          {COLORS.map((c) => (
            <button
              key={c.key}
              onClick={() => pick(c.key)}
              title={`高亮${c.label}`}
              className={`w-6 h-6 rounded-full ${c.cls} border-2 ${
                existing?.color === c.key ? "border-slate-600 scale-110" : "border-white shadow"
              }`}
            />
          ))}
          {existing && (
            <button
              onClick={() => pick("clear")}
              title="清除高亮"
              className="w-6 h-6 rounded-full bg-slate-100 border border-slate-300 text-slate-500 text-xs flex items-center justify-center"
            >
              ✕
            </button>
          )}
        </div>
      )}
    </div>
  );
}
