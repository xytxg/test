# Surge-EN → Stash 兼容版

基于 [Rabbit-Spec/Surge 的 Surge-EN.conf](https://github.com/Rabbit-Spec/Surge/blob/Master/Conf/Spec/Surge-EN.conf)（当前参考 2027-01-01 / v6.0.5）；转换为 **Stash 原生 YAML**，保留核心分流策略、6 地区自动测速组、服务组及原规则优先级。

## 导入主配置
Stash → 配置文件 → 从 URL 下载：

```text
https://raw.githubusercontent.com/xytxg/test/main/Stash/Surge-EN-Stash.yaml
```

**重要：** 原 Surge 模板的 `policy-path=你的订阅地址` 不是实际 URL。出于安全考虑，公开主配置**不包含私人订阅**，所以只导入主配置时不会有机场节点；各策略组在无节点时可能回退到直连。必须按下面方法加入自己的订阅才能代理上网。

## 安全添加个人订阅
1. 下载 [subscription-override.example.stoverride](./subscription-override.example.stoverride)，**在本地编辑**。
2. 将 `https://example.invalid/REPLACE_WITH_YOUR_OWN_CLASH_STASH_URL` 改成你的 **Clash / Stash 格式**机场订阅完整 HTTPS URL。
3. 将编辑好的覆写文件导入 Stash 并启用；不要将私人链接、密钥或含 token 的覆写提交到 GitHub。
4. 在 Stash 更新资源，确认“我的节点”和地区策略组出现真实节点；按需要在策略组选择节点。

Stash 支持在覆写文件中合并 `proxy-providers` 字典，地区测速组和“我的节点”使用 `include-all: true` 自动提取远程节点。

> **注意**：如果机场只提供 Base64/Surge 专用订阅，可能无法作为 Stash 的 `proxy-providers` 直接使用；请向机场取得 Clash/Stash YAML 格式的节点订阅（至少包含 `proxies:` 字段）。

## 处理过的兼容问题

- 解决 `Invalid source URL: relative URL without a base`：去掉未填写的相对订阅 URL，提供本地私有覆写模板。
- 解决 `expected mapping start, got scalar`：Surge `.list` 使用 `format: text`，不再按 YAML 加载。
- `smart` 转成 Stash 原生 `url-test`，并保留香港、美国、日本、韩国、台湾、新加坡分组。
- `policy-regex-filter` 转成 Stash `filter`；修正台湾节点的 🇹🇼 筛选。
- `Proxy.list` 按域名、IP、少量其他规则拆分，域名和 IP 使用索引格式优化性能。
- `ChinaCIDR.list` 由逗号分隔的 Surge 规则转为 Stash 原生 IP 网段格式。
- 修复上游 AIGC、TikTok 的拼接注释行。
- 不直接移植 Surge 独有的 `FINAL,...,dns-failed`、`skip-proxy`、`geoip-maxmind-url` 等参数，以 Stash 的 `MATCH`、局域网规则、内建 DNS 替代。

## 注意事项

本项目使用上游可在线更新的规则集；`rules/Proxy*.txt`、`ChinaCIDR.txt`、`AIGC.list`、`TikTok.list` 在上游有更新时需要重新生成；最近一次核对为 2026-12-30。此版本已经过配置结构与公开规则源检查，但**未能在你的 Stash 实机进行运行测试**。

原作者：Rabbit-Spec；本转换版本仅作兼容性适配，规则来源与版权归原作者所有。

官方格式文档：[规则集合](https://stash.wiki/rules/rule-set) / [策略组](https://stash.wiki/proxy-protocols/proxy-groups) / [覆写配置](https://stash.wiki/configuration/override)

## 上游自动跟进

已设置每小时检查 Rabbit-Spec/Surge，重点跟进 `Conf/Spec/Surge-EN.conf`、引用规则及相关依赖。发现影响本配置的更新后，转换并校验 Stash YAML、策略引用及规则格式，通过后直接推送本仓库 main；没有相关变化时不重复提交或通知。

同步基准记录在 [upstream-state.json](./upstream-state.json)。保持现有主配置 URL；私有订阅仍通过本地覆写填写。

2026-11-03 本次核对：补齐 Proxy 域名快照缺失的 GitHub 域名，补齐上游 8 条 sslip.io / nip.io 本地回环域名 Fake-IP 排除项。其余 5 个规则快照核对一致（允许去重及排序差异）。后续遇到无法等价转换的新语法时，先保留可用版本并说明阻塞。

### 2026-11-03 规则同步

跟进 Rabbit-Spec/Surge 提交 `9196fb65c523ef354768c6b8bca0ebd1d16a4c22`（10:07:56）：ChinaCIDR 从 10036 条更新为 9686 条（新增 70、移除 420 条文本条目，含网段拆分/合并）；已重新生成 Stash ipcidr/text 快照。其余规则仅更新时间戳，主配置和导入链接保持不变。已通过静态校验，未进行 Stash 实机测试。

### 2026-11-06 规则同步

跟进上游 `0e02cb86889ef8017fe25fdc5e92ad3e4bc1199a`（2026-11-05）：Proxy 域名快照新增 21 条，TikTok 新增 3 条。China、Game、Microsoft 分别新增 26、7、2 条，继续由现有远程 provider 更新。主配置、分流优先级和导入链接保持不变。已校验快照完整性、格式、YAML及策略引用；未进行 Stash 实机测试。

按 [Stash 官方规则文档](https://stash.wiki/rules/rule-types)，现有 PROCESS-NAME 条目在 iOS/tvOS 会被忽略，macOS 可用；保留域名与 User-Agent 规则。

### 2026-11-06 ChinaCIDR 同步

跟进上游 `81d0161acc6b3a815532e958d6f7eafde4bd97e5`（08:54:54）：ChinaCIDR 从 9686 条更新为 9671 条（新增 47、移除 62 条文本条目，含网段拆分/合并），已转换为 Stash ipcidr/text。其余 24 个变更文件仅更新时间戳。主配置及规则优先级保持不变。已通过网段语法、源规则逐条覆盖、YAML 结构与策略引用静态校验及公开资源访问检查；未进行 Stash 实机测试。

### 2026-11-07 规则同步

跟进上游 `7d4a33b7307d00c8ff7e98455048ebe429a55074`（08:01）：Proxy 域名新增 5 条、移除 7 条，共 24335 条，已重新生成 domain/text 快照；91 条 IP 和 70 条其他规则核对不变。Apple 新增 241、移除 2 条，China 新增 57、移除 7 条，Game 新增 2 条，Microsoft 新增 7、移除 1 条，GlobalMedia 移除 1 条，均继续使用已通过语法检查的上游远程 provider。Google、LAN 的删减不影响本配置的现有引用。主配置、策略优先级、DNS 和导入链接保持不变。

已验证 Proxy 源规则完整覆盖、域名/IP/classical 格式、YAML 结构、策略引用与循环、RULE-SET 和 MATCH 兜底，以及 19 个公开资源 URL 可访问；仅静态检查，未进行 Stash 实机测试。现有 PROCESS-NAME 平台限制继续适用。

### 2026-11-08 远程规则同步

跟进上游 `dd99e8104568ee798587c9709c4757a156290e24`（07:32）：Apple 新增 128、移除 1 条，合计 2447 条；GlobalMedia 新增 128 条，合计 1845 条。新增内容为 DOMAIN-SUFFIX 和 IP-CIDR，现有 Stash classical/text provider 可直接加载，已逐条检查完整文件，无需改写 URL 或生成新快照。LAN 新增 128 条，但本配置不直接引用该文件；其余 22 个文件仅更新时间戳，AIGC、TikTok、Proxy、ChinaCIDR 快照语义不变。

主配置、分流优先级、DNS 和私有订阅覆写方式保持不变。已完成 YAML 结构、策略引用与循环、RULE-SET、MATCH、变更规则格式及 19 个公开资源 URL 访问静态校验；未进行 Stash 实机测试。在 Stash 更新规则资源即可获取上述远程规则变化。

### 2026-11-10 规则同步

跟进上游 `c0e2cfa010456983a1f3a5424458fd0deb31df60`（10:37）：Proxy 新增精确域名 `http-intake.logs.us5.datadoghq.com`，以及 `gotinder.com`、`grokbot.com`、`tindersparks.com` 三条后缀规则，已转换并更新 domain/text 快照，共 24339 条。91 条 IP、70 条其他规则及 AIGC、TikTok、ChinaCIDR 快照语义不变；Proxy 全部 24500 条源规则均有对应输出。

Apple 新增 1276、移除 13 条（共 3710 条），GlobalMedia 新增 1276、移除 4 条（共 3117 条），Microsoft 新增 1 条（共 855 条）。这些变更仅涉及 DOMAIN、DOMAIN-SUFFIX、IP-CIDR，现有 classical/text provider 可直接加载；已逐条检查完整文件。LAN 新增 1276、移除 4 条，但本配置不直接引用；其余 20 个文件仅更新时间戳。分流仍按现有顺序匹配，Apple 优先于 Microsoft 和 GlobalMedia，未调整上游规则归类。

主配置、策略组、6 地区筛选、DNS、导入链接和本地私有订阅覆写方式保持不变。已通过 YAML 结构、策略引用与循环、RULE-SET、MATCH 兜底、域名/IP/classical 格式、规则完整性与源语义覆盖，以及 19 个公开资源 URL 访问静态校验；未进行 Stash 实机测试。

### 2026-11-11 远程规则同步

跟进上游 `392564ca026cdbbdcf801462e49b14cd7fdea30f`（08:30）：Apple 新增 436 条，共 4146 条；GlobalMedia 新增 436、移除 8 条，共 3545 条。新增规则为 6 条 DOMAIN 和 430 条 DOMAIN-SUFFIX，现有 Stash classical/text provider 可直接加载；已检查完整规则文件，无需改写 URL 或生成新快照。LAN 同样新增 436、移除 8 条，但本配置不直接引用；其余 22 个文件仅更新时间戳。AIGC、TikTok、Proxy 和 ChinaCIDR 快照已逐条核对，语义不变；Proxy 全部 24500 条源规则仍完整覆盖。

主配置、策略组、6 地区筛选、DNS、规则优先级和本地私有订阅覆写方式保持不变；Apple 仍优先于 Microsoft 和 GlobalMedia，保留上游归类。已通过 YAML 结构、策略引用与循环、RULE-SET、MATCH 兜底、域名/IP/classical 语法、规则完整性与源语义覆盖，以及 19 个公开资源 URL 访问静态校验；未进行 Stash 实机测试。在 Stash 更新规则资源即可获取上述远程规则变化。

### 2026-11-12 规则同步

跟进上游 `74d12aa17f926c12629bb1a55e58fb9a5c477a8a`（09:51）：Proxy 域名新增 3、移除 24 条，已重新生成 domain/text 快照，共 24318 条。新增后缀为 `grafana.net`、`questionablequesting.com`、`spacebattles.com`；按上游移除 3 条精确域名和 21 条后缀（含 ca、eu、hk、jp、kr、sg、tw、uk、us 顶级域后缀）。91 条 IP 和 70 条其他规则不变，全部 24479 条源规则均有对应输出；AIGC、TikTok、ChinaCIDR 快照语义不变。

Apple 新增 1669、移除 14 条，共 5801 条；GlobalMedia 新增 1669、移除 4 条，共 5210 条。新增内容为 1667 条 DOMAIN-SUFFIX 和 2 条 IP-CIDR（165.173.176.0/24、192.51.172.0/24），现有 classical/text provider 可直接加载。China 新增 1、移除 22 条，共 6395 条，继续使用 domain/text 远程源。LAN 新增 1669、移除 4 条，但本配置不直接引用；其余 20 个文件仅更新时间戳。全部引用规则已逐条检查，保留原有优先级和上游归类。

主配置、策略组、6 地区筛选、DNS、固定导入链接和本地私有订阅覆写方式保持不变。已通过 YAML 结构、策略引用与循环、RULE-SET、MATCH 兜底、域名/IP/classical 语法、规则完整性与源语义覆盖，以及 19 个公开资源 URL 访问静态校验；未进行 Stash 实机测试。

### 2026-11-13 规则同步

跟进上游 `14038fc8b2e866df79752912dda79bf65fde796e`（08:58）：Proxy 新增精确域名 `production-copilot-host-westus.webpubsub.azure.com` 和 `iprsoftwaremedia.com`，已更新 domain/text 快照，共 24320 条；91 条 IP 和 70 条其他规则不变，全部 24481 条源规则完整覆盖。ChinaCIDR 从 9671 条更新为 9664 条（新增 88、移除 95 条文本条目，含网段拆分/合并），已重新提取 IPv4/IPv6 网段为 ipcidr/text 快照；AIGC、TikTok 快照语义不变。

Apple 与 GlobalMedia 均新增 187、移除 1 条，分别共 5987、5396 条。新增内容为 3 条 DOMAIN、183 条 DOMAIN-SUFFIX 和 1 条 IP-CIDR（104.251.176.0/22），移除 IP-CIDR 192.51.172.0/24；现有 classical/text provider 可直接加载。LAN 同样新增 187、移除 1 条，但本配置不直接引用；其余 20 个文件仅更新时间戳。全部引用规则已逐条检查，保留现有分流顺序和上游归类。

主配置、策略组、6 地区筛选、DNS、固定导入链接和本地私有订阅覆写方式保持不变。已通过 YAML 结构、策略引用与循环、RULE-SET、MATCH 兜底、域名/IP/classical 语法、规则完整性与源语义覆盖，以及 19 个公开资源 URL 访问静态校验；未进行 Stash 实机测试。


### 2026-11-14 规则同步

跟进上游 `5974bce9edf0388a73ed400f4a5055cee97754db`（08:48）：Proxy 新增精确域名 `public.popclip.app`，已更新 domain/text 快照，共 24321 条。91 条 IP 和 70 条其他规则不变，全部 24482 条源规则完整覆盖；AIGC、TikTok、ChinaCIDR 快照语义不变。其余 24 个变更文件仅更新时间戳，全部引用规则已核对兼容。

主配置、策略组、6 地区筛选、DNS、规则优先级、固定导入链接和本地私有订阅覆写方式保持不变。已通过 YAML 结构、策略引用与循环、RULE-SET、MATCH 兜底、域名/IP/classical 语法、规则完整性与源语义覆盖，以及 19 个公开资源 URL 访问静态校验；未进行 Stash 实机测试。


### 2026-11-15 规则同步

跟进上游 `57f3a1ff711d792bed6a955eb91cb0d352a1c37a`（07:47）：Proxy 新增后缀 `51papaya.com`，已转换为 `+.51papaya.com` 并更新 domain/text 快照，共 24322 条。91 条 IP 和 70 条其他规则不变，全部 24483 条源规则完整覆盖；AIGC、TikTok、ChinaCIDR 快照及直接引用的远程规则语义不变。Google 移除 41 条 DOMAIN-SUFFIX，但本配置未直接引用该文件；其余 23 个变更文件仅更新时间戳。

主配置、策略组、6 地区筛选、DNS、规则优先级、固定导入链接和本地私有订阅覆写方式保持不变。已通过 YAML 结构、策略引用与循环、RULE-SET、MATCH 兜底、域名/IP/classical 语法、规则完整性与源语义覆盖，以及 19 个公开资源 URL 访问静态校验；未进行 Stash 实机测试。


### 2026-11-16 AIGC 规则同步

跟进上游 `284920ce3a4333fee0b884fd9d80814d36305d7e`（07:53）：AIGC 新增 3 条精确域名规则：`aicode.googleapis.com`、`cloud.zed.dev`、`daily-cloudcode-pa.sandbox.googleapis.com`，已更新 classical/text 兼容快照，共 105 条。保留原有 `DOMAIN-SUFFIX,aicode.googleapis.com`，不合并或改变上游规则含义。其余 24 个变更文件仅更新时间戳；TikTok、Proxy、ChinaCIDR 快照及直接引用的远程规则语义不变。

主配置、策略组、6 地区筛选、DNS、规则优先级、固定导入链接和本地私有订阅覆写方式保持不变。已通过 YAML 结构、策略引用与循环、RULE-SET、MATCH 兜底、域名/IP/classical 语法、规则完整性与源语义覆盖，以及 19 个公开资源 URL 访问静态校验；未进行 Stash 实机测试。


### 2026-11-18 规则同步

跟进上游 `d0409ee831f0535bc942b34cb338af7b46a9b174`（10:16）：Proxy 新增 3 条精确域名 `builds.dotnet.microsoft.com`、`media.datacamp.com`、`static.karousell.com`，以及 `cygames.com`、`remna.dev` 两条后缀；已转换为 domain/text 快照，共 24327 条。91 条 IP 和 70 条其他规则不变，全部 24488 条源规则完整覆盖；AIGC、TikTok、ChinaCIDR 快照语义不变。

Apple 新增 6、移除 3907 条，共 2086 条；GlobalMedia 移除 3680 条，共 1716 条。Microsoft 新增 3、移除 6 条（852 条），Game 新增 1、移除 2 条（883 条），China 新增 8 条（6403 条），YouTube 移除 1 条（189 条）。全部引用规则已逐条检查，现有 classical/text 或 domain/text provider 可直接加载，无需更改 URL。LAN 移除 3679 条，但本配置未直接引用；其余 17 个变更文件仅更新时间戳。保留上游归类和现有分流优先级，Apple、Microsoft 仍优先于 Proxy。

主配置、策略组、6 地区筛选、DNS、固定导入链接和本地私有订阅覆写方式保持不变。已通过 YAML 结构、策略引用与循环、RULE-SET、MATCH 兜底、域名/IP/classical 语法、规则完整性与源语义覆盖，以及 19 个公开资源 URL 访问静态校验；未进行 Stash 实机测试。


### 2026-11-19 远程规则同步

跟进上游 `f9121f800f1f5d13d1e8e7ab961f18fc1cb66ca9`（09:48）：China 新增 `1y.com`、`1ycdn.com` 两条后缀规则，共 6405 条。现有 Stash domain/text provider 可直接加载，无需生成新快照或修改 URL；在 Stash 更新规则资源即可获取。其余 24 个变更规则文件仅更新时间戳，主配置及全部 6 个本地快照语义不变。

已逐条检查同一上游提交的 17 个完整规则文件，核对 6 个快照的源语义覆盖（包括全部 24488 条 Proxy 源规则），并通过 YAML 结构、策略引用与循环、RULE-SET、规则优先级、MATCH 兜底、域名/IP/classical 格式和 19 个公开资源 URL 访问检查。仅静态检查，未进行 Stash 实机测试；现有策略组、6 地区筛选、DNS 和本地私有订阅覆写方式保持不变。


### 2026-11-20 规则同步

跟进上游 `722bc12f94b191d6b7a442e6e033a26f5e87ebdc`（09:43）：AIGC 新增精确域名 `bridge.claudeusercontent.com`、`claude.site`，共 107 条，已转换并更新 classical/text 快照。ChinaCIDR 新增 74、移除 49 条文本条目，共 9689 条（含 IPv4/IPv6 网段拆分与合并），已重新生成 ipcidr/text 快照。其余 23 个变更规则文件仅更新时间戳；10 个 PNG 图标变更无需转换配置，现有图标引用路径仍有效。

已检查同一上游提交的 17 个完整规则文件，核对全部 6 个快照的源语义覆盖（包括全部 24488 条 Proxy 源规则），并通过 YAML 结构、策略引用与循环、RULE-SET、规则优先级、MATCH 兜底、域名/IP/classical 格式及 19 个公开资源 URL 访问检查。仅静态检查，未进行 Stash 实机测试。主配置、分流顺序、6 地区筛选、DNS、固定导入链接和本地私有订阅覆写方式保持不变。


### 2026-11-20 主配置升级至 v6.0.1

已应用上游 `08ce583991007b6a00585f287fb058ff595386f0` 的 Surge-EN 变更。新增 **PayPal** 策略组（默认 DIRECT），可选 Proxy 和香港、美国、日本、韩国、新加坡节点；新增 classical/text provider，包含完整 248 条 PayPal 规则，分流位置紧随 Game、早于媒体与 Proxy。原有策略组、6 地区筛选、DNS、分流相对顺序及私人订阅本地覆写方式保留。其余模板的变化不移植到本 EN 版本。

| 上游新增或调整项 | Stash 处理 |
| --- | --- |
| PayPal 策略组和 RULE-SET | 转换为原生 select、classical/text provider；保留默认 DIRECT 和上游优先级。 |
| Google 中国域名 307 重定向 | 转为 `http.url-rewrite`，保留上游原正则、目标与 307 状态码。 |
| MITM hostname | `http.mitm` 仅列出 `google.cn`、`g.cn`、`www.google.cn`、`www.g.cn` 四个原域名。 |
| MITM tcp-connection、h2 | 使用 Stash 原生 HTTP 引擎的 TCP 和 HTTP/2 协商能力，不写入 Surge 专有键。 |
| MITM skip-server-cert-verify | 不错误映射成代理节点或 DNS 的全局证书跳过选项；上述规则直接返回本地 307 响应，不需要连接原站进行证书验证。 |
| use-local-host-item-for-proxy、空 Host 段 | 用空的 `hosts: {}` 与 `proxy-hosts: {}` 保持上游当前空映射行为。需要机场 Host 映射时，在本地覆写为两者填写相同映射；Stash 的 hosts 用于本地 DNS / DIRECT，proxy-hosts 用于代理转发。 |
| DoH 和订阅占位符说明 | 继续保留现有 DNS；不启用注释中的 DoH，不公开私人订阅。广告规则等默认禁用项继续禁用。 |

**HTTPS 重定向前提：** 在设备上的 Stash 首页 → MitM → CA 证书，生成并安装你自己的 CA，并在系统中信任。主配置只包含匹配域名和重写规则，**不包含 CA、密码或私钥**。未完成本地 CA 信任前，不应认为 HTTPS 重定向已经生效；HTTP 引擎对流量的接管也遵循 Stash 自身设置，HTTP/3 不进入该 HTTP 重写引擎。证书操作仅在本地完成，不要上传证书或含秘密的覆写文件。

按官方 [HTTP 重写](https://stash.wiki/http-engine/rewrite)、[MitM](https://stash.wiki/http-engine/mitm)、[HTTP 引擎](https://stash.wiki/http-engine/intro)、[主机名映射](https://stash.wiki/features/hosts) 文档适配。已检查同一上游提交的 18 个完整规则源、全部 6 个快照语义覆盖、YAML 结构、策略组引用及循环、所有 RULE-SET/provider/目标、上游规则顺序及 MATCH 兜底、重写正则和 20 个公开资源 URL。仅静态检查，未进行 Stash 实机测试。


### 2026-11-24 规则同步

跟进上游 `759d40144195b8d272d1b2db7c00b351cdec4ab7`：AIGC 新增 250 条规则，共 357 条，已更新 classical/text 快照。新增类型包括 DOMAIN、DOMAIN-SUFFIX、IP-ASN、IP-CIDR 和 IP-CIDR6，完整保留精确/后缀差异及 `no-resolve`；仍按现有 AIGC 优先级匹配，没有重分类或精简 ASN 网段。

Proxy 域名新增精确域名 `assets.monetizationos.com`、后缀 `butterfly-effect-cdn.dev` 和 `elevenlabsusercontent.com`，移除后缀 `yandexwebcache.org`，已更新 domain/text 快照，共 24329 条。91 条 IP 和 70 条其他规则不变，全部 24490 条 Proxy 源规则均有对应输出。China 新增 18 条后缀，共 6423 条，现有远程 domain/text provider 可直接加载。其余 22 个规则文件仅更新时间戳，Family 模板和澳大利亚图标变化与本 EN 配置无关。

已逐条检查同一上游提交的 18 个完整规则源、全部 6 个快照的源语义覆盖、域名/IP/classical 语法、YAML 结构、策略引用与循环、RULE-SET/provider/目标、规则优先级和 MATCH 兜底，并核对 20 个公开资源 URL 可访问且与固定提交内容一致。仅静态检查，未进行 Stash 实机测试。主配置、6 地区筛选、DNS、HTTP 重写及私有订阅本地覆写方式保持不变；在 Stash 更新规则资源即可获取本次规则变化。


### 2026-11-25 AIGC 规则同步

跟进上游 `ac196362fe300a226a15cdfdf74bde9454044ef1`（11:27）：AIGC 新增 `DOMAIN-SUFFIX,gemma.ai`，已更新 classical/text 兼容快照，共 358 条。其余 24 个变更规则文件仅更新时间戳；主配置及其余 5 个快照语义不变。保持现有分流优先级、策略组、6 地区筛选、DNS、HTTP 重写、固定导入链接及私人订阅本地覆写方式。

已逐条检查同一上游提交的 18 个完整规则源及全部 6 个快照的语义覆盖（含全部 24490 条 Proxy 源规则），通过 YAML 结构、策略引用与循环、RULE-SET/provider/目标、规则优先级、MATCH 兜底、域名/IP/classical 语法及 20 个公开资源 URL 访问和内容一致性检查。仅静态检查，未进行 Stash 实机测试。


### 2026-11-27 规则同步

跟进上游 `e844dc80e3db9dac2c202dc9f04ccef2fdb0dcc8`（10:43）：Proxy 域名新增 83、移除 207 条，已更新 domain/text 快照，共 24205 条；新增 `anthropic`、`antigravity`、`claude`、`openai` 四条 DOMAIN-KEYWORD，完整保留在 classical/text 快照，共 74 条其他规则。91 条 IP 不变，全部 24370 条 Proxy 源规则均有对应输出。精确域名与后缀规则分别保留，不合并或重分类。

ChinaCIDR 新增 144、移除 74 条文本网段，共 9759 条（含 IPv4/IPv6 网段拆分及合并），已重新生成 ipcidr/text 快照。China 新增 9、移除 1 条后缀，共 6431 条，现有远程 domain/text provider 可直接加载。其余 22 个规则文件仅更新时间戳；主配置、AIGC、TikTok 和 ProxyIP 快照语义不变。

已逐条检查同一上游提交的 18 个完整规则源及全部 6 个快照的语义覆盖，通过 YAML 结构、策略引用与循环、RULE-SET/provider/目标、分流优先级、MATCH 兜底、域名/IP/classical 语法及 20 个公开资源 URL 访问和内容一致性检查。仅静态检查，未进行 Stash 实机测试。现有策略组、6 地区筛选、DNS、HTTP 重写、固定导入链接和私人订阅本地覆写方式保持不变。


### 2026-12-01 规则源恢复与 v6.0.3 适配

跟进上游 `9a44749278e86b292ebb226d017a4d223d6b2fc6`。此前 `Forbidden` 异常内容已消失；上游调整了规则来源并大幅精简多项服务规则，按最新完整源内容同步，不把异常期间的大量删除当作有效规则发布。主配置仅版本说明和 China 适配发生变化。

China 已由 DOMAIN-SET 改为 RULE-SET：110262 条中 110261 条精确域名/后缀转换为本仓库 `ChinaDomain.txt`（domain/text），1 条 `DOMAIN-KEYWORD,sleep.pokemon` 完整保留于 `ChinaOther.txt`（classical/text）；两个 provider 在原 China 位置连续指向 DIRECT，保持与其他策略的优先级，避免将关键词误转成后缀或把 11 万条域名加载为 classical。

重新生成 AIGC（421 条，含原样保留的 DOMAIN-WILDCARD 和 4 条 ASN）、TikTok（10 条）及 Proxy 快照（27313 条：27298 条域名、14 条 IP、1 条其他规则）。ChinaCIDR 9759 条语义不变，保留现有快照。直接引用的服务规则均按同一提交完整核对，保留上游删除、缩减及新增语义，不恢复旧源已删除的规则。

通过 YAML 重复键/结构、21 个策略组引用及循环、20 个 provider 与 31 条规则的引用及优先级、唯一 MATCH 兜底、全部 18 个完整规则源（含 LAN 依赖）的语法检查，以及 8 个快照的逐条语义覆盖检查。公开资源读取与 Git blob SHA 一致性校验完成；新增资源在提交后、切换 main 前验证。仅静态检查，未进行 Stash 实机测试。6 地区筛选、DNS、HTTP 重写、固定导入 URL 和私人订阅本地覆写方法保持不变。

适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)、[规则类型](https://stash.wiki/rules/rule-types)。


### 2026-12-03 规则同步

跟进上游 `6e3f1a04ff08db581e7955dca18d246d5163d523`（2026-12-02 23:50）：AIGC 新增 grokusercontent.com、spacexsi.com 两条后缀，移除一条旧精确域名，共 422 条；Proxy 域名新增 1 条后缀、移除 4 条精确域名，共 27295 条，14 条 IP 和 1 条关键词不变；China 域名新增 8 条后缀、移除 2 条后缀，共 110267 条，1 条关键词不变。已更新对应三个兼容快照，精确域名、后缀、关键词含义与源规则逐条对应。其余规则文件仅更新时间戳，未重写语义不变的快照。新增的可选 Surge Host/Sub-Sync 脚本、说明及旧 Whatsapp 文件清理不影响本配置。

已核对同一上游提交的全部 18 个完整规则源（含 LAN）、8 个快照语义覆盖和域名/IP/classical 语法、YAML 重复键与结构、21 个策略组引用及循环、20 个 provider 和 31 条规则的引用、优先级及唯一 MATCH 兜底；21 个公开资源 URL 已验证可访问，源文件与 Git blob SHA 一致，新快照发布前按提交 URL 再次核验。仅静态检查，未进行 Stash 实机测试。主配置、策略组、6 地区筛选、DNS、HTTP 重写、固定导入链接与私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)、[规则类型](https://stash.wiki/rules/rule-types)。


### 2026-12-04 规则同步

跟进上游 `214d119e331947224b0547cbbff191236c43d51e`（04:20）：AIGC 将 ai.meta.com、aidemos.meta.com 从精确匹配扩展为后缀匹配，并新增 vibes.ai 后缀，共 423 条；完整保留上游匹配范围变化。Proxy 新增 vibes.ai、yclients.ru 两条后缀，域名快照共 27297 条，14 条 IP 和 1 条关键词不变。China 新增 gdpass.com、gzmtr.cc、shenzhenmc.com、yoyoticket.com 四条后缀，域名快照共 110271 条，1 条关键词不变。仅更新上述三个快照；其他规则的时间戳变化不重写现有快照。文档、未引用图标及可选 Sub-Sync 模块变化不影响本 Stash 配置。

已核对同一提交的 18 个完整规则源、8 个快照的逐条语义覆盖及域名/IP/classical 语法，通过 YAML 重复键与结构、21 个策略组引用与循环、20 个 provider、31 条规则的目标与优先级及唯一 MATCH 兜底静态检查；公开资源 21 个 URL 可访问并与固定提交内容一致，修改文件在切换 main 前另按新提交 URL 验证。仅静态校验，未进行 Stash 实机测试。主配置、6 地区筛选、DNS、HTTP 重写、固定导入链接和私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)、[规则类型](https://stash.wiki/rules/rule-types)。


### 2026-12-05 规则同步

跟进上游 `3106c4198b167d46faebf82b38f3e9e956f9285e`（10:07）：Proxy 新增 openaimerge.com、payzonaecom.com、qgcmz.com、searchgpt.com、waifulabs.com、xn--tiq30f9x7a5ym3tz.com 六条后缀，已按 `+.` 形式生成 domain/text 快照，共 27303 条域名；14 条 IP 和 1 条关键词不变，全部 27318 条 Proxy 源规则完整覆盖。

China 新增 11、移除 106 条后缀，域名快照共 110176 条；1 条 `DOMAIN-KEYWORD,sleep.pokemon` 不变，全部 110177 条源规则按原顺序覆盖。ChinaCIDR 从 9759 条调整为 5426 条（4157 条 IPv4、1269 条 IPv6），新增 3135、移除 7468 条文本网段；实际 IP 覆盖范围也发生变化，并非仅网段合并。已完整提取同一提交的网段，不恢复上游删除内容，也不擅自扩大或缩小新源语义。

仅更新上述三个快照；AIGC、TikTok 及其他服务规则仅更新时间戳，主配置和其他快照不重写。已逐条核对同一提交的 18 个完整规则源（含 LAN）、8 个兼容快照的语义覆盖及域名/IP/classical 语法，通过 YAML 重复键与结构、21 个策略组引用及循环、20 个 provider、31 条规则的引用与优先级及唯一 MATCH 兜底静态检查；21 个公开资源 URL 已检查可访问且与固定提交内容一致，新文件另在切换 main 前按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。6 地区筛选、DNS、HTTP 重写、固定导入链接和私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)、[规则类型](https://stash.wiki/rules/rule-types)。


### 2026-12-06 规则同步

跟进上游 `ae767c3fbf1fd38c547b28225b55fa2afe79e338`（09:18）：AIGC 新增两条精确域名 o207216.ingest.sentry.io、o207216.ingest.us.sentry.io，以及 openaimerge.com、searchgpt.com 两条后缀，共 427 条，已更新 classical/text 快照。保留精确域名与后缀的原始匹配含义，维持 AIGC 在 Proxy 之前的分流优先级。

Proxy 新增 bybit.eu、bybit.kz、bybit.org、ffbbbdc6d3c353211fe2ba39c9f744cd.com、ffe390afd658c19dcbf707e0597b846d.de、wsot2022.com 六条后缀，按 `+.` 形式更新 domain/text 快照，共 27309 条域名；14 条 IP 和 1 条关键词不变，全部 27324 条 Proxy 源规则完整覆盖。其余规则仅更新时间戳，新增的未引用 Final 图标不影响本配置；主配置与其他六个快照不重写。

已逐条核对同一提交的 18 个完整规则源（含 LAN）、8 个兼容快照的语义覆盖及域名/IP/classical 语法，通过 YAML 重复键与结构、21 个策略组引用及循环、20 个 provider、31 条规则的引用与优先级及唯一 MATCH 兜底静态检查；21 个公开资源 URL 已检查可访问且与固定提交内容一致，修改文件另在切换 main 前按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。6 地区筛选、DNS、HTTP 重写、固定导入链接和私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)、[规则类型](https://stash.wiki/rules/rule-types)。


### 2026-12-07 China 规则同步

跟进上游 `cdfae3a6a662e1ff103d3f5f0ec94d26d218cf4b`（09:30）：China 新增 jszxpm.com、nagi.fun、sdtsdt.net、sioeye.com、xhair.pro、zzlcjj.xyz 六条后缀，移除 690 条后缀，domain/text 快照共 109492 条。1 条 DOMAIN-KEYWORD,sleep.pokemon 不变，全部 109493 条源规则按原顺序完整覆盖；保留上游删除语义。仅更新 ChinaDomain 快照，其余规则变化为时间戳，主配置和其他七个快照不重写。

已核对同一提交的 18 个完整规则源（含 LAN）与 8 个快照的逐条语义覆盖、域名/IP/classical 语法，通过 YAML 重复键与结构、21 个策略组引用及循环、20 个 provider、31 条规则的目标、优先级及唯一 MATCH 兜底静态检查；21 个公开资源 URL 可访问且内容一致，修改文件另在切换 main 前按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。6 地区筛选、DNS、HTTP 重写、固定导入链接和私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)。


### 2026-12-09 Telegram / Proxy 域名同步

跟进上游 `a22226d1fb26651862d4c8d442186d2b2f3a59a9`（2026-12-08 22:43）：Telegram 与 Proxy 将精确域名 `7h15.ru1353t.1s.m4d3.by.5ukk4w.skk.moe` 更正为 `7h15.rul353t.1s.m4d3.by.sukk4w.skk.moe`。已更新本仓库 Proxy domain/text 快照，保留精确匹配，域名仍为 27309 条；14 条 IP、1 条关键词不变，全部 27324 条源规则完整覆盖。Telegram 继续由现有 classical/text 远程 provider 获取，保留其高于 Proxy 的优先级。

新增 WeChat.list 与其上游生成流程尚未被 Surge-EN 主配置引用，本次不新增策略组或分流。其余规则变化仅为时间戳；主配置和其他七个快照不重写。

已核对同一提交的 18 个完整规则源（含 LAN）、8 个兼容快照的逐条语义覆盖及域名/IP/classical 语法，通过 YAML 重复键与结构、21 个策略组引用及循环、20 个 provider、31 条规则的目标与优先级及唯一 MATCH 兜底静态检查；21 个公开资源 URL 可访问且内容一致，修改文件另在切换 main 前按新提交 URL 校验。仅静态检查，未进行 Stash 实机测试。6 地区筛选、DNS、HTTP 重写、固定导入链接和私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)、[规则类型](https://stash.wiki/rules/rule-types)。


### 2026-12-09 China 规则同步

跟进上游 `750ff581c142c39a475c607b079a4985e3977cdd`（12:22）：China 新增 265 条、移除 944 条域名后缀，已转换为 domain/text 快照，共 108813 条；1 条 DOMAIN-KEYWORD,sleep.pokemon 不变，全部 108814 条源规则按原顺序完整覆盖，保留上游删除语义。其余 24 个规则文件仅更新时间戳；主配置和其他七个快照不重写。

已核对同一提交的 18 个完整规则源（含 LAN）、8 个快照的逐条语义覆盖及域名/IP/classical 语法，通过 YAML 重复键与结构、21 个策略组引用及循环、20 个 provider、31 条规则的目标与优先级及唯一 MATCH 兜底静态检查；21 个公开资源 URL 可访问且与固定提交内容一致，修改文件另在切换 main 前按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。6 地区筛选、DNS、HTTP 重写、固定导入链接及私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)。


### 2026-12-10 Proxy 域名同步

跟进上游 `7f09d1b7afbb3c21ee25d55e9506a3cabd880a7a`（16:38）：Proxy 新增 7 条精确域名和 qwen.ai、qwenlm.ai 两条后缀，移除 8 条旧 NTP 精确域名及 ntp.ufe.cz、time.nrc.ca 两条后缀；后两者现使用精确匹配，转换保留此收窄语义。domain/text 快照新增 9 条、移除 10 条，共 27308 条；14 条 IP 和 1 条其他规则不变，全部 27323 条源规则按原顺序完整覆盖。其余 24 个规则文件仅更新时间戳；主配置和其他七个快照不重写。

已核对同一提交的 18 个完整规则源（含 LAN）、8 个快照的逐条语义覆盖及域名/IP/classical 语法，通过 YAML 重复键与结构、21 个策略组引用及循环、20 个 provider、31 条规则的目标与优先级及唯一 MATCH 兜底静态检查；21 个公开资源 URL 可访问且与固定提交内容一致，修改文件另在切换 main 前按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。6 地区筛选、DNS、HTTP 重写、固定导入链接及私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)。


### 2026-12-11 AIGC / China / ChinaCIDR 规则同步

跟进上游 `0e6432caa9ca548ce3f22bb07313410ed52a8ee4`（17:54）：AIGC 新增 qwen.ai、qwenlm.ai 两条 DOMAIN-SUFFIX，classical/text 快照共 429 条，继续优先于 Proxy 匹配。China 新增 dishang.com、lakecn.com 两条域名后缀、移除 72 条后缀，domain/text 快照共 108743 条；1 条 DOMAIN-KEYWORD,sleep.pokemon 不变，全部 108744 条源规则按原顺序完整覆盖。ChinaCIDR 新增 44 条、移除 22 条 IPv4/IPv6 网段，ipcidr/text 快照共 5448 条；按上游逐条保留网段收窄、扩展和删除语义。其余 22 个规则文件仅更新时间戳，主配置及其他五个快照不重写。

已核对同一提交的 18 个完整规则源（含 LAN）、8 个快照的逐条语义覆盖及域名/IP/classical 语法，通过 YAML 重复键与结构、21 个策略组引用及循环、20 个 provider、31 条规则的目标与优先级及唯一 MATCH 兜底静态检查；21 个公开资源 URL 可访问且与固定提交内容一致，修改文件另在切换 main 前按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。6 地区筛选、DNS、HTTP 重写、固定导入链接及私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)。


### 2026-12-12 Proxy / China / ChinaCIDR 规则同步

跟进上游 `1669ded3165ae147f67cf913315e637a0ef7c1df`（18:20）：Proxy 新增 DOMAIN-SUFFIX,buygpt.pro，转换为 +.buygpt.pro，domain/text 快照共 27309 条；14 条 IP 和 1 条 classical 规则不变，完整覆盖 27324 条源规则。China 新增 bjybzjx.com、blueyeeeee.xyz、sztbkj.com 三条后缀、移除 54 条后缀，domain/text 共 108692 条，另保留 1 条 DOMAIN-KEYWORD,sleep.pokemon，完整覆盖 108693 条源规则。ChinaCIDR 新增 10 条、移除 3 条网段，ipcidr/text 共 5455 条；保留 103.79.228.0/23 收窄为 103.79.229.0/24、203.107.70.0/24 扩展为 /23，以及 240a:a020::/29 拆分收窄的语义。其余 22 个规则文件仅更新时间戳，主配置和其余五个快照不重写。

全部源文件固定在同一上游提交，19 个源文件和 12 个目标文件的 Git blob SHA 已核对。通过 18 个完整规则源语法、8 个快照逐条语义覆盖、YAML 结构及重复键、21 个策略组引用及循环、20 个 provider、31 条路由规则的目标、优先级与唯一 MATCH 兜底静态检查。21 个公开资源 URL 可访问并与固定提交内容一致；修改文件发布前另按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。6 地区筛选、DNS、HTTP 重写、固定导入 URL 和私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)。


### 2026-12-13 AIGC / Proxy / China 规则同步

跟进上游 `cdfc47c959c6c28a0c8fa213b38d9d539cc9dbaf`（16:15）：AIGC 和 Proxy 同步新增六条精确域名 aicode.clients.google.com、aicode.clients6.google.com、alkalicore-pa.clients.google.com、alkalimakersuite-pa.clients.google.com、antigravity.static.usercontent.goog、webchannel-alkalimakersuite-pa.clients.google.com，以及一条 qwen.com 后缀。AIGC classical/text 共 436 条，继续优先于 Proxy 匹配；Proxy domain/text 共 27316 条，六条精确域名不扩展为后缀，qwen.com 转为 +.qwen.com，另保留 14 条 IP 和 1 条 classical 规则，完整覆盖 27331 条源规则。China 新增 z8api.com 后缀、移除 37 条后缀，domain/text 共 108656 条，另保留 DOMAIN-KEYWORD,sleep.pokemon，完整覆盖 108657 条源规则。其余 22 个规则文件仅更新时间戳，主配置和其余五个快照不重写。

全部源文件固定在同一上游提交，19 个源文件和 12 个目标文件的 Git blob SHA 已核对。通过 18 个完整规则源语法、8 个快照逐条语义覆盖、YAML 结构及重复键、21 个策略组引用及循环、20 个 provider、31 条路由规则的目标、优先级与唯一 MATCH 兜底静态检查。21 个公开资源 URL 可访问并与固定提交内容一致；修改文件发布前另按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。6 地区筛选、DNS、HTTP 重写、固定导入 URL 和私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)。


### 2026-12-14 China 规则同步

跟进上游 `7504b28ca80c2df63433ce73a2ede91235751a7c`（16:47）：China 新增 DOMAIN-SUFFIX,theatomdata.com，转换为 +.theatomdata.com，移除 39 条后缀；domain/text 共 108618 条，另保留 DOMAIN-KEYWORD,sleep.pokemon，完整覆盖 108619 条源规则。其余 24 个规则文件仅更新时间戳，主配置和其余七个快照不重写。

全部源文件固定在同一上游提交，19 个源文件和 12 个目标文件的 Git blob SHA 已核对。通过 18 个完整规则源语法、8 个快照逐条语义覆盖、YAML 结构及重复键、21 个策略组引用及循环、20 个 provider、31 条路由规则的目标、优先级与唯一 MATCH 兜底静态检查。21 个公开资源 URL 可访问并与固定提交内容一致；修改文件发布前另按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。6 地区筛选、DNS、HTTP 重写、固定导入 URL 和私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)。


### 2026-12-15 Proxy / Game 规则同步

跟进上游 `864567753e80abc6b15a4eba5e9006178e7d388e`（22:51）：Proxy 新增 alfabank.sale、t-static-wv.ru、tb.ru 三条后缀，转换为 +. 后缀语法，domain/text 快照共 27319 条；14 条 IP 和 1 条 classical 规则不变，完整覆盖 27334 条源规则。Game 新增 doom.com、elderscrolls.com、forza.net、minecraft-services.net、minecraftservices.com、xbox 六条后缀，共 168 条，现有 classical/text 远程 provider 可直接加载，保留 Microsoft 优先于 Game 的既有顺序。在 Stash 更新规则资源即可获取 Game 变化。其余 23 个规则文件仅更新时间戳；新增独立 Siri-LLM 模块未被 EN 配置引用，不启用或移植。主配置和其余七个快照不重写。

全部源文件固定在同一上游提交，19 个源文件和 12 个目标文件的 Git blob SHA 已核对。通过 18 个完整规则源语法、8 个快照逐条语义覆盖、YAML 结构及重复键、21 个策略组引用及循环、20 个 provider、31 条路由规则的目标、优先级与唯一 MATCH 兜底静态检查。21 个公开资源 URL 可访问并与固定提交内容一致；修改文件发布前另按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。6 地区筛选、DNS、HTTP 重写、固定导入 URL 和私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)。


### 2026-12-16 AIGC / Proxy / China 规则同步

跟进上游 `1ade624836392aafeaf02a11bee294b5eff9c0d3`（17:00）：AIGC 新增 DOMAIN-SUFFIX,undetectable.ai，classical/text 共 437 条，继续优先于 Proxy 匹配。Proxy 新增 timeweb.org、tw1.ru、tw1.su、twc1.net、undetectable.ai、webtm.ru、youtube-3rd-party.com 七条后缀，转换为 +. 后缀语法，domain/text 共 27326 条；14 条 IP 和 1 条 classical 规则不变，完整覆盖 27341 条源规则。China 新增 7 条、移除 51 条后缀，domain/text 共 108574 条，另保留 DOMAIN-KEYWORD,sleep.pokemon，完整覆盖 108575 条源规则。其余 22 个规则文件仅更新时间戳，主配置和其余五个快照不重写。

全部源文件固定在同一上游提交，19 个源文件和 12 个目标文件的 Git blob SHA 已核对。通过 18 个完整规则源语法、8 个快照逐条语义覆盖、YAML 结构及重复键、21 个策略组引用及循环、20 个 provider、31 条路由规则的目标、优先级与唯一 MATCH 兜底静态检查。21 个公开资源 URL 可访问并与固定提交内容一致；修改文件发布前另按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。6 地区筛选、DNS、HTTP 重写、固定导入 URL 和私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)。


### 2026-12-18 AIGC / Proxy / China / ChinaCIDR 规则同步

跟进上游 `e8ec9734a000b3ca0db5ee9d689eaf69a31b485d`（07:12，包含 12 月 17 日与 18 日两个提交）：AIGC 新增 openaifoundation.org、tabbit.ai 两条后缀，共 439 条。Proxy 域名新增 192、移除 658 条，共 26860 条；精确域名与 +. 后缀分别保留原含义。Proxy IP 将 2001:b28:f23c::/48 和 2001:b28:f23d::/48 合并为等价的 2001:b28:f23c::/47，共 13 条；另有 1 条 classical 规则不变，完整覆盖 26874 条源规则。China 域名新增 460、移除 701 条，共 108333 条；1 条 keyword 不变，完整覆盖 108334 条源规则。ChinaCIDR 新增 29、移除 33 条文本条目，含网段调整、拆分及合并，转换后共 5451 条。所有删减均来自固定上游提交，转换未额外过滤规则。

Telegram 远程规则由 15 条变为 13 条：移除上游测试标记域名，并将上述两个相邻 IPv6 /48 合并为 /47；现有 classical/text provider 可直接加载。LAN 移除同一测试标记域名，但主配置不直接引用 LAN.list，其局域网规则和 GEOIP,LAN 保持原样。其余 19 个变更规则文件仅更新时间戳；主配置、Manual 文件、模块、图标和相关脚本未变。

所有源内容取自同一上游提交，19 个源文件和 12 个目标文件已核对 Git blob SHA。通过 18 个完整规则源语法、8 个快照逐条语义覆盖与顺序、YAML 结构和重复键、21 个策略组引用和循环、20 个 provider、31 条路由规则优先级及唯一 MATCH 兜底静态检查。21 个公开规则/配置 URL 可访问且内容与固定提交一致；修改文件另在发布前按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。主配置、6 地区筛选、DNS、HTTP 重写、固定导入链接和私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)。


### 2026-12-19 AIGC / Proxy / China 规则同步

跟进上游 `a791d717a1a8dfde77ee313f9725eecebd97da82`（07:12）：AIGC 移除测试标记精确域名 7h15.rul353t.1s.m4d3.by.sukk4w.skk.moe，classical/text 共 438 条。Proxy 新增 itsacg.com 后缀，转换为 +.itsacg.com；domain/text 共 26861 条，13 条 IP 和 1 条 classical 规则不变，完整覆盖 26875 条源规则。China 新增 4、移除 32 条后缀，domain/text 共 108305 条；1 条 keyword 不变，完整覆盖 108306 条源规则。其余 22 个规则文件仅更新时间戳，主配置及 Manual、模块、图标和相关脚本未变；其余五个快照不重写。全部删减均来自固定上游源内容。

19 个源文件和 12 个目标文件均按固定提交核对 Git blob SHA。已通过 18 个完整规则源语法、8 个快照逐条语义覆盖与顺序、YAML 结构及重复键、21 个策略组引用与循环、20 个 provider、31 条路由优先级与唯一 MATCH 兜底静态检查；21 个公开规则/配置 URL 可访问且与固定提交一致，修改文件另在发布前按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。保留主配置、6 地区筛选、DNS、HTTP 重写、固定导入链接及私人订阅本地覆写方法。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)。


### 2026-12-20 Proxy / China 规则同步

跟进上游 `ea8857a5f5117846c5db88480f47856b7f06b0c1`（06:36）：Proxy 新增 bolt.new、goq.co.jp、goqsystem.com、lovable.app、lovable.dev、lovableproject.com、shadcn.com、turborepo.dev、v0.app、v0.com、v0.dev、vercel-insights.com、vercel-storage.com 共 13 条后缀，转换为 +. 后缀语法，domain/text 共 26874 条；13 条 IP 和 1 条 classical 规则不变，完整覆盖 26888 条源规则。China 新增 flashduty.com 后缀，domain/text 共 108306 条；1 条 keyword 不变，完整覆盖 108307 条源规则。其余 23 个变更规则文件仅更新时间戳，主配置及 Manual、模块、图标和相关脚本未变；其余六个快照不重写。

全部内容取自同一上游提交，19 个源文件及 12 个目标文件已核对 Git blob SHA。18 个完整规则源语法、8 个快照逐条语义覆盖与顺序、YAML 结构与重复键、21 个策略组引用和循环、20 个 provider、31 条路由优先级与唯一 MATCH 兜底静态检查通过。21 个公开规则/配置 URL 可访问并与固定提交一致；修改文件另在发布前按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。主配置、6 地区筛选、DNS、HTTP 重写、固定导入链接及私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)。


### 2026-12-21 AIGC / Proxy / China 规则同步

跟进上游 `e6b66e78806a1eceff265493725a8cb42f28f758`（06:55）：AIGC 新增 lovable.app、lovableproject.com 两条后缀，classical/text 共 440 条。Proxy 新增 30 条后缀，已转换为 +. 后缀语法，domain/text 共 26904 条；13 条 IP 和 1 条 classical 规则不变，完整覆盖 26918 条源规则。China 新增 5、移除 98 条后缀，domain/text 共 108213 条；1 条 keyword 不变，完整覆盖 108214 条源规则。全部删减均来自固定上游源内容。其余五个快照不重写。

Game 新增 nentindo.net、pokemon-unitepgame.com 两条后缀，并调整六条已有后缀的位置，无删减，共 170 条；现有 classical/text provider 可直接加载。其余 21 个变更规则文件仅更新时间戳；主配置及 Manual、模块、图标和相关脚本未变。

全部源内容取自同一上游提交，19 个源文件及 12 个目标文件已核对 Git blob SHA。18 个完整规则源语法、8 个快照逐条语义覆盖与顺序、YAML 结构与重复键、21 个策略组引用和循环、20 个 provider、31 条路由优先级与唯一 MATCH 兜底静态检查通过。21 个公开规则/配置 URL 可访问并与固定提交一致；修改文件另在发布前按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。保留主配置、6 地区筛选、DNS、HTTP 重写、固定导入链接及私人订阅本地覆写方法。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)。


### 2026-12-22 AIGC / Proxy 规则同步

跟进上游 `739477ce4ac65521113d3b55690b7fb7166c9201`（09:54）：AIGC 新增 28、移除 6 条文本规则，共 462 条，已更新 classical/text 快照。其中 bing-shopping.microsoft-falcon.io、edgeservices.bing.com 从后缀改为精确域名，严格保留上游缩小后的匹配范围；移除 in.appcenter.ms、self.events.data.microsoft.com 两条精确域名、api.microsoftapp.net 后缀和 IP-ASN,14061,no-resolve。其余新增包括 NVIDIA、WorkOS、GitHub Copilot 相关域名，以及 302.ai、aihubmix.com、kling.ai、voyageai.com 后缀。保持 AIGC 先于 Microsoft 和 Proxy 的现有分流优先级。

Proxy 新增 volna.top 后缀，转换为 +.volna.top，domain/text 共 26905 条；13 条 IP 和 1 条 classical 规则不变，完整覆盖 26919 条源规则。其余 23 个变更规则文件仅更新时间戳；主配置、Manual、模块、图标和相关脚本未变，其余六个快照不重写。

全部内容取自同一上游提交，19 个源文件及 12 个目标文件已核对 Git blob SHA。18 个完整规则源语法、8 个快照逐条语义覆盖与顺序、YAML 结构及重复键、21 个策略组引用与循环、20 个 provider、31 条路由目标、优先级及唯一 MATCH 兜底静态检查通过。21 个公开规则/配置 URL 可访问且内容与固定提交一致；修改文件另在发布前按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。主配置、6 地区筛选、DNS、HTTP 重写、固定导入链接及私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set) / [规则类型](https://stash.wiki/rules/rule-types)。


### 2026-12-26 AIGC / Proxy / China / ChinaCIDR 规则同步

跟进上游 `957f443e3200c96267704a850299903dee1780be`（2026-12-25 07:48，覆盖 12 月 23 至 25 日三个提交）：AIGC 新增 113、移除 1 条规则，classical/text 共 574 条；移除的是精确域名 browser-intake-us5-datadoghq.com。新增域名涉及语音、视频、图像生成及相关资源，精确域名和后缀规则分别保留源含义，不合并、不扩大匹配范围，继续按现有服务优先级分流。

Proxy 新增 binancefuture.com、delta-dubbing.online、reddituploads.com、vercel-analytics.com、vercel.link 五条后缀，已转换为 +. 后缀语法，domain/text 共 26910 条；13 条 IP 和 1 条 classical 规则不变，完整覆盖 26924 条源规则。China 域名新增 12、移除 120 条，共 108105 条；另保留 1 条 keyword，完整覆盖 108106 条源规则。ChinaCIDR 新增 17、移除 40 条文本条目，含 IPv4/IPv6 网段调整、拆分和合并，已提取为 5428 条 ipcidr/text 网段；所有删减和范围变化均来自固定上游源内容。

Meta 规则由 43 条调整为 40 条，包含删除 meta.ai 后缀和两个 ASN 及排序调整；当前主配置没有引用 Meta.list，因此不加入本配置。其余 20 个变更规则文件仅更新时间戳；主配置、Manual、模块、图标和相关脚本未变，其余四个快照不重写。

所有源文件固定在同一上游提交，19 个源文件及 12 个目标文件已核对 Git blob SHA。18 个完整规则源语法、8 个快照逐条语义覆盖及顺序、YAML 结构与重复键、21 个策略组引用及循环、20 个 provider、31 条路由目标、优先级和唯一 MATCH 兜底静态校验通过；21 个公开规则/配置 URL 可访问并与固定提交内容一致。修改文件另在发布前按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。主配置、6 地区筛选、DNS、HTTP 重写、固定导入链接和私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set) / [规则类型](https://stash.wiki/rules/rule-types)。


### 2026-12-26 07:36 上游规则同步

跟进上游 `f239ffddc5aedb9e8a6b81600a41e49ce57ac7ca`：AIGC 新增精确域名 alkalimakersuiteapplets.pa.clients.google.com、alkalimakersuiteapplets.pa.clients6.google.com、labstailwind.pa.googleapis.com，以及 ai.dev 后缀，共 578 条，已更新 classical/text 快照。保留已有 labstailwind.pa.googleapis.com 后缀规则，不合并或改变上游含义；AIGC 仍按现有顺序优先匹配。

Proxy 新增 welib.gl 后缀，转换为 +.welib.gl，domain/text 共 26911 条；13 条 IP 和 1 条 classical 规则不变，全部 26925 条源规则完整覆盖。其余 23 个变更文件仅更新时间戳，主配置、Manual、模块、图标和相关脚本未变，其余六个快照不重写。

所有内容固定在同一上游提交，19 个源文件及 12 个目标文件已核对 Git blob SHA。18 个完整规则源、8 个快照逐条语义覆盖及顺序、YAML 结构与重复键、21 个策略组引用及循环、20 个 provider、31 条路由目标与优先级、唯一 MATCH 兜底静态检查通过；21 个公开规则/配置 URL 可访问并与固定提交一致，修改文件另在发布前按提交 URL 核验。仅静态检查，未进行 Stash 实机测试。主配置、6 地区筛选、DNS、HTTP 重写、固定导入链接及私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set)。


### 2026-12-27 07:10 上游规则同步

跟进上游 `f7c6de82fede70d1e52ba557ca2ac22801f1e0f2`：AIGC 新增 geller-pa.googleapis.com、proactivebackend-pa.googleapis.com 两条精确域名，移除 aida.googleapis.com、labstailwind.pa.googleapis.com、robinfrontend-pa.googleapis.com 三条后缀，共 577 条。保留已有 labstailwind.pa.googleapis.com 精确规则，严格按源内容调整匹配范围，不合并规则。

Proxy 新增 36 条后缀，包括 anntw.com、asiatimes.com、bunshun.jp、smartnews.com 等，逐条转换为 +. 后缀语法；domain/text 共 26947 条，13 条 IP 和 1 条 classical 规则不变，全部 26961 条源规则完整覆盖。其余 21 个变更文件仅更新时间戳。主配置、Manual、模块、图标和脚本未变，其余六个快照不重写。

所有源内容固定在同一提交，19 个源文件及 12 个目标文件已核对 Git blob SHA。18 个完整规则源语法、8 个快照逐条语义覆盖及顺序、YAML 结构与重复键、21 个策略组引用及循环、20 个 provider、31 条路由目标与优先级、唯一 MATCH 兜底静态校验通过；21 个公开规则/配置 URL 可访问并与固定提交内容一致，修改文件另在发布前按提交 URL 核验。仅静态检查，未进行 Stash 实机测试。主配置、6 地区筛选、DNS、固定导入链接及私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set) / [规则类型](https://stash.wiki/rules/rule-types)。


### 2026-12-30 08:58 上游规则同步

跟进上游 `6731fd7cea899d44c776eb2e38f559b6c1839fff`（覆盖基准后四个提交）：AIGC 新增四条精确域名 antigravity-cli-auto-updater-974169037036.us-central1.run.app、jetski-webchannel.googleapis.com、lh3.googleusercontent.com、stitch.googleapis.com，以及 google.ai、stitch.google.com 两条后缀，共 583 条，已更新 classical/text 快照。精确域名与后缀分别保留，不合并匹配范围。

Proxy 域名新增 122、移除 5 条，共 27064 条，后缀逐条转换为 +. 语法；13 条 IP 和 1 条 classical 规则不变，全部 27078 条源规则完整覆盖。移除四条精确域名 dc.applicationinsights.azure.com、live.applicationinsights.azure.com、sa78gs.wpc.edgecastcdn.net、sni1dcb6gl.wpc.edgecastcdn.net 及 services.googleapis.cn 后缀；新增 applicationinsights.azure.com 后缀按源内容扩大匹配范围。

China 域名新增 472、移除 2 条，共 108575 条；移除 ctdsb.clouddiffuse.xyz 精确域名和 wang 后缀，保留 1 条 keyword，完整覆盖 108576 条源规则。新增域名包含广告和统计服务，但按上游归类保持 DIRECT，不启用默认禁用的广告拦截功能。其余 22 个变更文件仅更新时间戳；主配置、Manual、模块、图标及脚本未变，其余五个快照不重写。

全部源文件固定在同一提交，19 个源文件及 12 个目标文件已核对 Git blob SHA。18 个完整规则源语法、8 个快照逐条语义覆盖及顺序、YAML 结构和重复键、21 个策略组引用及循环、20 个 provider、31 条路由目标和优先级、唯一 MATCH 兜底静态检查通过；21 个公开规则及配置 URL 可访问且内容与固定提交一致。修改文件另在发布前按提交 URL 校验。仅静态检查，未进行 Stash 实机测试。主配置、6 地区筛选、DNS、HTTP 重写、固定导入链接和私人订阅本地覆写方法保持不变。适配依据：[Stash 规则集](https://stash.wiki/rules/rule-set) / [规则类型](https://stash.wiki/rules/rule-types)。


## 2026-12-31 规则同步

上游提交 `efc5131013a622322e01bb7b54bb1c89c3c21725`：Proxy 新增 7 条 DOMAIN-SUFFIX，已等价转换为 `+.` 域名后缀，域名快照共 27071 条；13 条 IP 和 1 条 classical 规则不变。新增 adsbygoogle.com、blzstatic.com、nudeov.com、protobuf.dev、scriptcat.org、vneshtbank.ru、workbuddy.ai。其余 24 个变更文件仅更新时间注释。主配置、策略组、六地区筛选、DNS、规则优先级和本地订阅覆写方法保持原样，未启用默认禁用功能。

已完成 19 个源文件及 12 个目标文件 SHA 核验、18 个完整规则源语法检查、8 份快照有序语义覆盖、YAML 结构与重复键、21 个策略组引用和循环、20 个 provider、31 条路由及唯一 MATCH 兜底检查；21 个公开 URL 可访问且与固定提交内容一致。仅静态校验通过，未进行 Stash 真机测试。


## 2027-01-01 上游 v6.0.5 适配

核对上游提交 `8c11fba4e8ea5a54eaf306ad3aeb8c93e27cafd0`（2 次提交、7 个文件变更），所有 Rules 与 Manual 文件 SHA 均未变化，8 份兼容快照无需重写。主配置更新版本及证书校验说明；解析后的 YAML 结构与上一版完全一致。

- 上游六地区从 smart 改为 select；按用户明确要求，本兼容版继续保留六地区 url-test 自动测速及已修正筛选。此项为本地保留设置，与上游手动选择行为不同。
- 上游移除 loglevel；保留现有 Stash warning 日志设置。UDP reject 改为大写 REJECT 并移动位置，语义未变，不复制 Surge 独有字段。
- 上游 skip-server-cert-verify 改为 false；现有 Stash 配置已无证书校验绕过，继续使用原生 HTTP 引擎与原 Google 307 规则，不写入证书。
- 新订阅 URL 仍是占位示例，继续使用本地 subscription-override.example.stoverride；默认禁用的广告规则仍禁用，不复制其 extended-matching。
- Host-Sync 为 Sub-Store 脚本，当前配置和覆写未引用；其更新不启用或写入本配置。其他模板变化不影响本 EN 兼容版。

19 个源文件和 12 个目标文件已核对 SHA；18 个完整规则源及 8 份快照有序语义覆盖通过。YAML 重复键、21 个组的引用/循环、20 个 provider、31 条路由及唯一 MATCH 兜底、21 个公开 URL 均通过静态检查。DNS、规则优先级、策略组及私有覆写方法保留；未进行 Stash 真机测试。官方依据：[策略组](https://stash.wiki/proxy-protocols/proxy-groups)、[MitM](https://stash.wiki/http-engine/mitm)。


## 2027-01-01 规则同步（1497639）

同步上游提交 `1497639cf23b1c4ab050561b717883bace9dce5b`：AIGC 新增 33、删除 2 条，现为 614 条 classical；China 新增 47 条后缀，现为 108622 条 domain 与 1 条 classical；ChinaCIDR 新增 22、删除 19 条，现为 5431 条 IPv4/IPv6 网段，完整保留上游范围扩大和合并；Proxy 新增 tt.ru 后缀，现为 27072 条 domain、13 条 IP 与 1 条 classical。其余 21 个变更文件仅更新时间注释。

仅更新上述 4 份快照及文档、基准。主配置 v6.0.5、分流优先级、六地区筛选与测速、DNS 和本地订阅覆写方法保持不变；未启用默认禁用功能。

已完成 19 个源文件及 12 个目标文件 SHA 核验、18 个完整规则源语法检查、8 份快照有序语义覆盖、YAML 重复键、21 个策略组引用及循环、20 个 provider、31 条路由及唯一 MATCH 检查。21 个公开 URL 可访问并与固定提交内容一致。仅静态校验通过，未进行 Stash 真机测试。[规则格式官方文档](https://stash.wiki/rules/rule-set)。
