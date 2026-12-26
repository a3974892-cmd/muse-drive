# EXPORT_REPORT — 脱敏结果、文件清单及缺失项

## 导出范围

- 对象：所有者本人创建的私人云盘应用「最终源码」，即当前已部署的
  最新版本，含「存储管理 → 备份与恢复」功能、其客户端模块
  （`client/src/BackupPanel.tsx`、`client/src/backup.ts`）与新增迁移
  `drizzle/0009_backup_restore_tasks.sql`。
- 方式：只读源码白名单复制到独立导出副本，全部脱敏与适配只在副本中进行；
  原 Space 的代码、数据库、存储与运行状态未修改、未发布、未共享，
  未访问任何个人文件、数据库记录或 Blob 对象。
- 通用项目名：`muse-drive`；最终文件：`muse-drive-v6-source.zip`，
  包内根目录 `muse-drive/`。

## 白名单与适配

- 白名单复制 36 个源文件：前端全部模块、后端 actions/schema、
  构建与 tsconfig 配置、0001–0009 全部空库迁移及 journal。
- 迁移文件与 journal 与原版逐字节一致（cmp 校验），无种子数据。
- 副本内适配（仅以下几处）：
  1. `space.json`：名称/slug 改为通用 `muse-drive`，删除原实例绑定；
     保留 runtime、entry 与 platformVersion 33 兼容标记。
  2. `package.json`：包名改为 `muse-drive`，移除平台 SDK 的本机
     绝对路径依赖（由新 Space 环境供给，见 DEPENDENCIES.md）。
  3. `client/index.html`：标题改为 `muse-drive`。
  4. 新增 `client/src/localScope.ts`：本地缓存键（localStorage 与
     IndexedDB 名）按新实例 URL 路径动态生成；`App.tsx`、
     `appearance.ts`、`thumbCache.ts` 中原固定键全部改走该模块。
     缩略图条目另按服务端签发的"实例+所有者"作用域哈希隔离（原有逻辑保留）。
  5. 新增通用图标 `icon.svg`；原实例图标未打包。
  6. 新增六份文档：README / INSTALL / DEPENDENCIES / MIGRATION /
     TEST / EXPORT_REPORT（本文件），均已同步到最终版状态。

## 排除项（未入包）

- 原件、照片、缩略图、图集及一切 Blob 对象；数据库文件（app.db 等）
- 日志、审计记录、截图、构建产物（dist、.space-build*、tsbuildinfo）
- 密钥、.env、账户信息、原实例 ID 与 slug、私人路径
- 平台内部 SDK 本体与原锁文件 bun.lock（绑定原环境路径，新环境重新生成）
- 原图标 icon.webp（无法确认可复用，改用通用 icon.svg）
- AGENTS.md（平台构建说明，含原实例路径）、DATA-PLAN.md（与模板无关）

## 隐私与敏感信息检查（对全部入包文件）

| 检查项 | 结果 |
|---|---|
| 原 slug / 实例 ID / 构建 ID | 0 处 |
| 本机绝对路径（home 目录、平台 SDK 路径） | 0 处 |
| 账户标识（用户名、邮箱） | 0 处 |
| UUID | 0 处 |
| 私有 IP 地址 | 0 处 |
| 密钥/令牌/密码赋值 | 0 处 |
| 数据库 / .env / 日志 / 图片文件 | 0 个 |

## 验证

- 18 个 TS/TSX 文件语法转译全部通过（平台 macro 导入
  `@hatch/space-sdk/fields` 在内存中中和后检查；该导入由新 Space
  环境的 SDK 提供，原文件在平台外同样无法解析 macro，属预期）。
- 动态本地键实测：两个不同实例路径生成不同的 localStorage 键与
  IndexedDB 名，隔离成立。
- ZIP 完整性在打包后以 `unzip -t` 校验（结果见交付说明）。

## 缺失项与限制（如实说明）

- 平台没有为这类应用提供源码导出入口；本次依据所有者授权，只读
  白名单源文件打包，未绕过任何权限，未用静态页面或模拟代码替代。
- 模板尚未在新账户实测从零重建：完整构建需要新实例的 SDK 与依赖，
  部署后请按 TEST.md 验收。
- 平台 SDK、锁文件、原图标按要求排除，替代方式见上。
- 备份 ZIP 格式 v1 独立于应用版本；备份文件本身不属于本源码包，
  且禁止放入源码包或聊天附件。

## 文件清单（43 个文件 + 本报告，合计 970182 字节，不含本报告）

| 文件 | 字节 | SHA-256（前 16 位） |
|---|---|---|
| muse-drive/DEPENDENCIES.md | 2166 | e9392ab07562f969… |
| muse-drive/INSTALL.md | 3252 | d6e6d2cce5ef5a1a… |
| muse-drive/MIGRATION.md | 2425 | be14cb0a6c1132ec… |
| muse-drive/README.md | 3859 | 5d1b798e10c2e585… |
| muse-drive/TEST.md | 3174 | 80e7d4aa657cc814… |
| muse-drive/bunfig.toml | 497 | 77c99038fe2cbbdb… |
| muse-drive/client/build.mjs | 361 | e828666e5d505cbc… |
| muse-drive/client/index.html | 591 | 1b171ecb713eb3d2… |
| muse-drive/client/src/App.tsx | 465437 | 5ea208d80eb37dc5… |
| muse-drive/client/src/BackupPanel.tsx | 55812 | 6272462f6f9bc0d6… |
| muse-drive/client/src/api.ts | 935 | b37eff4d0ae161ae… |
| muse-drive/client/src/appearance.ts | 7309 | d2348324f4f06f25… |
| muse-drive/client/src/backup.ts | 43981 | 87aaab45e9b714a7… |
| muse-drive/client/src/exif.ts | 7893 | 07b7316cd87f3f29… |
| muse-drive/client/src/fileTypes.ts | 2994 | 2c9a4e3464ec9b1d… |
| muse-drive/client/src/globals.d.ts | 24 | 35d26ea66c86da97… |
| muse-drive/client/src/imagePreview.ts | 17342 | af50e523a42482e1… |
| muse-drive/client/src/localScope.ts | 1583 | 829668d0d6f6ea11… |
| muse-drive/client/src/main.tsx | 1151 | 300d8cb852036ce5… |
| muse-drive/client/src/markdown.tsx | 7982 | 934abda9fafa5f03… |
| muse-drive/client/src/sha256.ts | 4845 | cc31e83233e00da7… |
| muse-drive/client/src/spriteSheet.ts | 7204 | 8917a84d11b7b2da… |
| muse-drive/client/src/theme.css | 12543 | 6bf7e95fb7fdd1df… |
| muse-drive/client/src/thumbCache.ts | 27160 | 0022ba17f98cdc05… |
| muse-drive/client/src/zip.ts | 12512 | bdb4130c84102791… |
| muse-drive/client/tsconfig.json | 430 | d9cc6609a832013b… |
| muse-drive/drizzle/0001_initial.sql | 265 | 9d0ce3a4104592ad… |
| muse-drive/drizzle/0002_cloud_drive_files.sql | 381 | 19f21a36099d341f… |
| muse-drive/drizzle/0003_verification_status_and_test_mode.sql | 879 | 0a44f50873461fca… |
| muse-drive/drizzle/0004_chunked_upload_tasks.sql | 780 | a60e0d8f6dcdbf8e… |
| muse-drive/drizzle/0005_folders_favorites_trash.sql | 580 | 5af3071f7da850f6… |
| muse-drive/drizzle/0006_photo_thumbnails.sql | 253 | 7cc46f67f1b8ea36… |
| muse-drive/drizzle/0007_sprite_sheets.sql | 948 | 6d8d204d71043407… |
| muse-drive/drizzle/0008_v6_albums_captured_at.sql | 787 | 3c2d3ce8bbb817a4… |
| muse-drive/drizzle/0009_backup_restore_tasks.sql | 927 | 14f07d27df36b756… |
| muse-drive/drizzle/meta/_journal.json | 1385 | 772c52f341722fa7… |
| muse-drive/icon.svg | 222 | f9bb5e67cc569b2a… |
| muse-drive/package.json | 842 | 6882180cf0084792… |
| muse-drive/server/src/actions.ts | 253171 | 19133320cd33ffe7… |
| muse-drive/server/src/schema.ts | 14057 | aa098777649820e5… |
| muse-drive/server/tsconfig.json | 343 | 5698f6c130a85287… |
| muse-drive/space.json | 265 | b855e8e82a09704f… |
| muse-drive/tsconfig.base.json | 635 | 1000b5fb48cee172… |
