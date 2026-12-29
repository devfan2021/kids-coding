# 线上/测试环境事故复盘

> 用途：记录影响服务稳定性的事故、根因与防复发措施。后续 review / 发布前应先检查本文件中的「防复发规则」。

---

## INC-2026-12-29：浏览器自动化残留 Chrome 导致 swap 抖动、服务器 CPU 100%

- **时间**：2026-12-29 20:00–21:19（CST）
- **影响**：服务器 2 核 4GB 资源被耗尽，CPU 显示 100%（实际约 96% 为 iowait），load average 一度超过 100；journald 在 20:52 超时停止，paseo event loop 延迟达 39 秒，线上 `GET /kids-coding/practice/...` 在 20:49 返回 504；21:19 重启后恢复。
- **严重度**：高（生产服务不可用）
- **触发场景**：同机进行 UI / PWA 自动化测试 + 同时启动 `npm run build`。

### 根因

1. `/tmp/opencode/cdp.mjs` 启动 headless Chrome 时使用 `spawn(..., { detached: true, stdio: 'ignore' }).unref()`。
2. 测试脚本的 `finally { c.close(); }` 只关闭了 WebSocket，**没有执行 `Browser.close`，也没有杀掉 Chrome 进程组**；Chrome 进程在脚本退出后持续驻留。
3. 20:08–20:19 期间累计启动 9 个 Chrome profile 实例（含加载 Scratch GUI / Pyodide 的 `/lab` 重页面），4GB 物理内存被耗尽，2GB swap 被打满。
4. 20:20 起系统进入严重 swap 抖动（thrashing）：sar 显示 20:35–21:19 期间 CPU iowait 约 96%、idle 0%，换页双向约 120 MB/s（约 30k pages/s），major fault 约 2k/s，任务线程数从正常约 420 涨到约 1400。
5. 20:22:31 在上一次 agent 会话启动的 `npm run build` 因内存/IO 耗尽被拖住近 57 分钟（21:20:07 被中断）；build 不是最初元凶，但加剧了资源耗尽。
6. 21:19:25 机器重启清空 swap 后恢复正常。

### 证据

- `/var/log/sa/sa29`：
  - Swap 使用率：20:00 约 53% → 20:10 约 82% → 20:20 约 100%（持续到重启）。
  - CPU：20:35–21:19 `%iowait` 约 96%，`%idle` 0%；load average 最高约 100+。
  - 分页：`pgpgin/s`、`pgpgout/s` 均约 30k pages/s。
- `/var/log/nginx/error.log`：20:49 upstream timed out，线上答题页 504。
- journald：20:52:27 记录 `systemd-journald.service: start operation timed out` 后停止记录。
- paseo 日志：20:52 附近 `eventLoopDelay.maxMs` 约 39 秒，provider refresh 超时。

### 防复发规则（必须执行）

1. **自动化测试必须关闭浏览器进程**：`cdp.mjs` 的收尾必须调用 CDP `Browser.close`（或 `kill` 整个 Chrome 进程组）；不能只 `ws.close()`，也不能依赖 `finally` 之外的清理。
2. **测试后兜底清理**：脚本结束或异常退出后执行进程检查，确认无残留 Chrome；必要时 `pkill -f 'ms-playwright.*chrome'`。
3. **重页面串行、限制并发**：Scratch GUI / Pyodide 等高内存页面只开一个 Chrome 实例，复用单实例串行测试，禁止多个 profile 并发。
4. **禁止在生产服务运行时并行跑构建/多实例**：本机仅 2 核 4GB，`npm run build` 应单独执行，避免与线上服务、浏览器压测、备份压力测试叠加。
5. **运行前看资源**：执行重任务前检查 `free -m`、`swapon --show`、`nproc`；发现 swap 已接近打满时先清理残留进程。
6. **发现 CPU 100% 先分 iowait 与 user**：`sar -u` / `sar -B` / `sar -S`；iowait 高 + swap 满优先排查内存耗尽与残留进程，不要只按业务代码 CPU 热点排查。
