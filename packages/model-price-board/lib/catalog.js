/**
 * 模型价目表的数据层：读写、比价计算、每日快照。
 *
 * 数据只保存在本机 ~/.dsh/model-price-board/prices.json（目录 0700、文件 0600）。
 * 可以用环境变量 DSH_MODEL_PRICE_DIR 覆盖目录（测试用）。
 *
 * 这里不依赖 Cordis Context：Host 的 Agent 工具、HTTP 路由和测试脚本共用同一套逻辑。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const DATA_DIR = process.env.DSH_MODEL_PRICE_DIR || path.join(os.homedir(), '.dsh', 'model-price-board')
export const DATA_FILE = path.join(DATA_DIR, 'prices.json')
export const STORE_VERSION = 1

export const DEFAULT_USAGE = {
  inputTokens: 2000000,
  outputTokens: 500000,
  images: 2000,
  tokensPerImage: 1500,
}

export const KINDS = ['text', 'vision']
export const CAPABILITIES = ['text', 'vision', 'both']

const SOURCES = {
  deepseek: 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing',
  aliyun: 'https://help.aliyun.com/zh/model-studio/model-pricing',
  volc: 'https://ark.volcengine.com/region:cn-beijing/docs/model-pricing',
  zhipu: 'https://docs.bigmodel.cn/cn/guide/start/pricing',
  kimi: 'https://platform.kimi.com/docs/pricing/chat',
  hunyuan: 'https://cloud.tencent.com/document/product/1823/130055',
}

export const VENDOR_SOURCES = {
  DeepSeek: SOURCES.deepseek,
  '阿里百炼': SOURCES.aliyun,
  豆包: SOURCES.volc,
  '智谱 GLM': SOURCES.zhipu,
  Kimi: SOURCES.kimi,
  腾讯混元: SOURCES.hunyuan,
}

/** 带提示语的可预期错误：Agent 工具与面板都把它翻译成 { error, message, hint }。 */
export class PriceError extends Error {
  constructor(code, message, hint) {
    super(message)
    this.name = 'PriceError'
    this.code = code
    this.hint = hint || ''
  }
}

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const textOf = (value) => {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim()
  return ''
}

const num = (value) => {
  if (value === null || value === undefined || value === '') return null
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[,，\s]/g, ''))
  return Number.isFinite(n) ? n : null
}

const nowIso = () => new Date().toISOString()
const pad2 = (value) => String(value).padStart(2, '0')

export function dateKeyOf(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function todayKey() {
  return dateKeyOf(new Date())
}

/**
 * 内置价目：2026-12-10 从各家官网定价页抄录，单位元 / 百万 tokens。
 * capability：text 只能处理文字；vision 是纯视觉/OCR 专用；both 是原生多模态（看图与文本同价）。
 */
const SEED = [
  // ------------------------------------------------ DeepSeek
  {
    id: 'deepseek-flash', vendor: 'DeepSeek', name: 'deepseek-flash', kind: 'text', tier: '轻量 / 主力',
    inPrice: 1, outPrice: 4, cachePrice: 0.02, context: '1M', capability: 'both',
    note: '空闲时段价；工作日 9–12、14–18 点高峰为 2 / 8。支持图像理解，不必另买视觉模型',
    sourceUrl: SOURCES.deepseek,
  },
  {
    id: 'deepseek-v4-pro', vendor: 'DeepSeek', name: 'deepseek-v4-pro', kind: 'text', tier: '旗舰',
    inPrice: 4.5, outPrice: 13.5, cachePrice: 0.15, context: '1M', capability: 'text',
    note: '空闲时段价；高峰为 9 / 27', sourceUrl: SOURCES.deepseek,
  },
  // ------------------------------------------------ 阿里百炼
  {
    id: 'qwen4-max', vendor: '阿里百炼', name: 'qwen4-max', kind: 'text', tier: '旗舰',
    inPrice: 10, outPrice: 30, cachePrice: null, context: '1M', capability: 'text',
    note: '单档，无长度阶梯', sourceUrl: SOURCES.aliyun,
  },
  {
    id: 'qwen3.8-max', vendor: '阿里百炼', name: 'qwen3.8-max', kind: 'text', tier: '旗舰',
    inPrice: 12, outPrice: 36, cachePrice: null, context: '1M', capability: 'text',
    note: '上一代旗舰，仍在售', sourceUrl: SOURCES.aliyun,
  },
  {
    id: 'qwen-max', vendor: '阿里百炼', name: 'qwen-max', kind: 'text', tier: '主力',
    inPrice: 2.4, outPrice: 9.6, cachePrice: null, context: '32K', capability: 'text',
    note: '老款主力，价格已下探', sourceUrl: SOURCES.aliyun,
  },
  {
    id: 'qwen-plus', vendor: '阿里百炼', name: 'qwen-plus', kind: 'text', tier: '主力',
    inPrice: 0.8, outPrice: 2, cachePrice: null, context: '128K', capability: 'text',
    note: '≤128K 档；128K–256K 为 2.4 / 20，256K–1M 为 4.8 / 48', sourceUrl: SOURCES.aliyun,
  },
  // ------------------------------------------------ 豆包
  {
    id: 'doubao-seed-2.1-pro', vendor: '豆包', name: 'doubao-seed-2.1-pro', kind: 'text', tier: '旗舰',
    inPrice: 6, outPrice: 30, cachePrice: 1.2, context: '1M', capability: 'both',
    note: '单一档；低优 / 批量推理约 5 折', sourceUrl: SOURCES.volc,
  },
  {
    id: 'doubao-seed-2.1-turbo', vendor: '豆包', name: 'doubao-seed-2.1-turbo', kind: 'text', tier: '主力',
    inPrice: 3, outPrice: 15, cachePrice: 0.6, context: '256K', capability: 'both',
    note: '单一档，原生多模态', sourceUrl: SOURCES.volc,
  },
  {
    id: 'doubao-seed-2.1-lite', vendor: '豆包', name: 'doubao-seed-2.1-lite', kind: 'text', tier: '轻量',
    inPrice: 0.8, outPrice: 2.7, cachePrice: 0.16, context: '1M', capability: 'both',
    note: '纯文本输入价；音频输入为 12', sourceUrl: SOURCES.volc,
  },
  {
    id: 'doubao-seed-2.0-mini', vendor: '豆包', name: 'doubao-seed-2.0-mini', kind: 'text', tier: '超轻量',
    inPrice: 0.2, outPrice: 2, cachePrice: 0.04, context: '256K', capability: 'both',
    note: '阶梯首档 0.2 / 2；(32K,128K] 为 0.4 / 4；(128K,256K] 为 0.8 / 8', sourceUrl: SOURCES.volc,
  },
  // ------------------------------------------------ 智谱
  {
    id: 'glm-5.4', vendor: '智谱 GLM', name: 'GLM-5.4', kind: 'text', tier: '旗舰（多模态）',
    inPrice: 8, outPrice: 28, cachePrice: 2, context: '1M', capability: 'both',
    note: '输入模态含图片 / 视频 / 文件', sourceUrl: SOURCES.zhipu,
  },
  {
    id: 'glm-5.3', vendor: '智谱 GLM', name: 'GLM-5.3', kind: 'text', tier: '旗舰（纯文本）',
    inPrice: 8, outPrice: 28, cachePrice: 2, context: '1M', capability: 'text',
    note: '纯文本版，与 5.4 同价', sourceUrl: SOURCES.zhipu,
  },
  {
    id: 'glm-5.3-flashx', vendor: '智谱 GLM', name: 'GLM-5.3-FlashX', kind: 'text', tier: '主力（多模态）',
    inPrice: 2, outPrice: 7, cachePrice: 0.57, context: '1M', capability: 'both',
    note: '多模态轻旗舰', sourceUrl: SOURCES.zhipu,
  },
  {
    id: 'glm-5.3-flash', vendor: '智谱 GLM', name: 'GLM-5.3-Flash', kind: 'text', tier: '轻量（多模态）',
    inPrice: 0.8, outPrice: 2.8, cachePrice: 0.23, context: '1M', capability: 'both',
    note: '最便宜的国产多模态档之一', sourceUrl: SOURCES.zhipu,
  },
  {
    id: 'glm-4.7', vendor: '智谱 GLM', name: 'GLM-4.7', kind: 'text', tier: '主力',
    inPrice: 2, outPrice: 8, cachePrice: 0.4, context: '200K', capability: 'text',
    note: '阶梯：输入[0,32K) 输出[0,0.2K)=2/8；输出≥0.2K=3/14；[32K,200K)=4/16', sourceUrl: SOURCES.zhipu,
  },
  // ------------------------------------------------ Kimi
  {
    id: 'kimi-k3.1-pro', vendor: 'Kimi', name: 'kimi-k3.1-pro', kind: 'text', tier: '旗舰',
    inPrice: 13, outPrice: 68, cachePrice: 1.3, context: '1M', capability: 'both',
    note: '缓存写入 5min 13 / 1h 26；Batch 6 折；原生支持视觉', sourceUrl: SOURCES.kimi,
  },
  {
    id: 'kimi-k3', vendor: 'Kimi', name: 'kimi-k3', kind: 'text', tier: '旗舰',
    inPrice: 20, outPrice: 100, cachePrice: 2, context: '1M', capability: 'both',
    note: '数值来自同页渲染副本与媒体转载，官方空壳表格未直接读到，建议二次核验', sourceUrl: SOURCES.kimi,
  },
  {
    id: 'kimi-k2.6', vendor: 'Kimi', name: 'kimi-k2.6', kind: 'text', tier: '主力',
    inPrice: 6.5, outPrice: 27, cachePrice: 1.1, context: '262K', capability: 'text',
    note: 'K2 系列 2026 年 12 月底下线，新项目不要选', sourceUrl: SOURCES.kimi,
  },
  // ------------------------------------------------ 腾讯混元
  {
    id: 'hy4', vendor: '腾讯混元', name: 'hy4', kind: 'text', tier: '旗舰',
    inPrice: 6, outPrice: 18, cachePrice: null, context: '—', capability: 'text',
    note: '混元已迁至 TokenHub；旧 hunyuan-pro / turbos 刊例价已从官网下架', sourceUrl: SOURCES.hunyuan,
  },
  {
    id: 'hy4-flash', vendor: '腾讯混元', name: 'hy4-flash', kind: 'text', tier: '轻量',
    inPrice: 0.5, outPrice: 2, cachePrice: null, context: '—', capability: 'text',
    note: '目录价；50% 折扣已于 2026-11-30 到期', sourceUrl: SOURCES.hunyuan,
  },
  {
    id: 'hy3', vendor: '腾讯混元', name: 'hy3', kind: 'text', tier: '主力',
    inPrice: 1, outPrice: 4, cachePrice: null, context: '—', capability: 'text',
    note: '上一代，仍在售', sourceUrl: SOURCES.hunyuan,
  },
  // ------------------------------------------------ 视觉专用
  {
    id: 'qwen3-vl-plus', vendor: '阿里百炼', name: 'qwen3-vl-plus', kind: 'vision', tier: '通用视觉旗舰',
    inPrice: 1, outPrice: 10, cachePrice: 0.2, context: '262K', capability: 'vision',
    note: '按输入长度三档阶梯：输入 1→2→3、输出 10→20→30；表中为首档', sourceUrl: SOURCES.aliyun,
  },
  {
    id: 'qwen-vl-ocr', vendor: '阿里百炼', name: 'qwen-vl-ocr', kind: 'vision', tier: 'OCR 专项',
    inPrice: 0.3, outPrice: 0.5, cachePrice: null, context: '38K', capability: 'vision',
    note: '固定单价，纯文字提取最省', sourceUrl: SOURCES.aliyun,
  },
  {
    id: 'qwen3.5-ocr', vendor: '阿里百炼', name: 'qwen3.5-ocr', kind: 'vision', tier: '卡证 OCR',
    inPrice: 0.5, outPrice: 2, cachePrice: null, context: '65K', capability: 'vision',
    note: '证件 / 票据抽取精度更高', sourceUrl: SOURCES.aliyun,
  },
  {
    id: 'gui-plus', vendor: '阿里百炼', name: 'gui-plus', kind: 'vision', tier: 'GUI 界面操作',
    inPrice: 1.5, outPrice: 4.5, cachePrice: null, context: '256K', capability: 'vision',
    note: 'RPM 只有 80~100，不适合高并发', sourceUrl: SOURCES.aliyun,
  },
  {
    id: 'glm-4.6v', vendor: '智谱 GLM', name: 'GLM-4.6V', kind: 'vision', tier: '通用视觉',
    inPrice: 1, outPrice: 3, cachePrice: 0.2, context: '128K', capability: 'vision',
    note: '输入[0,32K)；[32K,128K) 为 2 / 6', sourceUrl: SOURCES.zhipu,
  },
  {
    id: 'glm-4.5v', vendor: '智谱 GLM', name: 'GLM-4.5V', kind: 'vision', tier: '通用视觉（上代）',
    inPrice: 2, outPrice: 6, cachePrice: 0.4, context: '64K', capability: 'vision',
    note: '输入[0,32K)；[32K,64K) 为 4 / 12', sourceUrl: SOURCES.zhipu,
  },
  {
    id: 'glm-4v-plus', vendor: '智谱 GLM', name: 'GLM-4V-Plus-0111', kind: 'vision', tier: '视觉（老款）',
    inPrice: 4, outPrice: 4, cachePrice: 2, context: '16K', capability: 'vision',
    note: '已被 GLM-4.6V 取代', sourceUrl: SOURCES.zhipu,
  },
  {
    id: 'hunyuan-vision-1.5', vendor: '腾讯混元', name: 'hunyuan-vision-1.5-instruct', kind: 'vision', tier: '通用视觉',
    inPrice: 3, outPrice: 9, cachePrice: null, context: '—', capability: 'vision',
    note: '图生文', sourceUrl: SOURCES.hunyuan,
  },
  {
    id: 'hunyuan-t1-vision', vendor: '腾讯混元', name: 'hunyuan-t1-vision', kind: 'vision', tier: '视觉深度思考',
    inPrice: 3, outPrice: 9, cachePrice: null, context: '—', capability: 'vision',
    note: '带推理过程的视觉模型', sourceUrl: SOURCES.hunyuan,
  },
  {
    id: 'hunyuan-turbos-vision-video', vendor: '腾讯混元', name: 'hunyuan-turbos-vision-video', kind: 'vision', tier: '视频理解',
    inPrice: 3, outPrice: 9, cachePrice: null, context: '—', capability: 'vision',
    note: '按抽帧折算 token', sourceUrl: SOURCES.hunyuan,
  },
]

const slug = (value) =>
  textOf(value)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)

function normalizeModel(raw) {
  if (!isObject(raw)) return null
  const name = textOf(raw.name)
  if (!name) return null
  const inPrice = num(raw.inPrice)
  const outPrice = num(raw.outPrice)
  if (inPrice === null || outPrice === null) return null
  const kind = KINDS.includes(textOf(raw.kind)) ? textOf(raw.kind) : 'text'
  const capability = CAPABILITIES.includes(textOf(raw.capability))
    ? textOf(raw.capability)
    : kind === 'vision'
      ? 'vision'
      : 'text'
  return {
    id: textOf(raw.id) || slug(`${textOf(raw.vendor)}-${name}`),
    vendor: textOf(raw.vendor) || '未标注厂商',
    name,
    kind,
    tier: textOf(raw.tier),
    inPrice,
    outPrice,
    cachePrice: num(raw.cachePrice),
    currency: 'CNY',
    context: textOf(raw.context) || '—',
    capability,
    note: textOf(raw.note),
    sourceUrl: textOf(raw.sourceUrl),
    updatedAt: textOf(raw.updatedAt) || nowIso(),
  }
}

function normalizeSnapshot(raw) {
  if (!isObject(raw)) return null
  const date = textOf(raw.date)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const items = Array.isArray(raw.items) ? raw.items : []
  return {
    date,
    takenAt: textOf(raw.takenAt) || nowIso(),
    items: items
      .map((item) => {
        if (!isObject(item)) return null
        const id = textOf(item.id)
        const inPrice = num(item.inPrice)
        const outPrice = num(item.outPrice)
        if (!id || inPrice === null || outPrice === null) return null
        return { id, inPrice, outPrice }
      })
      .filter(Boolean),
  }
}

function emptyBoard(warning) {
  return {
    version: STORE_VERSION,
    updatedAt: '',
    seededAt: '',
    models: SEED.map(normalizeModel).filter(Boolean),
    snapshots: [],
    warning: warning || '',
  }
}

export function readBoard() {
  let raw
  try {
    raw = fs.readFileSync(DATA_FILE, 'utf8')
  } catch (error) {
    if (!error || error.code !== 'ENOENT') {
      const board = emptyBoard(`读取价目失败：${error && error.message ? error.message : error}`)
      return board
    }
    const board = emptyBoard('')
    board.seededAt = todayKey()
    writeBoard(board)
    return board
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    let backup = ''
    try {
      backup = `${DATA_FILE}.corrupt-${Date.now()}`
      fs.renameSync(DATA_FILE, backup)
    } catch {
      backup = ''
    }
    const board = emptyBoard(
      backup
        ? `价目文件解析失败，已备份为 ${path.basename(backup)}，现在从内置价目重建。`
        : '价目文件解析失败，暂时使用内置价目（原文件未改动）。',
    )
    board.seededAt = todayKey()
    return board
  }
  const source = Array.isArray(parsed) ? parsed.models : isObject(parsed) ? parsed.models : []
  const models = (Array.isArray(source) ? source : []).map(normalizeModel).filter(Boolean)
  const snapshots = (isObject(parsed) && Array.isArray(parsed.snapshots) ? parsed.snapshots : [])
    .map(normalizeSnapshot)
    .filter(Boolean)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return {
    version: STORE_VERSION,
    updatedAt: isObject(parsed) ? textOf(parsed.updatedAt) : '',
    seededAt: isObject(parsed) ? textOf(parsed.seededAt) : '',
    models: models.length ? models : SEED.map(normalizeModel).filter(Boolean),
    snapshots,
    warning: '',
  }
}

export function writeBoard(board) {
  const payload = {
    version: STORE_VERSION,
    updatedAt: nowIso(),
    seededAt: textOf(board.seededAt) || todayKey(),
    models: (board.models || []).map(normalizeModel).filter(Boolean),
    snapshots: (board.snapshots || []).map(normalizeSnapshot).filter(Boolean).slice(-400),
  }
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 })
  const tmp = `${DATA_FILE}.tmp-${process.pid}-${Date.now()}`
  fs.writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  fs.renameSync(tmp, DATA_FILE)
  return { ...payload, warning: '' }
}

/** 记录/覆盖今天的快照。 */
export function takeSnapshot(board = readBoard()) {
  const date = todayKey()
  const items = board.models.map((m) => ({ id: m.id, inPrice: m.inPrice, outPrice: m.outPrice }))
  const snapshots = board.snapshots.filter((s) => s.date !== date)
  snapshots.push({ date, takenAt: nowIso(), items })
  snapshots.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return writeBoard({ ...board, snapshots })
}

/** 上一次（今天之前）的快照，用来算涨跌。 */
function previousSnapshot(board, today = todayKey()) {
  const older = board.snapshots.filter((s) => s.date < today)
  return older.length ? older[older.length - 1] : null
}

function deltaOf(model, snapshot) {
  if (!snapshot) return null
  const hit = snapshot.items.find((item) => item.id === model.id)
  if (!hit) return null
  const inPct = hit.inPrice > 0 ? ((model.inPrice - hit.inPrice) / hit.inPrice) * 100 : 0
  const outPct = hit.outPrice > 0 ? ((model.outPrice - hit.outPrice) / hit.outPrice) * 100 : 0
  if (Math.abs(inPct) < 0.05 && Math.abs(outPct) < 0.05) return { inPct: 0, outPct: 0, since: snapshot.date }
  return { inPct, outPct, since: snapshot.date }
}

export function normalizeUsage(raw) {
  const usage = { ...DEFAULT_USAGE }
  if (!isObject(raw)) return usage
  for (const key of Object.keys(DEFAULT_USAGE)) {
    const n = num(raw[key])
    if (n !== null && n >= 0) usage[key] = n
  }
  return usage
}

/** 日成本（元）：图片 token 只对支持看图的模型计入输入。 */
export function dailyCost(model, usage = DEFAULT_USAGE) {
  const u = normalizeUsage(usage)
  const imageTokens = model.capability === 'text' ? 0 : u.images * u.tokensPerImage
  const cost = (u.inputTokens * model.inPrice + u.outputTokens * model.outPrice + imageTokens * model.inPrice) / 1e6
  return Math.round(cost * 100) / 100
}

export function presentModel(model, extra = {}) {
  return {
    id: model.id,
    vendor: model.vendor,
    name: model.name,
    kind: model.kind,
    tier: model.tier,
    inPrice: model.inPrice,
    outPrice: model.outPrice,
    cachePrice: model.cachePrice,
    context: model.context,
    capability: model.capability,
    note: model.note,
    sourceUrl: model.sourceUrl,
    updatedAt: model.updatedAt,
    ...extra,
  }
}

/** 列表 / 比价：按日成本升序，带排名与相对上一份快照的涨跌。 */
export function compareBoard({ usage, kind, vendor, query, limit } = {}, board = readBoard()) {
  const u = normalizeUsage(usage)
  const prev = previousSnapshot(board)
  const keys = textOf(query).toLowerCase()
  let models = board.models.slice()
  if (KINDS.includes(textOf(kind))) models = models.filter((m) => m.kind === textOf(kind))
  if (textOf(vendor)) {
    const target = textOf(vendor).toLowerCase()
    models = models.filter((m) => m.vendor.toLowerCase() === target)
  }
  if (keys) {
    models = models.filter((m) =>
      [m.name, m.vendor, m.note, m.tier].join(' ').toLowerCase().includes(keys),
    )
  }
  const rows = models.map((m) => ({
    ...presentModel(m),
    dailyCost: dailyCost(m, u),
    monthlyCost: Math.round(dailyCost(m, u) * 30 * 100) / 100,
    delta: deltaOf(m, prev),
  }))
  rows.sort((a, b) => a.dailyCost - b.dailyCost || a.name.localeCompare(b.name))
  rows.forEach((row, index) => {
    row.rank = index + 1
  })
  const max = num(limit)
  const items = max && max > 0 ? rows.slice(0, max) : rows
  return {
    usage: u,
    total: rows.length,
    returned: items.length,
    snapshotDate: prev ? prev.date : '',
    items,
  }
}

export function findModel(board, ref) {
  const key = textOf(ref)
  if (!key) throw new PriceError('missing_model', '没有指定模型。', '传 id 或模型名，例如 "deepseek-flash"。')
  const lower = key.toLowerCase()
  const exact = board.models.find((m) => m.id.toLowerCase() === lower || m.name.toLowerCase() === lower)
  if (exact) return exact
  const fuzzy = board.models.filter((m) => m.name.toLowerCase().includes(lower) || m.id.includes(lower))
  if (fuzzy.length === 1) return fuzzy[0]
  if (fuzzy.length > 1) {
    throw new PriceError(
      'ambiguous_model',
      `「${key}」匹配到多个模型。`,
      `候选：${fuzzy.map((m) => m.id).join('、')}`,
    )
  }
  throw new PriceError('model_not_found', `价目里没有「${key}」。`, '可以用 action="list" 看全部模型，或 action="add" 新增。')
}

/** 改价：只改传了的字段，改完自动记一份今天的快照。 */
export function updatePrice(input = {}, board = readBoard()) {
  const model = findModel(board, input.id || input.name)
  const before = { inPrice: model.inPrice, outPrice: model.outPrice, cachePrice: model.cachePrice }
  const next = { ...model }
  if (num(input.inPrice) !== null) next.inPrice = num(input.inPrice)
  if (num(input.outPrice) !== null) next.outPrice = num(input.outPrice)
  if (input.cachePrice !== undefined) next.cachePrice = num(input.cachePrice)
  if (input.note !== undefined) next.note = textOf(input.note)
  if (input.tier !== undefined) next.tier = textOf(input.tier)
  if (input.context !== undefined) next.context = textOf(input.context)
  if (input.sourceUrl !== undefined) next.sourceUrl = textOf(input.sourceUrl)
  if (CAPABILITIES.includes(textOf(input.capability))) next.capability = textOf(input.capability)
  next.updatedAt = nowIso()
  const models = board.models.map((m) => (m.id === model.id ? next : m))
  const saved = writeBoard({ ...board, models })
  const after = writeSnapshotFor(saved, model.id)
  return {
    model: presentModel(next),
    before,
    after,
    changed:
      before.inPrice !== next.inPrice || before.outPrice !== next.outPrice || before.cachePrice !== next.cachePrice,
    snapshotDate: after.date,
  }
}

function writeSnapshotFor(board, changedId) {
  const date = todayKey()
  const items = board.models.map((m) => ({ id: m.id, inPrice: m.inPrice, outPrice: m.outPrice }))
  const snapshots = board.snapshots.filter((s) => s.date !== date)
  snapshots.push({ date, takenAt: nowIso(), items })
  snapshots.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const saved = writeBoard({ ...board, snapshots })
  return saved.snapshots.find((s) => s.date === date) || { date, items: [], changedId }
}

export function addModel(input = {}, board = readBoard()) {
  const vendor = textOf(input.vendor)
  const name = textOf(input.name)
  if (!vendor || !name) {
    throw new PriceError('missing_fields', '新增模型需要 vendor 和 name。', '例如 vendor="阿里百炼", name="qwen5-max"。')
  }
  const id = textOf(input.id) || slug(name)
  if (board.models.some((m) => m.id === id)) {
    throw new PriceError('duplicate_model', `价目里已有 id「${id}」。`, '改价请用 action="update"；换一个模型名再新增。')
  }
  const model = normalizeModel({
    ...input,
    id,
    vendor,
    name,
    sourceUrl: textOf(input.sourceUrl) || VENDOR_SOURCES[vendor] || '',
  })
  if (!model) {
    throw new PriceError('bad_price', '新增模型需要合法的 inPrice 和 outPrice（元/百万 tokens）。', '例如 inPrice=1, outPrice=4。')
  }
  const models = board.models.concat(model)
  const saved = writeBoard({ ...board, models })
  return { model: presentModel(model), total: saved.models.length }
}

export function deleteModel(ref, board = readBoard()) {
  const model = findModel(board, ref)
  const models = board.models.filter((m) => m.id !== model.id)
  writeBoard({ ...board, models })
  return { deleted: { id: model.id, name: model.name } }
}

/** 某个模型的价格走势（按快照日期）。 */
export function historyOf(ref, board = readBoard()) {
  const model = findModel(board, ref)
  const points = board.snapshots
    .filter((s) => s.items.some((item) => item.id === model.id))
    .map((s) => {
      const hit = s.items.find((item) => item.id === model.id)
      return { date: s.date, inPrice: hit.inPrice, outPrice: hit.outPrice }
    })
  return { model: presentModel(model), points }
}

export function describeState({ usage } = {}) {
  const board = readBoard()
  const u = normalizeUsage(usage)
  const prev = previousSnapshot(board)
  const result = compareBoard({ usage: u }, board)
  const vendors = [...new Set(board.models.map((m) => m.vendor))]
  const changed = result.items.filter((row) => row.delta && (row.delta.inPct !== 0 || row.delta.outPct !== 0))
  return {
    ok: true,
    today: todayKey(),
    updatedAt: board.updatedAt,
    seededAt: board.seededAt,
    dataFile: DATA_FILE,
    warning: board.warning,
    usage: u,
    defaults: DEFAULT_USAGE,
    vendorSources: VENDOR_SOURCES,
    stats: {
      models: board.models.length,
      vendors: vendors.length,
      text: board.models.filter((m) => m.kind === 'text').length,
      vision: board.models.filter((m) => m.kind === 'vision').length,
      snapshots: board.snapshots.length,
      changed: changed.length,
      lastSnapshot: prev ? prev.date : '',
    },
    vendors,
    items: result.items,
  }
}
