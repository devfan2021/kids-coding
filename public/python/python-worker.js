/**
 * Python 在线运行 Worker：在浏览器内加载自托管 Pyodide，执行用户代码并收集输出。
 * 服务端不运行任何用户代码；超时由主线程直接 terminate() 本 Worker。
 */

let pyodide = null;
let runUserCode = null;
let readyPromise = null;
let basePath = "";

async function initRuntime() {
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    const indexURL = `${basePath}/python/pyodide/`;
    importScripts(`${indexURL}pyodide.js`);
    pyodide = await loadPyodide({ indexURL });

    const [turtleSource, runnerSource] = await Promise.all([
      fetch(`${basePath}/python/turtle.py`).then((res) => {
        if (!res.ok) throw new Error(`加载 turtle.py 失败（HTTP ${res.status}）`);
        return res.text();
      }),
      fetch(`${basePath}/python/runner.py`).then((res) => {
        if (!res.ok) throw new Error(`加载 runner.py 失败（HTTP ${res.status}）`);
        return res.text();
      }),
    ]);

    pyodide.FS.writeFile("/home/pyodide/turtle.py", turtleSource);
    pyodide.FS.writeFile("/home/pyodide/runner.py", runnerSource);
    pyodide.runPython(
      'import sys\nsys.path.insert(0, "/home/pyodide")\nfrom runner import run_user_code\n',
    );
    runUserCode = pyodide.globals.get("run_user_code");
    if (typeof runUserCode !== "function") {
      throw new Error("Python 运行器初始化失败");
    }
  })();
  return readyPromise;
}

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== "object") return;

  if (msg.type === "init") {
    basePath = typeof msg.basePath === "string" ? msg.basePath.replace(/\/+$/, "") : "";
    try {
      await initRuntime();
      self.postMessage({ type: "ready" });
    } catch (err) {
      self.postMessage({
        type: "init-error",
        error: err && err.message ? err.message : String(err),
      });
    }
    return;
  }

  if (msg.type === "run") {
    const id = msg.id;
    const code = typeof msg.code === "string" ? msg.code : "";
    const stdin = typeof msg.stdin === "string" ? msg.stdin : "";
    const started = Date.now();
    try {
      if (!runUserCode) throw new Error("Python 运行时尚未就绪");
      const raw = runUserCode(code, stdin);
      const parsed = JSON.parse(String(raw));
      self.postMessage({
        type: "result",
        id,
        ok: Boolean(parsed.ok),
        stdout: typeof parsed.stdout === "string" ? parsed.stdout : "",
        stderr: typeof parsed.stderr === "string" ? parsed.stderr : "",
        turtle: Array.isArray(parsed.turtle) ? parsed.turtle : [],
        durationMs: Date.now() - started,
      });
    } catch (err) {
      self.postMessage({
        type: "result",
        id,
        ok: false,
        stdout: "",
        stderr: err && err.message ? err.message : String(err),
        turtle: [],
        durationMs: Date.now() - started,
      });
    }
  }
};
