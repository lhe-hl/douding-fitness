# 豆丁健身 Anna 版工作区

V0.1 健身记录初始化工程。React 前端 + Node.js Executa 工具 + 共享契约，经 pnpm workspace 管理。

## 结构

```text
anna/
├── manifest.json            Anna 应用清单（schema 4）
├── app.json                 应用展示信息
├── client/                  React + TypeScript + Vite 前端
├── shared/                  前后端共享的契约与校验纯函数
├── executas/fitness/        Node.js 训练记录工具（编译为独立 dist）
└── bundle/                  Vite 构建输出（不入库，由构建重建）
```

## 常用命令（在 `anna/` 执行）

```bash
pnpm install --frozen-lockfile   # 安装依赖
pnpm typecheck                   # 三个子工程类型检查
pnpm test                        # Vitest 单次执行（含工具协议集成测试）
pnpm build                       # 构建工具产物与静态 UI（bundle/）
pnpm validate                    # anna-app validate --strict
pnpm executa:describe            # anna-app executa dev --describe

pnpm dev:web                     # Vite 本地开发（模拟适配器，页面显示模拟标记）
pnpm dev:anna                    # 构建后启动 Anna 本地宿主（真实工具入口 + 内存存储，离线 --no-llm）
pnpm exec anna-app dev           # 完整对等模式（需 anna-app login）
pnpm exec anna-app dev --storage aps --no-llm   # 真实 APS 持久化（需 anna-app login）
```

工具 ID：`tool-dev-douding-fitness-fitness`（manifest、executa.json、package.json 与前端调用保持一致）。

说明：V0.1 不调用模型。`--no-llm` 只禁用 `llm.*` 能力，`tools.invoke` 与 APS 反向 RPC 不受影响；
真实 APS 模式无法与 `--no-llm` 或 `--mock-llm` 同用，需要登录后的真实桥接。
