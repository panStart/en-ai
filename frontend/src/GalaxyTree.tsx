import { useEffect, useRef } from "react";
import * as THREE from "three";

/**
 * 星河粒子圣诞树（独立文件）——参考 galaxy-christmas-tree 效果
 * - 分层星河粒子树（螺旋生长 + 加法混合发光近似泛光）
 * - 四旋臂星盘底座 + 螺旋绸带 + 流苏
 * - 飘雪 + 流星
 * - 缓慢自动旋转，reduced-motion 静态
 * - 透明背景，挂件锚点通过 CSS 变量输出
 */
export type AnchorPct = { topPct: number; leftPct: number };

export default function GalaxyTree({
  onAnchorPoints,
}: {
  onAnchorPoints?: (p: { left: AnchorPct; right: AnchorPct; top: AnchorPct }) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const prefersReduced =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    // ===== 场景 / 相机 / 渲染器 =====
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      55,
      container.clientWidth / container.clientHeight,
      0.1,
      100
    );
    camera.position.set(0, 1.6, 8.2);
    camera.lookAt(0, -0.7, 0);

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    // ===== 配色（经典绿金 + 暖白）=====
    const goldDark = new THREE.Color("#B8862E");
    const gold = new THREE.Color("#D8A657");
    const goldLight = new THREE.Color("#F0D090");
    const warmWhite = new THREE.Color("#F5EFE6");
    const teal = new THREE.Color("#7DD3C0");
    const green = new THREE.Color("#2E6B5F");

    const tree = new THREE.Group();
    tree.position.y = -0.9;
    scene.add(tree);

    // ===== 1. 树主体：分层螺旋粒子（星河感） =====
    const treePos: number[] = [];
    const treeCol: number[] = [];
    const LAYERS = [
      { y0: -2.4, y1: -1.0, r0: 2.1, r1: 1.15, n: 1400 },
      { y0: -1.3, y1: 0.3, r0: 1.55, r1: 0.72, n: 1150 },
      { y0: -0.5, y1: 1.2, r0: 1.05, r1: 0.36, n: 900 },
    ];
    for (const L of LAYERS) {
      for (let i = 0; i < L.n; i++) {
        const t = Math.random();
        const y = L.y0 + (L.y1 - L.y0) * t;
        const radius = L.r0 + (L.r1 - L.r0) * t;
        // 螺旋角：随高度旋转，形成绸带感
        const angle = Math.random() * Math.PI * 2 + y * 1.6;
        const jitter = 0.84 + Math.random() * 0.2;
        const r = radius * jitter;
        treePos.push(Math.cos(angle) * r, y, Math.sin(angle) * r);
        // 金色为主 + 少量绿/暖白
        let c = goldDark.clone().lerp(gold, t * 0.75);
        if (Math.random() < 0.32) c = c.lerp(goldLight, 0.55);
        if (Math.random() < 0.05) c = warmWhite.clone();
        else if (Math.random() < 0.05) c = green.clone().lerp(gold, 0.45);
        treeCol.push(c.r, c.g, c.b);
      }
    }
    // 树顶星簇
    for (let i = 0; i < 90; i++) {
      const r = Math.random() * 0.32;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.random() * Math.PI;
      treePos.push(
        r * Math.sin(ph) * Math.cos(th),
        1.5 + r * Math.cos(ph),
        r * Math.sin(ph) * Math.sin(th)
      );
      treeCol.push(goldLight.r, goldLight.g, goldLight.b);
    }
    const treeGeo = new THREE.BufferGeometry();
    treeGeo.setAttribute("position", new THREE.Float32BufferAttribute(treePos, 3));
    treeGeo.setAttribute("color", new THREE.Float32BufferAttribute(treeCol, 3));
    const treeMat = new THREE.PointsMaterial({
      size: 0.05,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      sizeAttenuation: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending, // 加法混合 → 发光近似泛光
    });
    tree.add(new THREE.Points(treeGeo, treeMat));

    // ===== 2. 螺旋绸带（绕树的螺旋粒子带） =====
    const ribbonPos: number[] = [];
    const ribbonCol: number[] = [];
    for (let arm = 0; arm < 3; arm++) {
      const armOffset = (arm * Math.PI * 2) / 3;
      for (let i = 0; i < 700; i++) {
        const t = i / 700;
        const y = -2.3 + t * 3.6;
        const radius = 2.15 - t * 1.75;
        const angle = armOffset + t * Math.PI * 6; // 三圈螺旋
        const r = radius * (0.92 + Math.random() * 0.12);
        ribbonPos.push(Math.cos(angle) * r, y, Math.sin(angle) * r);
        const c = gold.clone().lerp(goldLight, Math.random() * 0.7);
        ribbonCol.push(c.r, c.g, c.b);
      }
    }
    const ribGeo = new THREE.BufferGeometry();
    ribGeo.setAttribute("position", new THREE.Float32BufferAttribute(ribbonPos, 3));
    ribGeo.setAttribute("color", new THREE.Float32BufferAttribute(ribbonCol, 3));
    const ribMat = new THREE.PointsMaterial({
      size: 0.035,
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    tree.add(new THREE.Points(ribGeo, ribMat));

    // ===== 3. 流苏（树底垂下的粒子线） =====
    const tasselPos: number[] = [];
    const tasselCol: number[] = [];
    for (let k = 0; k < 14; k++) {
      const ang = (k / 14) * Math.PI * 2;
      const baseR = 2.1;
      for (let j = 0; j < 22; j++) {
        const yy = -2.35 - j * 0.075;
        const rr = baseR + j * 0.012;
        tasselPos.push(Math.cos(ang) * rr, yy, Math.sin(ang) * rr);
        const c = goldLight.clone().lerp(warmWhite, j / 22);
        tasselCol.push(c.r, c.g, c.b);
      }
    }
    const tasGeo = new THREE.BufferGeometry();
    tasGeo.setAttribute("position", new THREE.Float32BufferAttribute(tasselPos, 3));
    tasGeo.setAttribute("color", new THREE.Float32BufferAttribute(tasselCol, 3));
    const tasMat = new THREE.PointsMaterial({
      size: 0.03,
      vertexColors: true,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    tree.add(new THREE.Points(tasGeo, tasMat));

    // ===== 4. 四旋臂星盘（底部环绕） =====
    const diskPos: number[] = [];
    const diskCol: number[] = [];
    for (let arm = 0; arm < 4; arm++) {
      const ao = (arm * Math.PI * 2) / 4;
      for (let i = 0; i < 420; i++) {
        const t = i / 420;
        const r = 2.3 + t * 1.15;
        const angle = ao + t * 2.2;
        const y = -2.5 + Math.sin(t * Math.PI) * 0.12;
        diskPos.push(Math.cos(angle) * r, y, Math.sin(angle) * r);
        const c = teal.clone().lerp(goldLight, Math.random() * 0.5).multiplyScalar(0.7);
        diskCol.push(c.r, c.g, c.b);
      }
    }
    const diskGeo = new THREE.BufferGeometry();
    diskGeo.setAttribute("position", new THREE.Float32BufferAttribute(diskPos, 3));
    diskGeo.setAttribute("color", new THREE.Float32BufferAttribute(diskCol, 3));
    const diskMat = new THREE.PointsMaterial({
      size: 0.032,
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    tree.add(new THREE.Points(diskGeo, diskMat));

    // ===== 5. 飘雪 =====
    const SNOW_N = 280;
    const snowPos = new Float32Array(SNOW_N * 3);
    const snowSpeed = new Float32Array(SNOW_N);
    for (let i = 0; i < SNOW_N; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 13;
      snowPos[i * 3 + 1] = Math.random() * 10 - 3;
      snowPos[i * 3 + 2] = (Math.random() - 0.5) * 7;
      snowSpeed[i] = 0.003 + Math.random() * 0.008;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
    const snowMat = new THREE.PointsMaterial({
      size: 0.055,
      color: warmWhite,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const snow = new THREE.Points(snowGeo, snowMat);
    scene.add(snow);

    // ===== 6. 流星（少量快速划过的亮粒子） =====
    const METEOR_N = 5;
    const meteorPos: number[] = [];
    const meteorSpeed: number[] = [];
    for (let i = 0; i < METEOR_N; i++) {
      meteorPos.push(
        (Math.random() - 0.5) * 12,
        Math.random() * 8 - 1,
        (Math.random() - 0.5) * 5
      );
      meteorSpeed.push(0.02 + Math.random() * 0.03);
    }
    const metGeo = new THREE.BufferGeometry();
    metGeo.setAttribute("position", new THREE.Float32BufferAttribute(meteorPos, 3));
    const metMat = new THREE.PointsMaterial({
      size: 0.11,
      color: goldLight,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const meteors = new THREE.Points(metGeo, metMat);
    scene.add(meteors);

    // ===== 投影（挂件锚点，随树旋转） =====
    const projectPoint = (x: number, y: number, z: number): AnchorPct => {
      const v = new THREE.Vector3(x, y, z);
      v.project(camera);
      return {
        topPct: ((1 - v.y) / 2) * 100,
        leftPct: ((1 + v.x) / 2) * 100,
      };
    };
    const emitAnchors = () => {
      const ry = tree.rotation.y;
      const cos = Math.cos(ry);
      const sin = Math.sin(ry);
      const rot = (x: number, z: number) => ({
        x: x * cos + z * sin,
        z: -x * sin + z * cos,
      });
      const L = rot(-0.95, 0.25);
      const R = rot(1.05, 0.25);
      const T = rot(0, 0);
      const oy = tree.position.y;
      const lp = projectPoint(L.x, -1.2 + oy, L.z);
      const rp = projectPoint(R.x, -1.85 + oy, R.z);
      const tp = projectPoint(T.x, 1.5 + oy, T.z);
      const root = document.documentElement.style;
      root.setProperty("--orn-left-top", `${lp.topPct}%`);
      root.setProperty("--orn-left-left", `${lp.leftPct}%`);
      root.setProperty("--orn-right-top", `${rp.topPct}%`);
      root.setProperty("--orn-right-left", `${rp.leftPct}%`);
      root.setProperty("--orn-top-top", `${tp.topPct}%`);
      root.setProperty("--orn-top-left", `${tp.leftPct}%`);
      onAnchorPoints?.({ left: lp, right: rp, top: tp });
    };

    // ===== 螺旋生长开场动画（0→1 进度） =====
    let grow = prefersReduced ? 1 : 0;
    const applyGrow = () => {
      // 树粒子按高度阈值显示（生长感）
      const pos = treeGeo.attributes.position as THREE.BufferAttribute;
      const col = treeGeo.attributes.color as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const visible = y < -2.6 + grow * 4.3 ? 1 : 0;
        // 通过颜色透明近似（加法混合下深色=不可见）
        if (!visible && col.getX(i) !== 0) {
          col.setXYZ(i, 0, 0, 0);
        }
      }
      col.needsUpdate = true;
      // 旋臂/流苏随生长淡入
      ribMat.opacity = 0.8 * grow;
      tasMat.opacity = 0.75 * grow;
      diskMat.opacity = 0.55 * grow;
    };
    if (prefersReduced) applyGrow();

    // ===== 动画循环 =====
    let frameId = 0;
    let t = 0;
    const animate = () => {
      t += 0.006;
      // 开场生长
      if (grow < 1) {
        grow = Math.min(1, grow + 0.012);
        applyGrow();
      }
      // 树自动旋转（慢）
      tree.rotation.y = t * 0.22;
      // 飘雪
      const sp = snowGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < SNOW_N; i++) {
        let y = sp.getY(i) - snowSpeed[i];
        if (y < -3.2) y = 6.5;
        sp.setY(i, y);
      }
      sp.needsUpdate = true;
      // 流星斜向划过
      const mp = metGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < METEOR_N; i++) {
        let x = mp.getX(i) + meteorSpeed[i];
        let y = mp.getY(i) - meteorSpeed[i] * 0.45;
        if (x > 7 || y < -3) {
          x = (Math.random() - 0.5) * 12 - 6;
          y = Math.random() * 7 + 2;
        }
        mp.setX(i, x);
        mp.setY(i, y);
      }
      mp.needsUpdate = true;

      renderer.render(scene, camera);
      emitAnchors();
      frameId = requestAnimationFrame(animate);
    };

    if (prefersReduced) {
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
      emitAnchors();
    };
    window.addEventListener("resize", onResize);

    // 切后台暂停
    const onVis = () => {
      if (prefersReduced) return;
      if (document.visibilityState === "hidden") cancelAnimationFrame(frameId);
      else frameId = requestAnimationFrame(animate);
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVis);
      treeGeo.dispose();
      treeMat.dispose();
      ribGeo.dispose();
      ribMat.dispose();
      tasGeo.dispose();
      tasMat.dispose();
      diskGeo.dispose();
      diskMat.dispose();
      snowGeo.dispose();
      snowMat.dispose();
      metGeo.dispose();
      metMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container)
        container.removeChild(renderer.domElement);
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
