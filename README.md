# CoinRecover — BTCRecover GUI Wallet Recovery Studio

![CoinRecover 主界面 · 1280×640 社交预览](docs/assets/social-preview.png)

**离线优先、全本地、8 语言可视化的加密货币钱包恢复工作台。**  
CoinRecover 是成熟开源引擎 [`3rdIteration/btcrecover`](engine/btcrecover) 的 **GUI 封装**：上游优秀的恢复算法保持原样，本项目只新增可视化操作界面、多语言配置与公开的 BTC 拼图面板。原版 `btcrecover` 缺少美观的图形界面、可视化任务操作和完整的多语言配置，CoinRecover 补齐的正是这部分体验。

> 代码全部公开开源；已执行可验证的本地安全扫描与静态检查（详见 [SECURITY.md](docs/SECURITY.md)）。如需标注“已过第三方安全性审计”，请以仓库中实际提供的审计报告为准。

## 为什么选择 CoinRecover

- **真正的 BTCRecover GUI**：底层直接调用 `seedrecover.py`、`btcrecover.py`、`create-address-db.py`，不重写、不改写恢复核心。
- **可视化配置与监控**：助记词模式、验证目标、线程数、断点续跑、任务生命周期都可在界面中完成。
- **8 种界面/日志语言**：简体中文、English、Español、Português、Deutsch、Français、日本語、한국어；所有用户可见文案均走 i18n 字典。
- **离线优先**：Python 服务只监听 `127.0.0.1`，无遥测、无云上传。
- **BTC 公开拼图**：仅支持公开范围 1–160，地址来自 `https://btcpuzzle.info/`；GPU 后端在 UI 中禁用并由后端返回 422。
- **可复现构建**：Electron 桌面壳 + React/TypeScript 前端 + FastAPI 本地桥接，Windows 可构建 NSIS 与 portable exe。

## 主界面与功能模块

| 模块 | 截图 | 说明 |
| --- | --- | --- |
| 总览仪表盘 | ![仪表盘](docs/assets/ui-dashboard.png) | 本机资源状态、恢复任务概览、BTCRecover 引擎就绪检查 |
| 钱包恢复配置 | ![钱包恢复配置](docs/assets/ui-wallet-recovery.png) | 助记词/口令/钱包文件恢复参数可视化配置与命令行预览 |
| 地址库管理 | ![地址库管理](docs/assets/ui-address-database.png) | 导入 TXT 地址列表、编译二进制 AddressDB、激活地址库 |
| 恢复任务队列 | ![任务队列](docs/assets/ui-recovery-tasks.png) | 启动、断点暂停、断点续跑与安全终止 |
| BTC 拼图 | ![BTC 拼图](docs/assets/ui-btc-puzzle.png) | 公开拼图 1–160、本地进度与 CPU 扫描 |
| 性能监控 | ![性能监控](docs/assets/ui-performance.png) | CPU、内存与扫描速度实时状态 |
| 恢复结果历史 | ![恢复历史](docs/assets/ui-recovery-history.png) | 本地任务结果与敏感结果默认隐藏 |
| 运行活动日志 | ![活动日志](docs/assets/ui-activity-logs.png) | 全语言审计日志，记录引擎状态与任务生命周期 |
| 系统设置 | ![系统设置](docs/assets/ui-settings.png) | 8 语言切换、对比度、线程数、数据目录与演示数据隔离 |

更多说明见 [FEATURES.md](docs/FEATURES.md) 与 [UI_DESIGN.md](docs/UI_DESIGN.md)。

## 快速开始

### Windows 运行已构建程序

1. 从源码构建后，进入 `release-electron/win-unpacked/`。
2. 双击 `CoinRecover.exe`。
3. 程序会自动在 `127.0.0.1:18420` 启动 Python 后端，并在本地静态端口 `18431` 加载界面。
4. 用户数据仅写入 `%APPDATA%\coinrecover\data`，日志写入 `%APPDATA%\coinrecover\logs`。

> 只使用 `release-electron/win-unpacked/CoinRecover.exe`。不要双击 `src-tauri/target/release/coinrecover.exe`、`.qa-install/coinrecover.exe` 或旧 Tauri NSIS 安装包；它们是早期测试产物，可能一直停在“正在启动本地服务”。桌面和开始菜单快捷方式现已指向 Electron 版。

打包命令：

```powershell
npm ci
npm run build:electron
```

产物位置：

- 当前已验证可运行：`release-electron/win-unpacked/CoinRecover.exe`
- NSIS 安装包目标：`release-electron/CoinRecover Setup 0.1.0.exe`（需可访问 electron-builder 资源下载源；本次构建未稳定产出）
- Portable 单文件目标：`release-electron/CoinRecover 0.1.0.exe`（同上；本次构建未稳定产出）

### 从源码开发运行

```powershell
python -m pip install -r python_backend/requirements.txt
python -m pip install -r engine/btcrecover/requirements.txt
npm ci
npm run dev:electron
```

Linux/源码模式与完整依赖清单见 [INSTALL.md](docs/INSTALL.md)。

## 目录结构

- `electron/`：Electron 主进程与预加载桥接（发布桌面壳）
- `src/`：React + TypeScript 前端与八语言 i18n 字典
- `python_backend/`：FastAPI 本地桥接、任务管理、地址库与拼图路由
- `engine/btcrecover/`：上游 BTCRecover 引擎（恢复核心保持不变）
- `docs/`：功能、安装、安全、AI、测试与 SEO 文档及真实截图
- `src-tauri/`：早期 Tauri 桌面壳代码，保留供参考；当前发布路径为 Electron

## 验证与测试

```powershell
npm run check:i18n
npm run build
python -m py_compile python_backend/*.py
python scripts/test_backend.py
```

已记录结果：

- 8 个语言文件 100% 对齐，379 键一致。
- 核心恢复回归 6/6 通过（地址库种子、xpub/mpk、BIP39 额外口令、脑钱包、BIP38、钱包文件口令）。
- 36 项 benchmark 中 20 项通过；16 项失败均为可选依赖未安装，非核心逻辑错误。
- 打包 `CoinRecover.exe` 实测启动成功：`/api/health` 返回 `{"ok":true,"localOnly":true,"bind":"127.0.0.1"}`，界面截图非黑屏。

详细记录见 [TEST_REPORT.md](docs/TEST_REPORT.md)。

## SEO 元信息

- **Title**：CoinRecover — BTCRecover GUI | Offline Wallet Recovery Studio
- **Description**：CoinRecover 是 btcrecover 的离线可视化 GUI 封装，提供 8 语言界面、助记词恢复、钱包口令恢复、AddressDB、断点续跑与 BTC 公开拼图面板。
- **Keywords**：btcrecover, BTCRecover GUI, seedrecover, btcrecover seed recovery, bitcoin wallet recovery, BIP39 passphrase, BIP38, brainwallet, AddressDB, 钱包恢复, 助记词恢复, 离线钱包恢复, BTC puzzle
- **Social preview**：`docs/assets/social-preview.png`（1280×640，取自真实 exe 截图）

完整说明见 [SEO.md](docs/SEO.md)。

## 安全与隐私

- 所有 Python IPC 严格绑定 `127.0.0.1:18420`。
- 无遥测、无云端 API、无远程上传。
- 助记词、口令、钱包文件与恢复结果仅保留在本机数据目录。
- 演示数据明确隔离，不混入真实任务统计。
- BTC 拼图仅限公开 1–160，地址来自公开站点；不接受任意地址输入；GPU 后端明确不可用。

详见 [SECURITY.md](docs/SECURITY.md) 与 [AI_SETUP_AND_SCAN.md](docs/AI_SETUP_AND_SCAN.md)。

## 文档索引

- [功能详解](docs/FEATURES.md)
- [安装与依赖](docs/INSTALL.md)
- [界面设计](docs/UI_DESIGN.md)
- [安全与隐私](docs/SECURITY.md)
- [AI 安装与安全扫描指南](docs/AI_SETUP_AND_SCAN.md)
- [测试报告](docs/TEST_REPORT.md)
- [SEO 与发布元信息](docs/SEO.md)
- [多语言简介](docs/INTROS.md)

## 许可证

本项目代码公开开源。内置的 `engine/btcrecover` 遵循其上游许可证 [`engine/btcrecover/LICENSE.txt`](engine/btcrecover/LICENSE.txt)；本项目自身许可证以仓库根目录 `LICENSE` 文件为准。
