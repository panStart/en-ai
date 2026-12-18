import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

// 全局主题初始化（所有页面生效，不依赖某个组件挂载）
const savedTheme = localStorage.getItem("mengxiang-theme");
const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
document.documentElement.setAttribute(
  "data-theme",
  savedTheme === "night" || (!savedTheme && prefersDark) ? "night" : "day"
);
// 全局动效状态
const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
document.documentElement.setAttribute("data-motion", prefersReduced ? "static" : "playing");

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
