# 战略企划部（@mindlink-ai/dsh-strategy-dept）v2.1.0

一个**可交付给第三方**的 DSH bundle：三个 Agent 预设（负责人 / 外部情报 / 经营分析）+ 左侧「战略企划部」工作台 + 四条固定节奏的定时任务。v1.1 新增「每日政策情报」：每天自动检索适合本公司的政策、补贴、资质与项目申报，按情报格式落盘并推微信。

v1.0 起，**所有客户专属内容都走配置**（公司名、部门名、调研方向、业务口径、知识库接入方式），代码里只保留一套默认值。同一份包装到别家公司，改一个 JSON 文件即可，不用动代码。

## 1. 装好之后有什么

**左侧菜单「战略企划部」**打开工作台，顶栏固定 + 五个页签：

| 页签 | 内容 |
|---|---|
| 部门架构（默认） | 负责人（主会话）在上，研究员、分析师在下；连线表示「subagent 派单 / send_message 交回」；派单关系从 `cordis.patch.yml` 的 `allowedAgentPresets` / `maxDepth` 读 |
| 定时任务 | 四条节奏是否已建、下次执行时间、投递方式、目标预设、是否推微信；缺的可「一键创建缺失任务」 |
| 固定产出 | 情报简报、每日政策情报、经营快照、部门周报、派单包的最新增量文件，点文件名展开全文 |
| 本周口令 | 周一给题 / 每天政策情报 / 每月 1 日经营快照 / 每周五出周报，四段可一键复制（**文案由配置生成**） |
| 部门设置 | 配置来源与路径、公司/部门、调研方向、业务口径、知识库状态；可直接编辑 JSON 并保存，或「写入空白模板」 |

> 界面视觉按《思链科技 MindLink v2.0 设计系统》实现：单一品牌色 `#3662EC`、`#F7F9FD / #FFFFFF / #F5F8FF` 三层浅色背景、Noto Sans SC + Inter（数字 `tabular-nums`；本机未装 Inter 时回退 Segoe UI，中文回退 PingFang SC / Microsoft YaHei）、内联 SVG 图标、200ms ease-out 动效与 `prefers-reduced-motion` 降级。Token 与样式都收在 `.sd-root` 作用域内，不改宿主 DSH 的外观；「写入空白模板」会先弹出带 backdrop blur 的二次确认弹窗。

**三个 Agent 预设**（新会话里选择）：

| 预设 id | 显示名 | 干什么 |
|---|---|---|
| `strategy-lead` | 战略企划部负责人 | 定题、派单、验收，合成部门周报 |
| `researcher` | 外部情报研究员 | 政策、行业、竞品、客户监测，产出情报简报 |
| `analyst` | 经营分析师 | CRM + 知识库公开口径，产出经营快照 |

预设的界面显示名在 `cordis.patch.yml` 的 `name` / `description` 里，改这一处即可换称呼。

## 2. 第三方快速上手（4 步）

1. **安装**：见第 7 节。
2. **初始化配置**：打开工作台 →「部门设置」→ 点「写入空白模板」。会生成 `<数据目录>/部门配置.json`（默认 `strategy-dept/部门配置.json`）。
3. **改方向**：在「部门设置」里把 `tenant.company`、`tenant.department`、`research.topics`、`research.competitors`、`research.industries`、`research.regions`、`business.products` 改成自己的。保存后立刻生效于面板与新建的任务。
4. **建任务**：切到「定时任务」→「一键创建缺失任务」。

> 不初始化也能跑，但会用内置默认（即本公司口径），面板页脚和「部门设置」会标「内置默认」。第三方交付**务必先初始化**。

## 3. 部门配置.json

位置：`<数据目录>/部门配置.json`（数据目录由插件行 `config.root` 决定，默认见第 5 节）。
面板保存时写入的是完整配置；手写时支持 UTF-8 BOM 和**整行 `//` 注释**，坏 JSON 会回退内置默认并在面板显示错误，不会把提示词拼坏。

```jsonc
{
  "schema": "strategy-dept/1",
  "tenant": {
    "company": "某某科技有限公司",
    "shortName": "某某",
    "department": "战略企划部",
    "tagline": "工作台副标题，可自定义",
    "members": { "lead": "部门负责人", "researcher": "外部情报研究员", "analyst": "经营分析师" }
  },
  "research": {
    "topics": ["监测主题 A", "监测主题 B"],
    "competitors": ["竞品一", "竞品二"],
    "industries": ["重点行业"],
    "regions": [],
    "extraKeywords": [],
    "wordLimit": 700,
    "opportunityQuestion": "本周有没有值得进的行业机会？"
  },
  "business": {
    "products": ["产品线一", "产品线二"],
    "crmTools": ["cordys_crm_query", "cordys_crm_get"],
    "saasTiers": ["Lite", "Pro", "Max"],
    "crmWindowDays": 90
  },
  "knowledge": {
    "enabled": true,
    "label": "企业知识库",
    "tools": { "search": "kb_search", "read": "kb_read", "list": "kb_list", "status": "kb_status" },
    "categories": []
  },
  "policy": {
    "enabled": true,
    "time": "09:00",
    "regions": ["内蒙古", "呼和浩特"],
    "topics": ["政策公告", "补贴与奖励", "资质认定", "项目申报"],
    "maxItems": 5,
    "wordLimit": 600
  },
  "policies": { "pending": "【待确认】", "dataGap": "【数据缺口】" }
}
```

字段规则：

- 数组字段也接受**换行 / 顿号 / 逗号分隔的字符串**，客户手改不会因为少个方括号就坏掉。
- 未知字段会被忽略（不会进提示词）；类型按默认值转换。
- `research` 决定周一简报检索什么：`topics` 是"情报范围"，`competitors` 是"竞品重点看"，`industries` / `regions` 是"重点看"，`extraKeywords` 追加检索词，`wordLimit` 是字数上限，`opportunityQuestion` 是末尾追加的问题（留空则不追加）。
- `business` 决定经营快照的查询口径：`crmTools` 为空时提示词不提具体工具名；`saasTiers` 为空时不写套餐升级链；`crmWindowDays` 是回看天数。
- `policies` 是产出里的标记词，客户可以换成自己的（比如 `【待核实】`）。
- 内置默认（不写配置文件时）= 本公司当前口径，升级无感。

### 3.1 每日政策情报（v1.1 新增）

每天固定时间（默认 09:00）自动跑一次，由「战略企划部负责人」的新会话执行，不需要新增 agent 预设：

- **检索范围**：`policy.topics`（默认五类：政策公告 / 补贴与奖励 / 资质认定 / 项目申报 / 试点示范 / 政府采购）+ `policy.regions` 优先区域；来源按 国家部委 → 省级 → 市级 → 园区/协会 优先级。
- **匹配逻辑**：先读企业知识库里的公司简介、产品、已有资质，确定「我们是谁、能报什么」，再判断公告是否可申报或可受益；只保留匹配项，最多 `policy.maxItems` 条。
- **产出**：`runs/policy/<YYYY-MM-DD>-政策情报.md`，每条含 政策名称 / 发文机关 / 发布·截止日 / 为什么适合我们 / 需要什么材料 / 原文链接 / 建议（立即报·观察·放弃 + 一句理由）。
- **持续跟踪**：跨期保留在途项目，标截止日与剩余天数；当天没有匹配也发一条「今日无新增匹配政策」，不会静默不报。
- **推送**：与其它任务一致，`wechatPush` 开着就推微信。
- **关闭**：`policy.enabled: false`（面板「部门设置」里可改），关闭后任务卡与产出卡一起消失。
- **改时间**：改 `policy.time`（如 `"08:30"`）后，到「定时任务」页签删除旧的每日任务、重新「一键创建缺失任务」。
- **成本提醒**：每天检索比周报贵；公告少的话可以在 DSH 定时任务页把该任务改成工作日（`FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR`）。
- **准确性边界**：不得编造文号、截止日期、补贴金额；未核实到原文的标【待确认】，区分「已核实」与「待核实」。

## 4. 企业知识库怎么接（重点）

**结论：知识库的路径不在这里配，只配"使用方式"。**

| 东西 | 谁来配 | 放在哪 |
|---|---|---|
| 知识库目录 / UNC 路径 | **企业知识库插件自己** | company-kb 面板「知识库位置」→ `%USERPROFILE%\.dsh\company-kb\settings.json`，或环境变量 `DSH_COMPANY_KB_PATH` |
| 索引 / 重新索引 / 文档数 | 企业知识库插件 | 同上 + `~/.dsh/company-kb/index.json` |
| 是否接入、叫什么、工具名、允许引用分类、待确认标记 | **本插件** | `部门配置.json` 的 `knowledge` / `policies` |

为什么不在部门配置里写路径：路径是**机器级**的（每台电脑 NAS 映射不同、盘符不同），而部门配置是**随租户分发**的文件；写进去交付出去就会指向别人机器上的盘符。两处配路径还必然出现"面板改 A、配置还是 B"的故障。

三种接入形态：

1. **用配套的企业知识库插件（`kb_search` / `kb_read` / `kb_list` / `kb_status`）**
   零配置：`knowledge.enabled: true`、工具名留默认即可。只建议配 `categories`（允许引用哪些分类，如 `["公司","产品","流程"]`），防止把案例文档当价目表。
2. **用别的知识库（MCP、飞书/Confluence、自研工具）**
   改 `knowledge.tools` 为对方的工具名（`search` / `read` 必填），`label` 改成客户对它的称呼。路径与索引仍由对方系统管。
3. **不接知识库**
   设 `knowledge.enabled: false`。简报/快照的提示词会自动切成"无知识库模式"：涉及公司内部事实只允许写「未接入知识库，未引用」并列入 `【数据缺口】`，禁止用记忆补全。第三方可以先跑起来再逐步接。

运行时探测：Host 不去猜工具是否注册，由会话里的 Agent 先调 `knowledge.tools.status`；没有工具或索引失败就按降级规则处理，并在产出末尾注明。这样知识库挂了不会让任务崩，只会让结论降级。

## 5. 配置项（`cordis.patch.yml` 的 `strategy-dept-workbench` 行）

| 键 | 默认 | 说明 |
|---|---|---|
| `root` | 包目录上一级（仅当它像数据目录）/ `<cwd>/strategy-dept` | 数据目录：配置、手册、`runs/` 所在位置，绝对路径 |
| `workspace` | `dirname(root)` | 定时任务新会话的工作目录（`cwd`） |
| `agentPreset` | `strategy-lead` | 定时任务新会话使用的预设 id |
| `wechatPush` | `true` | 生成提示词时是否带微信推送步骤；没装微信 bot 插件就设 `false` |

数据目录默认值按安装形态推断：上一级「像数据目录」（有手册 / `部门配置.json` / `runs/`）才用它，否则退回 `<cwd>/strategy-dept`。**迁入 monorepo 后包在 `packages/strategy-dept`，上一级是 `packages`，所以本机在 profile 补丁里显式配了 `root`；第三方装在别处也建议显式配 `root`。**

## 6. 定时任务与「改了配置不生效」的坑

- 四条任务的提示词在**创建那一刻**按当前配置生成（数据目录、工作目录、调研方向、政策范围、知识库步骤、微信步骤都写进去了）。
- 所以：**改完 `部门配置.json` 后，已建的任务不会自动更新**。到工作台「定时任务」页签删除旧任务，再点「一键创建缺失任务」重建。
- 只改手册格式、不改配置：立即生效（任务每次执行都会先读 `部门最小运行手册.md`）。
- 部门任务识别：按标题/提示词里是否含 `tenant.department` 或「战略企划部」，换部门名也能认出自己建的任务。
- 不会在安装时静默创建任务：只在点按钮时建，符合「定时任务须显式请求」的约定。

| 任务 | 节奏 |
|---|---|
| 战略企划部·周一情报简报 | 每周一 10:00 |
| 战略企划部·每日政策情报 | 每天 09:00（可配 `policy.time`） |
| 战略企划部·每月经营快照 | 每月 1 日 09:00 |
| 战略企划部·周五部门周报 | 每周五 16:00 |

改节奏请在 DSH「定时任务」页直接改已建任务（工作台只读展示）。

## 7. 发给别人安装

1. 打包：在 `packages/strategy-dept` 目录执行 `pnpm pack`（或压缩整个目录），得到 `mindlink-ai-dsh-strategy-dept-2.0.0.tgz`。
2. 对方在 DSH 里装：`插件 → 安装`，目标填 `file:<tgz 绝对路径>` 或解压后的目录路径；也可在对方 profile 的 `package.json` 里加 `"@mindlink-ai/dsh-strategy-dept": "link:..."` 并启用 bundle。
3. 对方在 `cordis.patch.yml` 的 `strategy-dept-workbench` 行把 `root` 指到自己的数据目录（或默认）。
4. 对方打开工作台 →「部门设置」→「写入空白模板」→ 改公司名与方向 → 保存。
5. 切「定时任务」→ 一键创建。

交付包里应带上：`README.md`、`部门配置.example.json`、`部门最小运行手册.template.md`、`packages/strategy-dept/`（index.js / client.js / cordis.patch.yml / locale / icon / test）。

对方机器上的可选依赖（缺了不影响面板，任务跑到对应步骤会降级）：

- **企业知识库插件**：没有时把 `knowledge.enabled` 设 `false`，或让它自动降级为「未接入知识库」。
- **CRM 插件（Cordys）**：没有时经营快照只输出【数据缺口】。
- **微信 bot 插件**：没有时把行配置 `wechatPush` 设 `false`，提示词改成"写出文件路径"。

## 8. 边界与安全

- 工作台**读盘只读**：扫描数据目录、读产出全文；读取范围锁在 root 内（越界返回 400）。
- 写操作只有两个，均由用户在面板上显式点击触发，并做同源（Origin）校验：
  - `POST /strategy-dept/schedules/install` 建定时任务（按标题幂等）；
  - `POST /strategy-dept/config` 写 `部门配置.json`（只允许写 root 内这一个文件）。
- 路由：`GET /strategy-dept/workbench`、`GET /strategy-dept/file?path=`、`GET /strategy-dept/config`、上面两个 POST。
- 知识库目录永远不写；知识库路径只存在于企业知识库插件本机设置里。
- 关掉插件后预设、侧边栏入口、工作台一起消失；已落盘产出和已建定时任务不受影响。

## 9. 自测

```powershell
node test/host-routes.mjs     # Host：周次/摘要/越界拦截/GET 路由/配置读写/一键建任务幂等/预设与 cwd
node test/client-render.mjs   # Client：假 React 渲染组件树，检查区块/页签/滚动容器/口令来自接口 + MindLink v2.0 视觉规范静态断言
```

两个脚本都不需要启动 DSH、也不需要装 React。

## 10. 作者与许可

- 作者：思链科技（MindLink）
- 插件：`@mindlink-ai/dsh-strategy-dept` · v2.1.0
- 许可：MIT

## 11. 位置与版本

- 2026-12-08 迁入 `dsh-plugins` monorepo（`packages/strategy-dept`），包名从 `@local/` 作用域改为 `@mindlink-ai/dsh-strategy-dept`，随全仓统一命名 / 校验 / 发布工具（`tools/dsh-release`）管理。
- 2026-12-17 工作台页面按 MindLink v2.0 设计系统重做（顶栏 / KPI / 页签 / 卡片 / 空状态 / 骨架屏 / 确认弹窗），交互与只读数据口径不变。
- 本机数据目录仍是 `E:\Administrator\Documents\strategy-dept`（部门配置、手册、`runs/`、`intel/`），由 `~/.dsh/profiles/desktop/cordis.patch.yml` 里的 `strategy-dept-workbench.config.root` 钉住，没有随包搬走。
- 名字改了但产物路径、定时任务、侧边栏入口都不变；已建的定时任务提示词里写的是数据目录绝对路径，不受影响。
