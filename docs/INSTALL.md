# 安装、依赖与构建指南

本文件列出 CoinRecover 运行与构建所需的全部软件包，不省略可选项。CoinRecover 本体不依赖任何外部服务；所有后端服务都在本机回环地址运行。

## 0. 架构与依赖层次

| 层次 | 目录 | 作用 | 发布方式 |
| --- | --- | --- | --- |
| Electron 桌面壳 | `electron/` | 启动本地静态页与 Python 后端，提供原生文件选择器 | Windows exe |
| React 前端 | `src/` | 9 个可视化模块与 8 语言 i18n | 构建进 `dist/` |
| Python 本地桥接 | `python_backend/` | FastAPI 服务、任务管理、地址库、BTC 拼图路由 | 随 exe 打包 |
| BTCRecover 引擎 | `engine/btcrecover/` | 恢复算法核心，保持上游原样 | 随 exe 打包 |
| Tauri 旧壳 | `src-tauri/` | 历史桌面壳代码，保留供参考 | 非当前发布路径 |

## 1. 系统级依赖

### Windows

- Windows 10/11 x64
- Node.js 20+ 与 npm（仅从源码构建时需要）
- Python 3.12 推荐；Python 3.13 可用，3.14 需按上游说明处理 `coincurve` wheel
- Microsoft Visual C++ Build Tools（安装某些 Python 二进制依赖或旧 Tauri 壳时需要）
- WebView2 Runtime（仅构建/运行旧 Tauri 壳时需要；Electron 发布版不需要）

### Linux（源码运行模式）

- Python 3.10+、pip、python3-venv
- Node.js 20+ 与 npm
- `build-essential`、`python3-dev`、`libffi-dev`、`libssl-dev`（编译可选 Python wheel 时可能需要）
- 图形会话；无头环境可使用 Xvfb 仅用于界面自动化，不用于恢复加速
- Linux 不提供 Windows NSIS/portable exe；请按第 5 节从源码运行

## 2. Python 后端必需包

`python_backend/requirements.txt` 中的全部条目：

```text
fastapi
uvicorn
pydantic
psutil
coincurve
pycryptodome
```

安装：

```bash
python -m pip install -r python_backend/requirements.txt
```

## 3. BTCRecover 引擎依赖

### 3.1 核心依赖

`engine/btcrecover/requirements.txt` 中的全部条目：

```text
coincurve==20.0.0; python_version < '3.13'
coincurve==21.0.0; python_version >= '3.13' and python_version < '3.14'
wallycore>=1.0.0
protobuf~=5.29.6
pycryptodome~=3.23.0
```

安装：

```bash
python -m pip install -r engine/btcrecover/requirements.txt
```

### 3.2 完整功能依赖

`engine/btcrecover/requirements-full.txt` 中的全部条目，原样列出：

```text
bip-utils==2.9.3
coincurve==20.0.0; python_version < '3.13'
coincurve==21.0.0; python_version >= '3.13' and python_version < '3.14'
cryptography==46.0.7
ecdsa==0.19.2
eth-hash==0.8.0
eth-keyfile==0.9.1
groestlcoin-hash==1.0.3
protobuf==5.29.6
py_crypto_hd_wallet==1.3.3
py_ecc==8.0.0
pycryptodome==3.23.0
pylibscrypt==2.0.0
pynacl==1.6.2
shamir-mnemonic[cli]==0.3.0
https://github.com/ethereum/staking-deposit-cli/archive/refs/tags/v2.5.0.tar.gz#egg=staking-deposit
https://github.com/3rdIteration/sjcl/archive/3e06cc6240b5bd75f640c126d638b0aabbc626a3.tar.gz#egg=sjcl
slip10==1.1.0
stellar_sdk==13.2.1
wallycore==1.5.2
```

安装完整依赖：

```bash
python -m pip install -r engine/btcrecover/requirements-full.txt
```

> 完整依赖中的 `staking-deposit` 与 `sjcl` 是 GitHub 源码 URL，构建环境需要可访问 GitHub。若网络不可用，可只安装核心依赖；对应币种会给出明确的缺依赖提示。

### 3.3 OpenCL 后端可选依赖

`engine/btcrecover/lib/opencl_brute/requirements.txt` 中的全部条目：

```text
numpy
pybind11
pycryptodome
scrypt
pyopencl
```

> 当前 CoinRecover 的 BTC 拼图面板只开放 CPU；GPU 后端在 UI 中禁用，并由后端明确返回 `422 err.puzzleGpuUnavailable`。这些包仅用于上游 OpenCL 能力，不代表当前 GUI 已开放 GPU 拼图。

## 4. Node.js 依赖

### 生产依赖（`package.json` dependencies）

```text
@tauri-apps/api ^2.2.0
@tauri-apps/plugin-dialog ^2.2.0
@tauri-apps/plugin-fs ^2.2.0
lucide-react ^0.475.0
react ^19.0.0
react-dom ^19.0.0
```

### 开发依赖（`package.json` devDependencies）

```text
@tauri-apps/cli ^2.2.0
@types/react ^19.0.10
@types/react-dom ^19.0.4
@vitejs/plugin-react ^4.3.4
electron 37.3.1
electron-builder ^26.18.0
typescript ^5.7.3
vite ^6.1.0
```

> `@tauri-apps/*` 依赖保留是为了兼容 `src-tauri/` 旧壳；当前 Windows 发布产物由 Electron 构建。

## 5. Windows 从源码构建与运行

> 只运行 `release-electron/win-unpacked/CoinRecover.exe`。`src-tauri/target/release/coinrecover.exe`、`.qa-install/coinrecover.exe` 与旧 NSIS 安装包是早期 Tauri 测试产物，可能卡在“正在启动本地服务”。`start-app.ps1` 与 `start-desktop.ps1` 已改为启动 Electron 版。

```powershell
# 1. 安装 Node 依赖
npm ci

# 2. 安装 Python 依赖
python -m pip install -r python_backend/requirements.txt
python -m pip install -r engine/btcrecover/requirements.txt
# 如需全部币种能力：
python -m pip install -r engine/btcrecover/requirements-full.txt

# 3. 校验
npm run check:i18n
npm run build
python -m py_compile python_backend/*.py

# 4. 开发运行
npm run dev:electron

# 5. 构建 Windows 安装包与便携版
npm run build:electron
```

运行产物：

- `release-electron/win-unpacked/CoinRecover.exe`：已实测可运行
- `release-electron/CoinRecover Setup 0.1.0.exe`：NSIS 安装包目标；本次构建因资源下载停滞未稳定产出
- `release-electron/CoinRecover 0.1.0.exe`：portable 单文件目标；本次构建因资源下载停滞未稳定产出

electron-builder 构建 NSIS/portable 时需要下载其自身的 7zip/NSIS 资源；若构建环境网络受限，可直接使用 `win-unpacked` 目录中的 exe。

## 6. Linux 从源码运行

```bash
python3 -m venv .venv
. .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r python_backend/requirements.txt
python -m pip install -r engine/btcrecover/requirements.txt
npm ci
npm run build
npx electron .
```

后端也可单独启动：

```bash
COINRECOVER_HOST=127.0.0.1 COINRECOVER_PORT=18420 \
COINRECOVER_DATA_DIR="$HOME/.local/share/coinrecover/data" \
python python_backend/main.py
```

此时可用浏览器访问 `http://127.0.0.1:1420`（`npm run dev`）或在无桌面环境中直接调用本地 API。

## 7. 本地端口与数据目录

| 项目 | 默认值 | 说明 |
| --- | --- | --- |
| Python 后端 | `127.0.0.1:18420` | 严格本地，提供 `/api/health` |
| Electron 静态页 | `127.0.0.1:18431` | 端口占用时自动回退到 18432–18435 |
| Vite 开发服务 | `127.0.0.1:1420` | 仅开发模式 |
| Windows 数据目录 | `%APPDATA%\coinrecover\data` | 任务、地址库、设置 |
| Windows 日志目录 | `%APPDATA%\coinrecover\logs` | 后端启动日志 |
| Linux 数据目录 | `~/.config/coinrecover/data` 或 `COINRECOVER_DATA_DIR` | Electron `userData` 决定 |

可用 `COINRECOVER_PYTHON` 指定包含后端依赖的 Python 解释器；可用 `COINRECOVER_PORT` 改变后端端口。
