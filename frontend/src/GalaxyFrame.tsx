import { useRef } from "react";

/**
 * galaxy-christmas-tree 原版全能力（iframe 嵌入 + 同源自定义 UI）
 * - 原版能力保留：音乐/照片/烟花秀/二维码分享/主题切换/画质
 * - 去掉：手势(已删mediapipe)、横屏按钮
 * - 默认静音（源码级 enabled:false）
 * - 明暗模式按钮插在音乐按钮下方（同款大小）
 * - 右侧菜单"收起"一行前加"语法书"入口（夜间无日记入口）
 */
export default function GalaxyFrame() {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const onLoad = () => {
    try {
      const doc = iframeRef.current?.contentDocument;
      const win = iframeRef.current?.contentWindow as any;
      if (!doc) return;

      // 1. 隐藏原版大标题（greeting），我们的问候语主导
      const greeting = doc.getElementById("greeting");
      if (greeting) (greeting as HTMLElement).style.display = "none";

      // 2. 去掉手势按钮（能力已删）
      const camBtn = doc.getElementById("btn-cam");
      if (camBtn) (camBtn as HTMLElement).style.display = "none";

      // 3. 去掉横屏按钮（toolbar 内 + 屏幕上的）
      const landscapeBtns = [doc.getElementById("btn-toolbar-landscape"), doc.getElementById("btn-landscape")];
      landscapeBtns.forEach((b) => b && ((b as HTMLElement).style.display = "none"));

      // 4. 明暗模式按钮：插在音乐按钮(btn-sound)下方，同款样式
      const soundBtn = doc.getElementById("btn-sound");
      if (soundBtn && !doc.getElementById("btn-theme-toggle")) {
        // 暴露父窗口切换函数（直接调用，比 postMessage 可靠）
        const parentWin = win?.parent;
        if (parentWin) {
          parentWin.__toggleTheme = () => {
            parentWin.document.dispatchEvent(new CustomEvent("mengxiang-toggle-theme"));
          };
        }
        // 关键：sound-toggle 是 position:fixed 同坐标，必须把明暗按钮偏移到音乐按钮正下方，
        // 否则会完全重叠盖住音乐按钮（按钮复用同 class 的固有问题）
        if (!doc.getElementById("mengxiang-theme-offset")) {
          const offsetStyle = doc.createElement("style");
          offsetStyle.id = "mengxiang-theme-offset";
          offsetStyle.textContent = `
            #btn-theme-toggle {
              top: calc(max(14px, var(--view-safe-top)) + 40px) !important;
            }
            @media (max-width: 820px) {
              #btn-theme-toggle {
                top: calc(var(--view-safe-top) + 116px) !important;
              }
            }
          `;
          doc.head.appendChild(offsetStyle);
        }
        const themeBtn = doc.createElement("button");
        themeBtn.id = "btn-theme-toggle";
        themeBtn.type = "button";
        themeBtn.className = soundBtn.className; // 复用音乐按钮样式（同大小）
        themeBtn.title = "切换暗黑/明亮模式";
        themeBtn.setAttribute("aria-label", "切换暗黑/明亮模式");
        const isNight = parentWin?.document?.documentElement?.getAttribute("data-theme") === "night";
        themeBtn.innerHTML = `<span style="font-size:15px;line-height:1">${isNight ? "☀️" : "🌙"}</span>`;
        themeBtn.onclick = () => {
          // 直接调用父窗口切换函数
          try {
            parentWin?.__toggleTheme?.();
          } catch { /* 静默 */ }
          // 即时更新图标
          setTimeout(() => {
            const nowNight = parentWin?.document?.documentElement?.getAttribute("data-theme") === "night";
            themeBtn.innerHTML = `<span style="font-size:15px;line-height:1">${nowNight ? "☀️" : "🌙"}</span>`;
          }, 50);
        };
        // 放在 btn-sound 之后（同竖列）
        soundBtn.insertAdjacentElement("afterend", themeBtn);
      }

      // 5. 右侧菜单：在"收起"一行添加语法书入口
      const hideBtn = doc.getElementById("btn-toolbar-hide");
      if (hideBtn && !doc.getElementById("btn-grammar-entry")) {
        const parentWin2 = win?.parent;
        if (parentWin2) {
          parentWin2.__openGrammar = () => {
            parentWin2.location.href = "/learn";
          };
        }
        const grammarBtn = doc.createElement("button");
        grammarBtn.id = "btn-grammar-entry";
        grammarBtn.type = "button";
        grammarBtn.className = "tool-btn";
        grammarBtn.textContent = "语法书";
        grammarBtn.title = "打开语法书";
        grammarBtn.setAttribute("aria-label", "打开语法书");
        grammarBtn.onclick = () => {
          try {
            parentWin2?.__openGrammar?.();
          } catch {
            /* 静默 */
          }
        };
        // 插在"收起"之前（同一行）
        hideBtn.insertAdjacentElement("beforebegin", grammarBtn);
      }
    } catch {
      // 跨源或未就绪时静默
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
