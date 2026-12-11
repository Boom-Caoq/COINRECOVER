# 安全、隐私与审计状态

## 1. 隐私边界

- Python 后端只绑定 `127.0.0.1:18420`，不监听 `0.0.0.0`。
- Electron 静态页只绑定 `127.0.0.1:18431`，端口占用时回退到 18432–18435；CORS 白名单仅包含这些本地 origin、`1420` 开发端口、旧 Tauri origin 与 `null` 文件协议回退。
- 无遥测、无远程 API、无自动上传。
- 助记词、口令、私钥、钱包文件、任务结果只写入本机 `COINRECOVER_DATA_DIR`。
- 演示数据带 `DEMO` 标记并与真实数据隔离。

## 2. BTC 拼图安全边界

- 仅支持公开拼图 **1–160**。
- 地址来自公开站点 `https://btcpuzzle.info/`，不接受用户任意输入地址。
- 计算后端仅开放 CPU；GPU 选项在 UI 中禁用。
- 后端对 `backend=gpu` 明确返回 `422 err.puzzleGpuUnavailable`。

## 3. 本地依赖安全扫描结果

以下为本项目内可复现的检查，执行日期 2026-12-11：

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 生产依赖漏洞审计 | `npm audit --registry=https://registry.npmjs.org --omit=dev --json` | `critical 0, high 0, moderate 0, low 0, info 0, total 0` |
| 前端类型检查与构建 | `npm run build` | 通过 |
| i18n 字典一致性 | `npm run check:i18n` | 8 个语言文件，379 键，100% 对齐 |
| Python 语法 | `python -m py_compile python_backend/*.py` | 通过 |
| 核心恢复回归 | `python scripts/test_backend.py` 录制用例 | 6/6 通过 |
| 打包 exe 启动 | 运行 `release-electron/win-unpacked/CoinRecover.exe` | `/api/health` 正常，界面真实渲染 |

说明：

- 本机 `python -m pip check` 曾报告 `pandas-ta 0.4.71b0` 与 `pandas 2.2.2` 不兼容；该包不是 CoinRecover 的依赖，属于宿主环境已有包，未纳入本项目扫描结论。
- 默认 npm registry 为镜像源时 `npm audit` 返回 404，因为镜像未实现审计接口；上表使用 npm 官方 registry 完成。
- 打包时未配置代码签名证书，electron-builder 会跳过签名；开源发布可接受，但用户首次运行可能看到系统 SmartScreen 提示。

## 4. 第三方安全审计状态

**本项目代码全部公开开源，便于社区审计。** 仓库中目前没有随附独立第三方安全审计报告或审计机构签名文件，因此本文不声称“已通过第三方安全性审计”。

如果后续提供审计报告，请按以下方式补充：

1. 将报告放入 `docs/audit/`。
2. 在本节添加报告名称、审计机构、日期、范围与链接。
3. 将 README 中的审计表述改为“已通过第三方安全性审计”，并链接到报告。

在上述材料出现之前，准确表述应为：“代码全部公开开源；已完成可验证的本地依赖扫描与静态检查。”

## 5. 用户安全建议

- 仅在自己拥有或已获明确授权的地址/钱包上使用恢复功能。
- 不要在联网环境中共享恢复结果截图；本项目默认在结果历史中隐藏敏感内容。
- 备份本地数据目录时请加密保存。
- 如需运行上游完整依赖中的 GitHub 源码包，请先审阅其安装脚本。
- 不要上传 `data/`、`*.log`、QA 状态或任何真实钱包文件到公开仓库。
