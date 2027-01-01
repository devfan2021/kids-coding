import type { HardwareDemoKind } from "@/lib/domain/hardware-course";

/**
 * 接线示意图：纯内联 SVG，按容器宽度等比缩放。
 *
 * 第 1 周：面包板实物俯视，灯珠/电阻/孔位画出真实样子，黄点顺线路跑，讲「跑满一圈才亮」。
 * 第 2、3 周：新器件都是模块，用杜邦线接，所以画成「模块 + 平行三线」，不画插孔关系，
 *            避免孩子把模块也往面包板里插。
 */

const SIGNAL = "#d97706";
const ECHO = "#059669";
const GROUND = "#111827";
const POWER = "#dc2626";
const BOARD = "#4b3fe3";
const BOARD_FILL = "#eef0ff";
const LABEL = "#6b7280";

function DevBoard({ title = "ESP32" }: { title?: string }) {
  return (
    <>
      <rect x="60" y="96" width="170" height="152" rx="12" fill={BOARD_FILL} stroke={BOARD} strokeWidth="1.5" />
      <text x="145" y="128" textAnchor="middle" fontSize="14" fontWeight="600" fill={BOARD}>
        {title}
      </text>
    </>
  );
}

function Pad({ y, label, color }: { y: number; label: string; color: string }) {
  return (
    <>
      <rect x="230" y={y - 4} width="12" height="8" rx="2" fill={color} />
      <text x="222" y={y + 5} textAnchor="end" fontSize="11" fill={LABEL}>
        {label}
      </text>
    </>
  );
}

/** 第 1 周：4 号口 → 电阻 → 灯长腿 → 灯短腿 → 地 */
function BreadboardLedWiring() {
  const signalPath = "M242 190 H460 V262";
  const groundPath = "M480 298 H252 V230 H242";

  return (
    <>
      <rect x="40" y="240" width="640" height="80" rx="10" fill="#f1f2f4" stroke="#e5e7eb" />
      {[262, 298].map((cy) =>
        Array.from({ length: 17 }, (_, i) => (
          <circle key={`${cy}-${i}`} cx={70 + i * 36} cy={cy} r="4" fill="#fff" stroke="#d1d5db" />
        )),
      )}
      <text x="680" y="232" textAnchor="end" fontSize="10" fill="#9ca3af">
        面包板（插在孔里）
      </text>

      <DevBoard />
      <Pad y={190} label="4 号口" color={SIGNAL} />
      <Pad y={230} label="地" color={GROUND} />

      <path d="M242 190 H300" stroke={SIGNAL} strokeWidth="2" fill="none" />
      <rect x="300" y="178" width="80" height="24" rx="12" fill="#f7ecd8" stroke="#b08968" />
      <line x1="318" y1="178" x2="318" y2="202" stroke="#dc2626" strokeWidth="5" />
      <line x1="332" y1="178" x2="332" y2="202" stroke="#dc2626" strokeWidth="5" />
      <line x1="346" y1="178" x2="346" y2="202" stroke="#78350f" strokeWidth="5" />
      <text x="340" y="170" textAnchor="middle" fontSize="10" fill={LABEL}>
        电阻 220Ω
      </text>
      <path d="M380 190 H460" stroke={SIGNAL} strokeWidth="2" fill="none" />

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

      <path d={groundPath} stroke={GROUND} strokeWidth="2" fill="none" strokeLinejoin="round" />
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

/** 第 2 周：按键模块两端 —— 一头 5 号口，一头地；按下两根线就连上 */
function ButtonModuleWiring() {
  const signal = "M242 170 H480";
  return (
    <>
      <DevBoard />
      <Pad y={170} label="5 号口" color={SIGNAL} />
      <Pad y={225} label="地" color={GROUND} />

      <rect x="500" y="140" width="110" height="90" rx="10" fill="#e8f0fe" stroke="#3b82f6" strokeWidth="1.5" />
      <circle cx="555" cy="176" r="18" fill="#bfdbfe" stroke="#2563eb" strokeWidth="1.5" />
      <rect x="480" y="166" width="20" height="8" rx="2" fill={SIGNAL} />
      <rect x="480" y="221" width="20" height="8" rx="2" fill={GROUND} />
      <text x="555" y="130" textAnchor="middle" fontSize="11" fill={LABEL}>
        按键模块
      </text>
      <text x="555" y="252" textAnchor="middle" fontSize="10" fill={LABEL}>
        按住 = 两根线连上
      </text>

      <path d="M242 225 H480" stroke={GROUND} strokeWidth="2" fill="none" />
      <path d={signal} stroke={SIGNAL} strokeWidth="2" fill="none" />
      <path d={signal} stroke="#f59e0b" strokeWidth="3" fill="none" opacity="0.85" className="current-flow" />
      <circle r="5" fill={SIGNAL} opacity="0.9">
        <animateMotion dur="2.4s" repeatCount="indefinite" path={signal} />
      </circle>

      <text x="360" y="300" textAnchor="middle" fontSize="10" fill="#9ca3af">
        灯还是第 1 周那套：4 号口 → 电阻 → 灯 → 地
      </text>
    </>
  );
}

/** 第 3 周：光敏模块三条线 —— 电源 / 1 号口 / 地 */
function LightSensorWiring() {
  const signal = "M242 190 H480";
  return (
    <>
      <DevBoard />
      <Pad y={140} label="电源" color={POWER} />
      <Pad y={190} label="1 号口" color={SIGNAL} />
      <Pad y={240} label="地" color={GROUND} />

      <rect x="500" y="100" width="110" height="160" rx="10" fill="#e8f0fe" stroke="#3b82f6" strokeWidth="1.5" />
      <circle cx="555" cy="172" r="24" fill="#fde68a" stroke="#d97706" strokeWidth="1.5" />
      <circle cx="555" cy="172" r="10" fill="#fbbf24" stroke="#d97706" strokeWidth="1" />
      <rect x="480" y="136" width="20" height="8" rx="2" fill={POWER} />
      <rect x="480" y="186" width="20" height="8" rx="2" fill={SIGNAL} />
      <rect x="480" y="236" width="20" height="8" rx="2" fill={GROUND} />
      <text x="555" y="124" textAnchor="middle" fontSize="11" fill={LABEL}>
        光敏模块
      </text>
      <text x="555" y="280" textAnchor="middle" fontSize="10" fill={LABEL}>
        挡住 = 数字变小
      </text>

      <path d="M242 140 H480" stroke={POWER} strokeWidth="2" fill="none" />
      <path d="M242 240 H480" stroke={GROUND} strokeWidth="2" fill="none" />
      <path d={signal} stroke={SIGNAL} strokeWidth="2" fill="none" />
      <path d={signal} stroke="#f59e0b" strokeWidth="3" fill="none" opacity="0.85" className="current-flow" />
      <circle r="5" fill={SIGNAL} opacity="0.9">
        <animateMotion dur="2.4s" repeatCount="indefinite" path={signal} />
      </circle>

      <text x="360" y="300" textAnchor="middle" fontSize="10" fill="#9ca3af">
        灯还是第 1 周那套：4 号口 → 电阻 → 灯 → 地
      </text>
    </>
  );
}

/** 第 4 周：超声波模块四条线 + 喊出去的声音遇到东西再弹回来 */
function UltrasonicWiring() {
  const stubs = [
    { y: 130, color: POWER },
    { y: 170, color: SIGNAL },
    { y: 205, color: ECHO },
    { y: 240, color: GROUND },
  ];

  return (
    <>
      <DevBoard />
      <Pad y={130} label="电源" color={POWER} />
      <Pad y={170} label="6 号口" color={SIGNAL} />
      <Pad y={205} label="7 号口" color={ECHO} />
      <Pad y={240} label="地" color={GROUND} />

      <rect x="470" y="104" width="132" height="150" rx="10" fill="#e8f0fe" stroke="#3b82f6" strokeWidth="1.5" />
      <text x="536" y="94" textAnchor="middle" fontSize="11" fill={LABEL}>
        超声波模块
      </text>
      <circle cx="556" cy="150" r="17" fill="#bfdbfe" stroke="#2563eb" strokeWidth="1.5" />
      <circle cx="556" cy="196" r="17" fill="#bfdbfe" stroke="#2563eb" strokeWidth="1.5" />
      <text x="556" y="155" textAnchor="middle" fontSize="10" fill="#1d4ed8">
        发
      </text>
      <text x="556" y="201" textAnchor="middle" fontSize="10" fill="#1d4ed8">
        收
      </text>

      {stubs.map((stub) => (
        <rect key={stub.y} x="458" y={stub.y - 4} width="20" height="8" rx="2" fill={stub.color} />
      ))}

      <path d="M242 130 H470" stroke={POWER} strokeWidth="2" fill="none" />
      <path d="M242 170 H470" stroke={SIGNAL} strokeWidth="2" fill="none" />
      <path d="M242 205 H470" stroke={ECHO} strokeWidth="2" fill="none" />
      <path d="M242 240 H470" stroke={GROUND} strokeWidth="2" fill="none" />
      <path d="M242 170 H470" stroke="#f59e0b" strokeWidth="3" fill="none" opacity="0.85" className="current-flow" />
      <circle r="5" fill={SIGNAL} opacity="0.9">
        <animateMotion dur="2.4s" repeatCount="indefinite" path="M242 170 H470" />
      </circle>

      <rect x="650" y="112" width="44" height="134" rx="8" fill="#f3f4f6" stroke="#d1d5db" />
      <text x="668" y="266" textAnchor="middle" fontSize="10" fill={LABEL}>
        东西
      </text>
      {[610, 622, 634].map((x, i) => (
        <path
          key={x}
          d={`M${x} 134 q12 22 0 44`}
          fill="none"
          stroke={SIGNAL}
          strokeWidth="2"
          strokeLinecap="round"
          className="sonar-wave"
          style={{ animationDelay: `${i * 0.4}s` }}
        />
      ))}
      <circle cx="556" cy="196" r="23" fill={ECHO} opacity="0.18" className="led-glow" />

      <line x1="604" y1="290" x2="648" y2="290" stroke="#9ca3af" strokeDasharray="4 3" />
      <line x1="604" y1="284" x2="604" y2="296" stroke="#9ca3af" />
      <line x1="648" y1="284" x2="648" y2="296" stroke="#9ca3af" />
      <text x="626" y="280" textAnchor="middle" fontSize="10" fill={LABEL}>
        25 厘米
      </text>
    </>
  );
}

/** 第 5 周：不画接线（沿用第 1 周），画「0–255 一共 256 档」的亮度对照 */
function BrightnessScale() {
  const columns = [
    { x: 160, value: "0", label: "不亮", fill: "#e5e7eb", stroke: "#9ca3af", glow: 0.1, text: "0" },
    { x: 360, value: "128", label: "一半亮", fill: "#fcd34d", stroke: "#d97706", glow: 0.32, text: "128" },
    { x: 560, value: "255", label: "最亮", fill: "#fbbf24", stroke: "#d97706", glow: 0.55, text: "255" },
  ];

  return (
    <>
      <text x="360" y="60" textAnchor="middle" fontSize="11" fill={LABEL}>
        4 号口的亮度
      </text>
      {columns.map((col) => (
        <g key={col.value}>
          <circle cx={col.x} cy="150" r="46" fill="#fbbf24" opacity={col.glow} />
          <circle cx={col.x} cy="150" r="30" fill={col.fill} stroke={col.stroke} strokeWidth="1.5" />
          <text x={col.x} y="100" textAnchor="middle" fontSize="14" fontWeight="600" fill={LABEL}>
            {col.value}
          </text>
          <text x={col.x} y="214" textAnchor="middle" fontSize="11" fill={LABEL}>
            {col.label}
          </text>
          <line x1={col.x} y1="228" x2={col.x} y2="244" stroke="#e5e7eb" strokeWidth="2" />
        </g>
      ))}

      <line x1="80" y1="258" x2="640" y2="258" stroke="#d1d5db" strokeWidth="2" strokeLinecap="round" />
      {columns.map((col) => (
        <circle key={`${col.value}-dot`} cx={col.x} cy="258" r="3" fill="#9ca3af" />
      ))}
      <text x="80" y="284" fontSize="10" fill="#9ca3af">
        亮度档位
      </text>
      <text x="160" y="284" textAnchor="middle" fontSize="10" fill={LABEL}>
        0
      </text>
      <text x="360" y="284" textAnchor="middle" fontSize="10" fill={LABEL}>
        128
      </text>
      <text x="560" y="284" textAnchor="middle" fontSize="10" fill={LABEL}>
        255
      </text>
      <text x="660" y="284" textAnchor="end" fontSize="10" fill="#9ca3af">
        一共 256 档
      </text>
    </>
  );
}

const CAPTION: Record<HardwareDemoKind, string> = {
  "led-blink":
    "灯珠两条腿插在下面那排孔里：长腿（＋）先经过电阻接 4 号口，短腿（－）回到地。黄点在跑 = 电流在跑，跑满一整圈灯才会亮。",
  "button-led":
    "按键模块只有两根有用的线：一头接 5 号口，一头接地。按住的时候两根线连上，5 号口就被拉到 0。",
  "light-sensor":
    "光敏模块三根线：红线上电源、黄线上 1 号口（读数）、黑线回地。手挡住时读数变小，程序就用这个数字判断「天黑」。",
  "ultrasonic-buzzer":
    "超声波模块四根线：红线电源、黄线 6 号口（喊一声）、绿线 7 号口（听回声）、黑线回地。声音跑一趟要花时间，跑得越久东西越远，板子就是靠这个算出距离的。",
  "breathing-led":
    "第 1 周 4 号口只有「高」和「低」两档，像电灯开关；现在能停在中间任何一档，0 到 255 一共 256 档，所以灯可以慢慢地亮起来、再慢慢暗下去。",
};

interface LegendItem {
  color: string;
  text: string;
}

const LEGEND: Record<HardwareDemoKind, LegendItem[]> = {
  "led-blink": [
    { color: SIGNAL, text: "黄线 = 信号" },
    { color: GROUND, text: "黑线 = 地" },
  ],
  "button-led": [
    { color: SIGNAL, text: "黄线 = 信号" },
    { color: GROUND, text: "黑线 = 地" },
  ],
  "light-sensor": [
    { color: POWER, text: "红线 = 电源" },
    { color: SIGNAL, text: "黄线 = 信号" },
    { color: GROUND, text: "黑线 = 地" },
  ],
  "ultrasonic-buzzer": [
    { color: POWER, text: "红线 = 电源" },
    { color: SIGNAL, text: "黄线 = 喊一声" },
    { color: ECHO, text: "绿线 = 听回声" },
    { color: GROUND, text: "黑线 = 地" },
  ],
  "breathing-led": [],
};

export function HardwareDiagram({ kind }: { kind: HardwareDemoKind }) {
  return (
    <figure className="mt-2 rounded-lg border border-line bg-white p-3">
      <figcaption className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
        <span className="text-ink">{kind === "breathing-led" ? "亮度对照" : "接线示意图"}</span>
        {LEGEND[kind].map((item) => (
          <span key={item.text} className="inline-flex items-center gap-1">
            <span
              aria-hidden
              className="inline-block h-[2px] w-3 rounded-full"
              style={{ backgroundColor: item.color }}
            />
            {item.text}
          </span>
        ))}
      </figcaption>
      <svg
        viewBox="0 0 720 340"
        className="mt-1 h-auto w-full"
        role="img"
        aria-label={`${kind === "breathing-led" ? "亮度对照" : "接线示意图"}：${CAPTION[kind]}`}
      >
        {kind === "led-blink" && <BreadboardLedWiring />}
        {kind === "button-led" && <ButtonModuleWiring />}
        {kind === "light-sensor" && <LightSensorWiring />}
        {kind === "ultrasonic-buzzer" && <UltrasonicWiring />}
        {kind === "breathing-led" && <BrightnessScale />}
      </svg>
      <p className="text-[11px] leading-5 text-muted">{CAPTION[kind]}</p>
    </figure>
  );
}
