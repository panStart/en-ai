import { useEffect, useRef, useState } from "react";
import { fetchJSON } from "./api";

type Hl = {
  text: string;
  color: string;
  start_path: string;
  start_offset: number;
  end_path: string;
  end_offset: number;
};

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

// ---- DOM 路径序列化：记录选区锚点（node 在容器内的子节点索引链） ----
function nodePath(root: Node, node: Node): string {
  const path: number[] = [];
  let cur: Node | null = node;
  while (cur && cur !== root) {
    const parent: Node | null = cur.parentNode;
    if (!parent) break;
    path.unshift(Array.prototype.indexOf.call(parent.childNodes, cur));
    cur = parent;
  }
  return path.join(".");
}

function resolvePath(root: Node, path: string): Node | null {
  if (path === "") return root;
  let cur: Node = root;
  for (const part of path.split(".")) {
    const idx = Number(part);
    const next = cur.childNodes[idx];
    if (!next) return null;
    cur = next;
  }
  return cur;
}

// 恢复高亮：优先用 Range 锚点（跨格式选区精确包裹），旧数据回退文本匹配
function applyHighlights(root: HTMLElement, hls: Hl[]) {
  // 还原旧 mark
  root.querySelectorAll("mark[data-hl]").forEach((m) => {
    const parent: Node | null = m.parentNode;
    while (m.firstChild && parent) parent.insertBefore(m.firstChild, m);
    if (parent) {
      parent.removeChild(m);
      parent.normalize();
    }
  });

  for (const hl of hls) {
    let ok = false;
    // 方案A：Range 锚点（需要路径字段）
    if (hl.start_path && hl.end_path) {
      try {
        const startNode = resolvePath(root, hl.start_path);
        const endNode = resolvePath(root, hl.end_path);
        if (startNode && endNode) {
          const range = document.createRange();
          range.setStart(startNode, hl.start_offset);
          range.setEnd(endNode, hl.end_offset);
          const mark = document.createElement("mark");
          mark.setAttribute("data-hl", "1");
          mark.className = HL_CLS[hl.color] ?? HL_CLS.yellow;
          mark.appendChild(range.extractContents());
          range.insertNode(mark);
          ok = true;
        }
      } catch {
        // 路径失效（DOM 变化）→ 走文本匹配
      }
    }
    // 方案B（回退）：文本匹配（仅单节点内）
    if (!ok && hl.text) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Text | null;
      while ((node = walker.nextNode() as Text | null)) {
        if (node.parentElement?.closest("mark[data-hl]")) continue;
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
          break;
        }
        break;
      }
    }
  }
}

// 划词高亮层：选中文字 → 弹出色条（黄/绿/粉/蓝 + 清除）→ Range 锚点持久化 → 重进自动恢复
export default function HighlightLayer({
  tipId,
  children,
}: {
  tipId: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [highlights, setHighlights] = useState<Hl[]>([]);
  const [picker, setPicker] = useState<{ x: number; y: number; hl: Hl } | null>(null);

  useEffect(() => {
    fetchJSON<{ highlights: Hl[] }>(`/api/highlights?tip_id=${tipId}`)
      .then((d) => setHighlights(d.highlights ?? []))
      .catch(() => setHighlights([]));
  }, [tipId]);

  useEffect(() => {
    if (ref.current) applyHighlights(ref.current, highlights);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlights, tipId]);

  // 选区检测
  const onSelEnd = () => {
    setTimeout(() => {
      const sel = window.getSelection();
      const text = (sel?.toString() ?? "").trim();
      if (!sel || sel.isCollapsed || !text || !ref.current?.contains(sel.anchorNode)) {
        setPicker(null);
        return;
      }
      try {
        const range = sel.getRangeAt(0);
        const hl: Hl = {
          text: text.slice(0, 500),
          color: "yellow",
          start_path: nodePath(ref.current, range.startContainer),
          start_offset: range.startOffset,
          end_path: nodePath(ref.current, range.endContainer),
          end_offset: range.endOffset,
        };
        const rect = range.getBoundingClientRect();
        const box = ref.current.getBoundingClientRect();
        setPicker({
          x: Math.min(Math.max(rect.left - box.left + rect.width / 2, 100), box.width - 100),
          y: rect.bottom - box.top + 6,
          hl,
        });
      } catch {
        setPicker(null);
      }
    }, 150);
  };

  // 该选区是否已有高亮（文本相同即视为同一处）
  const existing = picker ? highlights.find((h) => h.text === picker.hl.text) : null;

  const pick = async (color: string) => {
    if (!picker) return;
    const { hl } = picker;
    if (color === "clear") {
      if (existing) {
        await fetchJSON(
          `/api/highlights?tip_id=${tipId}&text=${encodeURIComponent(hl.text)}`,
          { method: "DELETE" }
        ).catch(() => {});
        setHighlights((hs) => hs.filter((h) => h.text !== hl.text));
      }
    } else {
      const payload = { ...hl, color };
      await fetchJSON("/api/highlights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tip_id: tipId, ...payload }),
      }).catch(() => {});
      setHighlights((hs) => [...hs.filter((h) => h.text !== hl.text), payload]);
    }
    window.getSelection()?.removeAllRanges();
    setPicker(null);
  };

  return (
    <div ref={ref} className="relative" onMouseUp={onSelEnd} onTouchEnd={onSelEnd}>
      {children}

      {/* 浮动色条 */}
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
