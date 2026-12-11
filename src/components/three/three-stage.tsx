"use client";

import { useEffect, useRef, useState } from "react";
import type { SceneHandle, SceneName } from "./scenes";
import { RobotStill } from "./robot-still";

/**
 * Настоящая 3D-сцена. three.js подгружается отдельно, чтобы не утяжелять первый экран;
 * рисование останавливается вне экрана и в скрытой вкладке, при «меньше движения» кадр один.
 */
export function ThreeStage({ scene, className }: { scene: SceneName; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    // Без этих API (старый браузер, тестовая среда) остаётся пустое место, страница работает.
    if (!canvas || !window.matchMedia || typeof ResizeObserver === "undefined" || typeof IntersectionObserver === "undefined") return;
    let handle: SceneHandle | undefined;
    let raf = 0;
    let onScreen = true;
    let disposed = false;
    const pointer = { x: 0, y: 0 };
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const started = performance.now();
    let box = canvas.getBoundingClientRect();

    const updateBox = () => {
      box = canvas.getBoundingClientRect();
    };
    const draw = () => {
      handle?.frame((performance.now() - started) / 1000, pointer);
    };
    const loop = () => {
      draw();
      raf = onScreen && !document.hidden ? requestAnimationFrame(loop) : 0;
    };
    const wake = () => {
      if (!still && handle && onScreen && !document.hidden && raf === 0) raf = requestAnimationFrame(loop);
    };
    const onMove = (event: PointerEvent) => {
      const clamp = (v: number) => Math.max(-1, Math.min(1, v));
      pointer.x = clamp((event.clientX - (box.left + box.width / 2)) / 520);
      pointer.y = clamp(-(event.clientY - (box.top + box.height / 2)) / 420);
    };
    const resize = new ResizeObserver(() => {
      updateBox();
      handle?.resize(canvas.clientWidth, canvas.clientHeight);
      if (still) draw();
    });
    const visibility = new IntersectionObserver(([entry]) => {
      onScreen = Boolean(entry?.isIntersecting);
      if (onScreen) updateBox();
      wake();
    });

    void import("./scenes")
      .then(({ mountScene }) => {
        if (disposed) return;
        updateBox();
        handle = mountScene(canvas, scene);
        handle.resize(canvas.clientWidth, canvas.clientHeight);
        resize.observe(canvas);
        visibility.observe(canvas);
        if (still) draw();
        else wake();
      })
      .catch(() => setFailed(true));

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", updateBox, { passive: true });
    document.addEventListener("visibilitychange", wake);
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      resize.disconnect();
      visibility.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", updateBox);
      document.removeEventListener("visibilitychange", wake);
      handle?.dispose();
    };
  }, [scene]);

  // Запасной робот, если WebGL недоступен: экран не остаётся с дырой.
  if (failed) return <RobotStill className={className} />;
  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
