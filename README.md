# Muse Drive · 我的云盘

在 Meta Muse 侧栏打开自己的私人网盘。按文件夹管理资料，在照片墙里浏览相册，断点续传大文件，或将整个目录备份到本机。

[English](README_EN.md) · [部署步骤](template/INSTALL.md) · [验收清单](template/TEST.md) · [备份与恢复](BACKUP.md) · [隐私与安全](SECURITY.md)

**V7 预览版** · 需要支持全栈 TypeScript Space 的 Muse 账号。原实例已做目录备份恢复演练，独立新账号部署仍待验证。项目与 Meta 无隶属关系。

![四套界面设计样稿：晴空极简、艺廊留白、雾森卡片、专业文件库](assets/themes.jpg)

*界面设计样稿，含 [Unsplash 示例照片](assets/credits.md)。部署后从空库开始。*

## 在 Muse 里使用

下载本仓库源码 ZIP，在私人对话中附上源码包，发送：

```text
请先检查附件中的 SKILL.md 和 template/，用 muse-drive 为我创建一个新的私人 TypeScript Space「我的云盘」，添加到侧栏。只使用我新实例的官方 SDK、数据库和私有存储。保持未发布、无协作者，不覆盖已有 Space。先检查兼容性，完成后列出已测和待测项。
```

若客户端不能读取 ZIP，请解压后通过受支持的项目文件导入方式提供完整目录，按 [INSTALL](template/INSTALL.md) 部署。`SKILL.md` 是给 Muse 的部署说明；能否持久安装自定义 Skill 取决于客户端。部署前请检查源码和依赖。GitHub Pages 无法运行此应用。

## 功能与边界

| 功能 | 实现 |
| --- | --- |
| 上传 | 单文件应用上限 100 MiB；超过 8 MiB 时按 4 MiB 分片，支持暂停、续传及 SHA-256 核对 |
| 管理 | 文件夹、分类、收藏、回收站、重复检测、ZIP 下载 |
| 相册 | 自定义封面、拍摄时间排序、缩略图图集、大图与小图、四套模板和日夜模式 |
| 恢复 | 先预检，再恢复到独立目录。全盘导出需先完成一次目录恢复 |

存储总配额与保留期限未知。重要文件请另留副本。客户端可能在重开后清除本机缓存。**备份 ZIP 未加密，切勿提交到 GitHub。**

## 开发资料

应用源码在 [`template/`](template/README.md)。[环境与依赖](template/DEPENDENCIES.md) · [数据库迁移](template/MIGRATION.md) · [源码导出记录](template/EXPORT_REPORT.md) · [版本说明](CHANGELOG.md)。平台 SDK 由新实例提供，不随仓库分发。

## 许可证

本项目原创代码和文档采用 [MIT 许可证](LICENSE)。使用或分发时请保留版权与许可声明。第三方依赖、平台 SDK 和示例照片适用各自的许可条款。
