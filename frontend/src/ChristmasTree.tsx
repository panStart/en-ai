import { useEffect, useRef } from "react";
import * as THREE from "three";

/** 把 3D 树上的点投影为屏幕坐标（百分比），供 DOM 挂件精确对位 */
export type AnchorPct = { topPct: number; leftPct: number };

export default function ChristmasTree({
  onAnchorPoints,
}: {
  onAnchorPoints?: (points: { left: AnchorPct; right: AnchorPct; top: AnchorPct }) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    // 场景
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, container.clientWidth / container.clientHeight, 0.1, 100);
    // 镜头略俯视，树置于画面中下部（避开上方卡片）
    camera.position.set(0, 1.6, 7.6);
    camera.lookAt(0, -0.9, 0);

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    // ===== 圣诞树粒子（分层圆锥壳） =====
    const TREE_LAYERS = [
      { y0: -2.2, y1: -0.8, r0: 2.0, r1: 1.1, n: 1100 }, // 底层
      { y0: -1.2, y1: 0.2, r0: 1.5, r1: 0.7, n: 900 },  // 中层
      { y0: -0.4, y1: 1.1, r0: 1.0, r1: 0.35, n: 700 }, // 顶层
    ];
    const positions: number[] = [];
    const colors: number[] = [];
    // 金色为主：暗金 → 亮金 → 少量暖白点缀
    const goldDark = new THREE.Color("#B8862E");
    const gold = new THREE.Color("#D8A657");
    const goldLight = new THREE.Color("#F0D090");
    const warmWhite = new THREE.Color("#F5EFE6");
    const tealAccent = new THREE.Color("#7DD3C0");

    for (const layer of TREE_LAYERS) {
      for (let i = 0; i < layer.n; i++) {
        const t = Math.random();
        const y = layer.y0 + (layer.y1 - layer.y0) * t;
        const radius = layer.r0 + (layer.r1 - layer.r0) * t;
        // 圆锥壳面 + 轻微随机厚度
        const angle = Math.random() * Math.PI * 2;
        const jitter = 0.82 + Math.random() * 0.22;
        const r = radius * jitter;
        positions.push(Math.cos(angle) * r, y, Math.sin(angle) * r);
        // 金色为主：底部暗金 → 顶部亮金，少量暖白/青绿点缀
        let c = goldDark.clone().lerp(gold, t * 0.7);
        if (Math.random() < 0.35) c = c.lerp(goldLight, 0.5);
        if (Math.random() < 0.05) c = warmWhite.clone();
        else if (Math.random() < 0.03) c = tealAccent.clone().lerp(gold, 0.5);
        colors.push(c.r, c.g, c.b);
      }
    }

    // 树顶星（亮金星形簇）
    for (let i = 0; i < 60; i++) {
      const r = Math.random() * 0.28;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      positions.push(
        r * Math.sin(phi) * Math.cos(theta),
        1.35 + r * Math.cos(phi),
        r * Math.sin(phi) * Math.sin(theta)
      );
      colors.push(goldLight.r, goldLight.g, goldLight.b);
    }

    const treeGeo = new THREE.BufferGeometry();
    treeGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    treeGeo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    const treeMat = new THREE.PointsMaterial({
      size: 0.042,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      sizeAttenuation: true,
      depthWrite: false,
    });
    const tree = new THREE.Points(treeGeo, treeMat);
    tree.position.y = -0.9; // 整体下移，完整显示在卡片下方
    scene.add(tree);

    // ===== 飘雪粒子 =====
    const SNOW_N = 260;
    const snowPos = new Float32Array(SNOW_N * 3);
    const snowSpeed = new Float32Array(SNOW_N);
    for (let i = 0; i < SNOW_N; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 11;
      snowPos[i * 3 + 1] = Math.random() * 9 - 3;
      snowPos[i * 3 + 2] = (Math.random() - 0.5) * 6;
      snowSpeed[i] = 0.003 + Math.random() * 0.007;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
    const snowMat = new THREE.PointsMaterial({
      size: 0.055,
      color: new THREE.Color("#E8EAF6"),
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    const snow = new THREE.Points(snowGeo, snowMat);
    scene.add(snow);

    // ===== 投影（必须在 animate 之前定义，避免 TDZ） =====
    const projectPoint = (x: number, y: number, z: number): AnchorPct => {
      const v = new THREE.Vector3(x, y, z);
      v.project(camera);
      return {
        topPct: ((1 - v.y) / 2) * 100,
        leftPct: ((1 + v.x) / 2) * 100,
      };
    };
    // 挂件锚点在树的旋转坐标系里（随树转），投影到屏幕后写 CSS 变量
    // 注意：投影用世界坐标 = 局部坐标 + tree.position（y 偏移）
    const emitAnchors = () => {
      const ry = tree.rotation.y;
      const cos = Math.cos(ry);
      const sin = Math.sin(ry);
      const rot = (x: number, z: number) => ({ x: x * cos + z * sin, z: -x * sin + z * cos });
      const L = rot(-0.85, 0.25);
      const R = rot(0.95, 0.25);
      const T = rot(0, 0);
      const oy = tree.position.y; // 树整体 y 偏移（-0.9）
      // 树顶星簇局部 y=1.35，枝干局部 y=-1.15/-1.75 → 世界坐标
      const lp = projectPoint(L.x, -1.15 + oy, L.z);
      const rp = projectPoint(R.x, -1.75 + oy, R.z);
      const tp = projectPoint(T.x, 1.35 + oy, T.z);
      const root = document.documentElement.style;
      root.setProperty("--orn-left-top", `${lp.topPct}%`);
      root.setProperty("--orn-left-left", `${lp.leftPct}%`);
      root.setProperty("--orn-right-top", `${rp.topPct}%`);
      root.setProperty("--orn-right-left", `${rp.leftPct}%`);
      root.setProperty("--orn-top-top", `${tp.topPct}%`);
      root.setProperty("--orn-top-left", `${tp.leftPct}%`);
      onAnchorPoints?.({ left: lp, right: rp, top: tp });
    };

    // ===== 动画 =====
    let frameId = 0;
    let t = 0;
    const animate = () => {
      t += 0.006;
      // 圣诞树自动旋转
      tree.rotation.y = t * 0.3;
      // 雪花下落
      const p = snow.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < SNOW_N; i++) {
        let y = p.getY(i) - snowSpeed[i];
        if (y < -3.2) y = 6;
        p.setY(i, y);
      }
      p.needsUpdate = true;
      renderer.render(scene, camera);
      // 每帧更新挂件投影（CSS 变量，React 无重渲染开销）
      emitAnchors();
      frameId = requestAnimationFrame(animate);
    };

    if (prefersReduced) {
      // reduced-motion：静态渲染一帧
      renderer.render(scene, camera);
      emitAnchors();
    } else {
      animate();
    }

    // ===== 响应式 =====
    const onResize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      emitAnchors(); // resize 后重新投影
    };
    window.addEventListener("resize", onResize);
    // 初次投影
    emitAnchors();

    // 页面切后台暂停
    const onVis = () => {
      if (prefersReduced) return;
      if (document.visibilityState === "hidden") {
        cancelAnimationFrame(frameId);
      } else {
        frameId = requestAnimationFrame(animate);
      }
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVis);
      treeGeo.dispose();
      treeMat.dispose();
      snowGeo.dispose();
      snowMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 pointer-events-none"
      style={{ zIndex: 0 }}
      aria-hidden="true"
    />
  );
}
