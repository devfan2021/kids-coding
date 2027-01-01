"use client";

import { useEffect, useState } from "react";
import type { HardwareDemoKind } from "@/lib/domain/hardware-course";

/**
 * 积木运行动画：左边高亮「正在执行的积木」，右边让元件状态跟着变。
 * 目的不是炫技，是让孩子看见「积木顺序 → 灯亮灭」这条因果。
 */

const BLOCK = "rounded-md border px-2 py-1 text-[11px] leading-4 transition-colors duration-150";
const IDLE = "border-line bg-white text-muted";
const ACTIVE = "border-amber-300 bg-amber-100 font-medium text-amber-900";
const HAT = "rounded-md border border-brand/40 bg-brand-soft px-2 py-1 text-[11px] font-medium leading-4 text-brand";
const LOOP = "rounded-md border border-brand/30 bg-brand-soft/60 px-2 py-1 text-[11px] font-medium leading-4 text-brand";

function cx(...names: string[]) {
  return names.join(" ");
}

function Led({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={cx(
        "block h-9 w-9 rounded-full border-2 transition-all duration-200",
        on
          ? "border-amber-500 bg-amber-300 shadow-[0_0_22px_6px_rgba(251,191,36,0.65)]"
          : "border-line bg-slate-200",
      )}
    />
  );
}

function Shell({
  children,
  footer,
}: {
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div className="mt-2 rounded-lg border border-line bg-page p-3">
      <div className="flex flex-wrap items-center gap-x-2 text-[11px]">
        <span className="font-medium text-ink">积木演示</span>
        <span className="text-muted">高亮的那块 = 正在执行</span>
      </div>
      <div className="mt-2 grid gap-3 md:grid-cols-[1.1fr_1fr]">{children}</div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-line pt-2">
        {footer}
      </div>
    </div>
  );
}

const chip = "rounded-full border px-2.5 py-1 text-[11px] transition-colors";
const chipOff = "border-line bg-white text-muted hover:text-ink";
const chipOn = "border-brand/50 bg-brand-soft font-medium text-brand";

/** 第 1 周：数字输出 高 → 延时 → 低 → 延时，循环闪烁 */
function BlinkDemo() {
  const speeds = [500, 100];
  const [speed, setSpeed] = useState(500);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setStep((s) => (s + 1) % 4), speed);
    return () => clearTimeout(timer);
  }, [step, playing, speed]);

  const on = step === 0 || step === 1;

  return (
    <Shell
      footer={
        <>
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className={cx(chip, playing ? chipOff : chipOn)}
          >
            {playing ? "暂停" : "继续"}
          </button>
          <span className="ml-1 text-[11px] text-muted">延时</span>
          {speeds.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={speed === s}
              onClick={() => {
                setSpeed(s);
                setStep(0);
              }}
              className={cx(chip, speed === s ? chipOn : chipOff)}
            >
              {s} 毫秒
            </button>
          ))}
          <span className="ml-auto text-[11px] text-muted">改成 100 毫秒，看它闪得更快</span>
        </>
      }
    >
      <div className="space-y-1">
        <div className={HAT}>当 Arduino 启动</div>
        <div className={LOOP}>重复执行</div>
        <div className="ml-2 space-y-1 border-l-2 border-brand/20 pl-2">
          <div className={cx(BLOCK, step === 0 ? ACTIVE : IDLE)}>数字输出 4 = 高</div>
          <div className={cx(BLOCK, step === 1 ? ACTIVE : IDLE)}>延时 {speed} 毫秒</div>
          <div className={cx(BLOCK, step === 2 ? ACTIVE : IDLE)}>数字输出 4 = 低</div>
          <div className={cx(BLOCK, step === 3 ? ACTIVE : IDLE)}>延时 {speed} 毫秒</div>
        </div>
      </div>

      <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 py-4">
        <Led on={on} />
        <p className="text-[11px] text-muted">
          管脚 4 ={" "}
          <span className={on ? "font-medium text-amber-600" : "text-ink"}>{on ? "高" : "低"}</span>
        </p>
        <p className="text-xs font-medium text-ink">灯：{on ? "亮" : "灭"}</p>
      </div>
    </Shell>
  );
}

/** 第 2 周：按住按键 → 管脚 5 = 0 → 灯亮；松开变 1 → 灯灭 */
function ButtonDemo() {
  const [pressed, setPressed] = useState(false);

  return (
    <Shell
      footer={
        <span className="text-[11px] text-muted">
          按住下面的按键试一次：管脚 5 变成 0，灯才亮；松手就是 1。
        </span>
      }
    >
      <div className="space-y-1">
        <div className={HAT}>当 Arduino 启动</div>
        <div className={LOOP}>重复执行</div>
        <div className="ml-2 space-y-1 border-l-2 border-brand/20 pl-2">
          <div className={cx(BLOCK, pressed ? ACTIVE : IDLE)}>如果 数字输入 5 = 0 那么</div>
          <div className={cx(BLOCK, "ml-2", pressed ? ACTIVE : IDLE)}>数字输出 4 = 高</div>
          <div className={cx(BLOCK, !pressed ? ACTIVE : IDLE)}>否则</div>
          <div className={cx(BLOCK, "ml-2", !pressed ? ACTIVE : IDLE)}>数字输出 4 = 低</div>
        </div>
      </div>

      <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 py-3">
        <Led on={pressed} />
        <p className="text-[11px] text-muted">
          管脚 5 ={" "}
          <span className={pressed ? "font-medium text-brand" : "font-medium text-ink"}>
            {pressed ? "0" : "1"}
          </span>
        </p>
        <button
          type="button"
          aria-pressed={pressed}
          onPointerDown={() => setPressed(true)}
          onPointerUp={() => setPressed(false)}
          onPointerLeave={() => setPressed(false)}
          onPointerCancel={() => setPressed(false)}
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              setPressed(true);
            }
          }}
          onKeyUp={() => setPressed(false)}
          onBlur={() => setPressed(false)}
          onContextMenu={(e) => e.preventDefault()}
          className={cx(
            "h-12 w-full max-w-[168px] touch-none select-none rounded-xl border-2 text-xs font-medium transition-all",
            pressed
              ? "translate-y-px border-brand bg-brand-soft text-brand"
              : "border-line bg-slate-50 text-ink",
          )}
        >
          按住我
        </button>
      </div>
    </Shell>
  );
}

function assertNever(value: never): never {
  throw new Error(`未知的硬件演示类型：${String(value)}`);
}

/** 第 3 周：光敏读数小于阈值就点灯 —— 用手挡住/移开切换输入 */
function LightSensorDemo() {
  const [dark, setDark] = useState(false);
  const value = dark ? 320 : 950;
  const on = value < 800;

  return (
    <Shell
      footer={
        <>
          <button
            type="button"
            aria-pressed={dark}
            onClick={() => setDark((d) => !d)}
            className="rounded-full border border-brand/50 bg-brand-soft px-3 py-1 text-[11px] font-medium text-brand"
          >
            {dark ? "把手移开" : "用手挡住"}
          </button>
          <span className="ml-auto text-[11px] text-muted">
            800 只是起始值，按实际读数取中间数
          </span>
        </>
      }
    >
      <div className="space-y-1">
        <div className={HAT}>当 Arduino 启动</div>
        <div className={LOOP}>重复执行</div>
        <div className="ml-2 space-y-1 border-l-2 border-brand/20 pl-2">
          <div className={cx(BLOCK, on ? ACTIVE : IDLE)}>如果 模拟输入 1 &lt; 800 那么</div>
          <div className={cx(BLOCK, "ml-2", on ? ACTIVE : IDLE)}>数字输出 4 = 高</div>
          <div className={cx(BLOCK, !on ? ACTIVE : IDLE)}>否则</div>
          <div className={cx(BLOCK, "ml-2", !on ? ACTIVE : IDLE)}>数字输出 4 = 低</div>
        </div>
      </div>

      <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 py-3">
        <Led on={on} />
        <p className="text-[11px] text-muted">
          1 号口读数 ={" "}
          <span className={on ? "font-medium text-amber-600" : "font-medium text-ink"}>{value}</span>
        </p>
        <p className="text-xs font-medium text-ink">
          灯：{on ? "亮" : "灭"}（{dark ? "天黑了" : "天还亮"}）
        </p>
      </div>
    </Shell>
  );
}

export function BlockDemo({ kind }: { kind: HardwareDemoKind }) {
  switch (kind) {
    case "led-blink":
      return <BlinkDemo />;
    case "button-led":
      return <ButtonDemo />;
    case "light-sensor":
      return <LightSensorDemo />;
    default:
      return assertNever(kind);
  }
}
