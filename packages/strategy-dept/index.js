/**
 * Host half of @mindlink-ai/dsh-strategy-dept.
 *
 * 这个包原本只有三个 Agent 预设（负责人 / 外部情报 / 经营分析）。本文件补上
 * 「战略企划部工作台」的 Host 侧：只读地扫描 strategy-dept 目录，把三份固定产出的
 * 最新落盘文件整理成 JSON，供左侧工作台面板渲染。
 *
 * 同源路由（只读）：
 *   GET /strategy-dept/workbench             工作台状态（?refresh=1 跳过 3 秒缓存）
 *   GET /strategy-dept/file?path=<相对路径>   读取某个产出的全文（限根目录内 .md/.txt）
 *
 * 约束：
 *   - 只读。本插件不写 strategy-dept 目录，产出由会话里的 Agent 写入。
 *   - 根目录默认是包目录的上一级（.../strategy-dept/presets → .../strategy-dept），
 *     也可以用插件行 config.root 覆盖。
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'strategy-dept'
export const inject = []

const PKG = '@mindlink-ai/dsh-strategy-dept'
const VERSION = '2.0.0'
const PKG_DIR = path.dirname(fileURLToPath(import.meta.url))

/**
 * 数据目录（root）默认值。
 *
 * 包现在在 monorepo 的 packages/strategy-dept，上一级是 packages，不是数据目录；
 * 安装形态也各不相同，不能都靠「上一级」：
 *   - npm/仓库安装：包落在 .../node_modules/@mindlink-ai/dsh-strategy-dept，上一级是 @mindlink-ai；
 *   - monorepo link：包在 .../dsh-plugins/packages/strategy-dept，上一级是 packages；
 *   - 共享盘解压安装：包目录上一级也不一定是数据目录。
 * 所以只认上一级「像不像数据目录」（有手册 / 部门配置.json / runs/），
 * 不像就退回 <cwd>/strategy-dept；本机用 profile 补丁里的 config.root 显式钉到数据目录。
 */
const DEFAULT_ROOT = (() => {
  const parent = path.resolve(PKG_DIR, '..')
  try {
    const looksLikeRoot =
      fs.existsSync(path.join(parent, '部门最小运行手册.md')) ||
      fs.existsSync(path.join(parent, '部门配置.json')) ||
      fs.existsSync(path.join(parent, 'runs'))
    if (looksLikeRoot) return parent
  } catch {
    /* 读不到就退回工作区 */
  }
  return path.resolve(process.cwd(), 'strategy-dept')
})()

const TEXT_EXT = new Set(['.md', '.markdown', '.txt'])
// 每类产出下发给面板的文件元数据上限（只含摘要，不读全文）；面板「展开全部」可列出这些文件。
// 取 100 是为了不把「还有 N 个文件」里的历史文件截在 20 个，正文仍按需单文件读取。
const MAX_FILES_PER_GROUP = 100
const EXCERPT_SOURCE_BYTES = 32 * 1024
const EXCERPT_CHARS = 420
const FILE_MAX_CHARS = 400 * 1000
const CACHE_MS = 3000

// ---------------------------------------------------------------- 交付配置
/**
 * 第三方交付的核心：所有「客户专属内容」都从数据目录的 部门配置.json 读，
 * 代码里只保留一套默认值（现有思链部署不写配置文件时行为不变）。
 *
 * 刻意不配的东西：
 *   - 企业知识库的目录、索引、重新索引 → 由知识库插件自己管（见 README「知识库」节）。
 *     本插件只配「是否接入 + 工具名 + 检索范围 + 引用口径」，避免两处配置打架。
 *   - 写作用域、派单深度 → 由 cordis.patch.yml 的 preset 决定，不在运行时改。
 */
const CONFIG_FILE = '部门配置.json'
const CONFIG_SCHEMA = 'strategy-dept/1'

const DEFAULT_CONFIG = {
  schema: CONFIG_SCHEMA,
  tenant: {
    company: '内蒙古思链科技有限公司',
    shortName: '思链科技',
    department: '战略企划部',
    tagline: '公司的「外部感知 + 内部对齐」中枢：有判断权，没有业务执行权。',
    members: {
      lead: '部门负责人',
      researcher: '外部情报研究员',
      analyst: '经营分析师',
    },
  },
  research: {
    topics: ['安全生产/应急管理政策', 'AI Agent 企业落地', '应急演练与数字化预案竞品'],
    competitors: ['辰安科技', '聚远科技'],
    industries: ['矿山', '能源', '政府园区'],
    regions: [],
    extraKeywords: [],
    wordLimit: 700,
    opportunityQuestion: '本周有没有值得进的行业机会？',
  },
  business: {
    products: ['深谋系列平台', 'EvSim 智能化应急演练系统'],
    crmTools: ['cordys_crm_query', 'cordys_crm_get', 'cordys_crm_api'],
    saasTiers: ['Lite', 'Pro', 'Max'],
    crmWindowDays: 90,
  },
  knowledge: {
    enabled: true,
    label: '企业知识库',
    hint: '公司事实以知识库原文为准。',
    tools: { search: 'kb_search', read: 'kb_read', list: 'kb_list', status: 'kb_status' },
    categories: [],
  },
  // 每日政策情报：补贴 / 资质 / 项目申报的日常发现。enabled=false 则不生成任务也不出卡片。
  policy: {
    enabled: true,
    time: '09:00',
    regions: ['内蒙古', '呼和浩特'],
    topics: ['政策公告', '补贴与奖励', '资质认定', '项目申报', '试点示范', '政府采购'],
    maxItems: 5,
    wordLimit: 600,
  },
  policies: {
    pending: '【待确认】',
    dataGap: '【数据缺口】',
  },
}

/** 第三方第一次配置时写入的中立模板（不含任何本公司内容）。 */
const INIT_TEMPLATE = {
  schema: CONFIG_SCHEMA,
  tenant: {
    company: '你的公司全称',
    shortName: '你的公司',
    department: '战略企划部',
    tagline: '公司的「外部感知 + 内部对齐」中枢：有判断权，没有业务执行权。',
    members: { lead: '部门负责人', researcher: '外部情报研究员', analyst: '经营分析师' },
  },
  research: {
    topics: ['填入要监测的政策 / 行业 / 技术主题，每行一条'],
    competitors: ['填入竞品公司名'],
    industries: ['填入重点行业'],
    regions: [],
    extraKeywords: [],
    wordLimit: 700,
    opportunityQuestion: '本周有没有值得进的行业机会？',
  },
  business: {
    products: ['填入你的产品线，每行一条'],
    crmTools: [],
    saasTiers: [],
    crmWindowDays: 90,
  },
  knowledge: {
    enabled: true,
    label: '企业知识库',
    hint: '公司事实以知识库原文为准。',
    tools: { search: 'kb_search', read: 'kb_read', list: 'kb_list', status: 'kb_status' },
    categories: [],
  },
  policy: {
    enabled: true,
    time: '09:00',
    regions: ['填入重点省 / 市'],
    topics: ['政策公告', '补贴与奖励', '资质认定', '项目申报'],
    maxItems: 5,
    wordLimit: 600,
  },
  policies: { pending: '【待确认】', dataGap: '【数据缺口】' },
}

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** 字符串数组：接受数组，或换行 / 顿号 / 逗号分隔的字符串（客户手改配置时常见）。 */
function toList(value, fallback = []) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item == null ? '' : item).trim()).filter(Boolean)
  }
  if (typeof value === 'string') {
    const items = value
      .split(/[\n、,，]+/)
      .map((item) => item.trim())
      .filter(Boolean)
    if (items.length) return items
  }
  return Array.isArray(fallback) ? fallback.slice() : []
}

/**
 * 只接受默认配置里出现过的键，并按默认值的类型转换。
 * 客户手写配置多写的字段会被忽略，而不是把提示词拼成 undefined。
 */
function mergeKnown(base, patch) {
  if (!isPlainObject(patch)) return base
  const out = Array.isArray(base) ? base.slice() : { ...base }
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in base)) continue
    if (isPlainObject(base[key]) && isPlainObject(value)) out[key] = mergeKnown(base[key], value)
    else if (Array.isArray(base[key])) out[key] = toList(value, base[key])
    else if (typeof base[key] === 'boolean') out[key] = Boolean(value)
    else if (typeof base[key] === 'number') out[key] = Number.isFinite(Number(value)) ? Number(value) : base[key]
    else if (typeof base[key] === 'string') out[key] = value == null ? base[key] : String(value)
    else out[key] = value
  }
  return out
}

function normalizeConfig(raw) {
  return mergeKnown(DEFAULT_CONFIG, isPlainObject(raw) ? raw : {})
}

/** 读数据目录里的 部门配置.json；不存在 / 坏文件都回退默认配置，并把诊断带回面板。 */
async function readDeptConfig(rootPath) {
  const file = path.join(rootPath, CONFIG_FILE)
  const info = { source: 'default', file, exists: false, error: '' }
  let text
  try {
    text = await fs.promises.readFile(file, 'utf8')
    info.exists = true
  } catch (error) {
    if (error?.code !== 'ENOENT') info.error = `配置文件读取失败：${error?.message || error}`
    return { config: normalizeConfig({}), ...info }
  }
  try {
    // 允许 UTF-8 BOM 和整行 // 注释（客户用记事本手改时常见；标准 JSON 仍然可用）
    const cleaned = text.replace(/^\uFEFF/, '').replace(/^\s*\/\/.*$/gm, '')
    const raw = JSON.parse(cleaned)
    if (!isPlainObject(raw)) throw new Error('顶层必须是 JSON 对象')
    info.source = 'file'
    return { config: normalizeConfig(raw), ...info }
  } catch (error) {
    info.error = `配置格式错误，已回退内置默认：${error?.message || error}`
    return { config: normalizeConfig({}), ...info }
  }
}

/** 情报范围一句话（定时任务提示词与面板口令共用同一份文案）。 */
function researchScopeText(research) {
  const parts = []
  const topics = toList(research.topics)
  if (topics.length) parts.push(`情报范围：${topics.join('、')}`)
  if (toList(research.competitors).length) parts.push(`竞品重点看：${research.competitors.join('、')}`)
  if (toList(research.industries).length) parts.push(`重点行业：${research.industries.join('、')}`)
  if (toList(research.regions).length) parts.push(`重点区域：${research.regions.join('、')}`)
  if (toList(research.extraKeywords).length) parts.push(`补充检索词：${research.extraKeywords.join('、')}`)
  return parts.join('；')
}

/**
 * 知识库步骤：接入与不接入两种写法。
 * 不接入时明确禁止用记忆补全，避免第三方没装知识库时提示词引用不存在的工具。
 */
function knowledgeStepText(config) {
  const knowledge = config.knowledge
  const label = knowledge.label || '企业知识库'
  const pending = config.policies.pending || '【待确认】'
  const gap = config.policies.dataGap || '【数据缺口】'
  const tools = knowledge.tools
  if (!knowledge.enabled) {
    return `公司内部事实：本部门未接入${label}。涉及我司产品、价格、流程、客户、资质的内容，只写「未接入知识库，未引用」并列入${gap}，不得使用记忆或推测。`
  }
  const categories = toList(knowledge.categories)
  const scope = categories.length ? `（优先 ${categories.join(' / ')} 分类）` : ''
  const hint = knowledge.hint ? ` ${knowledge.hint}` : ''
  return `公司口径以${label}为准${hint}：涉及我司产品、价格、流程、客户、资质时，先调 ${tools.search} 检索${scope}，需要细节再调 ${tools.read}；${label}原文标${pending}的不得当成事实。若当前环境没有 ${tools.search} 工具，跳过本步并在产出末尾注明「本环境未接入${label}」。`
}

/** 每日政策情报的检索范围（区域 + 政策类型 + 只留可申报的）。 */
function policyScopeText(policy) {
  const regions = toList(policy.regions)
  const topics = toList(policy.topics)
  const parts = []
  if (topics.length) parts.push(`政策类型：${topics.join('、')}`)
  parts.push(regions.length ? `优先区域：${regions.join('、')}` : '区域：全国（公司所在地优先）')
  parts.push('只保留本公司可申报或可受益的项目')
  return parts.join('；')
}

/** 每日政策任务的 rrule：时间来自配置（HH:mm），解析失败退回 09:00。 */
function policyRrule(time) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(time || '').trim())
  const hour = match ? Math.min(23, Math.max(0, Number(match[1]))) : 9
  const minute = match ? Math.min(59, Math.max(0, Number(match[2]))) : 0
  const pad = (n) => String(n).padStart(2, '0')
  return `DTSTART;TZID=Asia/Shanghai:20261116T${pad(hour)}${pad(minute)}00\nRRULE:FREQ=DAILY;BYHOUR=${hour};BYMINUTE=${minute}`
}

/** 面板「本周口令」三段文案，由配置生成（client 不再写死）。 */
function buildPrompts(config) {
  const research = config.research
  const business = config.business
  const policy = config.policy
  const gaps = config.policies.dataGap
  const tiers = toList(business.saasTiers)
  const prompts = [
    {
      id: 'research',
      label: '周一 10:00 · 情报简报',
      text: [
        `本周情报简报。${researchScopeText(research)}。`,
        `全文 ${research.wordLimit} 字以内，每条必须带来源 URL；事实与推测分开写。`,
        knowledgeStepText(config),
        research.opportunityQuestion ? `另外回答一个问题：${research.opportunityQuestion}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    },
  ]
  if (policy && policy.enabled !== false) {
    prompts.push({
      id: 'policy',
      label: `每天 ${policy.time || '09:00'} · 政策情报`,
      text: [
        `今天要看的政策情报：${policyScopeText(policy)}。`,
        `最多 ${policy.maxItems} 条，全文 ${policy.wordLimit} 字以内；每条写清发文机关、发布日期、申报截止、为什么适合我们、需要什么材料、原文链接。`,
        '没有匹配就写「今日无新增匹配政策」，并保留持续跟踪清单（含截止日）。',
        knowledgeStepText(config),
      ].join('\n'),
    })
  }
  prompts.push(
    {
      id: 'reports',
      label: '每月 1 日 · 经营快照',
      text: [
        `出本月经营快照：用 CRM 查最近 ${business.crmWindowDays} 天商机、合同、回款，按行业和产品线分组；`,
        tiers.length ? `SaaS 侧看套餐分布与升级（${tiers.join('→')}）。` : 'SaaS 侧看套餐分布与升级。',
        `口径写清楚，缺数据的地方标${gaps}。`,
        knowledgeStepText(config),
      ].join('\n'),
    },
    {
      id: 'weekly',
      label: '每周五 16:00 · 部门周报',
      text: '把本周 researcher 和 analyst 的产出合成部门周报：3 条判断 + 1 个待拍板（A/B 与代价）。\n不确定的降为观察项，不要凑数。',
    },
  )
  return prompts
}

/** 三个角色：预设 id 必须和 cordis.patch.yml 里 preset config.id 完全一致。 */
const ROLES = [
  {
    id: 'strategy-lead',
    name: '部门负责人',
    role: '负责人',
    duty: '定题、派单、验收、做判断；合成《部门周报》：3 条判断 + 1 个待拍板。',
    summary: '定题 · 派单 · 验收',
    output: '部门周报',
    write: 'runs/weekly/',
  },
  {
    id: 'researcher',
    name: '外部情报研究员',
    role: '外部情报',
    duty: '监测政策、行业、竞品与客户，把外部变化翻译成「对我司意味着什么」；产出《情报与机会简报》与《每日政策情报》。',
    summary: '政策 / 行业 / 竞品 / 客户监测',
    output: '情报简报 · 政策情报',
    write: 'runs/research · runs/policy/',
  },
  {
    id: 'analyst',
    name: '经营分析师',
    role: '经营分析',
    duty: '用 CRM 与知识库公开口径回答钱从哪来、结构是否健康、下月会怎样；产出《经营与产品组合快照》。',
    summary: 'CRM + 知识库公开口径',
    output: '经营与产品组合快照',
    write: 'runs/reports/',
  },
]

/**
 * 组织关系默认值。真实值在 buildState 里从 cordis.patch.yml 的
 * strategy-lead 行读取（allowedAgentPresets / maxDepth），读不到才用这里的默认。
 */
const DEFAULT_TEAM = {
  rootId: 'strategy-lead',
  members: ['researcher', 'analyst'],
  maxDepth: 1,
  prefixes: ['[情报]', '[经营]', '[待拍板]'],
}

/** 读预设 bundle 里声明的派单关系，保证组织图和实际注册的 agent_preset 一致。 */
async function readTeamPolicy() {
  const fallback = { ...DEFAULT_TEAM, source: 'default' }
  try {
    const text = await fs.promises.readFile(path.join(PKG_DIR, 'cordis.patch.yml'), 'utf8')
    const allowed = text.match(/allowedAgentPresets:\s*\[([^\]]*)\]/)
    const depth = text.match(/maxDepth:\s*(\d+)/)
    const ids = allowed
      ? allowed[1]
          .split(',')
          .map((item) => item.trim().replace(/^['"]|['"]$/g, ''))
          .filter(Boolean)
      : []
    const known = ids.filter((id) => ROLES.some((role) => role.id === id))
    return {
      rootId: DEFAULT_TEAM.rootId,
      members: known.length ? known : fallback.members,
      maxDepth: depth ? Number(depth[1]) : fallback.maxDepth,
      prefixes: fallback.prefixes,
      source: known.length ? 'cordis.patch.yml' : 'default',
    }
  } catch {
    return fallback
  }
}

/**
 * 部门三条固定节奏。match 用来在 DSH 的定时任务表里认出「属于战略企划部」的任务；
 * cadence 与《部门最小运行手册》第 3 节一致。
 */
const SCHEDULE_HINTS = [
  {
    id: 'research',
    label: '周一情报简报',
    cadence: '每周一 10:00',
    rrule: 'FREQ=WEEKLY;BYDAY=MO;BYHOUR=10;BYMINUTE=0',
    match: /情报简报/,
  },
  {
    id: 'policy',
    label: '每日政策情报',
    cadence: '每天 09:00',
    rrule: 'FREQ=DAILY;BYHOUR=9;BYMINUTE=0',
    match: /每日政策情报|政策情报/,
    requiresPolicy: true,
  },
  {
    id: 'reports',
    label: '每月经营快照',
    cadence: '每月 1 日 09:00',
    rrule: 'FREQ=MONTHLY;BYMONTHDAY=1',
    match: /经营快照|经营与产品组合/,
  },
  {
    id: 'weekly',
    label: '周五部门周报',
    cadence: '每周五 16:00',
    rrule: 'FREQ=WEEKLY;BYDAY=FR;BYHOUR=16;BYMINUTE=0',
    match: /部门周报/,
  },
]

/** 三份固定产出 + 每日政策情报 + 派单包；dir 相对根目录。 */
const DELIVERABLES = [
  {
    id: 'research',
    label: '情报与机会简报',
    owner: 'researcher',
    ownerName: '外部情报研究员',
    cadence: '每周一',
    dir: 'runs/research',
    format: '3 个变化（每条带来源 URL）+ 1 个机会候选 + 待验证清单，≤700 字',
  },
  {
    id: 'policy',
    label: '每日政策情报',
    owner: 'researcher',
    ownerName: '外部情报研究员',
    cadence: '每天',
    dir: 'runs/policy',
    format: '匹配政策 ≤5 条（机关 / 发布·截止 / 适配理由 / 材料 / 链接 / 建议）+ 持续跟踪清单',
  },
  {
    id: 'reports',
    label: '经营与产品组合快照',
    owner: 'analyst',
    ownerName: '经营分析师',
    cadence: '每月 1 日',
    dir: 'runs/reports',
    format: '收入结构 → 关键比率 → 组合问题 → 下月预测（含前提）→ 数据缺口',
  },
  {
    id: 'weekly',
    label: '部门周报',
    owner: 'strategy-lead',
    ownerName: '部门负责人',
    cadence: '每周五',
    dir: 'runs/weekly',
    format: '3 条判断（结论 + 依据 + 信心度）+ 1 个待拍板（A/B 与代价）',
  },
  {
    id: 'orders',
    label: '派单包',
    owner: 'strategy-lead',
    ownerName: '部门负责人',
    cadence: '按需',
    dir: 'runs',
    format: '议题 + 交付物字段 + 字数上限 + 截止时间 + 允许写的目录',
  },
]

function isoWeek(date) {
  const base = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = base.getUTCDay() || 7
  base.setUTCDate(base.getUTCDate() + 4 - day)
  const year = base.getUTCFullYear()
  const yearStart = new Date(Date.UTC(year, 0, 1))
  const week = Math.ceil(((base - yearStart) / 86400000 + 1) / 7)
  return { year, week }
}

function titleOf(text, fallback) {
  const match = String(text || '').match(/^\s*#\s+(.+)$/m)
  if (match) {
    const title = match[1].trim()
    if (title) return title
  }
  return String(fallback || '').replace(/\.(md|markdown|txt)$/i, '')
}

function excerptOf(text, max = EXCERPT_CHARS) {
  const lines = String(text || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
  const kept = []
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) {
      if (kept.length && kept[kept.length - 1] !== '') kept.push('')
      continue
    }
    if (/^(```|~~~)/.test(line)) continue
    if (/^[-*_]{3,}$/.test(line)) continue
    kept.push(
      line
        .replace(/^#{1,6}\s*/, '')
        .replace(/^>\s*/, '')
        .replace(/\*\*/g, '')
        .replace(/`/g, ''),
    )
    if (kept.join('\n').length > max * 2) break
  }
  const joined = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return joined.length > max ? `${joined.slice(0, max)}…` : joined
}

const norm = (value) => (process.platform === 'win32' ? value.toLowerCase() : value)

/** 把相对路径解析到根目录内，越界返回 null。 */
function resolveInside(root, rel) {
  const base = path.resolve(root)
  const abs = path.resolve(base, rel)
  const folded = norm(abs)
  const foldedBase = norm(base)
  if (folded !== foldedBase && !folded.startsWith(`${foldedBase}${path.sep}`)) return null
  return abs
}

async function readText(file, maxBytes) {
  const handle = await fs.promises.open(file, 'r')
  try {
    const stat = await handle.stat()
    const size = Math.min(Number(stat.size) || 0, maxBytes)
    const buffer = Buffer.alloc(size)
    if (size > 0) await handle.read(buffer, 0, size, 0)
    return { text: buffer.toString('utf8'), size: Number(stat.size) || 0, truncated: Number(stat.size) > maxBytes }
  } finally {
    await handle.close()
  }
}

async function checkRoot(rootPath) {
  if (!rootPath) {
    return { path: '', exists: false, error: '未配置数据目录', checkedAt: Date.now() }
  }
  try {
    const stat = await fs.promises.stat(rootPath)
    if (!stat.isDirectory()) {
      return { path: rootPath, exists: false, error: '路径存在但不是文件夹', checkedAt: Date.now() }
    }
    await fs.promises.readdir(rootPath)
    return { path: rootPath, exists: true, error: '', checkedAt: Date.now() }
  } catch (error) {
    const message =
      error?.code === 'ENOENT'
        ? '目录不存在'
        : error?.code === 'EACCES'
          ? '没有读取权限'
          : error?.message || String(error)
    return { path: rootPath, exists: false, error: message, checkedAt: Date.now() }
  }
}

async function listGroup(rootPath, relDir) {
  const dir = path.join(rootPath, relDir)
  let entries
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true })
  } catch {
    return { files: [], total: 0 }
  }
  const files = []
  for (const entry of entries) {
    if (!entry.isFile()) continue
    if (!TEXT_EXT.has(path.extname(entry.name).toLowerCase())) continue
    const abs = path.join(dir, entry.name)
    let stat
    try {
      stat = await fs.promises.stat(abs)
    } catch {
      continue
    }
    let read
    try {
      read = await readText(abs, EXCERPT_SOURCE_BYTES)
    } catch {
      continue
    }
    files.push({
      relPath: path.relative(rootPath, abs).split(path.sep).join('/'),
      name: entry.name,
      title: titleOf(read.text, entry.name),
      size: Number(stat.size) || 0,
      updated: stat.mtimeMs,
      excerpt: excerptOf(read.text),
    })
  }
  files.sort((a, b) => b.updated - a.updated)
  return { files: files.slice(0, MAX_FILES_PER_GROUP), total: files.length }
}

export function apply(ctx, config = {}) {
  const configuredRoot = () => String((config && config.root) || '').trim()
  const resolveRoot = () => {
    const custom = configuredRoot()
    return custom ? path.resolve(custom) : DEFAULT_ROOT
  }
  /** 定时任务新会话的工作目录：默认取数据目录的上一级（strategy-dept 通常在工作区里）。 */
  const resolveWorkspace = () => {
    const custom = String((config && config.workspace) || '').trim()
    return custom ? path.resolve(custom) : path.dirname(resolveRoot())
  }
  const wechatPush = config && config.wechatPush === false ? false : true
  const agentPreset = String((config && config.agentPreset) || 'strategy-lead')

  const state = { cache: null }
  const webDiag = { available: false, registered: false, origin: '', error: '', attempts: 0 }
  let webDisposer = null
  let retryTimer = null

  // ------------------------------------------------------------ 任务模板（可分发）
  /**
   * 三条任务的提示词在创建时按当前安装环境生成：数据目录、工作目录、是否推送微信
   * 都来自配置，不写死某台机器的路径。DTSTART 用已经过去的锚点，交付从创建后的
   * 第一个符合规则的时刻开始。
   */
  function scheduleTemplates(dept = DEFAULT_CONFIG) {
    const root = resolveRoot()
    const workspace = resolveWorkspace()
    const manual = path.join(root, '部门最小运行手册.md')
    const configFile = path.join(root, CONFIG_FILE)
    const researchDir = path.join(root, 'runs', 'research')
    const reportsDir = path.join(root, 'runs', 'reports')
    const weeklyDir = path.join(root, 'runs', 'weekly')
    const tenant = dept.tenant
    const research = dept.research
    const business = dept.business
    const knowledge = dept.knowledge
    const pending = dept.policies.pending
    const gap = dept.policies.dataGap
    const department = tenant.department || '战略企划部'
    const tiers = toList(business.saasTiers)
    const crmTools = toList(business.crmTools)
    const policy = dept.policy || {}
    const policyDir = path.join(root, 'runs', 'policy')
    const wechatStep = (label, index = 5) =>
      wechatPush
        ? [
            `${index}. 微信推送（必做）：先调 wechat_status 确认在线（不在线按工具提示让用户扫码）；`,
            `   再用 wechat_send，file 指向第 3 步生成的${label}绝对路径。`,
            '   推送失败（no_context / not_logged_in / prepare failed）时只说明失败原因和落盘文件路径，不要反复重试；',
            '   推送失败属于工具临时状态，不要要求用户回复「重推」，也不要调用待办工具记录成待办。',
          ].join('\n')
        : `${index}. 不推送微信：把产出文件写好后，在回复末尾写出文件绝对路径即可。`

    const common = [
      '工作目录：' + workspace,
      '数据目录：' + root,
      `你是${tenant.company}「${department}」负责人。`,
      `部门配置：${configFile}（公司名、调研方向、业务口径、知识库都在这里；配置与手册冲突时以配置为准）。`,
      '先读 ' + manual + '；如果这个文件不存在，就按本提示词的步骤执行，并在回复里说明「未找到部门最小运行手册」。',
    ].join('\n')

    return [
      {
        id: 'research',
        title: `${department}·周一情报简报`,
        rrule: 'DTSTART;TZID=Asia/Shanghai:20261116T100000\nRRULE:FREQ=WEEKLY;BYDAY=MO;BYHOUR=10;BYMINUTE=0',
        prompt: [
          `【${department}·周一情报简报】`,
          '',
          common,
          '',
          '执行步骤：',
          '1. ' + researchScopeText(research) + '。用 web_search 多组关键词检索，必要时 web_fetch 核实原文。',
          '2. 派单：若当前会话有 subagent 工具且能指定 agent_preset=researcher，就派给 researcher，写清交付物字段、字数上限、截止时间；否则你自己按 researcher 的格式写。',
          '3. 产出写到 ' + path.join(researchDir, '<YYYY-Www>-情报简报.md') + '，结构：',
          '   一、本周 3 个变化：每条 = 变化一句话 + 事实与来源（URL + 日期）+ 对我司意味着什么 + 建议（跟进/观察/忽略 + 一句理由）',
          '   二、机会候选 1 个：是什么 / 为什么是现在 / 切入方式 / 需要的验证',
          `   三、待验证清单 3–5 条（标${pending}）`,
          `   全文 ≤${research.wordLimit} 字，每条必须带来源 URL。`,
          '4. ' + knowledgeStepText(dept),
          `5. 验收：事实与推测分开写；不得编造政策文号、客户名单、数据；缺数据标${pending}。`,
          wechatStep('简报', 6),
          '',
          '回复开头给 3 条一句话结论，末尾注明推送结果（或文件路径）。',
        ].join('\n'),
      },
      ...(policy.enabled !== false
        ? [
            {
              id: 'policy',
              title: `${department}·每日政策情报`,
              rrule: policyRrule(policy.time),
              prompt: [
                `【${department}·每日政策情报】`,
                '',
                common,
                '本任务对应《部门最小运行手册》第 3.4 节（政策情报格式与合格标准）。',
                '',
                '执行步骤：',
                '1. ' + knowledgeStepText(dept),
                '2. ' +
                  policyScopeText(policy) +
                  '。用 web_search 多组关键词检索最近 7 天的政策 / 申报公告，来源优先级：国家部委（工信、发改、科技、应急管理）→ 省级（内蒙古自治区政府及工信厅、科技厅、发改委）→ 市级（呼和浩特及各盟市）→ 园区 / 行业协会；对命中条目用 web_fetch 打开原文核实。',
                '3. 筛选：只保留「本公司可申报或可受益」的，最多 ' + policy.maxItems + ' 条；按申报截止日排序，临近截止的排前面。',
                '4. 去重与续接：读 ' + policyDir + ' 最近 3 期，已列过且无新进展的不重复列；有新进展标「更新」。',
                '5. 产出写到 ' + path.join(policyDir, '<YYYY-MM-DD>-政策情报.md') + '，结构：',
                '   一、今日匹配（≤' + policy.maxItems + ' 条）：每条 = 政策名称 ｜ 发文机关 ｜ 发布/截止日 ｜ 为什么适合我们 ｜ 需要什么材料 ｜ 原文链接 ｜ 建议（立即报 / 观察 / 放弃 + 一句理由）',
                '   二、持续跟踪清单：跨期延续，标截止日与剩余天数',
                '   三、今日无新增时写「今日无新增匹配政策」，跟踪清单照常保留；全文 ≤' + policy.wordLimit + ' 字。',
                `6. 验收：不得编造政策文号、截止日期、补贴金额、申报条件；未核实到原文的标${pending}；区分「已核实」与「待核实」。`,
                wechatStep('政策情报', 7),
                '',
                '回复开头给 3 条一句话结论（今天最值得报的一条放最前），末尾注明推送结果（或文件路径）。',
              ].join('\n'),
            },
          ]
        : []),
      {
        id: 'reports',
        title: `${department}·每月经营快照`,
        rrule: 'DTSTART;TZID=Asia/Shanghai:20261101T090000\nRRULE:FREQ=MONTHLY;BYMONTHDAY=1;BYHOUR=9;BYMINUTE=0',
        prompt: [
          `【${department}·每月经营快照】`,
          '',
          common,
          '本任务对应《部门最小运行手册》第 3.2 节（快照格式与合格标准）。',
          '',
          '执行步骤：',
          '1. 数据来源只允许：' +
            (crmTools.length ? `CRM 查询工具（${crmTools.join(' / ')} 等）的返回、` : '') +
            '用户提供的数据文件、' +
            (knowledge.enabled
              ? `${knowledge.label}的公开口径（${knowledge.tools.search} / ${knowledge.tools.read}）`
              : '本部门未接入知识库') +
            `。禁止使用记忆或推测的数字；若当前环境没有 CRM 工具，就只输出${gap}并说明缺少 CRM 连接，不要编造数字。`,
          `2. CRM：查最近 ${business.crmWindowDays} 天的商机、合同、回款，按行业和产品线分组` +
            (tiers.length ? `；SaaS 侧看套餐分布与升级（${tiers.join('→')}）` : '') +
            '。每张表注明时间段与过滤条件，保证别人能复现。',
          '3. ' + knowledgeStepText(dept),
          '4. 产出写到 ' + path.join(reportsDir, '<YYYY-MM>-经营快照.md') + '，结构：',
          '   一、收入结构（维度 / 本月 / 上月 / 变化 / 数据范围与口径）',
          '   二、关键比率（续费 / 升级 / 项目制毛利 / 交付周期）',
          '   三、组合问题（哪类客户、哪类产品在赚钱；哪类在耗资源，先定性）',
          '   四、下月预测（区间 + 前提条件）',
          `   五、数据缺口${gap}缺什么、需要谁提供`,
          `5. 口径纪律：公开标价不等于成交价；知识库标${pending}的数字不引用、不估算；缺失数据不填补。`,
          wechatStep('快照', 6),
          '',
          '回复开头给 3 条结论（一句话 + 依据 + 信心度 高/中/低），末尾注明推送结果（或文件路径）。',
        ].join('\n'),
      },
      {
        id: 'weekly',
        title: `${department}·周五部门周报`,
        rrule: 'DTSTART;TZID=Asia/Shanghai:20261113T160000\nRRULE:FREQ=WEEKLY;BYDAY=FR;BYHOUR=16;BYMINUTE=0',
        prompt: [
          `【${department}·周五部门周报】`,
          '',
          common,
          '本任务对应《部门最小运行手册》第 3.3 节（周报格式与合格标准）。',
          '',
          '执行步骤：',
          '1. 读本周产出：' + researchDir + '、' + reportsDir + '（按日期取本周最新的）；某一类还没有产出就在周报里写明缺哪一块，不要编造。',
          '2. 合成周报，结构：',
          '   一、本周 3 条判断：每条 = 结论一句话 | 依据（来源/文件路径/查询条件）| 信心度 高/中/低',
          '   二、待你拍板 1 个：问题 + 选项 A（代价）+ 选项 B（代价）',
          '   三、下周 3 个动作',
          '   不确定的降为观察项，不要凑数；没有依据的判断直接删掉。',
          '3. 产出写到 ' + path.join(weeklyDir, '<YYYY-Www>-部门周报.md') + '。',
          wechatStep('周报', 4),
          '',
          '回复开头给 3 条判断（一句话 + 信心度），末尾注明推送结果（或文件路径）。',
        ].join('\n'),
      },
    ]
  }

  const readBody = (req) =>
    new Promise((resolve, reject) => {
      let raw = ''
      req.setEncoding('utf8')
      req.on('data', (chunk) => {
        raw += chunk
        if (raw.length > 65536) {
          reject(new Error('request body too large'))
          req.destroy()
        }
      })
      req.on('end', () => resolve(raw))
      req.on('error', reject)
    })

  /**
   * 幂等创建部门定时任务：已存在的（按标题）跳过，缺的按模板创建。
   * 目标固定为「每次新建会话 + 负责人预设」，这样触发出来的是战略企划部负责人。
   */
  async function installSchedules(ids) {
    const service = ctx.get('schedule')
    if (!service || typeof service.create !== 'function' || typeof service.catalog !== 'function') {
      return { ok: false, error: '定时任务服务尚未就绪，请稍后重试', created: [], skipped: [], errors: [] }
    }
    const dept = await readDeptConfig(resolveRoot())
    const templates = scheduleTemplates(dept.config)
    const wanted = Array.isArray(ids) && ids.length ? templates.filter((item) => ids.includes(item.id)) : templates
    let catalog = []
    try {
      catalog = await service.catalog()
    } catch {
      catalog = []
    }
    const existing = new Set((Array.isArray(catalog) ? catalog : []).map((item) => String((item && item.title) || '')))
    const created = []
    const skipped = []
    const errors = []
    for (const template of wanted) {
      if (existing.has(template.title)) {
        skipped.push({ id: template.id, title: template.title })
        continue
      }
      try {
        const entry = await service.create({
          title: template.title,
          prompt: template.prompt,
          timing: { kind: 'rrule', rrule: template.rrule },
          target: { kind: 'new', create: { cwd: resolveWorkspace(), agentPreset } },
        })
        created.push({
          id: template.id,
          title: template.title,
          taskId: String((entry && entry.id) || ''),
          scheduledAt: (entry && entry.scheduledAt) || '',
        })
      } catch (error) {
        errors.push({ id: template.id, title: template.title, error: error?.message || String(error) })
      }
    }
    state.cache = null
    return { ok: errors.length === 0, created, skipped, errors, preset: agentPreset, workspace: resolveWorkspace() }
  }

  /**
   * 读 DSH 定时任务表，挑出属于战略企划部的任务（按标题/提示词匹配）。
   * schedule 是可选服务；Host 早于它激活时先返回 available:false，下一轮刷新自然补上。
   */
  async function readSchedules(dept = DEFAULT_CONFIG) {
    // 第三方部门名不叫「战略企划部」时，也要能认出自己建的任务。
    const departmentName = (dept.tenant && dept.tenant.department) || '战略企划部'
    // 每日政策情报：配置关掉时不显示；时间在配置里改，面板上跟着变。
    const policyCfg = dept.policy || {}
    const hints = SCHEDULE_HINTS.filter((hint) => hint.id !== 'policy' || policyCfg.enabled !== false).map((hint) => {
      if (hint.id !== 'policy') return hint
      const time = policyCfg.time || '09:00'
      const shortRrule = policyRrule(time).split('\n')[1] || hint.rrule
      return { ...hint, cadence: `每天 ${time}`, rrule: shortRrule }
    })
    const expectedTemplate = hints.map((hint) => ({
      id: hint.id,
      label: hint.label,
      cadence: hint.cadence,
      rrule: hint.rrule,
      created: false,
      taskId: '',
      title: '',
      status: '',
      nextRun: '',
    }))
    const service = ctx.get('schedule')
    if (!service || typeof service.catalog !== 'function') {
      return { available: false, total: 0, department: [], expected: expectedTemplate, error: '定时任务服务尚未就绪' }
    }
    let catalog
    try {
      catalog = await service.catalog()
    } catch (error) {
      return {
        available: false,
        total: 0,
        department: [],
        expected: expectedTemplate,
        error: error?.message || String(error),
      }
    }
    const items = Array.isArray(catalog) ? catalog : []
    const department = []
    for (const item of items) {
      const haystack = `${(item && item.title) || ''}\n${(item && item.prompt) || ''}`
      const hint = hints.find((entry) => entry.match.test(haystack))
      const belongs = haystack.includes(departmentName) || /战略企划部/.test(haystack)
      if (!hint && !belongs) continue
      department.push({
        id: String((item && item.id) || ''),
        title: String((item && item.title) || ''),
        status: String((item && item.status) || ''),
        kind: String((item && item.kind) || ''),
        cadenceId: hint ? hint.id : '',
        scheduledAt: (item && item.scheduledAt) || '',
        // catalog() 只给 UTC ISO；带本地时区字段的情况也兼容
        scheduledAtLocal: (item && (item.scheduledAtLocal || item.scheduledAt)) || '',
        targetKind: item && item.target && item.target.kind ? String(item.target.kind) : '',
        preset:
          item && item.target && item.target.create && item.target.create.agentPreset
            ? String(item.target.create.agentPreset)
            : '',
        wechat: /wechat_send|微信/.test(haystack),
        executionActive: Boolean(item && item.executionActive),
      })
    }
    department.sort((a, b) => String(a.scheduledAtLocal || '').localeCompare(String(b.scheduledAtLocal || '')))
    const expected = hints.map((hint) => {
      const found = department.find((entry) => entry.cadenceId === hint.id)
      return {
        id: hint.id,
        label: hint.label,
        cadence: hint.cadence,
        rrule: hint.rrule,
        created: Boolean(found),
        taskId: found ? found.id : '',
        title: found ? found.title : '',
        status: found ? found.status : '',
        nextRun: found ? found.scheduledAtLocal : '',
        targetKind: found ? found.targetKind : '',
        preset: found ? found.preset : '',
        wechat: found ? found.wechat : false,
      }
    })
    return { available: true, total: items.length, department, expected, error: '' }
  }

  async function buildState(force) {
    const now = Date.now()
    if (!force && state.cache && now - state.cache.at < CACHE_MS) return state.cache.value

    const rootPath = resolveRoot()
    const root = await checkRoot(rootPath)
    const week = isoWeek(new Date())

    const dept = await readDeptConfig(rootPath)
    const deptCfg = dept.config
    const deliverables = []
    const deliverableItems = DELIVERABLES.filter((item) => item.id !== 'policy' || deptCfg.policy.enabled !== false)
    for (const item of deliverableItems) {
      if (!root.exists) {
        deliverables.push({ ...item, files: [], total: 0 })
        continue
      }
      const listing = await listGroup(rootPath, item.dir)
      deliverables.push({ ...item, files: listing.files, total: listing.total })
    }

    const manualAbs = path.join(rootPath, '部门最小运行手册.md')
    let manual = { path: '部门最小运行手册.md', exists: false }
    if (root.exists) {
      try {
        const stat = await fs.promises.stat(manualAbs)
        manual = { path: '部门最小运行手册.md', exists: stat.isFile(), updated: stat.mtimeMs }
      } catch {
        manual = { path: '部门最小运行手册.md', exists: false }
      }
    }

    const totalFiles = deliverables.reduce((sum, item) => sum + item.total, 0)
    const policy = await readTeamPolicy()
    const schedules = await readSchedules(deptCfg)
    const value = {
      ok: true,
      plugin: { name: PKG, version: VERSION },
      tenant: deptCfg.tenant,
      // 当前生效的配置（带来源诊断）：面板「部门设置」页签直接用它渲染。
      config: {
        ...deptCfg,
        file: dept.file,
        source: dept.source,
        exists: dept.exists,
        error: dept.error,
        schema: CONFIG_SCHEMA,
      },
      root: { ...root, configured: Boolean(configuredRoot()) },
      generatedAt: now,
      week: {
        year: week.year,
        week: week.week,
        iso: `${week.year}-W${String(week.week).padStart(2, '0')}`,
        label: `${week.year} 年第 ${week.week} 周`,
      },
      roles: ROLES,
      // 团队组织关系：负责人可派给哪些成员、派单深度、任务板前缀。
      team: {
        rootId: policy.rootId,
        members: policy.members,
        maxDepth: policy.maxDepth,
        prefixes: policy.prefixes,
        source: policy.source,
        edges: policy.members.map((id) => ({ from: policy.rootId, to: id, kind: 'delegate' })),
      },
      schedules,
      // 一键建任务时会用到的目标参数，面板上直接显示，避免用户不知道会建到哪。
      settings: {
        workspace: resolveWorkspace(),
        agentPreset,
        wechatPush,
        configFile: dept.file,
        configSource: dept.source,
        configError: dept.error,
        // 面板「本周口令」直接渲染这三段，不再由 client 写死。
        prompts: buildPrompts(deptCfg),
      },
      deliverables,
      manual,
      totalFiles,
    }
    state.cache = { at: now, value }
    return value
  }

  const sendJson = (res, value, status = 200) => {
    const body = JSON.stringify(value)
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-length': Buffer.byteLength(body),
    })
    res.end(body)
  }

  async function sendFile(res, url) {
    const rel = String(url.searchParams.get('path') || '').trim()
    if (!rel) return sendJson(res, { ok: false, error: '缺少 path 参数' }, 400)
    if (!TEXT_EXT.has(path.extname(rel).toLowerCase())) {
      return sendJson(res, { ok: false, error: '只支持读取 .md / .markdown / .txt 文件' }, 400)
    }
    const abs = resolveInside(resolveRoot(), rel)
    if (!abs) return sendJson(res, { ok: false, error: '路径越界，只能读取数据目录内的文件' }, 400)
    try {
      const read = await readText(abs, FILE_MAX_CHARS * 4)
      const content = read.text.length > FILE_MAX_CHARS ? read.text.slice(0, FILE_MAX_CHARS) : read.text
      return sendJson(res, {
        ok: true,
        relPath: rel.split('\\').join('/'),
        content,
        truncated: read.truncated || read.text.length > FILE_MAX_CHARS,
      })
    } catch (error) {
      const notFound = error?.code === 'ENOENT'
      return sendJson(
        res,
        { ok: false, error: notFound ? '文件不存在或已被移走' : error?.message || String(error) },
        notFound ? 404 : 500,
      )
    }
  }

  /** 同源校验：只接受本页面（或本机 127.0.0.1）发起的写请求。 */
  function isSameOrigin(req) {
    const originHeader = (req.headers && req.headers.origin) || ''
    const ownOrigin = webDiag.origin
    if (!originHeader || !ownOrigin) return true
    return originHeader.startsWith(ownOrigin) || originHeader.startsWith('http://127.0.0.1')
  }

  /**
   * 写 部门配置.json：本插件唯一的「改文件」路径。
   * 只允许写数据目录里的这一个文件；内容先过 normalizeConfig，
   * 保证客户手改出错的字段不会变成 undefined 进入提示词。
   */
  async function saveDeptConfig(raw) {
    const rootPath = resolveRoot()
    const root = await checkRoot(rootPath)
    if (!root.exists) {
      return { ok: false, error: `数据目录不可用：${root.error || '目录不存在'}，请先配置 root 或创建目录`, status: 400 }
    }
    const target = resolveInside(rootPath, CONFIG_FILE)
    if (!target) return { ok: false, error: '配置路径越界，只能写数据目录内文件', status: 400 }
    const normalized = normalizeConfig(raw)
    const text = `${JSON.stringify(normalized, null, 2)}\n`
    try {
      await fs.promises.writeFile(target, text, 'utf8')
    } catch (error) {
      return { ok: false, error: `写入配置失败：${error?.message || error}`, status: 500 }
    }
    state.cache = null
    return { ok: true, path: target, chars: text.length, config: normalized }
  }

  // webServer 是可选服务，冷启动时可能比本插件晚激活：先尝试注册，未就绪则轮询补注册。
  const registerWebRoutes = () => {
    if (webDisposer) return true
    const web = ctx.get('webServer')
    webDiag.available = Boolean(web && typeof web.register === 'function')
    if (!webDiag.available) return false
    webDiag.attempts += 1
    try {
      webDiag.origin = (() => {
        try {
          return web.getOrigin?.() || ''
        } catch {
          return ''
        }
      })()
    } catch {
      webDiag.origin = ''
    }
    try {
      webDisposer = web.register({
        kind: 'prefix',
        path: '/strategy-dept',
        handler: async (req, res) => {
          try {
            const url = new URL(req.url || '/', 'http://127.0.0.1')
            const method = (req.method || 'GET').toUpperCase()

            // 写操作只允许两个：一键建任务、保存部门配置；都由用户在面板上显式点击触发。
            if (method === 'POST' && url.pathname === '/strategy-dept/schedules/install') {
              if (!isSameOrigin(req)) {
                return sendJson(res, { ok: false, error: 'cross-origin request refused' }, 403)
              }
              let body = {}
              try {
                body = JSON.parse((await readBody(req)) || '{}')
              } catch {
                return sendJson(res, { ok: false, error: 'invalid json' }, 400)
              }
              const ids = Array.isArray(body && body.ids) ? body.ids.map((id) => String(id)) : []
              const result = await installSchedules(ids)
              ctx.logger?.info?.(
                `[strategy-dept] 定时任务安装：created=${result.created.length} skipped=${result.skipped.length} errors=${result.errors.length}`,
              )
              return sendJson(res, { ok: result.ok, result }, result.ok ? 200 : 500)
            }

            if (method === 'POST' && url.pathname === '/strategy-dept/config') {
              if (!isSameOrigin(req)) {
                return sendJson(res, { ok: false, error: 'cross-origin request refused' }, 403)
              }
              let body = {}
              try {
                body = JSON.parse((await readBody(req)) || '{}')
              } catch {
                return sendJson(res, { ok: false, error: 'invalid json' }, 400)
              }
              const result = body && body.reset ? await saveDeptConfig(INIT_TEMPLATE) : await saveDeptConfig(body && body.config)
              ctx.logger?.info?.(
                `[strategy-dept] 部门配置写入：${result.ok ? `ok path=${result.path}` : `失败 ${result.error}`}`,
              )
              const status = result.ok ? 200 : result.status || 500
              return sendJson(res, { ok: result.ok, result }, status)
            }

            if (method !== 'GET') {
              res.writeHead(405, { allow: 'GET, POST', 'content-type': 'text/plain; charset=utf-8' })
              res.end('method not allowed')
              return
            }
            if (url.pathname === '/strategy-dept/config') {
              const dept = await readDeptConfig(resolveRoot())
              const root = await checkRoot(resolveRoot())
              return sendJson(res, {
                ok: true,
                schema: CONFIG_SCHEMA,
                file: dept.file,
                source: dept.source,
                exists: dept.exists,
                error: dept.error,
                root: { path: root.path, exists: root.exists, error: root.error },
                config: dept.config,
                initTemplate: INIT_TEMPLATE,
              })
            }
            if (url.pathname === '/strategy-dept/workbench') {
              const force = url.searchParams.get('refresh') === '1'
              return sendJson(res, await buildState(force))
            }
            if (url.pathname === '/strategy-dept/file') {
              return await sendFile(res, url)
            }
            return sendJson(res, { ok: false, error: 'unknown route' }, 404)
          } catch (error) {
            ctx.logger?.warn?.(`[strategy-dept] http handler failed: ${error?.message ?? error}`)
            if (res.headersSent) {
              res.destroy()
              return
            }
            res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ ok: false, error: error?.message || String(error) }))
          }
        },
      })
      webDiag.registered = true
      webDiag.error = ''
      if (retryTimer) {
        clearInterval(retryTimer)
        retryTimer = null
      }
      ctx.logger?.info?.(`[strategy-dept] HTTP 路由 /strategy-dept 已注册（origin=${webDiag.origin || 'unknown'}）`)
      return true
    } catch (error) {
      webDiag.registered = false
      webDiag.error = error?.message || String(error)
      ctx.logger?.warn?.(`[strategy-dept] 注册 HTTP 路由失败: ${webDiag.error}`)
      return false
    }
  }

  if (!registerWebRoutes()) {
    let tries = 0
    retryTimer = setInterval(() => {
      if (registerWebRoutes()) return
      tries += 1
      if (tries >= 120) {
        clearInterval(retryTimer)
        retryTimer = null
        ctx.logger?.warn?.('[strategy-dept] webServer 60 秒内未就绪，工作台接口不可用')
      }
    }, 500)
    if (typeof retryTimer.unref === 'function') retryTimer.unref()
  }

  ctx.effect(() => () => {
    if (retryTimer) {
      clearInterval(retryTimer)
      retryTimer = null
    }
    if (typeof webDisposer === 'function') {
      try {
        webDisposer()
      } catch (error) {
        ctx.logger?.warn?.(`[strategy-dept] 注销 HTTP 路由失败: ${error?.message ?? error}`)
      }
      webDisposer = null
    }
  })
}

export const __test__ = {
  isoWeek,
  titleOf,
  excerptOf,
  resolveInside,
  readTeamPolicy,
  DELIVERABLES,
  ROLES,
  DEFAULT_TEAM,
  SCHEDULE_HINTS,
  CONFIG_FILE,
  CONFIG_SCHEMA,
  DEFAULT_CONFIG,
  INIT_TEMPLATE,
  normalizeConfig,
  readDeptConfig,
  researchScopeText,
  knowledgeStepText,
  policyScopeText,
  policyRrule,
  buildPrompts,
}
