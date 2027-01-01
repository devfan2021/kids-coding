# 硬件自学模块设计

## 1. 背景

孩子在核桃编程第一阶段每月有 1 节硬件课（如智能小车），但课程器材是**组装好的成品**：看不到电机驱动、接线、供电这几层，动手与理解都被外壳挡住。家里已有 ESP32-S3（含面包板、杜邦线、语音模块）、ESP32 38Pin 扩展板、ESP8266 串口模块与若干传感器，一直没系统用起来。

本站已有考级（Scratch / Python）与信息素养两条主线，硬件是**补充线**，不与考级抢时间。本模块只解决两件事：把家里现成器材用起来；把「写代码 → 电信号 → 器件动作」这条链路上的每一层讲清楚。

## 2. 目标与非目标

**目标**

- 首页提供「硬件自学」入口，点进去是一份可照着做的 12 周安排
- 每周写清：用哪些器件、怎么接线、代码要点、验收标准、最容易踩的坑
- 明确区分「家里已有」与「需要补买」，补买总额控制在百元内
- 与现有学习线衔接：编程语言统一用 MicroPython，与 Python 一级的语法一致

**非目标**

- 不做在线仿真、不做烧录工具、不做进度打卡与成绩记录（首期只读）
- 不做多孩子区分，不与 `Attempt` / 学习记录打通
- 不做器材采购与比价功能

## 3. 数据模型

内容放 `data/hardware/course.json`，与 `data/parent/plans/*.json` 同级，属于内容数据而非题库数据：

```jsonc
{
  "version": 1,
  "title": "ESP32 硬件自学课",
  "summary": "…",
  "board": "ESP32-S3",
  "environment": ["MicroPython 固件", "Thonny 编辑器", "面包板 + 杜邦线"],
  "kit": {
    "owned": [{ "name": "…", "note": "…" }],
    "todo": [{ "name": "…", "price": "约 10 元", "reason": "…" }]
  },
  "rules": ["…"],
  "stages": [
    {
      "id": "boot",
      "name": "一、把板子点亮",
      "goal": "…",
      "weeks": [
        {
          "no": 1, "title": "…", "minutes": 90,
          "devices": ["…"], "wiring": "…",
          "code": ["from machine import Pin", "…"],
          "verify": "…", "pitfall": "…"
        }
      ]
    }
  ]
}
```

阶段划分与教学目标：

| 阶段 | 周次 | 教学目标 |
|---|---|---|
| 把板子点亮 | 1–2 | 工具链可用；代码 → 电平 → 灯亮；数字输入与上拉 |
| 让它看见世界 | 3–6 | 模拟量（ADC1）、设备通信（I2C）、时序（超声波）、网络（Wi-Fi 上报） |
| 让它动起来 | 7–12 | 电机与驱动（H 桥 / PWM）、动作封装、循迹、避障、综合复盘 |

## 4. 分层与路由

- 页面：`app/hardware/page.tsx`（server component，只读渲染）
- 领域：`lib/domain/hardware-course.ts`（类型 + `weekCount` / `estimateTodoBudget` 纯函数，无 IO）
- 数据：`lib/data/hardware-repository.ts` 读 `data/hardware/course.json`，接口 `HardwareRepository` 定义在 `lib/data/repository.ts`，由 `lib/data/index.ts` 统一导出
- 配置：`config/modules.ts` 新增 `hardware` 模块（`entryPath: /hardware`、图标 `bot`、颜色 `#f59e0b`），首页入口卡由 `MODULES` 自动渲染

不新增数据库表，不涉及 Prisma；`/hardware` 保持只读，无 server action。

## 5. 决策记录

1. **选 MicroPython 而不是 Arduino C++**：与 Python 一级语法一致，`print` / 变量 / `if` / `for` 可直接迁移；Arduino 的 `setup` / `loop` / 指针会打断学习节奏。
2. **只开一块板**：ESP32-S3 为主力，38Pin 扩展板与 ESP8266 收进盒子，避免孩子分不清哪块在跑程序；后者留作「多设备通信」课。
3. **不买新主控，只补机械件**：TB6612 驱动板 + TT 电机 + 底盘 + 电池盒约 45 元，其中驱动板是讲 H 桥的关键。
4. **每周一个可验证结论**：验收写成「孩子能自己说出某个结论」，而不是「跑通代码」，避免变成照抄。
5. **不接进度系统**：首期只读，等内容稳定后再考虑打卡。

## 6. 验收标准

- 首页出现「硬件自学」入口卡，点击进入 `/hardware`
- `/hardware` 展示器材两栏（已有 / 需补买 + 合计金额）、四条开工约定、3 个阶段共 12 周卡片
- 每张周卡含：周次、器件、接线、代码块（等宽深色）、验收、易错
- 手机与 Pad 竖屏下无横向溢出；代码块可横向滚动
- `npm run build` 通过，`/hardware` 首屏体积保持在主包量级（当前 1.61 kB / 108 kB）

## 7. 后续可选项

- 素材补充：接线示意图（当前只有文字描述）
- 与家长规划打通：在 `/parent` 里引用本课程
- 打卡与作品存档：录视频、记结论，接入学习记录
- 器材型号自适应：按实际传感器清单生成引脚表，替换当前通用示例
