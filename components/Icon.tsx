import {
  ArrowRight,
  BookOpen,
  Bot,
  Braces,
  CheckCircle,
  ChevronLeft,
  FileDown,
  FileText,
  GraduationCap,
  History,
  Lightbulb,
  PlayCircle,
  Puzzle,
  RotateCcw,
  Settings,
  Shield,
  Star,
  Terminal,
  Timer,
  Users,
  XCircle,
  Zap,
} from "lucide-react";
import type { LucideProps } from "lucide-react";

/**
 * 名称 → 组件 显式注册表：新增图标在这里加一行，保持按需 tree-shake。
 * 名称与 config/ 里的 icon 字段对应（字符串名，避免 config 依赖 React 组件）。
 */
const registry = {
  "arrow-right": ArrowRight,
  "book-open": BookOpen,
  bot: Bot,
  braces: Braces,
  "check-circle": CheckCircle,
  "chevron-left": ChevronLeft,
  "file-down": FileDown,
  "file-text": FileText,
  "graduation-cap": GraduationCap,
  history: History,
  lightbulb: Lightbulb,
  "play-circle": PlayCircle,
  puzzle: Puzzle,
  "rotate-ccw": RotateCcw,
  settings: Settings,
  shield: Shield,
  star: Star,
  terminal: Terminal,
  timer: Timer,
  users: Users,
  "x-circle": XCircle,
  zap: Zap,
} as const;

export type IconName = keyof typeof registry;

export function Icon({
  name,
  size = 16,
  strokeWidth = 1.8,
  ...props
}: { name: IconName } & LucideProps) {
  const Cmp = registry[name];
  if (!Cmp) return null;
  return <Cmp size={size} strokeWidth={strokeWidth} {...props} />;
}
