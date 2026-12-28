/** Scratch 作品静态检查与评分建议（纯逻辑，不访问 DB / 文件系统） */

export interface ScratchProjectFeatures {
  targets: string[];
  backdrops: string[];
  costumes: string[];
  sounds: string[];
  variables: string[];
  lists: string[];
  broadcasts: string[];
  allOpcodes: string[];
  perTargetOpcodes: Record<string, string[]>;
  perTargetBlockCounts: Record<string, number>;
  perTargetScriptCounts: Record<string, number>;
}

export type ScratchCheckSpec =
  | { kind: "targets"; names: string[] }
  | { kind: "backdrops"; names: string[] }
  | { kind: "costumes"; names: string[] }
  | { kind: "sounds"; names: string[] }
  | { kind: "variables"; names: string[] }
  | { kind: "lists"; names: string[] }
  | { kind: "broadcasts"; names: string[] }
  | { kind: "opcodes"; allOf?: string[]; anyOf?: string[]; target?: string }
  | { kind: "minBlocks"; count: number; target?: string }
  | { kind: "minScripts"; count: number; target?: string };

export interface ScratchCheckRule {
  id: string;
  label: string;
  points: number;
  spec: ScratchCheckSpec;
}

export interface ScratchSubmissionCheck {
  id: string;
  label: string;
  points: number;
  passed: boolean;
  detail: string;
}

export interface ScratchEvaluationResult {
  autoScore: number;
  suggestedScore: number;
  maxScore: number;
  checks: ScratchSubmissionCheck[];
}

type UnknownRecord = Record<string, unknown>;

function isRecord(v: unknown): v is UnknownRecord {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function namesFromSlots(value: unknown): string[] {
  if (!isRecord(value)) return [];
  const out: string[] = [];
  for (const slot of Object.values(value)) {
    if (Array.isArray(slot) && typeof slot[0] === "string") out.push(slot[0]);
  }
  return out;
}

/** 从 project.json 中抽取角色、背景、造型、声音、变量、列表、积木等特征 */
export function extractScratchFeatures(project: unknown): ScratchProjectFeatures {
  if (!isRecord(project) || !Array.isArray(project.targets)) {
    throw new Error("project.json 缺少 targets");
  }
  const targets: string[] = [];
  const backdrops: string[] = [];
  const costumes: string[] = [];
  const sounds: string[] = [];
  const variables: string[] = [];
  const lists: string[] = [];
  const broadcasts: string[] = [];
  const allOpcodeSet = new Set<string>();
  const perTargetOpcodes: Record<string, string[]> = {};
  const perTargetBlockCounts: Record<string, number> = {};
  const perTargetScriptCounts: Record<string, number> = {};

  for (const rawTarget of project.targets) {
    if (!isRecord(rawTarget)) continue;
    const name = typeof rawTarget.name === "string" ? rawTarget.name : "";
    if (name) targets.push(name);

    if (Array.isArray(rawTarget.costumes)) {
      for (const c of rawTarget.costumes) {
        if (isRecord(c) && typeof c.name === "string") {
          costumes.push(c.name);
          if (rawTarget.isStage === true) backdrops.push(c.name);
        }
      }
    }
    if (Array.isArray(rawTarget.sounds)) {
      for (const s of rawTarget.sounds) {
        if (isRecord(s) && typeof s.name === "string") sounds.push(s.name);
      }
    }
    variables.push(...namesFromSlots(rawTarget.variables));
    lists.push(...namesFromSlots(rawTarget.lists));
    broadcasts.push(...namesFromSlots(rawTarget.broadcasts));

    const opcodes = new Set<string>();
    let blockCount = 0;
    let scriptCount = 0;
    if (isRecord(rawTarget.blocks)) {
      for (const block of Object.values(rawTarget.blocks)) {
        if (!isRecord(block)) continue;
        if (typeof block.opcode !== "string") continue;
        opcodes.add(block.opcode);
        allOpcodeSet.add(block.opcode);
        blockCount += 1;
        if (block.shadow !== true && block.topLevel === true) scriptCount += 1;
      }
    }
    perTargetOpcodes[name] = [...opcodes];
    perTargetBlockCounts[name] = blockCount;
    perTargetScriptCounts[name] = scriptCount;
  }

  return {
    targets,
    backdrops,
    costumes,
    sounds,
    variables,
    lists,
    broadcasts,
    allOpcodes: [...allOpcodeSet],
    perTargetOpcodes,
    perTargetBlockCounts,
    perTargetScriptCounts,
  };
}

function checkRule(features: ScratchProjectFeatures, rule: ScratchCheckRule): ScratchSubmissionCheck {
  const { spec } = rule;
  let passed = false;
  let detail = "";
  const missing = (actual: string[], wanted: string[]) => wanted.filter((n) => !actual.includes(n));

  switch (spec.kind) {
    case "targets": {
      const miss = missing(features.targets, spec.names);
      passed = miss.length === 0;
      detail = passed ? `已包含角色：${spec.names.join("、")}` : `缺少角色：${miss.join("、")}`;
      break;
    }
    case "backdrops": {
      const miss = missing(features.backdrops, spec.names);
      passed = miss.length === 0;
      detail = passed ? `已包含背景：${spec.names.join("、")}` : `缺少背景：${miss.join("、")}`;
      break;
    }
    case "costumes": {
      const miss = missing(features.costumes, spec.names);
      passed = miss.length === 0;
      detail = passed ? `已包含造型：${spec.names.join("、")}` : `缺少造型：${miss.join("、")}`;
      break;
    }
    case "sounds": {
      const miss = missing(features.sounds, spec.names);
      passed = miss.length === 0;
      detail = passed ? `已包含声音：${spec.names.join("、")}` : `缺少声音：${miss.join("、")}`;
      break;
    }
    case "variables": {
      const miss = missing(features.variables, spec.names);
      passed = miss.length === 0;
      detail = passed ? `已创建变量：${spec.names.join("、")}` : `缺少变量：${miss.join("、")}`;
      break;
    }
    case "lists": {
      const miss = missing(features.lists, spec.names);
      passed = miss.length === 0;
      detail = passed ? `已创建列表：${spec.names.join("、")}` : `缺少列表：${miss.join("、")}`;
      break;
    }
    case "broadcasts": {
      const miss = missing(features.broadcasts, spec.names);
      passed = miss.length === 0;
      detail = passed ? `已创建广播：${spec.names.join("、")}` : `缺少广播：${miss.join("、")}`;
      break;
    }
    case "opcodes": {
      const opcodes = spec.target
        ? features.perTargetOpcodes[spec.target] ?? []
        : features.allOpcodes;
      const missAll = (spec.allOf ?? []).filter((op) => !opcodes.includes(op));
      const anyOf = spec.anyOf ?? [];
      const anyOk = anyOf.length === 0 || anyOf.some((op) => opcodes.includes(op));
      passed = missAll.length === 0 && anyOk;
      const prefix = spec.target ? `角色 ${spec.target} ` : "";
      if (passed) {
        detail = `${prefix}已检测到所需积木`;
      } else if (missAll.length) {
        detail = `${prefix}缺少积木：${missAll.join("、")}`;
      } else {
        detail = `${prefix}缺少以下任意一种积木：${anyOf.join("、")}`;
      }
      break;
    }
    case "minBlocks": {
      const count = spec.target
        ? features.perTargetBlockCounts[spec.target] ?? 0
        : Object.values(features.perTargetBlockCounts).reduce((a, b) => a + b, 0);
      passed = count >= spec.count;
      detail = passed
        ? `积木数量 ${count}，达到要求`
        : `积木数量 ${count}，少于要求的 ${spec.count}`;
      break;
    }
    case "minScripts": {
      const count = spec.target
        ? features.perTargetScriptCounts[spec.target] ?? 0
        : Object.values(features.perTargetScriptCounts).reduce((a, b) => a + b, 0);
      passed = count >= spec.count;
      detail = passed
        ? `脚本数量 ${count}，达到要求`
        : `脚本数量 ${count}，少于要求的 ${spec.count}`;
      break;
    }
  }

  return {
    id: rule.id,
    label: rule.label,
    points: rule.points,
    passed,
    detail,
  };
}

/** 按规则逐项检查并汇总自动分 / 建议分（分数上限为 maxScore） */
export function evaluateScratchProject(
  project: unknown,
  rules: ScratchCheckRule[],
  maxScore: number,
): ScratchEvaluationResult {
  const features = extractScratchFeatures(project);
  const checks = rules.map((rule) => checkRule(features, rule));
  const raw = checks.reduce((sum, c) => sum + (c.passed ? c.points : 0), 0);
  const autoScore = Math.min(Math.max(raw, 0), maxScore);
  return {
    autoScore,
    suggestedScore: autoScore,
    maxScore,
    checks,
  };
}
