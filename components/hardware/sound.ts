/**
 * 硬件演示音效：Web Audio 现场合成，不入库任何音频文件。
 * 只在孩子点击/按住等明确操作时触发（浏览器要求用户手势才能出声），
 * 自动播放的闪烁循环不发声，避免「没点也响」的吵闹感。
 */

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function tone(
  freq: number,
  start: number,
  dur: number,
  type: OscillatorType,
  peak: number,
) {
  const c = getCtx();
  if (!c) return;
  const osc = c.createOscillator();
  const gain = c.createGain();
  const t0 = c.currentTime + start;
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

/** 灯亮 / 换速度：轻快的「叮叮」两声 */
export function playDing() {
  tone(880, 0, 0.18, "sine", 0.1);
  tone(1318, 0.09, 0.2, "sine", 0.07);
}

/** 按键按下：短促的「咔哒」 */
export function playClick() {
  tone(210, 0, 0.07, "square", 0.05);
}

/** 天黑 / 猫头鹰睁眼：低低的「咕～咕」两声 */
export function playHoot() {
  tone(300, 0, 0.16, "sine", 0.1);
  tone(250, 0.2, 0.24, "sine", 0.1);
}
