"use client";

import { useCallback, useEffect, useState } from "react";
import type { CSSProperties } from "react";

/**
 * 演示里的「小搭档」：一只随元件状态反应的猫头鹰，负责把抽象的电信号
 * 变成孩子看得懂的表情。纯内联 SVG，无图片素材。
 *
 * 状态：
 *  - sleepy：灯灭 / 天亮，闭眼打盹
 *  - awake ：灯亮 / 天黑，睁眼
 *  - happy ：做对了一件事，睁眼 + 笑（奖励瞬间）
 */

export type OwlState = "sleepy" | "awake" | "happy";

export function Owl({ state }: { state: OwlState }) {
  const awake = state !== "sleepy";
  const happy = state === "happy";

  return (
    <svg viewBox="0 0 64 64" className="h-12 w-12" aria-hidden>
      {/* 耳羽 */}
      <path d="M20 15 L23 5 L31 13 L41 5 L44 15 Z" fill="#b45309" />
      {/* 身体 */}
      <ellipse cx="32" cy="36" rx="22" ry="22" fill="#f59e0b" stroke="#92400e" strokeWidth="1.5" />
      {/* 肚皮 */}
      <ellipse cx="32" cy="43" rx="13" ry="11" fill="#fef3c7" />
      {/* 眼睛 */}
      <circle cx="24" cy="30" r="8.5" fill="#fff" stroke="#92400e" strokeWidth="1.5" />
      <circle cx="40" cy="30" r="8.5" fill="#fff" stroke="#92400e" strokeWidth="1.5" />
      {awake ? (
        <>
          <circle cx="24" cy="30" r="3.6" fill="#1c1917" />
          <circle cx="40" cy="30" r="3.6" fill="#1c1917" />
          <circle cx="25.2" cy="28.8" r="1.1" fill="#fff" />
          <circle cx="41.2" cy="28.8" r="1.1" fill="#fff" />
        </>
      ) : (
        <>
          <path d="M18 31 Q24 26.5 30 31" fill="none" stroke="#1c1917" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M34 31 Q40 26.5 46 31" fill="none" stroke="#1c1917" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
      {/* 嘴巴 */}
      <path d="M28 38 L32 44 L36 38 Z" fill="#f97316" stroke="#92400e" strokeWidth="1" />
      {/* 笑 */}
      {happy && (
        <path d="M26 47 Q32 51 38 47" fill="none" stroke="#92400e" strokeWidth="1.5" strokeLinecap="round" />
      )}
      {/* 脸红 */}
      {happy && (
        <>
          <circle cx="18" cy="40" r="2.2" fill="#fdba74" />
          <circle cx="46" cy="40" r="2.2" fill="#fdba74" />
        </>
      )}
    </svg>
  );
}

/**
 * 奖励瞬间：一圈 ⭐✨ 从猫头鹰身上散开，1 秒后自动消失。
 * 每触发一次就重新挂载（key 带 trigger 计数），动画能重播。
 */
function StarBurst({ trigger }: { trigger: number }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (trigger === 0) return;
    setShow(true);
    const timer = setTimeout(() => setShow(false), 1100);
    return () => clearTimeout(timer);
  }, [trigger]);

  if (!show) return null;

  const stars = ["⭐", "✨", "⭐", "✨", "⭐", "✨"];

  return (
    <span className="pointer-events-none absolute inset-0 z-10" aria-hidden>
      {stars.map((star, i) => (
        <span
          key={`${trigger}-${i}`}
          className="star-burst text-sm"
          style={{ "--a": `${(i / stars.length) * 360}deg` } as CSSProperties}
        >
          {star}
        </span>
      ))}
    </span>
  );
}

/**
 * 一键庆祝：celebrate() 同时点亮「happy 表情」与「星星散开」，
 * 声音由调用方自己 play（音效种类随场景不同）。
 */
export function useCelebrate(duration = 1200) {
  const [burst, setBurst] = useState(0);
  const [happy, setHappy] = useState(false);

  useEffect(() => {
    if (burst === 0) return;
    setHappy(true);
    const timer = setTimeout(() => setHappy(false), duration);
    return () => clearTimeout(timer);
  }, [burst, duration]);

  const celebrate = useCallback(() => setBurst((n) => n + 1), []);

  return { burst, happy, celebrate };
}

export { StarBurst };
