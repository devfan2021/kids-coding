"use client";

import { useEffect, useRef } from "react";
import type { TurtleOp } from "@/lib/domain/python";

const LOGICAL_WIDTH = 480;
const LOGICAL_HEIGHT = 400;

interface Props {
  ops: TurtleOp[];
}

/** 回放 turtle 绘图指令：逻辑坐标 480×400，原点在画布中心，y 轴向上 */
export function TurtleCanvas({ ops }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(LOGICAL_WIDTH * dpr);
    canvas.height = Math.round(LOGICAL_HEIGHT * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resetTransform = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.translate(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2);
      ctx.scale(1, -1);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    };
    resetTransform();

    for (const item of ops) {
      if (!item || typeof item !== "object") continue;
      if (item.op === "line") {
        ctx.strokeStyle = item.color || "#000000";
        ctx.lineWidth = Math.max(1, Number(item.width) || 1);
        ctx.beginPath();
        ctx.moveTo(item.x1, item.y1);
        ctx.lineTo(item.x2, item.y2);
        ctx.stroke();
      } else if (item.op === "fill") {
        if (!Array.isArray(item.points) || item.points.length < 3) continue;
        ctx.fillStyle = item.color || "#000000";
        ctx.beginPath();
        ctx.moveTo(item.points[0][0], item.points[0][1]);
        for (let i = 1; i < item.points.length; i += 1) {
          ctx.lineTo(item.points[i][0], item.points[i][1]);
        }
        ctx.closePath();
        ctx.fill();
      } else if (item.op === "dot") {
        const r = Math.max(1, (Number(item.size) || 4) / 2);
        ctx.fillStyle = item.color || "#000000";
        ctx.beginPath();
        ctx.arc(item.x, item.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [ops]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Python 绘图结果"
      className="block h-auto w-full max-w-[480px] rounded-lg border border-line bg-white"
      style={{ aspectRatio: `${LOGICAL_WIDTH} / ${LOGICAL_HEIGHT}` }}
    />
  );
}
