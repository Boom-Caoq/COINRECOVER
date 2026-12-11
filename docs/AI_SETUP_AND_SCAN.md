# AI 安装与安全扫描指南

本文件面向 AI 编程助手与 CI 自动化：如何在不接触用户敏感数据的前提下安装 CoinRecover、执行检查并汇报结果。

## 1. 允许访问的范围

AI/CI 可以读取和修改：

- 源码目录：`src/`、`electron/`、`python_backend/`、`scripts/`
- 配置与文档：`package.json`、`vite.config.ts`、`src-tauri/`、`docs/`、`README.md`
- 上游引擎源码：`engine/btcrecover/`（仅源码与文档）

AI/CI 不得读取、复制、上传或写入公开仓库：

- `data/`、`*.log`、`*.pid`、`*.tsbuildinfo`
- `.qa-deps/`、`.qa-install/`、`release-electron/`、`src-tauri/target/`
- 任何真实助记词、私钥、钱包文件、地址列表导入内容
- BTC 拼图的本地 `state.json` 与断点续跑状态

## 2. 最小安装命令

### Windows

```powershell
npm ci
python -m pip install -r python_backend/requirements.txt
python -m pip install -r engine/btcrecover/requirements.txt
npm run check:i18n
npm run build
python -m py_compile python_backend/*.py
```

### Linux / CI

```bash
npm ci
python3 -m pip install -r python_backend/requirements.txt
python3 -m pip install -r engine/btcrecover/requirements.txt
npm run check:i18n
npm run build
python3 -m py_compile python_backend/*.py
```

完整依赖（含可选币种与 OpenCL）见 [INSTALL.md](INSTALL.md)。

## 3. 安全扫描命令

```bash
# 生产依赖漏洞审计，使用官方 registry
npm audit --registry=https://registry.npmjs.org --omit=dev --json

# 前端与 i18n 静态检查
npm run build
npm run check:i18n

# Python 语法检查
python -m py_compile python_backend/*.py

# 可选：完整 Python 依赖一致性检查
python -m pip check
```

预期结果：

- `npm audit --omit=dev`：0 个已知漏洞（2026-12-11 验证）
- `check:i18n`：`OK: All 8 locale files match 100% (379 keys each).`
- `py_compile`：无输出且退出码 0
- `pip check`：若报告与本仓库无关的宿主包冲突，应在报告中注明，不应据此修改本项目依赖

## 4. 功能回归命令

仅使用合成演示数据：

```bash
python scripts/test_backend.py
```

该脚本使用项目内置演示数据与合成用例，不读取用户本机 `data/`。

## 5. 报告模板

AI 汇报时应包含：

```text
环境：Windows/Linux、Node 版本、Python 版本、Electron 版本
安装：npm ci 是否成功，Python 依赖是否成功
静态检查：build / i18n / py_compile 结果
依赖扫描：npm audit 漏洞数量
功能回归：6 项核心恢复用例结果
打包验证：exe 是否启动、/api/health 是否返回 ok
未决问题：失败项与原因，是否涉及可选依赖
数据边界：确认未读取/上传 data、日志、钱包文件与真实密钥
```

## 6. 禁止行为

- 不要为了让测试通过而修改恢复算法、地址判定逻辑或 BTC 拼图范围。
- 不要开放任意地址输入。
- 不要启用 GPU 拼图后端或绕过 `422 err.puzzleGpuUnavailable`。
- 不要删除或上传用户数据目录。
- 不要在未取得审计报告时声称已通过第三方安全审计。
