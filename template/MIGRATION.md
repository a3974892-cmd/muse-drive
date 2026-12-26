# MIGRATION — 空数据库初始化流程

新部署从空数据库开始：平台构建时按 `drizzle/meta/_journal.json`
的顺序应用全部迁移，建表后应用即可使用。迁移只建结构，
不写入任何种子数据、账户信息或个人记录。

## 迁移清单（0001–0009）

| 文件 | 内容 |
|---|---|
| 0001_initial.sql | 初始表结构 |
| 0002_cloud_drive_files.sql | 文件元数据表（files） |
| 0003_verification_status_and_test_mode.sql | 校验状态字段、settings 设置表 |
| 0004_chunked_upload_tasks.sql | 分片上传任务与分片清单（upload_tasks、chunks） |
| 0005_folders_favorites_trash.sql | 文件夹、收藏、回收站字段（folders 等） |
| 0006_photo_thumbnails.sql | 照片缩略图表（thumbnails） |
| 0007_sprite_sheets.sql | 缩略图图集表（sprite_sheets、sprite_items） |
| 0008_v6_albums_captured_at.sql | 相册（albums、album_items）与拍摄时间字段 |
| 0009_backup_restore_tasks.sql | 备份恢复任务表（restore_tasks、restore_items） |

`drizzle/meta/_journal.json` 记录 idx 0–8 与上述文件一一对应，
必须与迁移文件一起保留、顺序不变。

## 初始化流程

1. 新建 Space，确保其数据库为空（全新 Space 默认即空）。
2. 放入源码（含完整 `drizzle/` 目录），通过平台流程构建。
3. 平台按 journal 顺序应用 0001→0009；任一迁移失败都会使构建失败，
   不要手工改 journal 顺序或跳过迁移。
4. 构建成功后打开 Space：文件、文件夹、相册均为空，
   存储用量为 0，外观为部署默认值（或先出现可跳过的外观选择）。

## 规则与回退

- 迁移为纯增量设计：后续版本只加表/加列。0009 新增的两张恢复任务表
  可被旧版代码忽略，因此回退到不含备份功能的旧代码时数据库无需回滚。
- 不要把任何现成数据库文件（app.db 等）拷入新 Space；
  本包也不包含数据库。迁移文件与导出源逐字节一致，未做脱敏改动
  （其中本就不含个人数据）。
- 文件字节不在数据库中：原件、缩略图、图集都在平台私有 Blob 存储，
  数据库只存元数据与服务端生成的存储键。空库初始化不产生任何 Blob 对象。
- 如需从备份恢复数据，走应用内"存储管理 → 备份与恢复"的隔离恢复流程，
  不要直接写数据库。
