import type { HardwareDemoKind } from "@/lib/domain/hardware-course";

/**
 * 接线示意图：纯内联 SVG，按容器宽度等比缩放。
 * 颜色语义与课程一致：黄线 = 信号线，黑线 = 地线，开发板统一紫色描边。
 */

const SIGNAL = "#d97706";
const GROUND = "#111827";
const BOARD = "#4b3fe3";
const BOARD_FILL = "#eef0ff";
const LABEL = "#6b7280";

function Board() {
  return (
    <>
      <rect
        x="12"
        y="26"
        width="112"
        height="148"
        rx="10"
        fill={BOARD_FILL}
        stroke={BOARD}
        strokeWidth="1.5"
      />
      <text x="68" y="48" textAnchor="middle" fontSize="12" fontWeight="600" fill={BOARD}>
        ESP32
      </text>
    </>
  );
}

function Pin({
  y,
  label,
  color,
}: {
  y: number;
  label: string;
  color: string;
}) {
  return (
    <>
      <text x="116" y={y + 4} textAnchor="end" fontSize="10" fill={LABEL}>
        {label}
      </text>
      <rect x="124" y={y - 4} width="10" height="8" rx="2" fill={color} />
    </>
  );
}

/** 第 1 周：GPIO4 → 220Ω → LED 长脚 → 短脚 → GND */
function LedWiring() {
  return (
    <>
      <Board />
      <Pin y={82} label="GPIO4" color={SIGNAL} />
      <Pin y={146} label="GND" color={GROUND} />

      <path d="M134 82 H200" stroke={SIGNAL} strokeWidth="2" fill="none" />
      <rect
        x="200"
        y="74"
        width="64"
        height="16"
        rx="3"
        fill="#fffbeb"
        stroke={SIGNAL}
        strokeWidth="1.5"
      />
      <text x="232" y="86" textAnchor="middle" fontSize="10" fill="#b45309">
        220Ω
      </text>
      <path d="M264 82 H310" stroke={SIGNAL} strokeWidth="2" fill="none" />

      <polygon points="310,64 310,100 338,82" fill="#fbbf24" stroke={SIGNAL} strokeWidth="1.5" />
      <line x1="338" y1="64" x2="338" y2="100" stroke={GROUND} strokeWidth="3" />

      <path
        d="M338 82 H404 V146 H134"
        stroke={GROUND}
        strokeWidth="2"
        fill="none"
        strokeLinejoin="round"
      />

      <text x="306" y="122" textAnchor="middle" fontSize="10" fill={LABEL}>
        长脚 ＋
      </text>
      <text x="352" y="122" textAnchor="middle" fontSize="10" fill={LABEL}>
        短脚 －
      </text>
      <text x="232" y="112" textAnchor="middle" fontSize="10" fill={LABEL}>
        电阻（限流）
      </text>
      <text x="324" y="48" textAnchor="middle" fontSize="10" fill={LABEL}>
        LED
      </text>
    </>
  );
}

/** 第 2 周：按键一端 GPIO5，一端 GND；按下去管脚被拉到 0 */
function ButtonWiring() {
  return (
    <>
      <Board />
      <Pin y={70} label="GPIO5" color={SIGNAL} />
      <Pin y={140} label="GND" color={GROUND} />

      <path d="M134 70 H290" stroke={SIGNAL} strokeWidth="2" fill="none" />
      <circle cx="296" cy="70" r="4" fill="#fff" stroke={GROUND} strokeWidth="2" />
      <line x1="298" y1="64" x2="352" y2="50" stroke={GROUND} strokeWidth="3" strokeLinecap="round" />
      <circle cx="358" cy="70" r="4" fill="#fff" stroke={GROUND} strokeWidth="2" />
      <path
        d="M362 70 H404 V140 H134"
        stroke={GROUND}
        strokeWidth="2"
        fill="none"
        strokeLinejoin="round"
      />

      <text x="326" y="34" textAnchor="middle" fontSize="10" fill={LABEL}>
        按键（开关）
      </text>
      <text x="326" y="118" textAnchor="middle" fontSize="10" fill={LABEL}>
        按下去两根线连上
      </text>
    </>
  );
}

const CAPTION: Record<HardwareDemoKind, string> = {
  "led-blink": "长脚（＋）经 220Ω 电阻接 GPIO4，短脚（－）接 GND。黄线走信号，黑线回地。",
  "button-led": "按键一端接 GPIO5，另一端接 GND；按键没有正负极，接反也能用。按下去管脚 5 就变成 0。",
};

function assertNever(value: never): never {
  throw new Error(`未知的硬件演示类型：${String(value)}`);
}

function wiringFor(kind: HardwareDemoKind) {
  switch (kind) {
    case "led-blink":
      return <LedWiring />;
    case "button-led":
      return <ButtonWiring />;
    default:
      return assertNever(kind);
  }
}

export function HardwareDiagram({ kind }: { kind: HardwareDemoKind }) {
  return (
    <figure className="mt-2 rounded-lg border border-line bg-white p-3">
      <figcaption className="flex flex-wrap items-center gap-x-2 text-[11px] text-muted">
        <span className="text-ink">接线示意图</span>
        <span>黄线 = 信号</span>
        <span>黑线 = 地（GND）</span>
      </figcaption>
      <svg
        viewBox="0 0 440 200"
        className="mt-1 h-auto w-full"
        role="img"
        aria-label={`接线示意图：${CAPTION[kind]}`}
      >
        {wiringFor(kind)}
      </svg>
      <p className="text-[11px] leading-5 text-muted">{CAPTION[kind]}</p>
    </figure>
  );
}
