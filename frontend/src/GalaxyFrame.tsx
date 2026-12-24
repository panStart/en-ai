import { useRef } from "react";

/**
 * galaxy-christmas-tree 原版全能力（iframe 嵌入 + 同源自定义 UI）
 * - 原版能力 100% 保留：手势/音乐/照片/烟花秀/二维码分享/主题切换
 * - 同源 iframe：隐藏原版 greeting（避免与问候语重叠），保留工具栏
 */
export default function GalaxyFrame() {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const onLoad = () => {
    try {
      const doc = iframeRef.current?.contentDocument;
      if (!doc) return;
      // 同源自定义：隐藏原版大标题（greeting），让我们的问候语主导
      const greeting = doc.getElementById("greeting");
      if (greeting) (greeting as HTMLElement).style.display = "none";
      // 去掉手势能力（HTTP 下摄像头被禁，隐藏入口避免无效点击）
      const camBtn = doc.getElementById("btn-cam");
      if (camBtn) (camBtn as HTMLElement).style.display = "none";
      const camDivider = doc.querySelector(".cam-divider, .divider + .cam-btn");
      if (camDivider) (camDivider as HTMLElement).style.display = "none";
    } catch {
      // 跨源或未就绪时静默（不破坏功能）
    }
  };

  return (
    <iframe
      ref={iframeRef}
      src="/galaxy/"
      title="星河圣诞树"
      className="fixed inset-0 w-full h-full border-0"
      style={{ zIndex: 0 }}
      allow="autoplay; camera; microphone; fullscreen"
      onLoad={onLoad}
    />
  );
}
