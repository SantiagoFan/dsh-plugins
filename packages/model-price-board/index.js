/**
 * Host half of @mindlink-ai/dsh-model-price-board.
 *
 * 国内大模型价目工作台：左侧边栏价格面板 + Agent 比价工具 + 同源 HTTP 接口共用一份数据。
 *  - Agent 工具 model_price：按「每天要用多少量」算各家日成本并排序、改价、看涨跌历史；
 *  - 同源 HTTP 路由 /model-price/*：供侧边栏面板读取和编辑；
 *  - Host 服务 modelPriceBoard：供同进程的其他插件复用。
 *
 * 数据只保存在本机 ~/.dsh/model-price-board/prices.json，不上传、不记日志正文。
 */
import {
  addModel,
  CAPABILITIES,
  compareBoard,
  dailyCost,
  DATA_FILE,
  deleteModel,
  describeState,
  findModel,
  historyOf,
  KINDS,
  normalizeUsage,
  presentModel,
  PriceError,
  readBoard,
  takeSnapshot,
  todayKey,
  updatePrice,
  VENDOR_SOURCES,
} from './lib/catalog.js'

export const name = 'model-price-board'
export const inject = ['tools']

const PLUGIN_VERSION = '0.1.0'
const ROUTE_PREFIX = '/model-price'

/** 全局提示：让 Agent 在选型/报价前真的去查价，而不是凭印象报价。 */
const SYSTEM_PROMPT_TEXT =
  '模型价目工作台（本机，数据来自各厂商官网刊例价）：涉及「哪家模型便宜 / 选型 / 报价 / 每天成本多少 / 视觉模型比价」时，' +
  '先调 model_price(action="compare", inputTokens=..., outputTokens=..., images=..., tokensPerImage=...) 用真实价目算日成本再回答，不要凭记忆报价。' +
  '用户没说用量就按默认（每天 200 万输入 + 50 万输出 + 2000 张图）算，并在回答里说明这个假设。' +
  '用户报出新价格或要求改价时用 action="update"（id + inPrice/outPrice/cachePrice），会自动记一份当日快照；' +
  '问「涨了还是降了 / 什么时候变的」用 action="history"。' +
  '价格是刊例价，可能含阶梯、缓存、时段与折扣差异：回答时要提到阶梯/缓存/高峰这些口径，并保留来源链接让用户核对。' +
  '找不到的模型直接说明价目里没有，不要编造价格。'

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const textOf = (value) => {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim()
  return ''
}

function log(ctx, level, message) {
  const fn = ctx.logger ? ctx.logger[level] : undefined
  if (typeof fn === 'function') fn.call(ctx.logger, `[model-price-board] ${message}`)
}

function failure(error) {
  const known = error instanceof PriceError
  return {
    ok: false,
    error: known ? error.code : 'internal_error',
    message: String(error && error.message ? error.message : error),
    hint: known ? error.hint || undefined : undefined,
  }
}

/** 工具与 HTTP 共用的 action 分发。 */
async function runAction(args = {}) {
  const action = textOf(args.action) || 'compare'
  switch (action) {
    case 'compare':
    case 'list': {
      const result = compareBoard({
        usage: {
          inputTokens: args.inputTokens,
          outputTokens: args.outputTokens,
          images: args.images,
          tokensPerImage: args.tokensPerImage,
        },
        kind: args.kind,
        vendor: args.vendor,
        query: args.query,
        limit: args.limit,
      })
      const cheapest = result.items[0]
      return {
        ok: true,
        usage: result.usage,
        snapshotDate: result.snapshotDate,
        total: result.total,
        returned: result.returned,
        items: result.items,
        hint: cheapest
          ? `按这份用量最便宜的是 ${cheapest.vendor} ${cheapest.name}（${cheapest.dailyCost} 元/天）。价格是刊例价，阶梯/缓存/时段差异见各项 note。`
          : '没有匹配的模型；可以先 action="list" 看全部。',
      }
    }
    case 'cost': {
      const board = readBoard()
      const model = findModel(board, args.id || args.name)
      const usage = normalizeUsage({
        inputTokens: args.inputTokens,
        outputTokens: args.outputTokens,
        images: args.images,
        tokensPerImage: args.tokensPerImage,
      })
      const cost = dailyCost(model, usage)
      return {
        ok: true,
        usage,
        model: presentModel(model, { dailyCost: cost, monthlyCost: Math.round(cost * 30 * 100) / 100 }),
        hint: '日成本 = 输入token×输入价 + 输出token×输出价 + 图片token×输入价（仅支持看图的模型计入）。',
      }
    }
    case 'update': {
      const patch = isObject(args.data) ? args.data : {}
      const merged = { ...patch }
      for (const key of ['inPrice', 'outPrice', 'cachePrice', 'note', 'tier', 'context', 'sourceUrl', 'capability']) {
        if (args[key] !== undefined) merged[key] = args[key]
      }
      if (Object.keys(merged).length === 0) {
        throw new PriceError('nothing_to_update', '没有提供要修改的字段。', '例如 inPrice=1.2, outPrice=4.8。')
      }
      const result = updatePrice({ id: textOf(args.id) || textOf(args.name), ...merged })
      return {
        ok: true,
        model: result.model,
        before: result.before,
        changed: result.changed,
        snapshotDate: result.snapshotDate,
        hint: result.changed ? '已按新价格保存，并记了一份今天的快照。' : '数值没有变化，快照已更新。',
      }
    }
    case 'add': {
      const result = addModel({
        id: args.id,
        vendor: args.vendor,
        name: args.name,
        kind: args.kind,
        tier: args.tier,
        inPrice: args.inPrice,
        outPrice: args.outPrice,
        cachePrice: args.cachePrice,
        context: args.context,
        capability: args.capability,
        note: args.note,
        sourceUrl: args.sourceUrl,
      })
      return { ok: true, model: result.model, total: result.total, hint: '已加入价目，面板里会立刻出现。' }
    }
    case 'delete': {
      const result = deleteModel(textOf(args.id) || textOf(args.name))
      return { ok: true, deleted: result.deleted, hint: `已从价目移除「${result.deleted.name}」。` }
    }
    case 'snapshot': {
      const saved = takeSnapshot()
      return {
        ok: true,
        date: todayKey(),
        models: saved.models.length,
        snapshots: saved.snapshots.length,
        hint: '已记录今天的价格快照，之后改价就能看出涨跌。',
      }
    }
    case 'history': {
      const result = historyOf(textOf(args.id) || textOf(args.name))
      const points = result.points
      const first = points[0]
      const last = points[points.length - 1]
      const change = first && last && first.inPrice > 0
        ? Math.round(((last.inPrice - first.inPrice) / first.inPrice) * 1000) / 10
        : 0
      return {
        ok: true,
        model: result.model,
        points,
        changePct: change,
        hint: points.length < 2 ? '只有一天数据，看不出涨跌；每天点一次快照（或改价）就会累积。' : '',
      }
    }
    case 'sources': {
      const board = readBoard()
      return {
        ok: true,
        vendorSources: VENDOR_SOURCES,
        note: '以上是各家官网定价页；价格以页面当日为准，本机价目是抄录值。',
        models: board.models.length,
      }
    }
    case 'stats': {
      const state = describeState()
      return {
        ok: true,
        today: state.today,
        updatedAt: state.updatedAt,
        dataFile: state.dataFile,
        stats: state.stats,
        vendors: state.vendors,
        warning: state.warning || undefined,
      }
    }
    default:
      throw new PriceError(
        'bad_action',
        `不认识的 action：「${action}」`,
        '支持 compare / list / cost / update / add / delete / snapshot / history / sources / stats。',
      )
  }
}

// ------------------------------------------------------------------ HTTP 出口
function mountWebRoutes(ctx) {
  const web = ctx.get('webServer')
  if (!web || typeof web.register !== 'function') return false

  const sendJson = (res, value, status = 200) => {
    const body = JSON.stringify(value)
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-length': Buffer.byteLength(body),
    })
    res.end(body)
  }
  const fail = (res, error) => {
    const known = error instanceof PriceError
    sendJson(
      res,
      {
        ok: false,
        error: known ? error.code : 'internal_error',
        message: String(error && error.message ? error.message : error),
        hint: known ? error.hint || undefined : undefined,
      },
      known ? 400 : 500,
    )
  }
  const readBody = (req) =>
    new Promise((resolve, reject) => {
      let raw = ''
      let settled = false
      req.setEncoding('utf8')
      req.on('data', (chunk) => {
        if (settled) return
        raw += chunk
        if (raw.length > 1024 * 1024) {
          settled = true
          raw = ''
          reject(new PriceError('bad_args', '请求体过大', '单次请求不能超过 1MB。'))
          req.resume()
        }
      })
      req.on('end', () => {
        if (settled) return
        settled = true
        if (!raw.trim()) return resolve({})
        try {
          resolve(JSON.parse(raw))
        } catch {
          reject(new PriceError('bad_args', '请求体不是合法 JSON', '请刷新页面后重试。'))
        }
      })
      req.on('error', (error) => {
        if (settled) return
        settled = true
        reject(error)
      })
    })

  const route = (handler) => async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1')
      const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname
      const method = (req.method || 'GET').toUpperCase()
      if (method === 'POST') {
        const contentType = String(req.headers['content-type'] || '').toLowerCase()
        if (!contentType.includes('application/json')) {
          throw new PriceError('unsupported_media_type', '请求体需要 application/json。', '面板会自动使用 JSON。')
        }
      }
      await handler({ method, pathname, url, req, res })
    } catch (error) {
      log(ctx, 'warn', `HTTP 处理失败：${error && error.message ? error.message : error}`)
      fail(res, error)
    }
  }

  ctx.effect(() =>
    web.register({
      kind: 'prefix',
      path: ROUTE_PREFIX,
      handler: route(async ({ method, pathname, req, res }) => {
        if (method === 'GET' && pathname === `${ROUTE_PREFIX}/state`) {
          return sendJson(res, describeState())
        }
        if (method === 'POST' && pathname === `${ROUTE_PREFIX}/update`) {
          const body = await readBody(req)
          const patch = isObject(body.data) ? body.data : body.patch && isObject(body.patch) ? body.patch : body
          const result = updatePrice({ id: textOf(body.id) || textOf(body.name), ...patch })
          return sendJson(res, {
            ok: true,
            model: result.model,
            before: result.before,
            changed: result.changed,
            state: describeState(),
          })
        }
        if (method === 'POST' && pathname === `${ROUTE_PREFIX}/add`) {
          const body = await readBody(req)
          const input = isObject(body.model) ? body.model : body
          const result = addModel(input)
          return sendJson(res, { ok: true, model: result.model, state: describeState() })
        }
        if (method === 'POST' && pathname === `${ROUTE_PREFIX}/delete`) {
          const body = await readBody(req)
          const result = deleteModel(textOf(body.id) || textOf(body.name))
          return sendJson(res, { ok: true, deleted: result.deleted, state: describeState() })
        }
        if (method === 'POST' && pathname === `${ROUTE_PREFIX}/snapshot`) {
          const saved = takeSnapshot()
          return sendJson(res, { ok: true, date: todayKey(), count: saved.models.length, state: describeState() })
        }
        return sendJson(res, { ok: false, error: 'not_found', message: `未知路由 ${method} ${pathname}` }, 404)
      }),
    }),
  )
  return true
}

// ------------------------------------------------------------------ 插件入口
export function apply(ctx) {
  const outputSchema = {
    schema: { type: 'object', additionalProperties: true },
    render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
  }

  ctx.effect(() =>
    ctx.tools.register({
      name: 'model_price',
      description:
        '国内大模型价目工作台（本机持久保存，数据来自各厂商官网刊例价）。' +
        '用户问「哪家模型便宜 / 该选哪个 / 每天要花多少钱 / 视觉模型比价」时，用 action="compare" 并传入自己的日用量（inputTokens、outputTokens、images、tokensPerImage），' +
        '它会按日成本升序返回带排名的结果；不传用量就按默认（200 万输入 + 50 万输出 + 2000 张图）算，回答时要说明这个假设。' +
        '单模型算钱用 action="cost"；查某个模型的涨跌用 action="history"；' +
        '用户报出新价格或要改价用 action="update"（id + inPrice/outPrice/cachePrice），会自动记当日快照；新增/删除用 add / delete；记录当天快照用 snapshot；官网来源用 sources。' +
        '价格是刊例价，存在阶梯、缓存、时段与折扣口径差异：回答要带上这些口径和来源链接，不要把价目值当成已确认的成交价；价目里没有的模型直接说没有，不要编造。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['compare', 'list', 'cost', 'update', 'add', 'delete', 'snapshot', 'history', 'sources', 'stats'],
            description:
              'compare 按日成本比价（默认动作）；list 同 compare；cost 单模型算日成本；update 改价；add 新增模型；delete 移除；snapshot 记录今日快照；history 价格走势；sources 官网来源；stats 价目概况。',
          },
          id: { type: 'string', description: '模型 id 或模型名，例如 "deepseek-flash"、"qwen3-vl-plus"。' },
          name: { type: 'string', description: '同上，按模型名精确/模糊匹配（与 id 二选一）。' },
          inputTokens: { type: 'number', description: '每天输入 token 数，默认 2000000。' },
          outputTokens: { type: 'number', description: '每天输出 token 数，默认 500000。' },
          images: { type: 'number', description: '每天处理的图片张数，默认 2000（只对能看图的模型计入）。' },
          tokensPerImage: { type: 'number', description: '每张图折算多少 token，默认 1500。' },
          kind: { type: 'string', enum: KINDS, description: '只比某类：text 文本 / vision 视觉专用。' },
          vendor: {
            type: 'string',
            description: '比价时只比某一家，例如 "豆包"、"智谱 GLM"；add 时作为新模型的厂商名（必填）。',
          },
          query: { type: 'string', description: '在模型名、厂商、备注里搜索。' },
          limit: { type: 'number', description: '最多返回多少条，默认全部。' },
          inPrice: { type: 'number', description: '输入单价（元/百万 tokens），update / add 用。' },
          outPrice: { type: 'number', description: '输出单价（元/百万 tokens），update / add 用。' },
          cachePrice: { type: 'number', description: '缓存命中输入单价，update / add 用；传 0 或省略表示无缓存价。' },
          context: { type: 'string', description: '上下文长度描述，例如 "1M"、"128K"。' },
          tier: { type: 'string', description: '定位，例如 "旗舰"、"轻量"。' },
          capability: {
            type: 'string',
            enum: CAPABILITIES,
            description: '能力：text 只能文字；vision 视觉专用；both 原生多模态（看图与文本同价）。add 时建议填。',
          },
          note: { type: 'string', description: '备注：阶梯、时段、折扣等口径。' },
          sourceUrl: { type: 'string', description: '价格来源链接（一般是厂商官网定价页）。' },
          data: {
            type: 'object',
            additionalProperties: true,
            description: 'update 时可把所有改动放进 data，等价于平铺字段。',
          },
        },
        required: ['action'],
        additionalProperties: false,
      },
      output: outputSchema,
      timeoutMs: 30000,
      isConcurrencySafe: () => false,
      async execute(args) {
        try {
          return await runAction(args)
        } catch (error) {
          return failure(error)
        }
      },
    }),
  )

  const systemPrompt = ctx.get('systemPrompt')
  if (systemPrompt && typeof systemPrompt.section === 'function') {
    ctx.effect(() => systemPrompt.section({ name: 'model-price-board', order: 865, text: SYSTEM_PROMPT_TEXT }))
  } else {
    log(ctx, 'warn', 'systemPrompt 服务不可用：不会提示 Agent 主动查价（工具本身不受影响）')
  }

  if (typeof ctx.provide === 'function') {
    ctx.effect(() =>
      ctx.provide('modelPriceBoard', {
        version: PLUGIN_VERSION,
        state: (options) => describeState(options),
        compare: (options) => compareBoard(options || {}),
        cost: (ref, usage) => {
          const model = findModel(readBoard(), ref)
          return { model: presentModel(model), dailyCost: dailyCost(model, usage) }
        },
        update: (ref, patch) => updatePrice({ id: ref, ...(patch || {}) }),
        add: (input) => addModel(input || {}),
        remove: (ref) => deleteModel(ref),
        snapshot: () => takeSnapshot(),
        history: (ref) => historyOf(ref),
        sources: () => VENDOR_SOURCES,
        dataFile: DATA_FILE,
      }),
    )
  }

  // webServer 由其他行提供，激活顺序不保证：拿不到就短暂重试。
  const webState = { registered: false, attempts: 0, error: '', timer: null }
  const registerWebRoutes = () => {
    webState.attempts += 1
    if (webState.registered) return true
    try {
      if (!mountWebRoutes(ctx)) {
        webState.error = 'webServer 服务尚不可用'
        return false
      }
      webState.registered = true
      webState.error = ''
      log(ctx, 'info', `已挂载 ${ROUTE_PREFIX} 路由（第 ${webState.attempts} 次尝试）`)
      return true
    } catch (error) {
      webState.error = String(error && error.message ? error.message : error)
      log(ctx, 'warn', `挂载 ${ROUTE_PREFIX} 路由失败（第 ${webState.attempts} 次）：${webState.error}`)
      return false
    }
  }
  const scheduleWebRetry = () => {
    if (webState.registered || webState.timer) return
    if (webState.attempts >= 40) {
      log(ctx, 'warn', `webServer 重试 ${webState.attempts} 次仍不可用，面板接口未启用：${webState.error || '未知原因'}（Agent 工具不受影响）`)
      return
    }
    webState.timer = setTimeout(() => {
      webState.timer = null
      if (webState.registered) return
      if (registerWebRoutes()) return
      scheduleWebRetry()
    }, 500)
    webState.timer.unref?.()
  }
  if (!registerWebRoutes()) scheduleWebRetry()
  ctx.effect(() => () => {
    if (webState.timer) {
      clearTimeout(webState.timer)
      webState.timer = null
    }
  })

  log(ctx, 'info', `已加载 v${PLUGIN_VERSION}`)
}
