# INSTALL — 新账户从零创建与部署

muse-drive 是 Muse 平台的 TypeScript Space 应用，只能部署在 Muse 的
Space 环境中（依赖平台供给的 SDK、私有 Blob 存储与数据库），不能脱离
平台独立运行。本包不含平台 SDK 本体，也不含任何原实例的绑定信息。

## 前提

- 一个 Muse 账户，且账户可创建 TypeScript Space
  （platformVersion 33 或平台当前兼容版本）。
- 仓库 ZIP 已解压。以下应用源码路径均以仓库中的 `template/` 为根目录。

## 步骤

1. **新建 Space**：在 Muse 中创建一个新的私人 TypeScript Space，
   名称可用 `muse-drive`（或自选名称）。不要发布、不要邀请协作者，
   除非你明确需要共享——本应用按"仅所有者可用"设计。

2. **放入源码**：把 `template/` 的应用源码放入新 Space 的源码目录，
   覆盖脚手架生成的占位文件：
   - `client/`（含 `build.mjs`、`index.html`、`tsconfig.json`、`src/` 全部文件）
   - `server/src/actions.ts`、`server/src/schema.ts`、`server/tsconfig.json`
   - `drizzle/` 全部 0001–0009 迁移与 `drizzle/meta/_journal.json`
   - `tsconfig.base.json`、`bunfig.toml`
   - `space.json`：保留新 Space 自己的 slug/名称字段，只核对
     `runtime: "typescript"`、`entry: "client/dist/index.html"`、
     `platformVersion` 与新环境一致；不要把模板里的 slug 当作绑定信息。

3. **补齐平台 SDK 依赖**：模板的 `package.json` 已移除原环境的 SDK
   本地路径。保留新 Space 脚手架 `package.json` 中平台供给的
   `@hatch/space-sdk` 依赖条目（版本以新环境为准，导出时为 0.21.1），
   其余依赖按 DEPENDENCIES.md 的版本合并。不要从公共 npm 仓库
   安装同名包冒充平台 SDK。

4. **安装依赖**：通过平台的依赖安装流程安装 `package.json` 中的包
   （React、TanStack Query、Drizzle、Zod 等）。原环境的锁文件未打包，
   新环境会重新生成。

5. **初始化空数据库**：新 Space 的数据库为空时，平台构建会按
   `drizzle/meta/_journal.json` 顺序应用 0001–0009 迁移（见 MIGRATION.md）。
   不要把任何已有数据库文件拷入新 Space。

6. **构建**：通过平台构建流程构建并打开 Space。首次打开应看到空云盘
   （可能先出现可跳过的外观选择），没有任何预置文件。

7. **验收**：按 TEST.md 逐项验证后再放入真实文件。特别注意先完成
   一次"测试目录备份 → 预检 → 隔离恢复"演练，全盘备份在此之前保持锁定。

8. **图标**：包内 `icon.svg` 是通用云盘图标，可按平台流程设为 Space 图标，
   或换成自己的图标；原实例图标未打包。

## 注意

- 本地缓存键（localStorage / IndexedDB）由 `client/src/localScope.ts`
  按新实例 URL 路径动态生成；缩略图条目另按服务端签发的
  "实例+所有者"作用域哈希隔离，不同实例/账户不会串扰。
- 应用自设上限（单文件 100 MiB 等）不是平台配额；平台总容量无公开
  查询接口，界面标注"配额未知"是预期行为。
- 备份 ZIP 未加密，含私人内容，只能保存在你自己的安全位置。
