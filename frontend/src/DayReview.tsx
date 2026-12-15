import { useEffect, useState, useRef } from "react";
import { HiCheck, HiRefresh, HiChatAlt2 } from "react-icons/hi";
import { Markdown } from "./Markdown";
import QuizBox from "./QuizBox";
import NoteCanvas from "./NoteCanvas";
import HighlightLayer from "./HighlightLayer";
import { fetchJSON } from "./api";
import type { Tip } from "./types";
import { LEVEL_CN } from "./types";

type DayReview = {
  tip_id: string;
  tip_title: string;
  push_slot: number;
  result: string;
};
type QuizState = { selected: number; correct: boolean };

export default function DayReview({ date, onlyTipId }: { date: string; onlyTipId?: string }) {
  const [tips, setTips] = useState<Tip[] | null>(null);
  const [reviews, setReviews] = useState<Record<number, "pass" | "fail">>({});
  const [idx, setIdx] = useState(0);
  const [quizMap, setQuizMap] = useState<Record<string, QuizState>>({});
  const [noteDrawing, setNoteDrawing] = useState(false); // 记号笔画笔模式
  const [markSlot, setMarkSlot] = useState<number | null>(null); // 单卡模式下该卡在当天的 slot
  // 触摸手势
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const loadQuiz = (results: Array<{ tip_id: string; selected: number; is_correct: number }>) => {
      const qm: Record<string, QuizState> = {};
      results.forEach((r) => {
        qm[r.tip_id] = { selected: r.selected, correct: !!r.is_correct };
      });
      setQuizMap(qm);
    };

    // 单卡模式：只展示指定语法（记录列表/笔记列表点进来）
    if (onlyTipId) {
      Promise.all([
        fetchJSON<Tip>(`/api/tip-by-id?id=${onlyTipId}`),
        fetchJSON<{ date: string; tips: Tip[] }>(`/api/daily?date=${date}`),
        fetchJSON<{ date: string; reviews: DayReview[] }>(`/api/day-reviews?date=${date}`),
        fetchJSON<{ results: Array<{ tip_id: string; selected: number; is_correct: number }> }>(
          `/api/quiz-results?date=${date}`
        ),
      ]).then(([tip, d, rv, q]) => {
        setTips([tip]);
        setIdx(0);
        // 该卡在当天 5 条中的位置（决定标记写哪个 slot；不在当天则为 null → 隐藏标记按钮）
        const slot = d.tips.findIndex((t) => t.id === onlyTipId);
        setMarkSlot(slot >= 0 ? slot : null);
        const map: Record<number, "pass" | "fail"> = {};
        rv.reviews.forEach((r) => {
          map[r.push_slot] = r.result as "pass" | "fail";
        });
        // 单卡组件内 idx 恒为 0，把该卡已有标记映射到 key 0
        setReviews(slot >= 0 && map[slot] ? { 0: map[slot] } : {});
        loadQuiz(q.results);
      });
      return;
    }

    // 整天模式
    Promise.all([
      fetchJSON<{ date: string; tips: Tip[] }>(`/api/daily?date=${date}`),
      fetchJSON<{ date: string; reviews: DayReview[] }>(`/api/day-reviews?date=${date}`),
      fetchJSON<{ results: Array<{ tip_id: string; selected: number; is_correct: number }> }>(
        `/api/quiz-results?date=${date}`
      ),
    ]).then(([d, rv, q]) => {
      setTips(d.tips);
      setIdx(0);
      setMarkSlot(null);
      const map: Record<number, "pass" | "fail"> = {};
      rv.reviews.forEach((r) => {
        map[r.push_slot] = r.result as "pass" | "fail";
      });
      setReviews(map);
      loadQuiz(q.results);
    });
  }, [date, onlyTipId]);

  // 标记：未标记过的卡片标记后自动切下一条（像首页一样）；已标记的只覆盖状态、不切
  const review = async (result: "pass" | "fail") => {
    if (!tips) return;
    const tip = tips[idx];
    if (!tip) return;
    const slot = onlyTipId ? (markSlot ?? 0) : idx;
    const wasMarked = idx in reviews;
    setReviews((prev) => ({ ...prev, [idx]: result }));
    await fetchJSON("/api/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tip_id: tip.id,
        tip_title: tip.title,
        push_date: date,
        push_slot: slot,
        result,
      }),
    });
    // 整天模式：未标记过的 → 自动跳下一条；已标记的 → 停留。单卡模式不跳转
    if (!wasMarked && !onlyTipId) {
      setTimeout(() => setIdx((i) => i + 1), 500);
    }
  };

  if (!tips) {
    return (
      <div className="mx-auto max-w-md px-4 py-10 pb-24">
        <div className="rounded-2xl bg-white p-6 shadow-sm animate-pulse">
          <div className="h-4 w-16 bg-slate-200 rounded mb-3"></div>
          <div className="h-6 w-3/4 bg-slate-200 rounded mb-4"></div>
          <div className="h-3 w-full bg-slate-100 rounded mb-2"></div>
          <div className="h-3 w-5/6 bg-slate-100 rounded"></div>
        </div>
      </div>
    );
  }

  if (tips.length === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-10 pb-24">
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
          <p className="text-slate-500 text-sm">该日期无学习内容</p>
        </div>
      </div>
    );
  }

  if (idx >= tips.length) {
    const passCount = Object.values(reviews).filter((v) => v === "pass").length;
    const failCount = Object.values(reviews).filter((v) => v === "fail").length;
    return (
      <div className="mx-auto max-w-md px-4 py-10 pb-24">
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
          <div className="text-5xl mb-4">✓</div>
          <p className="text-slate-700 font-bold text-lg">{date} 回顾完毕</p>
          <div className="flex justify-center gap-6 mt-3 text-sm">
            <span className="text-emerald-600">✓ 通过 {passCount}</span>
            <span className="text-amber-600">↻ 复习 {failCount}</span>
          </div>
          <button
            onClick={() => setIdx(0)}
            className="w-full rounded-lg bg-indigo-500 py-3 mt-6 text-sm font-medium text-white hover:bg-indigo-600 transition-colors"
          >
            ↻ 重新查看
          </button>
        </div>
      </div>
    );
  }

  const tip = tips[idx];
  const currentReview = reviews[idx];

  // 触摸手势：左右滑动切换
  const onTouchStart = (e: React.TouchEvent) => {
    if (noteDrawing) return; // 画笔模式：滑动是画线，不触发切卡
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart.current || noteDrawing) return;
    const dx = e.changedTouches[0].clientX - touchStart.current.x;
    const dy = e.changedTouches[0].clientY - touchStart.current.y;
    // 水平滑动距离 > 50 且大于垂直滑动（避免误触发上下滚动）
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      if (dx > 0) {
        setIdx((i) => Math.max(i - 1, 0)); // 右滑 = 上一个
      } else {
        setIdx((i) => i + 1); // 左滑 = 下一个
      }
    }
    touchStart.current = null;
  };

  return (
    <div className="mx-auto max-w-md px-4 py-5 pb-28">
      {/* 进度指示（置顶 sticky；单卡模式隐藏） */}
      {!onlyTipId && (
      <div className="sticky top-0 z-10 -mx-4 px-4 bg-slate-50 pt-3 pb-3 mb-4">
        <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
          <span>{date} · 回顾</span>
          <span>{idx + 1} / {tips.length}</span>
        </div>
        <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
          <div
            className="h-full bg-indigo-500 transition-all duration-300"
            style={{ width: `${((idx + 1) / tips.length) * 100}%` }}
          />
        </div>
      </div>
      )}

      {/* 语法卡（支持左右滑动切换） */}
      <div
        className="rounded-2xl bg-white shadow-md overflow-hidden"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <div className="px-5 pt-4 flex items-center justify-between">
          <span className="inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-600">
            {tip.level} · {LEVEL_CN[tip.level]?.cn ?? tip.level}
          </span>
          <span className="text-xs text-slate-400">第 {idx + 1} 条</span>
        </div>
        <h3 className="px-5 pt-2 text-xl font-bold text-slate-800">{tip.title}</h3>
        <div className="relative px-5 py-4">
          {/* 划词高亮层（选中文字 → 色条上色） */}
          <HighlightLayer tipId={tip.id}>
            <Markdown>{tip.content}</Markdown>
          </HighlightLayer>
          {/* 记号笔涂鸦层 */}
          <NoteCanvas tipId={tip.id} drawing={noteDrawing} setDrawing={setNoteDrawing} />
        </div>
        {/* 语法测验 */}
        <div className="px-5 pb-4">
          <QuizBox
            tip={tip}
            date={date}
            initial={quizMap[tip.id] ?? null}
            onResult={(tipId, selected, correct) =>
              setQuizMap((m) => ({ ...m, [tipId]: { selected, correct } }))
            }
          />
        </div>
      </div>

      {/* 底部悬浮操作区：复习 | 通过 | 记号笔 三按钮 */}
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-20 flex gap-6 items-center">
        {(!onlyTipId || markSlot !== null) && (
          <>
            <button
              onClick={() => review("fail")}
              className={`flex flex-col items-center justify-center w-14 h-14 rounded-full shadow-lg transition-all active:scale-90 ${
                currentReview === "fail"
                  ? "bg-amber-500 text-white scale-110"
                  : "bg-white text-amber-500 border-2 border-amber-200"
              }`}
            >
              <HiRefresh className="text-2xl" />
            </button>
            <button
              onClick={() => review("pass")}
              className={`flex flex-col items-center justify-center w-14 h-14 rounded-full shadow-lg transition-all active:scale-90 ${
                currentReview === "pass"
                  ? "bg-emerald-500 text-white scale-110"
                  : "bg-white text-emerald-500 border-2 border-emerald-200"
              }`}
            >
              <HiCheck className="text-2xl" />
            </button>
          </>
        )}
        {/* 记号笔开关（始终显示） */}
        <button
          onClick={() => setNoteDrawing(!noteDrawing)}
          title="记号笔"
          className={`w-14 h-14 rounded-full shadow-lg flex items-center justify-center text-xl transition-all active:scale-90 border-2 ${
            noteDrawing
              ? "bg-yellow-300 border-yellow-400 text-yellow-900 scale-110"
              : "bg-white border-yellow-200 text-yellow-500"
          }`}
        >
          ✏️
        </button>
        {/* AI 助手入口（与操作按钮同排，带当前卡片 id 供默认选项定位） */}
        <a
          href={`/assistant?tip=${tip.id}`}
          title="AI 学习助手"
          aria-label="AI 学习助手"
          className="flex flex-col items-center justify-center w-14 h-14 rounded-full shadow-lg transition-all active:scale-90 bg-indigo-600 text-white hover:bg-indigo-700"
        >
          <HiChatAlt2 className="text-2xl" />
        </a>
      </div>
    </div>
  );
}
