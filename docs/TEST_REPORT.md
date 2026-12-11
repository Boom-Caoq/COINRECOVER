# 测试报告

测试日期：2026-12-11。所有恢复测试均使用合成演示数据与公开地址，不使用真实助记词、私钥或钱包文件。

## 1. 测试环境

| 项目 | 版本 |
| --- | --- |
| OS | Windows，内部版本 26200 |
| Node.js | v24.12.0 |
| Python | 3.12.10 |
| React | 19.3.1 |
| Vite | 6.4.6 |
| Electron | 37.3.1 |
| electron-builder | 26.18.0 |
| BTCRecover 引擎 | 随仓库内置版本（活动日志显示 1.13.0-CryptoGuide） |

## 2. 静态检查

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| TypeScript 类型检查与前端构建 | `npm run build` | 通过 |
| i18n 字典一致性 | `npm run check:i18n` | 通过：8 个语言文件，379 键，100% 对齐 |
| Python 语法 | `python -m py_compile python_backend/*.py` | 通过 |
| 生产依赖漏洞 | `npm audit --registry=https://registry.npmjs.org --omit=dev --json` | 0 漏洞 |

构建时出现 Vite 的 chunk 大小提示（约 515 kB），属于性能提示，不是错误。

## 3. 核心恢复回归

录制文件：`python_backend/core-functions-qa-rerun.log`（本地证据，不纳入公开发布包）。

| 用例 | 结果 | 耗时 |
| --- | --- | --- |
| seed-addressdb-btc | found | 1.59 s |
| seed-mpk-bip39-xpub | found | 1.61 s |
| password-bip39-passphrase | found | 8.77 s |
| password-brainwallet | found | 1.59 s |
| password-bip38 | found | 1.62 s |
| password-wallet-file | found | 1.69 s |

汇总：`6 passed / 0 failed`。

## 4. 钱包类型 benchmark

录制文件：`python_backend/benchmark-matrix-direct2.log`。

汇总：`36 total / 20 ok / 16 failed`。

通过的类型：electrum1、blockchainlegacymnemonic、blockchainpasswordv3、blockchainpasswordv2、bip39、aezeed、bitcoinj、electrum2、ethereum、zilliqa、cardano、bch、dash、dogecoin、vertcoin、litecoin、monacoin、digibyte、ripple、stacks。

失败类型及原因：

| 失败类型 | 原因 |
| --- | --- |
| hederaed25519 | 缺少 `bip_utils` |
| ethereumvalidator | 缺少 `staking-deposit` / `py_ecc` |
| solana, avalanche, stellar, tron, polkadotsubstrate, cosmos, tezos, secretnetworkold, secretnetworknew, multiversx | 缺少 `py_crypto_hd_wallet` |
| helium | 缺少 `pynacl` |
| groestlecoin | 缺少 `groestlcoin_hash` |
| xlm | 缺少 `stellar_sdk` |
| slip39seed | 缺少 `shamir-mnemonic[cli]` |

结论：16 项失败均为可选依赖未安装，上游引擎会返回明确的缺依赖提示；核心恢复逻辑未失败。完整依赖列表见 [INSTALL.md](INSTALL.md)。

## 5. 打包 exe 启动验证

执行：

```powershell
npm run build:electron
./release-electron/win-unpacked/CoinRecover.exe
```

观察结果：

- 主进程日志：
  - `static server ready: http://127.0.0.1:18431/`
  - `backend started`
  - `backend health check passed`
- `GET http://127.0.0.1:18420/api/health` 返回：
  ```json
  {"ok":true,"localOnly":true,"bind":"127.0.0.1"}
  ```
- `GET http://127.0.0.1:18431/` 返回 200。
- 从真实 exe 窗口 PrintWindow 抓取的界面截图显示完整中文工作台，不是黑屏，且无 Electron 默认英文菜单栏。
- 已抓取仪表盘、恢复配置、地址库、任务队列、BTC 拼图、性能、历史、日志、设置共 9 张截图，存放于 `docs/assets/`。

截图来源说明：使用窗口句柄 `PrintWindow`，不是 AI 生成图，也不是概念图。

## 6. 已知限制

- `npm run tauri build` 在部分环境出现 WebView 黑屏与 GPU 进程崩溃；当前发布路径已切换到 Electron，旧 Tauri 代码仅保留参考。
- electron-builder 的 NSIS/portable 目标需要下载其自身的 7zip/NSIS 资源；网络受限时可能失败，但 `win-unpacked/CoinRecover.exe` 已验证可直接运行。
- 本机 `python -m pip check` 报告宿主环境已有的 `pandas-ta` 与 `pandas` 版本冲突；与本项目依赖无关。
- 未配置代码签名证书，安装包未签名。
