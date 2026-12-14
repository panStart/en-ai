import { HiChatAlt2 } from "react-icons/hi";

/**
 * AI 助手悬浮入口：固定在右侧（position: fixed），不随页面滚动。
 * 点击进入 /assistant 独立对话页。
 */
export default function AiFab() {
  return (
    <a
      href="/assistant"
      aria-label="AI 学习助手"
      title="AI 学习助手"
      className="fixed right-4 bottom-28 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-white shadow-lg shadow-indigo-600/40 transition-transform active:scale-90 hover:bg-indigo-700"
    >
      <HiChatAlt2 className="text-2xl" />
    </a>
  );
}
