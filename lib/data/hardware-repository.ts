import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { validateCourse } from "@/lib/domain/hardware-course";
import type { HardwareRepository } from "./repository";

const COURSE_FILE = join(process.cwd(), "data", "hardware", "course.json");

export const hardwareRepository: HardwareRepository = {
  async course() {
    try {
      const raw = await readFile(COURSE_FILE, "utf-8");
      return validateCourse(JSON.parse(raw));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  },
};
