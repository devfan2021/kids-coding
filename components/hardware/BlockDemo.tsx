"use client";

import { useEffect, useState } from "react";
import type { HardwareDemoKind } from "@/lib/domain/hardware-course";
import { Owl, StarBurst, useCelebrate } from "@/components/hardware/Owl";
import { playClick, playDing, playHoot } from "@/components/hardware/sound";

/**
 * 积木运行动画：左边高亮「正在执行的积木」，右边让元件状态跟着变。
 * 目的不是炫技，是让孩子看见「积木顺序 → 灯亮灭」这条因果；
 * 第 1–3 课另配猫头鹰小搭档、音效与星星奖励（见 Owl.tsx / sound.ts）。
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
  const { burst, happy, celebrate } = useCelebrate();

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setStep((s) => (s + 1) % 4), speed);
    return () => clearTimeout(timer);
  }, [step, playing, speed]);

  const on = step === 0 || step === 1;

  const pickSpeed = (s: number) => {
    setSpeed(s);
    setStep(0);
    playDing();
    celebrate();
  };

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
          <span className="ml-1 text-[11px] text-muted">眨眼速度</span>
          {speeds.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={speed === s}
              onClick={() => pickSpeed(s)}
              className={cx(chip, speed === s ? chipOn : chipOff)}
            >
              {s === 100 ? "快快眨" : "慢慢眨"}
              <span className="ml-1 text-[10px] opacity-70">{s} 毫秒</span>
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
        <div className="relative">
          <StarBurst trigger={burst} />
          <Owl state={happy ? "happy" : on ? "awake" : "sleepy"} />
        </div>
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
  const { burst, happy, celebrate } = useCelebrate();

  const press = () => {
    setPressed(true);
    playClick();
    celebrate();
  };
  const release = () => setPressed(false);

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
        <div className="relative">
          <StarBurst trigger={burst} />
          <Owl state={happy ? "happy" : pressed ? "awake" : "sleepy"} />
        </div>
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
          onPointerDown={press}
          onPointerUp={release}
          onPointerLeave={release}
          onPointerCancel={release}
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              press();
            }
          }}
          onKeyUp={release}
          onBlur={release}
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
  const { burst, happy, celebrate } = useCelebrate();

  const toggle = () => {
    const next = !dark;
    setDark(next);
    if (next) {
      playHoot();
      celebrate();
    } else {
      playClick();
    }
  };

  return (
    <Shell
      footer={
        <>
          <button
            type="button"
            aria-pressed={dark}
            onClick={toggle}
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
        <div className="relative">
          <StarBurst trigger={burst} />
          <Owl state={happy ? "happy" : on ? "awake" : "sleepy"} />
        </div>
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

/** 第 4 周：手离得近就叫 —— 拖动改变距离，蜂鸣器跟着响或不响 */
function UltrasonicDemo() {
  const [distance, setDistance] = useState(35);
  const near = distance < 20;
  const [beeped, setBeeped] = useState(false);

  function playBeep() {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.value = 1200;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
    osc.onended = () => void ctx.close();
    setBeeped(true);
    window.setTimeout(() => setBeeped(false), 400);
  }

  return (
    <Shell
      footer={
        <>
          <label htmlFor="sonar-distance" className="text-[11px] text-muted">
            手离得远近
          </label>
          <input
            id="sonar-distance"
            type="range"
            min={5}
            max={60}
            step={1}
            value={distance}
            onChange={(e) => setDistance(Number(e.target.value))}
            className="h-1.5 w-full max-w-[220px] accent-amber-600"
          />
          <span className="text-[11px] font-medium text-ink">{distance} 厘米</span>
          <button
            type="button"
            onClick={playBeep}
            disabled={!near}
            className={cx(
              "rounded-full border px-2.5 py-1 text-[11px] transition-colors",
              near ? chipOn : "border-line bg-white text-muted opacity-60",
            )}
          >
            听听叫声
          </button>
          <span className="ml-auto text-[11px] text-muted">20 厘米以内会叫</span>
        </>
      }
    >
      <div className="space-y-1">
        <div className={HAT}>当 Arduino 启动</div>
        <div className={LOOP}>重复执行</div>
        <div className="ml-2 space-y-1 border-l-2 border-brand/20 pl-2">
          <div className={cx(BLOCK, IDLE)}>距离 = 超声波测距 6 / 7 号口</div>
          <div className={cx(BLOCK, near ? ACTIVE : IDLE)}>如果 距离 &lt; 20 那么</div>
          <div className={cx(BLOCK, "ml-2", near ? ACTIVE : IDLE)}>蜂鸣器 响</div>
          <div className={cx(BLOCK, !near ? ACTIVE : IDLE)}>否则</div>
          <div className={cx(BLOCK, "ml-2", !near ? ACTIVE : IDLE)}>蜂鸣器 不响</div>
        </div>
      </div>

      <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 py-3">
        <p className="text-[11px] text-muted">
          量出来 ={" "}
          <span className={cx("font-medium", near ? "text-amber-600" : "text-ink")}>{distance}</span> 厘米
        </p>
        <div className="relative flex h-12 w-12 items-center justify-center">
          {near && (
            <>
              <span className="absolute inset-0 animate-ping rounded-full bg-amber-300/40" />
              <span className="absolute inset-1 rounded-full bg-amber-300/50" />
            </>
          )}
          <span
            aria-hidden
            className={cx(
              "relative block h-7 w-7 rounded-full border-2 transition-colors",
              near ? "border-amber-500 bg-amber-400" : "border-line bg-slate-200",
            )}
          />
        </div>
        <p className="text-xs font-medium text-ink">
          蜂鸣器：{near ? "叫" : "安静"}
          {beeped ? " · 哔" : ""}
        </p>
      </div>
    </Shell>
  );
}

/** 第 5 周：亮度 0→255→0 慢慢变，灯跟着从暗到亮再到暗 */
function BreathingDemo() {
  const [value, setValue] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [rising, setRising] = useState(true);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      setValue((v) => {
        const next = rising ? v + 5 : v - 5;
        if (next >= 255) {
          setRising(false);
          return 255;
        }
        if (next <= 0) {
          setRising(true);
          return 0;
        }
        return next;
      });
    }, 45);
    return () => clearTimeout(timer);
  }, [value, playing, rising]);

  const ratio = value / 255;
  // 碰壁时高亮「掉头」那两块，其余时间高亮正在改亮度的那块
  const active = value >= 250 ? 1 : value <= 5 ? 2 : 0;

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
          <label htmlFor="led-brightness" className="ml-1 text-[11px] text-muted">
            自己试着调
          </label>
          <input
            id="led-brightness"
            type="range"
            min={0}
            max={255}
            step={1}
            value={value}
            onChange={(e) => {
              setPlaying(false);
              setValue(Number(e.target.value));
            }}
            className="h-1.5 w-full max-w-[200px] accent-amber-600"
          />
          <span className="text-[11px] font-medium text-ink">{value}</span>
          <span className="ml-auto text-[11px] text-muted">0 = 不亮，255 = 最亮</span>
        </>
      }
    >
      <div className="space-y-1">
        <div className={HAT}>当 Arduino 启动</div>
        <div className={LOOP}>重复执行</div>
        <div className="ml-2 space-y-1 border-l-2 border-brand/20 pl-2">
          <div className={cx(BLOCK, active === 0 ? ACTIVE : IDLE)}>亮度 = 亮度 + 方向 × 5</div>
          <div className={cx(BLOCK, active === 0 ? ACTIVE : IDLE)}>模拟输出 4 = 亮度</div>
          <div className={cx(BLOCK, IDLE)}>延时 30 毫秒</div>
          <div className={cx(BLOCK, active === 1 ? ACTIVE : IDLE)}>如果 亮度 ≥ 255 那么 方向 = -1</div>
          <div className={cx(BLOCK, active === 2 ? ACTIVE : IDLE)}>如果 亮度 ≤ 0 那么 方向 = 1</div>
        </div>
      </div>

      <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 py-3">
        <span
          aria-hidden
          className="block h-9 w-9 rounded-full border-2 border-amber-500 transition-[background-color,box-shadow] duration-75"
          style={{
            backgroundColor: `rgba(251, 191, 36, ${0.08 + ratio * 0.92})`,
            boxShadow: `0 0 ${4 + ratio * 22}px ${1 + ratio * 5}px rgba(251, 191, 36, ${0.15 + ratio * 0.5})`,
          }}
        />
        <div className="h-2 w-full max-w-[168px] overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-amber-400 transition-[width] duration-75"
            style={{ width: `${Math.max(2, ratio * 100)}%` }}
          />
        </div>
        <p className="text-[11px] text-muted">
          4 号口 = <span className="font-medium text-ink">{value}</span> / 255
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
    case "ultrasonic-buzzer":
      return <UltrasonicDemo />;
    case "breathing-led":
      return <BreathingDemo />;
    default:
      return assertNever(kind);
  }
}
