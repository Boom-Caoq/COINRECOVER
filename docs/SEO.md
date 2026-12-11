# SEO、标题与发布元信息

## 1. 定位表述

CoinRecover 是围绕 `btcrecover` 的 **GUI wrapper**。上游 `btcrecover` 是成熟的恢复引擎，但缺少美观的图形界面、可视化操作与多语言配置；CoinRecover 保持核心算法不变，只补齐这三层体验：

- UI 封装
- 8 语言配置
- BTC 公开拼图面板

这种表述用于标题、关键词与 README 首段，便于用户理解项目与 btcrecover 的关系，同时不夸大功能边界。

## 2. GitHub 仓库

- Repository: `https://github.com/Boom-Caoq/COINRECOVER.git`
- Repository description:
  ```text
  Offline-first BTCRecover GUI with 8-language visual wallet recovery workstation, AddressDB, task resume and public BTC puzzle panel.
  ```
- Topics:
  ```text
  btcrecover, btcrecover-gui, seedrecover, wallet-recovery, bip39, bip38, brainwallet, addressdb, bitcoin, electron, fastapi, react, offline, multilingual, btc-puzzle
  ```

## 3. 页面标题

```html
<title>CoinRecover — BTCRecover GUI | Offline Wallet Recovery Studio</title>
```

备选标题：

```text
CoinRecover — BTCRecover 可视化离线钱包恢复工作台
CoinRecover — Multilingual BTCRecover GUI for Offline Wallet Recovery
```

## 4. Meta description

```html
<meta name="description" content="CoinRecover 是 btcrecover 的离线可视化 GUI 封装，提供 8 语言界面、助记词恢复、钱包口令恢复、AddressDB、断点续跑与 BTC 公开拼图面板。">
```

英文版：

```html
<meta name="description" content="CoinRecover is an offline-first visual GUI wrapper around btcrecover, with 8 languages, seed recovery, wallet password recovery, AddressDB, resume support, and a public BTC puzzle panel.">
```

## 5. 关键词

```text
btcrecover, BTCRecover GUI, btcrecover gui wrapper, seedrecover, btcrecover seed recovery,
bitcoin wallet recovery, offline wallet recovery, BIP39 passphrase, 25th word, BIP38,
brainwallet, AddressDB, create-address-db, electrum wallet recovery, blockchain wallet password,
multilingual wallet recovery, 钱包恢复, 助记词恢复, 离线恢复, BTC puzzle, btcpuzzle
```

## 6. Open Graph / Twitter Card

社交预览图：`docs/assets/social-preview.png`，1280×640，来源于真实 `CoinRecover.exe` 窗口截图。

```html
<meta property="og:type" content="website">
<meta property="og:title" content="CoinRecover — BTCRecover GUI Wallet Recovery Studio">
<meta property="og:description" content="Offline-first, multilingual GUI wrapper around btcrecover with visual recovery tasks, AddressDB and public BTC puzzle panel.">
<meta property="og:image" content="docs/assets/social-preview.png">
<meta property="og:image:width" content="1280">
<meta property="og:image:height" content="640">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="CoinRecover — BTCRecover GUI">
<meta name="twitter:description" content="Visual, offline, 8-language wallet recovery workstation powered by btcrecover.">
<meta name="twitter:image" content="docs/assets/social-preview.png">
```

## 7. README 首段建议

```text
CoinRecover is an offline-first visual GUI wrapper around btcrecover. The upstream recovery algorithms remain unchanged; this project adds an attractive interface, visual task operations, eight-language configuration, and a public BTC puzzle panel.
```

## 8. 不应使用的表述

- 不要声称CoinRecover 重写或改进了 btcrecover 的恢复算法。
- 不要声称支持任意 BTC 地址拼图。
- 不要声称支持 GPU 拼图后端。
- 不要在未提供审计报告时声称已通过第三方安全性审计。
- 不要上传真实用户数据、日志、QA 状态或私钥材料到公开仓库。
