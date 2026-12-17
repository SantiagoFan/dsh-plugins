# 模型价格（@mindlink-ai/dsh-model-price-board）

国内大模型与视觉模型的**刊例价比价工作台**：左侧边栏一个「模型价格」面板，加上一个给 Agent 用的 `model_price` 工具，两边共用同一份本机价目。

> 界面视觉按《思链科技 MindLink v2.0 设计系统》重做：`#3662EC` 单品牌色、三层浅色背景、内联 SVG 图标、200ms 动效、12px 最小字号；筛选与厂商选择为自绘下拉，涨跌用内联 SVG 箭头表达。

## 它解决什么

- 国内厂商的价目分散在 6 个控制台，计量单位、阶梯、缓存、时段折扣各不相同，横向比价基本靠手工抄表。
- 光比单价没用：真正决定花多少钱的是「你每天跑多少 token、多少张图」。所以面板和工具都按你的日用量折成**日成本 / 月成本**再排序。
- 「每日价格」这件事的价值在变化：面板保留每日快照，改价时自动记一笔，能看出谁降了、谁涨了。

## 面板

左侧边栏 →「模型价格」。顶部四个数（输入 token、输出 token、图片张数、每图 token）就是你的日用量，改完所有模型的日成本立刻重算；也可以点「轻 / 中 / 重」用预设。

- **全部 / 文本 / 视觉** 三个页签，按厂商下拉和关键词过滤。
- 每行显示刊例价（入 / 出）、日成本、月成本、较上次快照的涨跌。
- 点「改价」就地改输入 / 输出 / 缓存单价，保存后自动记当天快照。
- 「记录今日快照」手动留痕；有模型价格变动时顶部会出现一条提示。

## Agent 工具

```
model_price(action="compare", inputTokens=2000000, outputTokens=500000, images=2000, tokensPerImage=1500)
```

| action | 用途 |
|---|---|
| `compare` / `list` | 按日成本升序返回带排名的结果，可加 `kind` / `vendor` / `query` / `limit` |
| `cost` | 单个模型算日成本，`id` 传模型名 |
| `update` | 改价（`id` + `inPrice` / `outPrice` / `cachePrice`），自动记快照 |
| `add` / `delete` | 增删模型；`vendor`、`name`、`inPrice`、`outPrice` 必填 |
| `snapshot` | 记录今天的快照 |
| `history` | 某模型的价格走势与累计涨跌 |
| `sources` | 各厂商官网定价页 |
| `stats` | 价目概况（模型数、快照数、数据文件路径） |

不传用量时按默认 **每天 200 万输入 + 50 万输出 + 2000 张图（每张 1500 token）** 计算。

## 日成本怎么算

```
日成本 = 输入token × 输入价 + 输出token × 输出价 + 图片token × 输入价
```

- 单位：元 / 百万 tokens。
- **图片 token 只对支持看图的模型计入**（`capability` 为 `vision` 或 `both`）。纯文本模型比价时不计图片费用，否则会把「不支持看图」的模型算便宜。
- 阶梯计价取首档，口径差异写在每个模型的 `note` 里。

## 内置价目

31 个模型 / 6 家厂商，2026-12-10 从官网定价页抄录：

| 厂商 | 定价页 |
|---|---|
| DeepSeek | <https://api-docs.deepseek.com/zh-cn/quick_start/pricing> |
| 阿里百炼 | <https://help.aliyun.com/zh/model-studio/model-pricing> |
| 豆包（火山方舟） | <https://ark.volcengine.com/region:cn-beijing/docs/model-pricing> |
| 智谱 GLM | <https://docs.bigmodel.cn/cn/guide/start/pricing> |
| Kimi | <https://platform.kimi.com/docs/pricing/chat> |
| 腾讯混元（TokenHub） | <https://cloud.tencent.com/document/product/1823/130055> |

**都是刊例价**：不含限时折扣、Batch 半价、新用户免费额度；多数厂商按输入长度分档，表里取首档。下单前请回官网核对当日价格。价目里没有的模型（例如百度千帆 ERNIE 系列）不会凭空出现，需要时用 `add` 加进去。

## 数据

保存在本机 `~/.dsh/model-price-board/prices.json`（目录 0700、文件 0600），不上传。文件损坏时自动备份并从内置价目重建，面板不会打不开。测试可用环境变量 `DSH_MODEL_PRICE_DIR` 改目录。

## 自测

```bash
node test/catalog.mjs   # 数据层：日成本、排序、过滤、快照、损坏恢复
node test/host.mjs      # Host 层：工具注册与各 action 的真实返回
```
