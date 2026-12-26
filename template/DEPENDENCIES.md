# DEPENDENCIES — 依赖版本与平台 SDK 要求

## 平台要求

| 项目 | 要求 |
|---|---|
| 运行环境 | Muse TypeScript Space |
| platformVersion | 33（导出时版本；新环境以平台当前兼容版本为准） |
| 平台 SDK | `@hatch/space-sdk`，由新 Space 环境供给，导出时版本 0.21.1 |
| 包管理器 | bun 1.3.10（`packageManager` 字段） |
| 数据库 | 平台供给的 SQLite（Drizzle ORM 访问） |
| 文件存储 | 平台私有 Blob 存储（`ctx.blobs`：put/getUrl/delete/head/list） |

平台 SDK 不随包分发：原环境的 SDK 本地路径与锁文件已从模板中移除。
部署时保留新 Space 脚手架 `package.json` 里的 `@hatch/space-sdk`
条目，不要从公共 npm 仓库安装同名包。

SDK 能力边界（导出时核实）：`ctx.blobs` 无容量/配额查询方法，
无服务端读字节方法；因此用量统计为应用层汇总，备份导出由浏览器
逐片回读校验。平台若后续公开配额接口，可再接入。

## npm 依赖（package.json）

### dependencies
| 包 | 版本 | 用途 |
|---|---|---|
| @tanstack/react-query | 5.100.10 | 前端数据查询 |
| drizzle-orm | 0.45.2 | 数据库 schema 与查询 |
| react | 19.2.5 | 前端 UI |
| react-dom | 19.2.5 | 前端渲染 |
| recharts | 2.15.3 | 图表（脚手架自带，保留以兼容构建） |
| zod | 4.4.3 | action 请求/响应 schema |

### devDependencies
| 包 | 版本 | 用途 |
|---|---|---|
| @types/bun | 1.4.2 | Bun 类型 |
| @types/react | 19.2.14 | React 类型 |
| @types/react-dom | 19.2.3 | React DOM 类型 |
| tailwindcss | 4.1.13 | 样式（Tailwind v4） |
| tailwindcss-safe-area | 1.3.0 | 安全区工具类 |
| typescript | 5.6.3 | 类型检查 |

## 说明

- 客户端构建由 SDK 的 `@hatch/space-sdk/build` 统一完成
  （`client/build.mjs` 仅调用 `buildClient()`）。
- PDF 预览组件来自 SDK（`@hatch/space-sdk/pdf`），随平台供给。
- 无任何第三方网络服务依赖：不调用外部 API、不上传文件到第三方。
- 锁文件（bun.lock）未打包，因为它绑定原环境的 SDK 路径；
  新环境安装依赖时重新生成。
