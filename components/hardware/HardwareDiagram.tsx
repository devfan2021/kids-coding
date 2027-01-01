import type { HardwareDemoKind } from "@/lib/domain/hardware-course";

/**
 * 接线示意图：纯内联 SVG，按容器宽度等比缩放。
 *
 * 第 1 周用「实物俯视图 + 电流在跑」：灯珠、电阻、面包板孔都画成孩子手里拿得到的样子，
 * 黄点是顺着线路跑的电流，灯珠同时发光，用来讲「一圈闭合才亮」。
 * 第 2 周仍是元件符号图，待第 1 周试点确认后再统一。
 */

const SIGNAL = "#d97706";
const GROUND = "#111827";
const BOARD = "#4b3fe3";
const BOARD_FILL = "#eef0ff";
const LABEL = "#6b7280";

/** 第 2 周的符号图：开发板 + 按键开关 */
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

function Pin({ y, label, color }: { y: number; label: string; color: string }) {
  return (
    <>
      <text x="116" y={y + 4} textAnchor="end" fontSize="10" fill={LABEL}>
        {label}
      </text>
      <rect x="124" y={y - 4} width="10" height="8" rx="2" fill={color} />
    </>
  );
}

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

/** 第 1 周：面包板实物俯视 —— 4 号口 → 电阻 → 灯长腿 → 灯短腿 → 地 */
function BreadboardLedWiring() {
  const signalPath = "M242 190 H460 V262";
  const groundPath = "M480 298 H252 V230 H242";

  return (
    <>
      {/* 面包板：两排孔，长腿插上排、短腿插下排，地线从下排绕回去，不跨线 */}
      <rect x="40" y="240" width="640" height="80" rx="10" fill="#f1f2f4" stroke="#e5e7eb" />
      {[262, 298].map((cy) =>
        Array.from({ length: 17 }, (_, i) => (
          <circle key={`${cy}-${i}`} cx={70 + i * 36} cy={cy} r="4" fill="#fff" stroke="#d1d5db" />
        )),
      )}
      <text x="680" y="232" textAnchor="end" fontSize="10" fill="#9ca3af">
        面包板（插在孔里）
      </text>

      {/* 开发板 */}
      <rect x="60" y="96" width="170" height="152" rx="12" fill={BOARD_FILL} stroke={BOARD} strokeWidth="1.5" />
      <text x="145" y="128" textAnchor="middle" fontSize="14" fontWeight="600" fill={BOARD}>
        ESP32
      </text>
      <rect x="230" y="186" width="12" height="8" rx="2" fill={SIGNAL} />
      <text x="222" y="191" textAnchor="end" fontSize="11" fill={LABEL}>
        4 号口
      </text>
      <rect x="230" y="226" width="12" height="8" rx="2" fill={GROUND} />
      <text x="222" y="231" textAnchor="end" fontSize="11" fill={LABEL}>
        地
      </text>

      {/* 信号：4 号口 → 电阻 → 长腿 → 上排孔 */}
      <path d="M242 190 H300" stroke={SIGNAL} strokeWidth="2" fill="none" />
      <rect x="300" y="178" width="80" height="24" rx="12" fill="#f7ecd8" stroke="#b08968" />
      <line x1="318" y1="178" x2="318" y2="202" stroke="#dc2626" strokeWidth="5" />
      <line x1="332" y1="178" x2="332" y2="202" stroke="#dc2626" strokeWidth="5" />
      <line x1="346" y1="178" x2="346" y2="202" stroke="#78350f" strokeWidth="5" />
      <text x="340" y="170" textAnchor="middle" fontSize="10" fill={LABEL}>
        电阻 220Ω
      </text>
      <path d="M380 190 H460" stroke={SIGNAL} strokeWidth="2" fill="none" />

      {/* 灯珠：两条腿分别插进上下两排孔 */}
      <circle cx="470" cy="150" r="36" fill="#fbbf24" opacity="0.4" className="led-glow" />
      <circle cx="470" cy="150" r="24" fill="#fca5a5" stroke="#ef4444" strokeWidth="1.5" />
      <circle cx="462" cy="142" r="6" fill="#fee2e2" opacity="0.8" />
      <line x1="460" y1="174" x2="460" y2="262" stroke={SIGNAL} strokeWidth="2" />
      <line x1="480" y1="174" x2="480" y2="298" stroke={GROUND} strokeWidth="2" />
      <text x="470" y="112" textAnchor="middle" fontSize="10" fill={LABEL}>
        灯珠
      </text>
      <text x="450" y="228" textAnchor="end" fontSize="10" fill={LABEL}>
        长腿 ＋
      </text>
      <text x="492" y="228" fontSize="10" fill={LABEL}>
        短腿 －
      </text>

      {/* 回路：短腿从上排孔绕回地 */}
      <path d={groundPath} stroke={GROUND} strokeWidth="2" fill="none" strokeLinejoin="round" />

      {/* 电流在跑 */}
      <path d={signalPath} stroke="#f59e0b" strokeWidth="3" fill="none" opacity="0.85" className="current-flow" strokeLinejoin="round" />
      <path d={groundPath} stroke="#f59e0b" strokeWidth="2" fill="none" opacity="0.5" className="current-flow" strokeLinejoin="round" />
      {[0, 1.1, 2.2].map((begin) => (
        <circle key={begin} r="5" fill={SIGNAL} opacity="0.9">
          <animateMotion dur="3.3s" begin={`${begin}s`} repeatCount="indefinite" path={signalPath} />
        </circle>
      ))}
    </>
  );
}

const CAPTION: Record<HardwareDemoKind, string> = {
  "led-blink": "灯珠两条腿插在下面那排孔里：长腿（＋）先经过电阻接 4 号口，短腿（－）回到地。黄点在跑 = 电流在跑，跑满一整圈灯才会亮。",
  "button-led": "按键一端接 GPIO5，另一端接 GND；按键没有正负极，接反也能用。按下去管脚 5 就变成 0。",
};

export function HardwareDiagram({ kind }: { kind: HardwareDemoKind }) {
  return (
    <figure className="mt-2 rounded-lg border border-line bg-white p-3">
      <figcaption className="flex flex-wrap items-center gap-x-2 text-[11px] text-muted">
        <span className="text-ink">接线示意图</span>
        <span>黄线 = 信号</span>
        <span>黑线 = 地</span>
      </figcaption>
      <svg
        viewBox={kind === "led-blink" ? "0 0 720 340" : "0 0 440 200"}
        className="mt-1 h-auto w-full"
        role="img"
        aria-label={`接线示意图：${CAPTION[kind]}`}
      >
        {kind === "led-blink" ? <BreadboardLedWiring /> : <ButtonWiring />}
      </svg>
      <p className="text-[11px] leading-5 text-muted">{CAPTION[kind]}</p>
    </figure>
  );
}
