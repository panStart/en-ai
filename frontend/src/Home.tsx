import { useEffect, useState, useRef } from "react";
import { HiCheck, HiRefresh, HiChatAlt2 } from "react-icons/hi";
import { Markdown } from "./Markdown";
import QuizBox from "./QuizBox";
import NoteCanvas from "./NoteCanvas";
import HighlightLayer from "./HighlightLayer";
import { fetchJSON } from "./api";
import type { Tip } from "./types";
import { LEVEL_CN } from "./types";

type DailyData = { date: string; tips: Tip[] };
type ReviewRecord = { tip_id: string; push_date: string; push_slot: number; result: string };
type QuizState = { selected: number; correct: boolean };

export default function Home() {
  const [data, setData] = useState<DailyData | null>(null);
  const [idx, setIdx] = useState(0);
  const [reviews, setReviews] = useState<Record<number, "pass" | "fail">>({});
  const [reviewMode, setReviewMode] = useState(false);
  const [quizMap, setQuizMap] = useState<Record<string, QuizState>>({});
  const [noteDrawing, setNoteDrawing] = useState(false); // 记号笔画笔模式
  const [reviewTips, setReviewTips] = useState<Tip[]>([]); // 今日待复习（cron 推的最多3条）
  const [reviewPhase, setReviewPhase] = useState(false); // 复习阶段（5条新学完后）
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    Promise.all([
      fetchJSON<DailyData>("/api/daily"),
      fetchJSON<{ date: string; currentIndex: number }>("/api/progress"),
      fetchJSON<{ records: ReviewRecord[] }>("/api/reviews?limit=200"),
    ]).then(([d, p, rv]) => {
      setData(d);
      setIdx(Math.min(p.currentIndex, d.tips.length));
      // 今日复习队列（cron 推送的最多 3 条）
      fetchJSON<{ tips: Tip[] }>("/api/review-today")
        .then((r) => setReviewTips(r.tips))
        .catch(() => {});
      const map: Record<number, "pass" | "fail"> = {};
      rv.records
        .filter((r) => r.push_date === d.date)
        .forEach((r) => {
          map[r.push_slot] = r.result as "pass" | "fail";
        });
      setReviews(map);
      // 恢复当天答题状态
      fetchJSON<{ results: Array<{ tip_id: string; selected: number; is_correct: number }> }>(
        `/api/quiz-results?date=${d.date}`
      ).then((q) => {
        const m: Record<string, QuizState> = {};
        q.results.forEach((r) => {
          m[r.tip_id] = { selected: r.selected, correct: !!r.is_correct };
        });
        setQuizMap(m);
      });
    });
  }, []);

  // 点通过/复习：记录状态。正常模式自动切下一条，回顾模式不切
  // 复习阶段（reviewPhase）：写 slot 5+，标记后一律自动跳下一条
  const review = async (result: "pass" | "fail") => {
    if (!data) return;
    const tip = reviewPhase ? reviewTips[idx] : data.tips[idx];
    if (!tip) return;
    const slot = reviewPhase ? 5 + idx : idx;
    setReviews((prev) => ({ ...prev, [idx]: result }));
    await fetchJSON("/api/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tip_id: tip.id,
        tip_title: tip.title,
        push_date: data.date,
        push_slot: slot,
        result,
      }),
    });
    // 复习阶段/正常学习：自动切下一条；回顾模式：不切
    if (reviewPhase || !reviewMode) {
      setTimeout(() => setIdx((i) => i + 1), 500);
    }
  };

  const goNext = () => setIdx((i) => Math.min(i + 1, data!.tips.length));
  const goPrev = () => setIdx((i) => Math.max(i - 1, 0));

  // 触摸手势：回顾模式下左右滑动切换
  const onTouchStart = (e: React.TouchEvent) => {
    if (noteDrawing) return; // 画笔模式：滑动是画线，不触发切卡
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart.current || !reviewMode || noteDrawing) return;
    const dx = e.changedTouches[0].clientX - touchStart.current.x;
    const dy = e.changedTouches[0].clientY - touchStart.current.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      if (dx > 0) goPrev();
      else goNext();
    }
    touchStart.current = null;
  };

  if (!data) {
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

  // 复习阶段完成页
  if (reviewPhase && idx >= reviewTips.length) {
    return (
      <div className="mx-auto max-w-md px-4 pb-28">
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
          <div className="text-5xl mb-4">🎉</div>
          <p className="text-slate-700 font-bold text-lg">今日学习全部完成</p>
          <p className="text-slate-400 text-sm mt-2">
            新学 {data.tips.length} 条 + 复习 {reviewTips.length} 条 · {data.date}
          </p>
          <p className="text-slate-400 text-xs mt-4 mb-6">明天继续，由简到难递进</p>
          <button
            onClick={() => { setIdx(0); setReviewPhase(true); setReviews({}); }}
            className="w-full rounded-lg bg-indigo-500 py-3 text-sm font-medium text-white hover:bg-indigo-600 transition-colors"
          >
            ↻ 再复习一遍
          </button>
        </div>
      </div>
    );
  }

  // 新语法学完 → 复习入口（仅当天有待复习且还没进复习阶段）
  if (!reviewPhase && !reviewMode && idx >= data.tips.length && reviewTips.length > 0) {
    return (
      <div className="mx-auto max-w-md px-4 pb-28">
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
          <div className="text-5xl mb-4">📖</div>
          <p className="text-slate-700 font-bold text-lg">新语法学完了！</p>
          <p className="text-slate-400 text-sm mt-2">
            还有 <span className="text-amber-500 font-bold">{reviewTips.length}</span> 条待复习
          </p>
          <p className="text-slate-400 text-xs mt-2 mb-6">复习队列轮转：今日未推到的会在后续日期推送</p>
          <button
            onClick={() => { setIdx(0); setReviewPhase(true); setReviews({}); }}
            className="w-full rounded-lg bg-amber-500 py-3 text-sm font-medium text-white hover:bg-amber-600 transition-colors"
          >
            开始复习 →
          </button>
        </div>
      </div>
    );
  }

  // 全部学完
  if (idx >= data.tips.length) {
    const passCount = Object.values(reviews).filter((v) => v === "pass").length;
    const failCount = Object.values(reviews).filter((v) => v === "fail").length;
    return (
      <div className="mx-auto max-w-md px-4 py-10 pb-24">
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
          <div className="text-5xl mb-4">🎉</div>
          <p className="text-slate-700 font-bold text-lg">今日已学习完毕</p>
          <p className="text-slate-400 text-sm mt-2">
            完成 {data.tips.length} 条语法 · {data.date}
          </p>
          <div className="flex justify-center gap-6 mt-3 text-sm">
            <span className="text-emerald-600">✓ 通过 {passCount}</span>
            <span className="text-amber-600">↻ 复习 {failCount}</span>
          </div>
          <p className="text-slate-400 text-xs mt-4 mb-6">明天继续，由简到难递进</p>
          <button
            onClick={() => { setIdx(0); setReviewMode(true); }}
            className="w-full rounded-lg bg-indigo-500 py-3 text-sm font-medium text-white hover:bg-indigo-600 transition-colors"
          >
            ↻ 重新查看
          </button>
        </div>
      </div>
    );
  }

  const tip = reviewPhase ? reviewTips[idx] : data.tips[idx];
  const currentReview = reviews[idx];

  return (
    <div className="mx-auto max-w-md px-4 pb-28">
      {/* 进度指示（置顶 sticky） */}
      <div className="sticky top-0 z-10 -mx-4 px-4 bg-slate-50 pt-3 pb-3 mb-4 shadow-[0_1px_0_rgba(0,0,0,0.04)]">
        <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
          <span>{data.date}{reviewMode && " · 回顾中"}{reviewPhase && " · 复习中"}</span>
          <span>{idx + 1} / {reviewPhase ? reviewTips.length : data.tips.length}</span>
        </div>
        <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
          <div
            className="h-full bg-indigo-500 transition-all duration-300"
            style={{ width: `${((idx + 1) / (reviewPhase ? reviewTips.length : data.tips.length)) * 100}%` }}
          />
        </div>
      </div>

      {/* 语法卡（回顾模式支持滑动） */}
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
        {/* 语法测验：看完内容测一测 */}
        <div className="px-5 pb-4">
          <QuizBox
            tip={tip}
            date={data.date}
            initial={quizMap[tip.id] ?? null}
            onResult={(tipId, selected, correct) =>
              setQuizMap((m) => ({ ...m, [tipId]: { selected, correct } }))
            }
          />
        </div>
      </div>

      {/* 悬浮操作按钮：通过 / 复习（两个圆形 icon） */}
      <div className="fixed bottom-20 left-1/2 -translate-x-1/2 flex gap-5 items-center z-20">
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
        {/* 记号笔开关 */}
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
        {/* AI 助手入口（与其他操作按钮同排，点击进入对话页；带当前卡片 id 供默认选项定位） */}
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
