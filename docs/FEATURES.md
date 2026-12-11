# 功能详解

CoinRecover 只做三件事：**UI 封装 + 多语言 + BTC 公开拼图**。恢复算法完全复用 `engine/btcrecover`，不修改 `seedrecover.py`、`btcrecover.py`、`create-address-db.py` 的判定逻辑。

## 1. 总览仪表盘

![总览仪表盘](assets/ui-dashboard.png)

- 展示本机逻辑核心数、内存、CPU 使用率和运行中的恢复任务。
- 显示 BTCRecover 引擎版本与就绪状态。
- 提供进入恢复配置、地址库与任务队列的快速入口。
- 所有数字来自 `/api/bootstrap` 与 `/api/metrics`，无远端请求。

## 2. 钱包恢复配置

![钱包恢复配置](assets/ui-wallet-recovery.png)

### 支持的能力

- **助记词恢复**（`seedrecover.py`）：BIP39、Electrum 1/2、Aezeed、SLIP39、BTC/BCH/LTC/DOGE/DASH/DGB/VTC/MONA/GRS、ETH/EVM、Cardano Shelley、Solana、Polkadot Substrate、Cosmos、XRP、XLM、Tron、Tezos、Zilliqa、Hedera、Helium、Stacks。
- **密码恢复**（`btcrecover.py`）：Bitcoin Core、Electrum、Blockchain.com、MetaMask、MultiBit、Bitcoinj 钱包文件口令，BIP39 额外口令，脑钱包，BIP38 加密私钥。
- **验证目标**：地址、xpub/mpk、二进制 AddressDB、钱包文件。
- **可视化命令行预览**：配置变更即时映射到上游 CLI 参数，便于核对与复现。

### 界面到接口的映射

| 界面操作 | 后端接口 | 上游脚本 |
| --- | --- | --- |
| 填写恢复参数 | `POST /api/cli-preview` | `seedrecover.py` / `btcrecover.py` |
| 创建任务 | `POST /api/tasks` | 由 `TaskManager` 生成上游命令 |
| 启动任务 | `POST /api/tasks/{id}/start` | 上游恢复脚本 |
| 暂停/断点续跑 | `POST /api/tasks/{id}/pause` | 上游 `--skip` 断点记录 |

## 3. 地址库管理

![地址库管理](assets/ui-address-database.png)

- 支持粘贴 TXT 地址列表或从本地文件导入。
- 可编译二进制 AddressDB，提高大量地址验证效率。
- 可激活某个地址库作为当前验证目标。
- 支持导出 TXT 与删除本地地址库。

接口：`POST /api/addressdb/import`、`/import-file`、`/{id}/build-binary`、`/{id}/activate`、`GET /{id}/export`、`DELETE /{id}`。  
上游命令：`create-address-db.py`。

## 4. 恢复任务队列

![恢复任务队列](assets/ui-recovery-tasks.png)

- 本地任务的启动、暂停、继续与安全终止。
- 暂停后以 `--skip` 记录进度，避免重复扫描。
- 任务状态与日志统一进入本地审计日志。
- 演示任务带 `DEMO` 标记，不混入真实统计。

## 5. 性能监控

![性能监控](assets/ui-performance.png)

- 实时展示 CPU、内存、线程与扫描速度。
- 数据来自本机 `psutil` 与任务运行器，不上传。
- 可用于比较不同线程数下的恢复速度。

## 6. 恢复结果历史

![恢复结果历史](assets/ui-recovery-history.png)

- 展示本地任务结果与完成时间。
- 默认隐藏助记词/口令等敏感结果，需用户主动切换显示。
- 结果只保存在本机数据目录。

## 7. 运行活动日志

![运行活动日志](assets/ui-activity-logs.png)

- 全语言审计日志，按信息/成功/警告/错误分级。
- 记录引擎就绪、任务生命周期与地址库操作。
- 日志文案全部通过 i18n key 本地化。

## 8. 系统设置

![系统设置](assets/ui-settings.png)

- 8 种界面与日志语言即时切换。
- 高对比度深色主题。
- 默认线程数、最大允许耗时、本地数据目录。
- 演示数据加载与清除，严格隔离真实数据。

## 9. BTC 公开拼图

![BTC 拼图](assets/ui-btc-puzzle.png)

- 仅支持公开拼图 **1–160**，地址数据来自 `https://btcpuzzle.info/`。
- 不接受任意地址输入。
- 本地断点续跑，区间去重，不重复扫描。
- 计算后端只有 CPU；GPU 选项在 UI 中禁用，后端对 `backend=gpu` 返回 `422 err.puzzleGpuUnavailable`。

接口：`GET /api/puzzles`、`POST /api/puzzles/{n}/start`、`POST /api/puzzles/{n}/pause`、`GET /api/puzzles/{n}/status`。

## 10. 帮助与文档

左下角“帮助与文档”按钮提供内置范围说明、安全说明和上游 BTCRecover 手册入口。页面文案同样走 i18n，不包含硬编码用户可见文本。
