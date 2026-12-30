import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { ParentPlan } from "@/lib/domain/parent-plan";
import type { PlanRepository } from "./repository";

const PLAN_DIR = join(process.cwd(), "data", "parent", "plans");
const SAFE_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

async function readPlanFile(path: string): Promise<ParentPlan> {
  const raw = await readFile(path, "utf-8");
  return JSON.parse(raw) as ParentPlan;
}

export const planRepository: PlanRepository = {
  async list() {
    let files: string[];
    try {
      files = await readdir(PLAN_DIR);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw err;
    }
    const plans: ParentPlan[] = [];
    for (const file of files.filter((name) => name.endsWith(".json")).sort()) {
      plans.push(await readPlanFile(join(PLAN_DIR, file)));
    }
    return plans.sort(
      (a, b) =>
        b.target.year - a.target.year ||
        a.title.localeCompare(b.title, "zh-CN"),
    );
  },

  async get(slug) {
    if (!SAFE_SLUG_RE.test(slug)) return null;
    try {
      return await readPlanFile(join(PLAN_DIR, `${slug}.json`));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  },
};
