# Noël · 星夜圣诞树

[下载离线版 Noel.zip](https://github.com/xytxg/test/raw/refs/heads/main/xmas/Noel.zip)　·　[查看构建和测试](https://github.com/xytxg/test/actions/workflows/xmas.yml)　·　[十月的原版](https://github.com/Octy-10/xmas)

解压后，用电脑浏览器打开 `index.html`。点击 **上传** 选照片或视频，再点 **放映**。拍立得会从星河里依次飞到镜头前，播完重新聚成树。手机上也可以用部署后的 HTTPS 网页打开。

## 怎么玩

| 想做的事 | 操作 |
| --- | --- |
| 自动放映 | 点「放映」。控制条会自动淡出，轻触画面唤回。可暂停轮播、切换前后张或退出。键盘支持空格、左右方向键和 Esc。 |
| 录一段纯圣诞树 | 在「更多」里打开「只看树」，再点「放映」。树和星河循环切换，已有照片仍然保留。 |
| 保存壁纸 | 选好角度，点「更多 → 保存图片」。PNG 只包含当前的 WebGL 画面，画面里的相片也会保留。 |
| 做一份礼物 | 点照片写小字，在「声音」里换音乐，在「更多」里选主题、写祝福语，再点「分享文件」。 |
| 调整夜空与功耗 | 「更多」里可以开关极光。打开「节能」会将像素比上限调为 1.25，并把渲染频率限制在约 30 帧。 |
| 隔空互动 | 开启「手势」后，握拳聚成树、张开散成星河、捏住取出照片。请使用支持摄像头的浏览器并授予权限。进入放映会关闭手势。 |

每棵树最多挂 24 张照片或视频。离线版在本机处理内容，导出的 HTML 包含照片、视频和音乐，请只发给你信任的人。只看树是临时显示选项，**不会从礼物中移除照片**。自己的草稿和收到的每份礼物分开存放，清除浏览器数据前请先导出。

## 构建和部署

在 `xmas/` 目录使用 Node.js 22 或更高版本。构建不需要安装 npm 依赖。首次构建从上游下载[固定版本的渲染器](https://github.com/Octy-10/xmas/tree/88eda728a331e36deafcd5948e81aeb0ee06e4bd)，按 Git 对象 ID 校验，后续使用本地缓存。

```sh
npm test
npm run build
python3 scripts/pack.py
```

- **静态站点**可直接上传 `Noel.zip` 到 Cloudflare Pages，或发布 `public/`。后者会拆分字体、脚本和手势模型，进入页面时省流量。手势模型在开启时加载。
- **离线版**为 `public/offline.html`，打包后即 ZIP 根目录的 `index.html`。默认关闭服务器分享，保留分享文件。
- **可选在线分享**需部署 Pages Functions。以 `xmas` 为根目录，构建命令为 `npm run build:cloud`，输出为 `public`。按 `wrangler.toml` 配置私有 R2 桶和 `GIFTS` 绑定，给桶的 `shares/` 前缀设置 30 天过期规则。建议为写入接口加限流。确认「分享链接」后才会上传，持有链接的人可在 30 天内读取。到期不会清除已下载或在浏览器中保存的副本。
- **浏览器回归**由 GitHub Actions 使用 Chrome 和模拟摄像头运行，检查竖屏、横屏、桌面、放映、图片导出和礼物重开。测试内容为程序生成的示例图。

## 代码与许可

原作者为十月，项目沿用 [MIT 许可](LICENSE)。修改集中在 `scripts/renderer.mjs`、`src/aurora.glsl`、`src/show.js`、`src/controls.js`、`src/noel.css` 和礼物读写逻辑。内嵌的 MediaPipe Tasks Vision 及 Hand Landmarker 沿用 Apache-2.0。Long Cang、Pinyon Script、Archivo、Noto Sans SC 字体子集沿用 SIL OFL 1.1。
