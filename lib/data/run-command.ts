import { spawn } from "node:child_process";
import { delimiter } from "node:path";

export interface RunCommandResult {
  code: number | null;
  stdout: string;
  stderr: string;
  error?: string;
}

const EXTRA_PATH = ["/usr/local/bin", "/usr/bin", "/bin"];

function buildEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  const current = env.PATH ? env.PATH.split(delimiter) : [];
  const extra = EXTRA_PATH.filter((p) => !current.includes(p));
  if (extra.length) env.PATH = [...current, ...extra].join(delimiter);
  return env;
}

/** 在项目根目录执行子进程（python 校验 / 备份 / seed / git），超时强杀 */
export function runCommand(
  command: string,
  args: string[],
  options: { cwd?: string; timeoutMs?: number } = {},
): Promise<RunCommandResult> {
  const cwd = options.cwd ?? process.cwd();
  const timeoutMs = options.timeoutMs ?? 120_000;
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    const child = spawn(command, args, { cwd, env: buildEnv() });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill("SIGKILL");
      resolve({
        code: null,
        stdout,
        stderr,
        error: `命令执行超时（${Math.round(timeoutMs / 1000)}s）：${command}`,
      });
    }, timeoutMs);

    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr, error: err.message });
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}
