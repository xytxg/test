# 星夜圣诞树

基于十月的 [Octy-10/xmas](https://github.com/Octy-10/xmas/tree/88eda728a331e36deafcd5948e81aeb0ee06e4bd)。保留 WebGL 粒子树、拍立得、手势控制、主题和音乐。自己的草稿与收到的每份礼物分开保存。

## 运行

使用 Node.js 22 或更高版本。在本目录执行 `npm test` 和 `npm run build`。首次构建下载并校验固定版本的渲染器和资源，之后可复用本地缓存。无需安装依赖。

- 直接打开 `public/offline.html`，或将 `public/` 放到任意静态站点。默认只在本机处理照片和音乐。
- 如需在线链接分享，可用 Cloudflare Pages 构建此目录，命令 `npm run build:cloud`，输出 `public`，绑定私有 R2 桶 `GIFTS`，为桶的 `shares/` 前缀设置 30 天过期规则。只有选择分享链接才会上传内容。
- [构建记录](https://github.com/xytxg/test/actions/workflows/xmas.yml)中的 `xmas-web` 包含静态版和离线版。

## 许可

原作者十月，代码采用 [MIT 许可](LICENSE)。内嵌 MediaPipe Tasks Vision 及 Hand Landmarker 沿用 Apache-2.0。Long Cang、Pinyon Script、Archivo、Noto Sans SC 字体子集沿用 SIL OFL 1.1。
