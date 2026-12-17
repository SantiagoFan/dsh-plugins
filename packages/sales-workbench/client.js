/**
 * Client half of @mindlink-ai/dsh-sales-workbench（市场线索面板）。
 *
 * 左侧边栏注册「市场线索」入口（sidebar.panellist），主面板挂同名页面
 * （main，key 必须与侧边栏 id 一致）：
 *
 *   GET  /data-collector/state                 全部配置 + 统计 + 上次运行
 *   POST /data-collector/topics/save|delete    采集主题
 *   POST /data-collector/channels/save|delete  采集渠道
 *   POST /data-collector/channels/test         试抓一个渠道
 *   POST /data-collector/schedule              定时任务
 *   POST /data-collector/scope                 采集范围（地区）
 *   POST /data-collector/run                   立刻采集
 *   GET  /data-collector/results              线索（分页/检索/筛选）
 *   GET  /data-collector/results/export       导出 Excel（xlsx）
 *   POST /data-collector/results/clear        清空线索
 *   POST /data-collector/results/delete       删除单条线索
 *
 * 面板只通过同源 HTTP 路由与 Host 通信，不依赖 @deepseek-ai 任何 Client 包。
 *
 * 视觉：按《Design System: 思链科技 MindLink v2.0》落地——
 *   - 单一品牌色 #3662EC，只用于交互元素；语义色只表达状态
 *   - 三层背景：页面 #F7F9FD / 卡片 #FFFFFF / 品牌区 #F5F8FF
 *   - Noto Sans SC（中文）+ Inter（英文 / 数字，tabular-nums）
 *   - 圆角 4/8/12/999；微蓝单层阴影；内联 SVG 图标（2px 描边，16/20/24）
 *   - 200ms ease-out 默认节奏；120ms 交互；320ms 模态；尊重 prefers-reduced-motion
 *   - 无左侧装饰色条、无 emoji 功能图标、无 9/10/11px 字号、无 native select
 *
 * 布局：DSH 主面板容器是 overflow:hidden 的 flex 列，面板自己撑满并内部滚动——
 * 外层 flex:1 + min-height:0 + overflow:hidden，内层 overflow:auto；
 * 顶部 64px 信息条固定；页签在滚动容器内吸顶。
 *
 * 只改视觉与交互反馈；Host 路由、数据流、业务逻辑与文案含义保持不变。
 */
window.__ModuleLoader__.load({
  id: '@mindlink-ai/dsh-sales-workbench',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    // ------------------------------------------------------------------ 常量
    const CHANNEL_TYPES = [
      { key: 'rss', label: 'RSS / Atom', hint: '订阅源地址，例如网站底部的 feed 链接' },
      { key: 'json', label: 'JSON 接口', hint: '返回 JSON 的开放接口；可指定数组路径与字段映射' },
      { key: 'html', label: '网页列表', hint: '普通网页里的链接列表；建议填「链接过滤」缩小范围' },
      { key: 'search', label: '网页搜索', hint: '用关键词搜最新结果，不需要 URL' },
    ]

    const TAB_IDS = ['overview', 'topics', 'channels', 'schedule', 'results', 'crm']

    // ------------------------------------------------------------------ 工具
    const msg = (error) => String((error && error.message) || error || '未知错误')
    const errText = (error) => (error && error.hint ? `${msg(error)}（${error.hint}）` : msg(error))

    const getJson = async (path) => {
      const response = await fetch(path, { headers: { accept: 'application/json' } })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data || data.ok === false) {
        const error = new Error((data && data.message) || `HTTP ${response.status}`)
        if (data && data.hint) error.hint = data.hint
        throw error
      }
      return data
    }
    const postJson = async (path, body) => {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body === undefined ? {} : body),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data || data.ok === false) {
        const error = new Error((data && data.message) || `HTTP ${response.status}`)
        if (data && data.hint) error.hint = data.hint
        throw error
      }
      return data
    }

    const fmtDateTime = (value) => {
      const text = String(value || '').trim()
      if (!text) return ''
      const date = new Date(text)
      if (Number.isNaN(date.getTime())) return text
      const pad = (n) => String(n).padStart(2, '0')
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }
    const fmtDay = (value) => {
      const text = String(value || '').trim()
      if (!text) return ''
      const date = new Date(text)
      if (Number.isNaN(date.getTime())) return text
      return `${date.getMonth() + 1}月${date.getDate()}日`
    }
    const hostOf = (url) => {
      const text = String(url || '')
      try {
        return new URL(text).host
      } catch {
        return text
      }
    }
    const downloadFile = (url) => {
      if (typeof document === 'undefined') return
      const link = document.createElement('a')
      link.href = url
      link.rel = 'noreferrer'
      link.click()
    }

    const emptyTopicForm = () => ({ id: '', name: '', keywords: '', channelIds: [], notes: '', enabled: true })
    const topicFormOf = (topic) => ({
      id: topic ? topic.id : '',
      name: topic ? topic.name : '',
      keywords: topic ? (Array.isArray(topic.keywords) ? topic.keywords.join('、') : String(topic.keywords || '')) : '',
      channelIds: topic && Array.isArray(topic.channelIds) ? [...topic.channelIds] : [],
      notes: topic ? topic.notes || '' : '',
      enabled: topic ? Boolean(topic.enabled) : true,
    })

    const emptyChannelForm = () => ({
      id: '',
      name: '',
      type: 'rss',
      url: '',
      query: '',
      itemPath: '',
      fieldTitle: '',
      fieldLink: '',
      fieldDate: '',
      fieldSummary: '',
      fieldCompany: '',
      fieldContact: '',
      fieldPhone: '',
      fieldRegion: '',
      linkTemplate: '',
      linkPattern: '',
      followDetail: true,
      detailLimit: 5,
      region: '',
      limit: 30,
      enabled: true,
      note: '',
    })
    const channelFormOf = (channel) => {
      const next = emptyChannelForm()
      if (!channel) return next
      for (const key of Object.keys(next)) {
        if (channel[key] !== undefined && channel[key] !== null) next[key] = key === 'followDetail' ? channel[key] !== false : String(channel[key])
      }
      next.followDetail = channel.followDetail !== false
      next.detailLimit = channel.detailLimit === undefined ? 5 : Number(channel.detailLimit) || 0
      next.limit = Number(channel.limit) || 30
      next.enabled = channel.enabled !== false
      if (!CHANNEL_TYPES.some((item) => item.key === next.type)) next.type = 'rss'
      return next
    }

    const scheduleDraftOf = (schedule) => ({
      enabled: schedule ? schedule.enabled !== false : true,
      time: (schedule && schedule.time) || '07:30',
      timeZone: (schedule && schedule.timeZone) || 'Asia/Shanghai',
      catchUp: schedule ? schedule.catchUp !== false : true,
      retainDays: String((schedule && schedule.retainDays) || 30),
      maxItemsPerRun: String((schedule && schedule.maxItemsPerRun) || 200),
    })

    const scopeDraftOf = (scope) => ({
      regions: scope && Array.isArray(scope.regions) ? [...scope.regions] : ['内蒙古'],
      input: '',
      unknown: (scope && scope.unknown) || 'smart',
    })

    const REGION_QUICK = ['呼和浩特市', '包头市', '鄂尔多斯市', '赤峰市', '通辽市', '锡林郭勒盟', '乌兰察布市', '巴彦淖尔市', '呼伦贝尔市', '兴安盟', '乌海市', '阿拉善盟']

    const CHANNEL_PRESETS = [
      {
        name: '中国政府采购网·地方公告',
        type: 'html',
        url: 'http://www.ccgp.gov.cn/cggg/dfgg/',
        linkPattern: 't\\d{8}_\\d+\\.htm',
        detailLimit: 5,
        limit: 20,
        note: '全国政府采购公告（含内蒙古），中国政府采购网是服务端渲染，已验证可采集',
      },
      {
        name: '中国政府采购网·中央公告',
        type: 'html',
        url: 'http://www.ccgp.gov.cn/cggg/zygg/',
        linkPattern: 't\\d{8}_\\d+\\.htm',
        detailLimit: 5,
        limit: 20,
        note: '中央单位/部委采购公告，含消防救援、应急类项目',
      },
      {
        name: '内蒙古政府采购（搜索）',
        type: 'search',
        query: '内蒙古 政府采购 应急演练 招标公告',
        limit: 10,
        detailLimit: 4,
        note: '覆盖 JS 渲染的政府采购云平台',
      },
      {
        name: '内蒙古消防维保（搜索）',
        type: 'search',
        query: '内蒙古 消防 维保 采购 招标',
        limit: 10,
        detailLimit: 4,
        note: '消防维保/消防设施采购，常有联系人和电话',
      },
      {
        name: '内蒙古公共资源交易（搜索）',
        type: 'search',
        query: '内蒙古 公共资源交易 招标公告 演练',
        limit: 10,
        detailLimit: 4,
        note: '覆盖内蒙古及各盟市公共资源交易中心',
      },
      {
        name: '内蒙古应急预案（搜索）',
        type: 'search',
        query: '内蒙古 应急预案 编制 采购',
        limit: 10,
        detailLimit: 4,
        note: '预案编制/修订类服务采购',
      },
      {
        name: '内蒙古演练培训（搜索）',
        type: 'search',
        query: '内蒙古 应急演练 培训 服务 采购',
        limit: 10,
        detailLimit: 4,
        note: '演练/培训服务采购，最贴近演练业务',
      },
      {
        name: '演练服务商（搜索）',
        type: 'search',
        query: '内蒙古 应急演练服务 公司 联系电话',
        limit: 10,
        detailLimit: 3,
        note: '直接找提供应急演练服务的公司（主要客户），常带电话',
      },
      {
        name: '演练服务中标（搜索）',
        type: 'search',
        query: '内蒙古 应急演练 中标 结果公告 供应商',
        limit: 10,
        detailLimit: 4,
        note: '中标公告里的「中标供应商」就是做演练服务的公司，会被识别为服务商线索',
      },
      {
        name: '安全技术咨询（搜索）',
        type: 'search',
        query: '内蒙古 消防技术服务机构 安全评价 演练',
        limit: 10,
        detailLimit: 3,
        note: '安全评价/消防技术咨询机构，演练服务的外包方',
      },
      {
        name: '消防培训机构（搜索）',
        type: 'search',
        query: '内蒙古 消防培训 机构 演练 公司',
        limit: 10,
        detailLimit: 3,
        note: '消防培训机构/宣传中心，需要演练系统做培训演示',
      },
      {
        name: '应急预案编制公司（搜索）',
        type: 'search',
        query: '内蒙古 应急预案编制 公司 技术服务',
        limit: 10,
        detailLimit: 3,
        note: '预案编制/安全技术服务公司，演练是它们的配套业务',
      },
      {
        name: '内蒙古安责险·技术服务机构（API）',
        type: 'json',
        url: 'https://www.nmganzx.com/prod-api/anonymity/organization/list/page?pageNum=1&pageSize=50',
        itemPath: 'rows',
        fieldCompany: 'orgName',
        fieldContact: 'contactPerson',
        fieldPhone: 'contactPhone',
        fieldRegion: 'provinceCityArea',
        followDetail: false,
        limit: 50,
        note: '安责险平台入驻的安全技术服务机构名录，直接带联系人和电话（主要客户）',
      },
      {
        name: '内蒙古安责险·保险机构（API）',
        type: 'json',
        url: 'https://www.nmganzx.com/prod-api/anonymity/insurance/list/page?pageNum=1&pageSize=50',
        itemPath: 'rows',
        fieldCompany: 'companyName',
        fieldContact: 'contactPerson',
        fieldPhone: 'contactPhone',
        fieldRegion: 'provinceCityArea',
        followDetail: false,
        limit: 50,
        note: '安责险承保机构名录，是演练服务的渠道合作方',
      },
      {
        name: '内蒙古公共资源交易平台（API）',
        type: 'json',
        url: 'https://ggzyjy.nmg.gov.cn/trssearch/openSearch/searchPublishResource?noticeName={query}&pageSize=20&pageNum=1&regionCode=150000',
        query: '应急演练',
        itemPath: 'data.data',
        fieldTitle: 'noticeName',
        linkTemplate: 'https://ggzyjy.nmg.gov.cn/jyxx/index_39.html?id={sourceDataKey}',
        followDetail: false,
        limit: 20,
        note: '自治区公共资源交易平台官方接口（结构化 JSON），regionCode 可换盟市码：150100 呼和浩特、150200 包头、150600 鄂尔多斯',
      },
    ]

    // ------------------------------------------------------------------ 设计 Token
    // MindLink v2.0：作用域限定在 .sw-root，不污染宿主 DSH 页面。
    const CSS = `
.sw-root {
  --du-brand: #3662EC;
  --du-brand-press: #2753D9;
  --du-brand-hover: #4A74F0;
  --du-brand-disable: #ADBDED;
  --du-brand-bg: #EAEFFD;
  --du-brand-tint: #F5F8FF;
  --du-brand-deep: #0A34AA;
  --du-success: #2DAC0C;
  --du-success-bg: #EFFFEB;
  --du-danger: #FF4245;
  --du-danger-press: #E3272A;
  --du-danger-hover: #FF6B6E;
  --du-danger-bg: #FFF2F2;
  --du-line-danger: #FCCACB;
  --du-warning: #FF8F1F;
  --du-warning-bg: #FFF7F0;
  --du-text-1: #0F1B3C;
  --du-text-2: #3A4868;
  --du-text-3: #6B7A9C;
  --du-text-4: #9BA7C3;
  --du-text-5: #C8D0E0;
  --du-page-bg: #F7F9FD;
  --du-card-bg: #FFFFFF;
  --du-line: #E5EBF5;
  --du-line-soft: #EEF2FA;
  --du-line-brand: #D5DFFA;
  --du-sh-sm: 0 1px 2px rgba(15,27,60,.04), 0 1px 3px rgba(15,27,60,.06);
  --du-sh: 0 4px 12px rgba(15,27,60,.06), 0 2px 4px rgba(15,27,60,.04);
  --du-sh-lg: 0 12px 32px rgba(15,27,60,.08), 0 4px 12px rgba(15,27,60,.04);
  --du-sh-xl: 0 24px 56px rgba(15,27,60,.14), 0 10px 24px rgba(15,27,60,.08);
  --du-sh-focus: 0 0 0 3px rgba(54,98,236,.15);
  --du-font-zh: "Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  --du-font-en: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI";
  --du-font-mono: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "SF Mono", ui-monospace, Menlo, monospace;
  --du-dur-fast: 120ms;
  --du-dur-normal: 200ms;
  --du-dur-slow: 320ms;
  --du-ease-default: cubic-bezier(0.4, 0, 0.2, 1);
  --du-ease-out: cubic-bezier(0.16, 1, 0.3, 1);
  --du-ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);

  position: relative;
  box-sizing: border-box;
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--du-page-bg);
  color: var(--du-text-1);
  font-family: var(--du-font-en), var(--du-font-zh);
  font-size: 14px;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
  text-align: left;
}
.sw-root *, .sw-root *::before, .sw-root *::after { box-sizing: border-box; }
.sw-root button, .sw-root input, .sw-root textarea { font-family: inherit; }
.sw-root button { text-align: inherit; }
.sw-root ::selection { background: #D5DFFA; color: #0F1B3C; }
.sw-root ::-webkit-scrollbar { width: 10px; height: 10px; }
.sw-root ::-webkit-scrollbar-track { background: transparent; }
.sw-root ::-webkit-scrollbar-thumb { background: #D5DFFA; border: 2px solid transparent; background-clip: content-box; border-radius: 999px; }
.sw-root ::-webkit-scrollbar-thumb:hover { background: #ADBDED; border: 2px solid transparent; background-clip: content-box; }
.sw-root [hidden] { display: none !important; }
.sw-root input::placeholder, .sw-root textarea::placeholder { color: var(--du-text-4); opacity: 1; }
.sw-root .sw-mono, .sw-root .sw-num { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; }
.sw-root .sw-flex-1 { flex: 1 1 auto; }
.sw-root .sw-mt-8 { margin-top: 8px; }
.sw-root .sw-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }

/* ---------- Top bar (64px) ---------- */
.sw-root .sw-topbar { flex: none; height: 64px; background: var(--du-card-bg); border-bottom: 1px solid var(--du-line); display: flex; align-items: center; padding: 0 32px; }
.sw-root .sw-topbar-inner { width: 100%; max-width: 1440px; margin: 0 auto; display: flex; align-items: center; gap: 12px; min-width: 0; }
.sw-root .sw-brandmark { width: 32px; height: 32px; border-radius: 8px; background: var(--du-brand); color: #fff; display: inline-flex; align-items: center; justify-content: center; flex: none; box-shadow: var(--du-sh-sm); }
.sw-root .sw-breadcrumb { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--du-text-3); min-width: 0; white-space: nowrap; }
.sw-root .sw-breadcrumb svg { color: var(--du-text-4); }
.sw-root .sw-breadcrumb-current { color: var(--du-text-2); font-weight: 500; }
.sw-root .sw-scope-chip { display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 10px; border-radius: 999px; background: var(--du-brand-bg); color: var(--du-brand); font-size: 12px; font-weight: 500; line-height: 1; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.sw-root .sw-scope-chip svg { color: var(--du-brand); flex: none; }

/* ---------- Scroll & page ---------- */
.sw-root .sw-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; scrollbar-gutter: stable; }
.sw-root .sw-page { width: 100%; max-width: 1440px; margin: 0 auto; padding: 28px 32px 40px; }

/* ---------- Hero ---------- */
.sw-root .sw-hero { margin-bottom: 20px; animation: sw-rise var(--du-dur-normal) var(--du-ease-out) both; }
.sw-root .sw-h1 { margin: 0; font-family: var(--du-font-zh); font-size: 32px; font-weight: 600; line-height: 1.25; letter-spacing: -.005em; color: var(--du-text-1); }
.sw-root .sw-sub { margin: 8px 0 0; max-width: 880px; font-size: 14px; line-height: 1.6; color: var(--du-text-2); }

/* ---------- Tabs ---------- */
.sw-root .sw-tabs-wrap { position: sticky; top: 0; z-index: 20; background: var(--du-page-bg); border-bottom: 1px solid var(--du-line); margin-bottom: 18px; }
.sw-root .sw-tabs { position: relative; display: flex; align-items: flex-end; gap: 28px; overflow-x: auto; scrollbar-width: none; }
.sw-root .sw-tabs::-webkit-scrollbar { display: none; }
.sw-root .sw-tab { position: relative; display: inline-flex; align-items: center; gap: 7px; height: 46px; padding: 0 1px; border: none; background: transparent; color: var(--du-text-3); font-size: 14px; font-weight: 400; line-height: 1; cursor: pointer; white-space: nowrap; transition: color var(--du-dur-fast) var(--du-ease-default); }
.sw-root .sw-tab:hover { color: var(--du-text-1); }
.sw-root .sw-tab.is-active { color: var(--du-brand); font-weight: 600; }
.sw-root .sw-tab:focus-visible { outline: none; box-shadow: var(--du-sh-focus); border-radius: 6px; }
.sw-root .sw-tab-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: var(--du-brand-bg); color: var(--du-brand); font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; font-weight: 500; line-height: 1; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.sw-root .sw-tab.is-active .sw-tab-badge { background: var(--du-brand); color: #fff; }
.sw-root .sw-tab-indicator { position: absolute; left: 0; bottom: 0; height: 2px; border-radius: 2px 2px 0 0; background: var(--du-brand); transition: transform var(--du-dur-normal) var(--du-ease-default), width var(--du-dur-normal) var(--du-ease-default); pointer-events: none; }
.sw-root .sw-panel { animation: sw-fade var(--du-dur-normal) var(--du-ease-out) both; }
.sw-root .sw-hint-row { display: flex; align-items: flex-start; gap: 8px; margin-bottom: 14px; font-size: 13px; line-height: 1.6; color: var(--du-text-3); }
.sw-root .sw-hint-row svg { color: var(--du-text-4); margin-top: 3px; flex: none; }

/* ---------- Cards & typography ---------- */
.sw-root .sw-card { background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh); padding: 20px 22px; min-width: 0; }
.sw-root .sw-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
.sw-root .sw-card-heading { min-width: 0; flex: 1 1 240px; }
.sw-root .sw-card-title { margin: 0; font-family: var(--du-font-zh); font-size: 16px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.sw-root .sw-card-title--lg { font-size: 18px; }
.sw-root .sw-card-sub { margin: 4px 0 0; font-size: 12px; line-height: 1.6; color: var(--du-text-3); }
.sw-root .sw-stack { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.sw-root .sw-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
.sw-root .sw-muted { font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.sw-root .sw-note { display: flex; align-items: flex-start; gap: 8px; margin-top: 14px; padding: 10px 12px; border-radius: 8px; background: var(--du-page-bg); font-size: 12px; line-height: 1.6; color: var(--du-text-3); }
.sw-root .sw-note svg { color: var(--du-text-4); margin-top: 3px; flex: none; }

/* ---------- Tags & chips ---------- */
.sw-root .sw-tag { display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px; border-radius: 4px; font-size: 12px; font-weight: 500; line-height: 1; white-space: nowrap; max-width: 100%; }
.sw-root .sw-tag svg { flex: none; }
.sw-root .sw-tag--brand { color: var(--du-brand); background: var(--du-brand-bg); }
.sw-root .sw-tag--success { color: var(--du-success); background: var(--du-success-bg); }
.sw-root .sw-tag--warning { color: var(--du-warning); background: var(--du-warning-bg); }
.sw-root .sw-tag--danger { color: var(--du-danger); background: var(--du-danger-bg); }
.sw-root .sw-tag--neutral { color: var(--du-text-3); background: var(--du-page-bg); }
.sw-root .sw-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: none; }
.sw-root .sw-status-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--du-text-4); flex: none; }
.sw-root .sw-status-dot--brand { background: var(--du-brand); }
.sw-root .sw-status-dot--success { background: var(--du-success); }
.sw-root .sw-status-dot--warning { background: var(--du-warning); }
.sw-root .sw-status-dot--danger { background: var(--du-danger); }
.sw-root .sw-chip { display: inline-flex; align-items: center; justify-content: center; gap: 5px; height: 32px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--du-line); background: #fff; color: var(--du-text-3); font-size: 12px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer; transition: background-color var(--du-dur-fast) var(--du-ease-default), border-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default), transform var(--du-dur-fast) var(--du-ease-default); }
.sw-root .sw-chip:hover { border-color: var(--du-line-brand); color: var(--du-brand); background: var(--du-brand-tint); }
.sw-root .sw-chip:active { transform: scale(.97); }
.sw-root .sw-chip:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.sw-root .sw-chip.is-active { background: var(--du-brand-bg); color: var(--du-brand); border-color: var(--du-brand); font-weight: 600; }
.sw-root .sw-chip:disabled { opacity: .55; cursor: not-allowed; }
.sw-root .sw-chip:disabled:hover { background: #fff; color: var(--du-text-3); border-color: var(--du-line); }
.sw-root .sw-chip--dashed { border-style: dashed; color: var(--du-text-2); }
.sw-root .sw-chip--dashed:hover { border-style: dashed; }
.sw-root .sw-chips { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }

/* ---------- Buttons ---------- */
.sw-root .sw-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 36px; padding: 0 16px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--du-text-2); font-size: 13px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer; user-select: none; transition: background-color var(--du-dur-fast) var(--du-ease-default), border-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default), transform var(--du-dur-fast) var(--du-ease-default); }
.sw-root .sw-btn--sm { height: 32px; padding: 0 12px; font-size: 12px; }
.sw-root .sw-btn--block { width: 100%; }
.sw-root .sw-btn:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.sw-root .sw-btn--primary { background: var(--du-brand); border-color: var(--du-brand); color: #fff; }
.sw-root .sw-btn--primary:hover:not(:disabled) { background: var(--du-brand-hover); border-color: var(--du-brand-hover); box-shadow: 0 6px 16px rgba(54,98,236,.28); transform: translateY(-1px); }
.sw-root .sw-btn--primary:active:not(:disabled) { background: var(--du-brand-press); border-color: var(--du-brand-press); box-shadow: none; transform: translateY(0); }
.sw-root .sw-btn--primary:disabled { background: var(--du-brand-disable); border-color: var(--du-brand-disable); color: #fff; opacity: .7; cursor: not-allowed; }
.sw-root .sw-btn--secondary { background: #fff; border-color: var(--du-brand); color: var(--du-brand); }
.sw-root .sw-btn--secondary:hover:not(:disabled) { background: var(--du-brand-bg); }
.sw-root .sw-btn--secondary:active:not(:disabled) { background: var(--du-brand-bg); transform: scale(.97); }
.sw-root .sw-btn--secondary:disabled { color: var(--du-brand-disable); border-color: var(--du-line); background: #fff; opacity: .7; cursor: not-allowed; }
.sw-root .sw-btn--ghost { background: transparent; border-color: transparent; color: var(--du-text-2); }
.sw-root .sw-btn--ghost:hover:not(:disabled) { background: var(--du-brand-tint); color: var(--du-brand); }
.sw-root .sw-btn--ghost:active:not(:disabled) { background: var(--du-brand-bg); transform: scale(.97); }
.sw-root .sw-btn--ghost:disabled { color: var(--du-text-4); opacity: .7; cursor: not-allowed; }
.sw-root .sw-btn--danger-ghost { background: #fff; border-color: var(--du-line-danger); color: var(--du-danger); }
.sw-root .sw-btn--danger-ghost:hover:not(:disabled) { background: var(--du-danger-bg); }
.sw-root .sw-btn--danger-ghost:active:not(:disabled) { background: var(--du-danger-bg); transform: scale(.97); }
.sw-root .sw-btn--danger-ghost:disabled { color: var(--du-text-4); border-color: var(--du-line); opacity: .7; cursor: not-allowed; }
.sw-root .sw-btn--danger { background: var(--du-danger); border-color: var(--du-danger); color: #fff; }
.sw-root .sw-btn--danger:hover:not(:disabled) { background: var(--du-danger-hover); border-color: var(--du-danger-hover); box-shadow: 0 6px 16px rgba(255,66,69,.28); transform: translateY(-1px); }
.sw-root .sw-btn--danger:active:not(:disabled) { background: var(--du-danger-press); border-color: var(--du-danger-press); box-shadow: none; transform: translateY(0); }
.sw-root .sw-btn--danger:disabled { opacity: .7; cursor: not-allowed; }
.sw-root .sw-spinner { width: 14px; height: 14px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; display: inline-block; flex: none; animation: sw-spin .8s linear infinite; }
.sw-root .sw-spinner--brand { color: var(--du-brand); }
.sw-root .sw-icon-btn { width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center; border: none; border-radius: 6px; background: transparent; color: var(--du-text-3); cursor: pointer; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); flex: none; }
.sw-root .sw-icon-btn:hover { background: var(--du-brand-tint); color: var(--du-brand); }
.sw-root .sw-icon-btn:active { background: var(--du-brand-bg); }
.sw-root .sw-icon-btn:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }

/* ---------- Alerts ---------- */
.sw-root .sw-alert { display: flex; align-items: flex-start; gap: 9px; padding: 12px 14px; border-radius: 10px; font-size: 13px; line-height: 1.6; color: var(--du-text-1); word-break: break-word; margin-bottom: 14px; animation: sw-rise var(--du-dur-normal) var(--du-ease-out) both; }
.sw-root .sw-alert > svg { margin-top: 2px; flex: none; }
.sw-root .sw-alert-body { flex: 1 1 auto; min-width: 0; }
.sw-root .sw-alert--info { background: var(--du-brand-bg); }
.sw-root .sw-alert--info > svg { color: var(--du-brand); }
.sw-root .sw-alert--success { background: var(--du-success-bg); }
.sw-root .sw-alert--success > svg { color: var(--du-success); }
.sw-root .sw-alert--danger { background: var(--du-danger-bg); }
.sw-root .sw-alert--danger > svg { color: var(--du-danger); }
.sw-root .sw-alert--warning { background: var(--du-warning-bg); }
.sw-root .sw-alert--warning > svg { color: var(--du-warning); }

/* ---------- Empty state ---------- */
.sw-root .sw-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 48px 24px; }
.sw-root .sw-empty-icon { width: 72px; height: 72px; border-radius: 16px; display: flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); margin-bottom: 12px; }
.sw-root .sw-empty-icon.is-warning { background: var(--du-warning-bg); color: var(--du-warning); }
.sw-root .sw-empty-icon.is-danger { background: var(--du-danger-bg); color: var(--du-danger); }
.sw-root .sw-empty-icon.is-neutral { background: var(--du-page-bg); color: var(--du-text-3); }
.sw-root .sw-empty-title { font-size: 16px; font-weight: 600; line-height: 1.5; color: var(--du-text-1); }
.sw-root .sw-empty-desc { margin-top: 8px; max-width: 440px; font-size: 13px; line-height: 1.6; color: var(--du-text-3); }
.sw-root .sw-empty-action { margin-top: 20px; }
.sw-root .sw-state-card { max-width: 640px; margin: 24px auto 0; padding: 24px 24px 20px; }
.sw-root .sw-state-card .sw-empty { padding: 20px 8px 8px; }
.sw-root .sw-error-detail { margin-top: 12px; padding: 10px 12px; border-radius: 8px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); font-size: 12px; line-height: 1.6; color: var(--du-text-3); word-break: break-all; text-align: left; }

/* ---------- Loading skeleton ---------- */
.sw-root .sw-skeleton { display: flex; flex-direction: column; gap: 16px; }
.sw-root .sw-skel { border-radius: 8px; background: linear-gradient(90deg, #EEF2FA 0%, #F7F9FD 40%, #EEF2FA 80%); background-size: 800px 100%; animation: sw-shimmer 1.4s linear infinite; }
.sw-root .sw-skel-h1 { width: 260px; max-width: 60%; height: 36px; border-radius: 10px; margin-top: 4px; }
.sw-root .sw-skel-sub { width: min(680px, 85%); height: 16px; }
.sw-root .sw-skel-tabs { display: flex; align-items: flex-end; gap: 28px; height: 46px; border-bottom: 1px solid var(--du-line); }
.sw-root .sw-skel-tab { width: 72px; height: 16px; margin-bottom: 14px; }
.sw-root .sw-skel-kpi { height: 120px; border-radius: 12px; }
.sw-root .sw-skel-block { height: 280px; border-radius: 12px; }

/* ---------- Progress ---------- */
.sw-root .sw-progress-card { padding: 14px 18px; border-radius: 12px; border: 1px solid var(--du-line-brand); background: var(--du-brand-tint); display: flex; flex-direction: column; gap: 8px; }
.sw-root .sw-progress-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.sw-root .sw-progress-title { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: var(--du-brand); }
.sw-root .sw-progress-count { font-size: 12px; color: var(--du-text-3); font-variant-numeric: tabular-nums; }
.sw-root .sw-progress-track { height: 6px; border-radius: 999px; background: var(--du-brand-bg); overflow: hidden; }
.sw-root .sw-progress-fill { height: 100%; border-radius: 999px; background: var(--du-brand); transition: width var(--du-dur-normal) var(--du-ease-out); }
.sw-root .sw-progress-current { font-size: 12px; line-height: 1.5; color: var(--du-text-3); }

/* ---------- Forms ---------- */
.sw-root .sw-input { display: block; width: 100%; height: 36px; padding: 0 12px; border: 1px solid var(--du-line); border-radius: 8px; background: #fff; color: var(--du-text-1); font-size: 13px; line-height: 1.5; outline: none; transition: border-color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default); }
.sw-root .sw-input:hover { border-color: var(--du-text-4); }
.sw-root .sw-input:focus { border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }
.sw-root .sw-input::placeholder { color: var(--du-text-4); opacity: 1; }
.sw-root .sw-input--mono { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; }
.sw-root .sw-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.sw-root .sw-field-label { font-size: 12px; line-height: 1.5; color: var(--du-text-2); font-weight: 500; }
.sw-root .sw-field-hint { font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.sw-root .sw-check { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; line-height: 1.5; color: var(--du-text-2); cursor: pointer; }
.sw-root .sw-check input[type="checkbox"] { width: 16px; height: 16px; margin: 0; accent-color: var(--du-brand); cursor: pointer; flex: none; }
.sw-root .sw-check input[type="checkbox"]:disabled { cursor: not-allowed; opacity: .5; }
.sw-root .sw-check-list { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: 1px solid var(--du-line-soft); border-radius: 8px; background: var(--du-page-bg); max-height: 220px; overflow: auto; }
.sw-root .sw-switch { display: inline-flex; align-items: center; gap: 10px; padding: 0; border: none; background: transparent; color: var(--du-text-1); font-size: 13px; line-height: 1.5; cursor: pointer; text-align: left; }
.sw-root .sw-switch-track { position: relative; width: 36px; height: 20px; border-radius: 999px; background: var(--du-line); transition: background-color var(--du-dur-fast) var(--du-ease-default); flex: none; }
.sw-root .sw-switch-thumb { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: var(--du-sh-sm); transition: transform var(--du-dur-fast) var(--du-ease-default); }
.sw-root .sw-switch.is-on .sw-switch-track { background: var(--du-brand); }
.sw-root .sw-switch.is-on .sw-switch-thumb { transform: translateX(16px); }
.sw-root .sw-switch:hover .sw-switch-track { box-shadow: 0 0 0 3px rgba(54,98,236,.10); }
.sw-root .sw-switch:focus-visible { outline: none; }
.sw-root .sw-switch:focus-visible .sw-switch-track { box-shadow: var(--du-sh-focus); }
.sw-root .sw-switch:active .sw-switch-thumb { transform: scale(.92); }
.sw-root .sw-switch.is-on:active .sw-switch-thumb { transform: translateX(16px) scale(.92); }
.sw-root .sw-switch-list { display: flex; flex-direction: column; gap: 12px; padding: 12px 14px; border: 1px solid var(--du-line-soft); border-radius: 8px; background: var(--du-brand-tint); margin-bottom: 16px; }
.sw-root .sw-form-card { display: flex; flex-direction: column; gap: 14px; }
.sw-root .sw-form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; align-items: start; }
.sw-root .sw-form-grid--4 { grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); }
.sw-root .sw-form-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 2px; }
.sw-root .sw-form-actions .sw-muted { margin-left: 4px; }

/* ---------- Select ---------- */
.sw-root .sw-select { position: relative; display: inline-block; width: 100%; min-width: 0; text-align: left; vertical-align: middle; }
.sw-root .sw-select-trigger { display: flex; align-items: center; gap: 8px; width: 100%; height: 36px; padding: 0 12px; border: 1px solid var(--du-line); border-radius: 8px; background: #fff; color: var(--du-text-1); font-size: 13px; line-height: 1.4; text-align: left; cursor: pointer; outline: none; transition: border-color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default); }
.sw-root .sw-select-trigger:hover { border-color: var(--du-text-4); }
.sw-root .sw-select-trigger:focus-visible, .sw-root .sw-select.is-open .sw-select-trigger { border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }
.sw-root .sw-select-trigger:disabled { background: var(--du-page-bg); color: var(--du-text-4); cursor: not-allowed; }
.sw-root .sw-select-value { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sw-root .sw-select-value.is-placeholder { color: var(--du-text-4); }
.sw-root .sw-select-chevron { flex: none; display: inline-flex; color: var(--du-text-3); transition: transform var(--du-dur-normal) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.sw-root .sw-select.is-open .sw-select-chevron { transform: rotate(180deg); color: var(--du-brand); }
.sw-root .sw-select-panel { position: absolute; top: calc(100% + 4px); left: 0; z-index: 100; min-width: 100%; width: max-content; max-width: min(380px, 80vw); max-height: 240px; overflow-y: auto; padding: 4px; background: #fff; border: 1px solid var(--du-line); border-radius: 8px; box-shadow: var(--du-sh-lg); animation: sw-pop var(--du-dur-fast) var(--du-ease-default) both; }
.sw-root .sw-select-option { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 32px; padding: 6px 8px; border: none; border-radius: 6px; background: transparent; color: var(--du-text-1); font-size: 13px; line-height: 1.4; text-align: left; cursor: pointer; }
.sw-root .sw-select-option > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sw-root .sw-select-option:hover, .sw-root .sw-select-option.is-active { background: var(--du-brand-tint); }
.sw-root .sw-select-option.is-selected { background: var(--du-brand-bg); color: var(--du-brand); font-weight: 500; }
.sw-root .sw-select-option:disabled { color: var(--du-text-4); cursor: not-allowed; }
.sw-root .sw-select-option > svg { flex: none; color: var(--du-brand); }
.sw-root .sw-select-option:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }

/* ---------- KPI ---------- */
.sw-root .sw-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.sw-root .sw-kpis--3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.sw-root .sw-kpi { background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh); padding: 18px 20px; min-width: 0; animation: sw-rise var(--du-dur-normal) var(--du-ease-out) both; }
.sw-root .sw-kpi:nth-child(2) { animation-delay: 40ms; }
.sw-root .sw-kpi:nth-child(3) { animation-delay: 80ms; }
.sw-root .sw-kpi:nth-child(4) { animation-delay: 120ms; }
.sw-root .sw-kpi-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; min-width: 0; }
.sw-root .sw-kpi-icon { width: 32px; height: 32px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); }
.sw-root .sw-kpi-icon.is-success { background: var(--du-success-bg); color: var(--du-success); }
.sw-root .sw-kpi-icon.is-warning { background: var(--du-warning-bg); color: var(--du-warning); }
.sw-root .sw-kpi-icon.is-danger { background: var(--du-danger-bg); color: var(--du-danger); }
.sw-root .sw-kpi-icon.is-neutral { background: var(--du-page-bg); color: var(--du-text-3); }
.sw-root .sw-kpi-label { font-size: 12px; line-height: 1.5; color: var(--du-text-3); letter-spacing: .01em; min-width: 0; }
.sw-root .sw-kpi-value { display: flex; align-items: baseline; gap: 4px; flex-wrap: wrap; font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 28px; font-weight: 600; line-height: 1.15; letter-spacing: -.01em; color: var(--du-text-1); }
.sw-root .sw-kpi-value.is-compact { font-size: 22px; word-break: break-all; }
.sw-root .sw-kpi-value .unit { font-family: var(--du-font-zh); font-size: 17px; font-weight: 400; color: var(--du-text-3); letter-spacing: 0; }
.sw-root .sw-kpi-sub { margin-top: 6px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.sw-root .sw-mini-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; }
.sw-root .sw-ministat { padding: 10px 12px; border: 1px solid var(--du-line-soft); border-radius: 8px; background: var(--du-page-bg); min-width: 0; }
.sw-root .sw-ministat-label { font-size: 12px; line-height: 1.5; color: var(--du-text-3); margin-bottom: 2px; }
.sw-root .sw-ministat-value { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 20px; font-weight: 600; line-height: 1.3; color: var(--du-text-1); }

/* ---------- Overview ---------- */
.sw-root .sw-onboarding { display: flex; gap: 14px; align-items: flex-start; padding: 20px 22px; border: 1px solid var(--du-line-brand); border-radius: 12px; background: var(--du-brand-tint); box-shadow: var(--du-sh-sm); }
.sw-root .sw-onboarding-icon { width: 44px; height: 44px; border-radius: 12px; background: #fff; color: var(--du-brand); display: inline-flex; align-items: center; justify-content: center; flex: none; box-shadow: var(--du-sh-sm); }
.sw-root .sw-onboarding-main { min-width: 0; }
.sw-root .sw-onboarding-title { margin: 0; font-family: var(--du-font-zh); font-size: 18px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.sw-root .sw-onboarding-desc { margin: 6px 0 12px; font-size: 13px; line-height: 1.6; color: var(--du-text-2); max-width: 780px; }
.sw-root .sw-overview-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; align-items: stretch; }
.sw-root .sw-info-list { display: flex; flex-direction: column; gap: 8px; }
.sw-root .sw-info-row { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; line-height: 1.6; color: var(--du-text-2); }
.sw-root .sw-info-row svg { color: var(--du-text-4); margin-top: 3px; flex: none; }
.sw-root .sw-task-list { display: flex; flex-direction: column; gap: 6px; margin-top: 14px; padding-top: 12px; border-top: 1px dashed var(--du-line-soft); }
.sw-root .sw-task-row { display: flex; align-items: flex-start; gap: 8px; flex-wrap: wrap; font-size: 12px; line-height: 1.6; color: var(--du-text-3); }
.sw-root .sw-task-icon { display: inline-flex; width: 20px; height: 20px; border-radius: 50%; align-items: center; justify-content: center; background: var(--du-success-bg); color: var(--du-success); flex: none; margin-top: 1px; }
.sw-root .sw-task-icon.is-failed { background: var(--du-danger-bg); color: var(--du-danger); }
.sw-root .sw-task-name { font-size: 13px; font-weight: 500; color: var(--du-text-1); }
.sw-root .sw-task-meta { font-variant-numeric: tabular-nums; }
.sw-root .sw-task-error { color: var(--du-danger); flex: 1 1 100%; padding-left: 28px; word-break: break-all; }

/* ---------- Split editor / pick lists ---------- */
.sw-root .sw-split { display: grid; grid-template-columns: 320px minmax(0, 1fr); gap: 16px; align-items: start; }
.sw-root .sw-split-side { position: sticky; top: 58px; max-height: calc(100vh - 160px); overflow-y: auto; display: flex; flex-direction: column; gap: 10px; padding-right: 2px; }
.sw-root .sw-split-main { min-width: 0; display: flex; flex-direction: column; gap: 16px; }
.sw-root .sw-pick { display: flex; flex-direction: column; gap: 4px; width: 100%; padding: 14px 14px 12px; border: 1px solid var(--du-line-soft); border-radius: 10px; background: #fff; text-align: left; cursor: pointer; box-shadow: var(--du-sh-sm); transition: border-color var(--du-dur-normal) var(--du-ease-out), box-shadow var(--du-dur-normal) var(--du-ease-out), transform var(--du-dur-normal) var(--du-ease-out), background-color var(--du-dur-fast) var(--du-ease-default); }
.sw-root .sw-pick:hover { border-color: var(--du-line-brand); box-shadow: var(--du-sh); transform: translateY(-1px); }
.sw-root .sw-pick:active { transform: translateY(0) scale(.995); }
.sw-root .sw-pick:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.sw-root .sw-pick.is-active { border-color: var(--du-brand); background: var(--du-brand-tint); box-shadow: var(--du-sh-focus); }
.sw-root .sw-pick-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
.sw-root .sw-pick-title { font-size: 14px; font-weight: 600; line-height: 1.5; color: var(--du-text-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.sw-root .sw-pick.is-active .sw-pick-title { color: var(--du-brand); }
.sw-root .sw-pick-check { display: inline-flex; color: var(--du-brand); flex: none; }
.sw-root .sw-pick-meta { font-size: 12px; line-height: 1.5; color: var(--du-text-3); word-break: break-all; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.sw-root .sw-pick-url { font-size: 12px; line-height: 1.5; color: var(--du-text-2); word-break: break-all; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.sw-root .sw-empty-small { padding: 8px; }
.sw-root .sw-empty-small .sw-empty { padding: 24px 12px; }

/* ---------- Scope ---------- */
.sw-root .sw-scope { display: flex; flex-direction: column; gap: 12px; }
.sw-root .sw-scope-tags { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; min-height: 30px; }
.sw-root .sw-region-chip { display: inline-flex; align-items: center; gap: 4px; height: 30px; padding: 0 4px 0 10px; border-radius: 999px; background: var(--du-brand-tint); border: 1px solid var(--du-line-brand); color: var(--du-brand); font-size: 12px; font-weight: 500; line-height: 1; }
.sw-root .sw-region-chip > svg { color: var(--du-brand); flex: none; }
.sw-root .sw-region-x { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border: none; border-radius: 50%; background: transparent; color: var(--du-brand); cursor: pointer; padding: 0; margin-left: 2px; }
.sw-root .sw-region-x:hover { background: var(--du-brand-bg); }
.sw-root .sw-region-x:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.sw-root .sw-scope-add { align-items: flex-start; }
.sw-root .sw-scope-input { flex: 1 1 240px; width: auto; max-width: 420px; }
.sw-root .sw-scope-foot { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding-top: 4px; }
.sw-root .sw-scope-save { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-left: auto; }

/* ---------- Presets / channel lists ---------- */
.sw-root .sw-presets { display: flex; flex-direction: column; gap: 12px; }
.sw-root .sw-preset-list { display: flex; flex-wrap: wrap; gap: 8px; }
.sw-root .sw-preset { height: 32px; max-width: 100%; }
.sw-root .sw-preset > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sw-root .sw-preset.is-added { opacity: .55; cursor: not-allowed; background: var(--du-page-bg); color: var(--du-text-3); border-color: var(--du-line-soft); }
.sw-root .sw-test-result { margin-top: 14px; padding: 14px 16px; border-radius: 10px; border: 1px solid var(--du-line-soft); background: var(--du-page-bg); display: flex; flex-direction: column; gap: 8px; }
.sw-root .sw-test-result.is-fail { background: var(--du-danger-bg); border-color: var(--du-line-danger); }
.sw-root .sw-test-fail { color: var(--du-danger); font-size: 13px; line-height: 1.6; }
.sw-root .sw-sample { padding: 10px 12px; border-radius: 8px; background: #fff; border: 1px solid var(--du-line-soft); }
.sw-root .sw-sample-title { font-size: 13px; font-weight: 500; line-height: 1.5; color: var(--du-text-1); word-break: break-word; }
.sw-root .sw-sample-meta { margin-top: 2px; font-size: 12px; line-height: 1.6; color: var(--du-text-3); word-break: break-word; }

/* ---------- Filter / results ---------- */
.sw-root .sw-filters { display: flex; flex-direction: column; gap: 12px; }
.sw-root .sw-filter-block { display: flex; flex-direction: column; gap: 8px; }
.sw-root .sw-filter-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sw-root .sw-search { position: relative; flex: 1 1 260px; min-width: 200px; }
.sw-root .sw-search > svg { position: absolute; left: 11px; top: 50%; transform: translateY(-50%); color: var(--du-text-4); pointer-events: none; }
.sw-root .sw-search-input { padding-left: 34px; }
.sw-root .sw-crm-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 10px 12px; border: 1px solid var(--du-line-brand); background: var(--du-brand-tint); border-radius: 10px; }
.sw-root .sw-crm-bar-main { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
.sw-root .sw-inline-error { display: flex; gap: 6px; align-items: flex-start; font-size: 12px; line-height: 1.6; color: var(--du-danger); }
.sw-root .sw-inline-error svg { flex: none; margin-top: 3px; }
.sw-root .sw-results { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.sw-root .sw-results-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.sw-root .sw-results-summary { font-size: 12px; line-height: 1.6; color: var(--du-text-3); font-variant-numeric: tabular-nums; }
.sw-root .sw-pager { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-left: auto; }
.sw-root .sw-page-num { font-size: 12px; color: var(--du-text-3); min-width: 44px; text-align: center; font-variant-numeric: tabular-nums; }
.sw-root .sw-lead-group { padding: 18px 20px 20px; }
.sw-root .sw-lead-group-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }

/* ---------- Table ---------- */
.sw-root .sw-table-wrap { width: 100%; overflow-x: auto; border: 1px solid var(--du-line-soft); border-radius: 10px; }
.sw-root .sw-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 13px; min-width: 860px; table-layout: auto; }
.sw-root .sw-th { height: 40px; padding: 0 12px; background: var(--du-page-bg); color: var(--du-text-2); font-size: 12px; font-weight: 600; line-height: 1.4; text-align: left; white-space: nowrap; border-bottom: 1px solid var(--du-line-soft); }
.sw-root .sw-th--check { width: 44px; padding-left: 14px; }
.sw-root .sw-th--num { text-align: right; }
.sw-root .sw-th--actions { text-align: right; padding-right: 14px; }
.sw-root .sw-th--check input[type="checkbox"], .sw-root .sw-td--check input[type="checkbox"] { width: 16px; height: 16px; margin: 0; accent-color: var(--du-brand); cursor: pointer; }
.sw-root .sw-th--check input:disabled, .sw-root .sw-td--check input:disabled { cursor: not-allowed; opacity: .45; }
.sw-root .sw-tr { transition: background-color var(--du-dur-fast) var(--du-ease-default); }
.sw-root .sw-tr:hover { background: var(--du-brand-tint); }
.sw-root .sw-tr.is-selected { background: var(--du-brand-bg); }
.sw-root .sw-td { padding: 12px; vertical-align: top; color: var(--du-text-1); line-height: 1.55; border-bottom: 1px solid var(--du-line-soft); }
.sw-root .sw-tr:last-child .sw-td { border-bottom: none; }
.sw-root .sw-td--check { width: 44px; padding-left: 14px; }
.sw-root .sw-td--company { min-width: 220px; }
.sw-root .sw-td--phone { white-space: nowrap; text-align: right; }
.sw-root .sw-td--num { text-align: right; white-space: nowrap; color: var(--du-text-3); font-size: 12px; }
.sw-root .sw-td--actions { text-align: right; white-space: nowrap; padding-right: 14px; }
.sw-root .sw-td--actions .sw-btn + .sw-btn { margin-left: 6px; }
.sw-root .sw-company { display: flex; align-items: flex-start; gap: 6px; flex-wrap: wrap; }
.sw-root .sw-company-name { font-weight: 500; color: var(--du-text-1); max-width: 320px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
.sw-root .sw-tr.is-synced .sw-company-name { color: var(--du-text-2); }
.sw-root .sw-subline { display: inline-flex; align-items: center; gap: 4px; margin-top: 3px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); word-break: break-all; }
.sw-root .sw-subline svg { color: var(--du-text-4); flex: none; }
.sw-root .sw-phone { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 13px; font-weight: 500; color: var(--du-text-1); white-space: nowrap; }

/* ---------- Detail ---------- */
.sw-root .sw-detail { display: flex; flex-direction: column; }
.sw-root .sw-detail-row { display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 12px; padding: 9px 0; border-top: 1px solid var(--du-line-soft); }
.sw-root .sw-detail-row:first-child { border-top: none; padding-top: 0; }
.sw-root .sw-detail-label { font-size: 12px; line-height: 1.7; color: var(--du-text-3); }
.sw-root .sw-detail-value { font-size: 13px; line-height: 1.7; color: var(--du-text-1); word-break: break-word; overflow-wrap: anywhere; }
.sw-root .sw-detail-link { color: var(--du-brand); text-decoration: none; display: inline-flex; gap: 4px; align-items: flex-start; word-break: break-all; }
.sw-root .sw-detail-link:hover { text-decoration: underline; }
.sw-root .sw-detail-link:focus-visible { outline: none; box-shadow: var(--du-sh-focus); border-radius: 4px; }
.sw-root .sw-detail-link svg { flex: none; margin-top: 4px; }

/* ---------- Modal / confirm ---------- */
.sw-root .sw-modal-overlay { position: fixed; inset: 0; z-index: 2000; display: flex; align-items: center; justify-content: center; padding: 24px; background: rgba(15,27,60,.35); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); animation: sw-fade var(--du-dur-normal) var(--du-ease-out) both; }
.sw-root .sw-modal { width: 100%; max-width: 560px; max-height: calc(100vh - 48px); display: flex; flex-direction: column; background: #fff; border-radius: 14px; box-shadow: var(--du-sh-xl); animation: sw-modal-in var(--du-dur-slow) var(--du-ease-spring) both; overflow: hidden; }
.sw-root .sw-confirm { width: 100%; max-width: 360px; background: #fff; border-radius: 14px; padding: 28px 24px 20px; box-shadow: var(--du-sh-xl); text-align: center; animation: sw-modal-in var(--du-dur-slow) var(--du-ease-spring) both; }
.sw-root .sw-confirm-icon { width: 56px; height: 56px; margin: 0 auto 14px; border-radius: 14px; display: flex; align-items: center; justify-content: center; background: var(--du-danger-bg); color: var(--du-danger); }
.sw-root .sw-confirm-icon.is-brand { background: var(--du-brand-bg); color: var(--du-brand); }
.sw-root .sw-confirm-title { margin: 0; font-family: var(--du-font-zh); font-size: 18px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.sw-root .sw-confirm-desc { margin: 8px auto 0; max-width: 300px; font-size: 13px; line-height: 1.6; color: var(--du-text-2); word-break: break-word; }
.sw-root .sw-confirm-actions { display: flex; justify-content: center; gap: 10px; margin-top: 22px; }
.sw-root .sw-confirm-actions .sw-btn { flex: 1 1 0; }
.sw-root .sw-modal-head { display: flex; align-items: flex-start; gap: 12px; padding: 20px 22px 14px; border-bottom: 1px solid var(--du-line-soft); flex: none; }
.sw-root .sw-modal-icon { width: 40px; height: 40px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); }
.sw-root .sw-modal-icon--success { background: var(--du-success-bg); color: var(--du-success); }
.sw-root .sw-modal-icon--warning { background: var(--du-warning-bg); color: var(--du-warning); }
.sw-root .sw-modal-icon--danger { background: var(--du-danger-bg); color: var(--du-danger); }
.sw-root .sw-modal-heading { flex: 1 1 auto; min-width: 0; }
.sw-root .sw-modal-title { margin: 0; font-family: var(--du-font-zh); font-size: 18px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.sw-root .sw-modal-desc { margin: 4px 0 0; font-size: 12px; line-height: 1.6; color: var(--du-text-3); }
.sw-root .sw-modal-close { margin-top: -4px; margin-right: -6px; }
.sw-root .sw-modal-body { padding: 16px 22px 18px; overflow-y: auto; min-height: 0; }
.sw-root .sw-modal-foot { padding: 12px 22px 18px; display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap; flex: none; }
.sw-root .sw-modal-tags { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; }
.sw-root .sw-modal-list { display: flex; flex-direction: column; border-top: 1px solid var(--du-line-soft); }
.sw-root .sw-modal-item { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--du-line-soft); }
.sw-root .sw-modal-item:last-child { border-bottom: none; }
.sw-root .sw-modal-item-main { min-width: 0; }
.sw-root .sw-modal-item-name { font-size: 13px; font-weight: 500; line-height: 1.5; color: var(--du-text-1); word-break: break-word; }
.sw-root .sw-modal-item-sub { margin-top: 2px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.sw-root .sw-modal-item-state { font-size: 12px; line-height: 1.6; text-align: right; flex: none; max-width: 58%; word-break: break-word; }
.sw-root .sw-modal-item-state.is-success { color: var(--du-success); }
.sw-root .sw-modal-item-state.is-danger { color: var(--du-danger); }
.sw-root .sw-modal-item-state.is-warning { color: var(--du-warning); }
.sw-root .sw-modal-item-state.is-neutral { color: var(--du-text-3); }

/* ---------- Toast ---------- */
.sw-root .sw-toast { position: fixed; top: 80px; right: 24px; z-index: 3000; width: min(400px, calc(100vw - 48px)); display: flex; align-items: flex-start; gap: 10px; padding: 12px 12px 12px 14px; background: #fff; border: 1px solid var(--du-line-soft); border-radius: 10px; box-shadow: var(--du-sh-lg); animation: sw-toast-in var(--du-dur-normal) var(--du-ease-out) both; }
.sw-root .sw-toast-icon { width: 24px; height: 24px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand); color: #fff; margin-top: 1px; }
.sw-root .sw-toast--success .sw-toast-icon { background: var(--du-success); }
.sw-root .sw-toast--danger .sw-toast-icon { background: var(--du-danger); }
.sw-root .sw-toast--warning .sw-toast-icon { background: var(--du-warning); }
.sw-root .sw-toast-main { flex: 1 1 auto; min-width: 0; }
.sw-root .sw-toast-title { font-size: 13px; font-weight: 600; line-height: 1.5; color: var(--du-text-1); }
.sw-root .sw-toast-detail { margin-top: 2px; font-size: 12px; line-height: 1.6; color: var(--du-text-2); word-break: break-word; }
.sw-root .sw-toast-close { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; flex: none; border: none; border-radius: 6px; background: transparent; color: var(--du-text-4); cursor: pointer; padding: 0; }
.sw-root .sw-toast-close:hover { background: var(--du-page-bg); color: var(--du-text-2); }
.sw-root .sw-toast-close:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }

/* ---------- Footer ---------- */
.sw-root .sw-footer { margin-top: 20px; padding-top: 14px; border-top: 1px solid var(--du-line-soft); font-size: 12px; line-height: 1.7; color: var(--du-text-4); word-break: break-all; font-family: var(--du-font-mono); }

/* ---------- CRM read-only switch card ---------- */
.sw-root .sw-readonly { display: flex; align-items: flex-start; gap: 10px; padding: 12px 14px; border-radius: 10px; border: 1px solid var(--du-line-brand); background: var(--du-brand-tint); cursor: pointer; }
.sw-root .sw-readonly.is-writable { border-color: var(--du-line-danger); background: var(--du-danger-bg); }
.sw-root .sw-readonly input[type="checkbox"] { width: 16px; height: 16px; margin: 2px 0 0; accent-color: var(--du-brand); flex: none; cursor: pointer; }
.sw-root .sw-readonly-title { display: block; font-size: 13px; font-weight: 600; line-height: 1.5; color: var(--du-brand); }
.sw-root .sw-readonly.is-writable .sw-readonly-title { color: var(--du-danger); }
.sw-root .sw-readonly-desc { display: block; margin-top: 2px; font-size: 12px; line-height: 1.6; color: var(--du-text-3); }

/* ---------- Motion ---------- */
@keyframes sw-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
@keyframes sw-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes sw-modal-in { from { opacity: 0; transform: scale(.85); } to { opacity: 1; transform: scale(1); } }
@keyframes sw-pop { from { opacity: 0; transform: translateY(-4px) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes sw-spin { to { transform: rotate(360deg); } }
@keyframes sw-shimmer { 0% { background-position: -400px 0; } 100% { background-position: 400px 0; } }
@keyframes sw-toast-in { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: translateY(0); } }

/* ---------- Responsive ---------- */
@media (max-width: 1100px) {
  .sw-root .sw-topbar { padding: 0 24px; }
  .sw-root .sw-page { padding: 24px 24px 36px; }
  .sw-root .sw-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sw-root .sw-split { grid-template-columns: 280px minmax(0, 1fr); }
  .sw-root .sw-overview-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 860px) {
  .sw-root .sw-split { grid-template-columns: minmax(0, 1fr); }
  .sw-root .sw-split-side { position: static; max-height: none; overflow: visible; }
  .sw-root .sw-kpis--3 { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 640px) {
  .sw-root .sw-topbar { height: auto; min-height: 64px; padding: 10px 16px; }
  .sw-root .sw-topbar-inner { flex-wrap: wrap; row-gap: 8px; }
  .sw-root .sw-breadcrumb { display: none; }
  .sw-root .sw-page { padding: 20px 16px 32px; }
  .sw-root .sw-h1 { font-size: 24px; }
  .sw-root .sw-kpis, .sw-root .sw-kpis--3 { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .sw-root .sw-kpi-value { font-size: 24px; }
  .sw-root .sw-kpi-value.is-compact { font-size: 20px; }
  .sw-root .sw-tabs { gap: 20px; }
  .sw-root .sw-card { padding: 16px; }
  .sw-root .sw-btn { height: 44px; }
  .sw-root .sw-btn--sm { height: 36px; }
  .sw-root .sw-chip { height: 36px; }
  .sw-root .sw-empty { padding: 32px 12px; }
  .sw-root .sw-confirm-actions { flex-direction: column-reverse; }
  .sw-root .sw-confirm-actions .sw-btn { width: 100%; flex: none; }
  .sw-root .sw-modal-overlay { padding: 12px; }
  .sw-root .sw-toast { right: 12px; left: 12px; top: 72px; width: auto; }
  .sw-root .sw-select-panel { max-width: calc(100vw - 48px); }
  .sw-root .sw-hero { margin-bottom: 14px; }
}
@media (prefers-reduced-motion: reduce) {
  .sw-root *, .sw-root *::before, .sw-root *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; scroll-behavior: auto !important; }
}
@media (prefers-reduced-transparency: reduce) {
  .sw-root .sw-modal-overlay { backdrop-filter: none; -webkit-backdrop-filter: none; background: rgba(15,27,60,.6); }
}
`

    // ---------------------------------------------------------------- 基础工具
    const cx = (...parts) => parts.filter(Boolean).join(' ')

    // ---------------------------------------------------------------- 内联 SVG 图标
    // 统一 24 viewBox、fill:none、stroke:currentColor、2px 圆角描边；尺寸只用 16 / 20 / 24 / 26 / 32 / 18（Alert）。
    const ICONS = {
      refresh: [
        ['path', { d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' }],
        ['path', { d: 'M21 3v5h-5' }],
        ['path', { d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' }],
        ['path', { d: 'M8 16H3v5' }],
      ],
      calendar: [
        ['rect', { x: 3, y: 4, width: 18, height: 18, rx: 2, ry: 2 }],
        ['path', { d: 'M16 2v4' }],
        ['path', { d: 'M8 2v4' }],
        ['path', { d: 'M3 10h18' }],
      ],
      clock: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 6v6l4 2' }]],
      'map-pin': [['path', { d: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z' }], ['circle', { cx: 12, cy: 10, r: 3 }]],
      'chevron-down': [['path', { d: 'm6 9 6 6 6-6' }]],
      'chevron-left': [['path', { d: 'm15 18-6-6 6-6' }]],
      'chevron-right': [['path', { d: 'm9 18 6-6-6-6' }]],
      'arrow-right': [['path', { d: 'M5 12h14' }], ['path', { d: 'm12 5 7 7-7 7' }]],
      plus: [['path', { d: 'M5 12h14' }], ['path', { d: 'M12 5v14' }]],
      x: [['path', { d: 'M18 6 6 18' }], ['path', { d: 'm6 6 12 12' }]],
      check: [['path', { d: 'M20 6 9 17l-5-5' }]],
      trash: [
        ['path', { d: 'M3 6h18' }],
        ['path', { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6' }],
        ['path', { d: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' }],
        ['path', { d: 'M10 11v6' }],
        ['path', { d: 'M14 11v6' }],
      ],
      download: [['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }], ['path', { d: 'm7 10 5 5 5-5' }], ['path', { d: 'M12 15V3' }]],
      copy: [
        ['rect', { x: 8, y: 8, width: 14, height: 14, rx: 2, ry: 2 }],
        ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2' }],
      ],
      play: [['path', { d: 'M6 3l14 9-14 9V3z' }]],
      send: [['path', { d: 'm22 2-7 20-4-9-9-4Z' }], ['path', { d: 'M22 2 11 13' }]],
      search: [['circle', { cx: 11, cy: 11, r: 8 }], ['path', { d: 'm21 21-4.35-4.35' }]],
      info: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 16v-4' }], ['path', { d: 'M12 8h.01' }]],
      'alert-triangle': [
        ['path', { d: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z' }],
        ['path', { d: 'M12 9v4' }],
        ['path', { d: 'M12 17h.01' }],
      ],
      'alert-circle': [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 8v4' }], ['path', { d: 'M12 16h.01' }]],
      'check-circle': [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'm8.5 12.5 2.5 2.5 4.5-5.5' }]],
      'wifi-off': [
        ['path', { d: 'M2 2l20 20' }],
        ['path', { d: 'M8.5 16.5a5 5 0 0 1 7 0' }],
        ['path', { d: 'M5 12.55a10 10 0 0 1 5.17-2.69' }],
        ['path', { d: 'M19 12.55a10 10 0 0 0-5.5-2.74' }],
        ['path', { d: 'M2 8.82a15 15 0 0 1 4.17-2.65' }],
        ['path', { d: 'M22 8.82a15 15 0 0 0-11.28-4.6' }],
        ['path', { d: 'M12 20h.01' }],
      ],
      inbox: [
        ['path', { d: 'M22 12h-6l-2 3h-4l-2-3H2' }],
        ['path', { d: 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z' }],
      ],
      sliders: [
        ['path', { d: 'M21 4h-7' }],
        ['path', { d: 'M10 4H3' }],
        ['path', { d: 'M21 12h-9' }],
        ['path', { d: 'M8 12H3' }],
        ['path', { d: 'M21 20h-5' }],
        ['path', { d: 'M12 20H3' }],
        ['path', { d: 'M14 2v4' }],
        ['path', { d: 'M8 10v4' }],
        ['path', { d: 'M16 18v4' }],
      ],
      radio: [
        ['circle', { cx: 12, cy: 12, r: 2 }],
        ['path', { d: 'M16.24 7.76a6 6 0 0 1 0 8.49' }],
        ['path', { d: 'M7.76 16.24a6 6 0 0 1 0-8.49' }],
        ['path', { d: 'M19.07 4.93a10 10 0 0 1 0 14.14' }],
        ['path', { d: 'M4.93 19.07a10 10 0 0 1 0-14.14' }],
      ],
      database: [
        ['ellipse', { cx: 12, cy: 5, rx: 9, ry: 3 }],
        ['path', { d: 'M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5' }],
        ['path', { d: 'M3 12c0 1.66 4 3 9 3s9-1.34 9-3' }],
      ],
      activity: [['path', { d: 'M22 12h-4l-3 9L9 3l-3 9H2' }]],
      globe: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M2 12h20' }], ['path', { d: 'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z' }]],
      shield: [['path', { d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z' }]],
      lock: [['rect', { x: 3, y: 11, width: 18, height: 11, rx: 2, ry: 2 }], ['path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }]],
      'file-text': [
        ['path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }],
        ['path', { d: 'M14 2v6h6' }],
        ['path', { d: 'M16 13H8' }],
        ['path', { d: 'M16 17H8' }],
        ['path', { d: 'M10 9H8' }],
      ],
      'external-link': [['path', { d: 'M15 3h6v6' }], ['path', { d: 'M10 14 21 3' }], ['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }]],
      eye: [['path', { d: 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z' }], ['circle', { cx: 12, cy: 12, r: 3 }]],
      phone: [['path', { d: 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 14.92z' }]],
      filter: [['path', { d: 'M22 3H2l8 9.46V19l4 2v-8.54L22 3z' }]],
      save: [
        ['path', { d: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z' }],
        ['path', { d: 'M17 21v-8H7v8' }],
        ['path', { d: 'M7 3v5h8' }],
      ],
      sparkles: [
        ['path', { d: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z' }],
        ['path', { d: 'M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z' }],
        ['path', { d: 'M5 3v4' }],
        ['path', { d: 'M3 5h4' }],
      ],
      radar: [
        ['path', { d: 'M19.07 4.93A10 10 0 0 0 6.99 3.34' }],
        ['path', { d: 'M4 6h.01' }],
        ['path', { d: 'M2.29 9.62A10 10 0 1 0 21.31 8.35' }],
        ['path', { d: 'M16.24 7.76A6 6 0 1 0 8.23 16.67' }],
        ['path', { d: 'M12 18h.01' }],
        ['path', { d: 'M17.99 11.66A6 6 0 0 1 15.77 16.67' }],
        ['circle', { cx: 12, cy: 12, r: 2 }],
        ['path', { d: 'm13.41 10.59 5.66-5.66' }],
      ],
    }

    function Icon({ name, size = 16, strokeWidth = 2, style }) {
      const parts = ICONS[name] || ICONS.info
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
          focusable: 'false',
          style: { flex: 'none', display: 'inline-block', ...(style || {}) },
        },
        parts.map(([tag, attrs], index) => h(tag, { key: index, ...attrs })),
      )
    }

    /** 左侧边栏入口图标：雷达 / 线索探测，2px 描边、currentColor。 */
    function SalesIcon({ size = 16 }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
          focusable: 'false',
        },
        h('circle', { cx: 12, cy: 12, r: 9 }),
        h('path', { d: 'M12 3v3' }),
        h('path', { d: 'M12 18v3' }),
        h('path', { d: 'M3 12h3' }),
        h('path', { d: 'M18 12h3' }),
        h('circle', { cx: 12, cy: 12, r: 3 }),
      )
    }

    // ---------------------------------------------------------------- 基础组件
    function Pill({ tone = 'neutral', children, icon, dot = false, style }) {
      return h('span', { className: `sw-tag sw-tag--${tone}`, style }, dot ? h('span', { className: 'sw-dot' }) : null, icon ? h(Icon, { name: icon, size: 16 }) : null, children)
    }

    function Button({ variant = 'secondary', size = 'md', icon, iconRight, loading = false, disabled = false, onClick, title, children, autoFocus, className, ariaLabel }) {
      return h(
        'button',
        {
          type: 'button',
          title,
          disabled: disabled || loading,
          onClick,
          autoFocus: Boolean(autoFocus),
          'aria-busy': loading || undefined,
          'aria-label': ariaLabel,
          className: cx('sw-btn', `sw-btn--${variant}`, size === 'sm' && 'sw-btn--sm', className),
        },
        loading ? h('span', { className: 'sw-spinner', 'aria-hidden': true }) : icon ? h(Icon, { name: icon, size: 16 }) : null,
        children !== undefined && children !== null && children !== false ? h('span', null, children) : null,
        iconRight && !loading ? h(Icon, { name: iconRight, size: 16 }) : null,
      )
    }

    function Alert({ tone = 'info', icon, children, style }) {
      const fallback = tone === 'success' ? 'check-circle' : tone === 'danger' ? 'alert-circle' : tone === 'warning' ? 'alert-triangle' : 'info'
      return h(
        'div',
        { className: `sw-alert sw-alert--${tone}`, role: tone === 'danger' ? 'alert' : 'status', style },
        h(Icon, { name: icon || fallback, size: 18 }),
        h('div', { className: 'sw-alert-body' }, children),
      )
    }

    function EmptyState({ icon = 'inbox', tone = 'brand', title, desc, action }) {
      return h(
        'div',
        { className: 'sw-empty' },
        h('div', { className: `sw-empty-icon${tone === 'brand' ? '' : ` is-${tone}`}` }, h(Icon, { name: icon, size: 32 })),
        h('div', { className: 'sw-empty-title' }, title),
        desc ? h('div', { className: 'sw-empty-desc' }, desc) : null,
        action ? h('div', { className: 'sw-empty-action' }, action) : null,
      )
    }

    /** 数字 count-up：渲染最终值作为首帧，effect 里从 0 滚到目标值（1.2s ease-out）。 */
    function AnimatedNumber({ value }) {
      const ref = useRef(null)
      useEffect(() => {
        const el = ref.current
        if (!el) return
        const target = Number(value) || 0
        const reduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        if (reduced || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
          el.textContent = String(target)
          return
        }
        let raf = 0
        const start = typeof performance !== 'undefined' ? performance.now() : Date.now()
        const duration = 1200
        const tick = (now) => {
          const progress = Math.min(1, Math.max(0, (now - start) / duration))
          const eased = 1 - Math.pow(1 - progress, 3)
          el.textContent = String(Math.round(target * eased))
          if (progress < 1) raf = window.requestAnimationFrame(tick)
          else el.textContent = String(target)
        }
        raf = window.requestAnimationFrame(tick)
        return () => {
          if (raf && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(raf)
        }
      }, [value])
      return h('span', { ref, className: 'sw-num' }, String(Number(value) || 0))
    }

    function StatCard({ label, value, unit, icon, tone = 'brand', sub, numeric = false, compact = false }) {
      const iconTone = tone === 'brand' ? '' : ` is-${tone}`
      return h(
        'div',
        { className: 'sw-kpi' },
        h('div', { className: 'sw-kpi-head' }, h('div', { className: `sw-kpi-icon${iconTone}` }, h(Icon, { name: icon, size: 20 })), h('div', { className: 'sw-kpi-label' }, label)),
        h('div', { className: `sw-kpi-value${compact ? ' is-compact' : ''}` }, numeric ? h(AnimatedNumber, { value }) : String(value), unit ? h('span', { className: 'unit' }, unit) : null),
        sub ? h('div', { className: 'sw-kpi-sub' }, sub) : null,
      )
    }

    function MiniStat({ label, value }) {
      return h('div', { className: 'sw-ministat' }, h('div', { className: 'sw-ministat-label' }, label), h('div', { className: 'sw-ministat-value' }, String(value)))
    }

    function Field({ label, hint: fieldHint, children, className }) {
      return h(
        'label',
        { className: cx('sw-field', className) },
        h('span', { className: 'sw-field-label' }, label),
        children,
        fieldHint ? h('span', { className: 'sw-field-hint' }, fieldHint) : null,
      )
    }

    function FieldBox({ label, hint: fieldHint, children, className }) {
      return h(
        'div',
        { className: cx('sw-field', className) },
        h('span', { className: 'sw-field-label' }, label),
        children,
        fieldHint ? h('span', { className: 'sw-field-hint' }, fieldHint) : null,
      )
    }

    function Check({ checked, onChange, children }) {
      return h(
        'label',
        { className: 'sw-check' },
        h('input', { type: 'checkbox', checked, onChange: (event) => onChange(event.target.checked) }),
        h('span', null, children),
      )
    }

    function Switch({ checked, onChange, label }) {
      return h(
        'button',
        {
          type: 'button',
          role: 'switch',
          'aria-checked': checked,
          className: `sw-switch${checked ? ' is-on' : ''}`,
          onClick: () => onChange(!checked),
        },
        h('span', { className: 'sw-switch-track', 'aria-hidden': 'true' }, h('span', { className: 'sw-switch-thumb' })),
        h('span', { className: 'sw-switch-label' }, label),
      )
    }

    // ---------------------------------------------------------------- 自绘下拉
    // 替代 native select：点击触发 / 键盘上下与 Home End / Enter 选择 / ESC 关闭 /
    // 点击外部关闭 / 选中态品牌色对勾 / role=listbox + option + aria-activedescendant。
    let selectSeq = 0
    function Select({ value, onChange, options, placeholder = '请选择', ariaLabel, className, style, disabled = false }) {
      const list = Array.isArray(options) ? options : []
      const [open, setOpen] = useState(false)
      const [active, setActive] = useState(-1)
      const wrapRef = useRef(null)
      const triggerRef = useRef(null)
      const optionRefs = useRef([])
      const idRef = useRef('')
      if (!idRef.current) idRef.current = `sw-select-${++selectSeq}`
      const current = list.findIndex((item) => item.value === value)
      const selected = current >= 0 ? list[current] : null
      const listId = `${idRef.current}-list`
      const optionId = (index) => `${idRef.current}-opt-${index}`

      const closePanel = (restoreFocus) => {
        setOpen(false)
        setActive(-1)
        if (restoreFocus && triggerRef.current && typeof triggerRef.current.focus === 'function') triggerRef.current.focus()
      }
      const openPanel = () => {
        if (disabled) return
        setOpen(true)
        const start = current >= 0 ? current : list.findIndex((item) => !item.disabled)
        setActive(start >= 0 ? start : -1)
      }
      const choose = (option) => {
        if (!option || option.disabled) return
        setOpen(false)
        setActive(-1)
        if (option.value !== value && typeof onChange === 'function') onChange(option.value)
        if (triggerRef.current && typeof triggerRef.current.focus === 'function') triggerRef.current.focus()
      }
      const move = (delta) => {
        if (!list.length) return
        let index = active
        for (let step = 0; step < list.length; step += 1) {
          index = (index + delta + list.length) % list.length
          if (!list[index].disabled) {
            setActive(index)
            return
          }
        }
      }
      const jump = (edge) => {
        if (!list.length) return
        const start = edge === 'start' ? 0 : list.length - 1
        const dir = edge === 'start' ? 1 : -1
        for (let step = 0; step < list.length; step += 1) {
          const index = (start + dir * step + list.length * 2) % list.length
          if (!list[index].disabled) {
            setActive(index)
            return
          }
        }
      }
      const onKeyDown = (event) => {
        const key = event && event.key
        if (!key) return
        if (key === 'ArrowDown' || key === 'ArrowUp') {
          if (event.preventDefault) event.preventDefault()
          if (!open) openPanel()
          else move(key === 'ArrowDown' ? 1 : -1)
          return
        }
        if (key === 'Home' || key === 'End') {
          if (!open) return
          if (event.preventDefault) event.preventDefault()
          jump(key === 'Home' ? 'start' : 'end')
          return
        }
        if (key === 'Enter' || key === ' ') {
          if (event.preventDefault) event.preventDefault()
          if (!open) {
            openPanel()
            return
          }
          const option = list[active]
          if (option) choose(option)
          return
        }
        if (key === 'Escape') {
          if (open) {
            if (event.preventDefault) event.preventDefault()
            if (event.stopPropagation) event.stopPropagation()
            closePanel(true)
          }
          return
        }
        if (key === 'Tab' && open) {
          setOpen(false)
          setActive(-1)
        }
      }
      useEffect(() => {
        if (!open) return undefined
        const onPointer = (event) => {
          const wrap = wrapRef.current
          if (wrap && typeof wrap.contains === 'function' && event && event.target && wrap.contains(event.target)) return
          setOpen(false)
          setActive(-1)
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('mousedown', onPointer)
        return () => {
          if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') document.removeEventListener('mousedown', onPointer)
        }
      }, [open])
      useEffect(() => {
        if (!open || active < 0) return
        const el = optionRefs.current[active]
        if (el && typeof el.scrollIntoView === 'function') {
          try {
            el.scrollIntoView({ block: 'nearest' })
          } catch {
            /* scrollIntoView is best-effort */
          }
        }
      }, [open, active])

      return h(
        'div',
        { className: cx('sw-select', open && 'is-open', className), style, ref: wrapRef, onKeyDown },
        h(
          'button',
          {
            type: 'button',
            ref: triggerRef,
            className: 'sw-select-trigger',
            role: 'combobox',
            'aria-haspopup': 'listbox',
            'aria-expanded': open,
            'aria-controls': listId,
            'aria-label': ariaLabel,
            'aria-activedescendant': open && active >= 0 ? optionId(active) : undefined,
            disabled,
            onClick: () => {
              if (open) closePanel(false)
              else openPanel()
            },
          },
          h('span', { className: `sw-select-value${selected ? '' : ' is-placeholder'}` }, selected ? selected.label : placeholder),
          h('span', { className: 'sw-select-chevron', 'aria-hidden': 'true' }, h(Icon, { name: 'chevron-down', size: 16 })),
        ),
        h(
          'div',
          { className: 'sw-select-panel', id: listId, role: 'listbox', 'aria-label': ariaLabel, hidden: !open },
          list.map((option, index) =>
            h(
              'button',
              {
                key: `${String(option.value)}-${index}`,
                type: 'button',
                role: 'option',
                id: optionId(index),
                'data-value': option.value,
                title: option.label,
                'aria-selected': option.value === value,
                disabled: Boolean(option.disabled),
                tabIndex: -1,
                ref: (el) => {
                  optionRefs.current[index] = el
                },
                className: cx('sw-select-option', option.value === value && 'is-selected', open && active === index && 'is-active'),
                onClick: () => choose(option),
                onMouseEnter: () => {
                  if (!option.disabled) setActive(index)
                },
              },
              h('span', null, option.label),
              option.value === value ? h(Icon, { name: 'check', size: 16, strokeWidth: 3 }) : null,
            ),
          ),
        ),
      )
    }

    // ---------------------------------------------------------------- 弹窗基础
    function trapFocus(event) {
      if (!event || event.key !== 'Tab') return
      const scope = event.currentTarget
      if (!scope || typeof scope.querySelectorAll !== 'function') return
      const nodes = scope.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
      if (!nodes || !nodes.length) return
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      const active = typeof document !== 'undefined' ? document.activeElement : null
      if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }

    /** 弹窗通用行为：ESC 关闭、点击遮罩关闭（由调用方绑定）、打开时聚焦、关闭后焦点归还触发元素。 */
    function useModalFocus(onClose) {
      const ref = useRef(null)
      const previous = useRef(null)
      const closeRef = useRef(onClose)
      closeRef.current = onClose
      useEffect(() => {
        if (typeof document !== 'undefined') previous.current = document.activeElement || null
        const onKey = (event) => {
          if (event && event.key === 'Escape') {
            if (event.preventDefault) event.preventDefault()
            if (typeof closeRef.current === 'function') closeRef.current()
          }
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('keydown', onKey)
        const scope = ref.current
        if (scope && typeof scope.querySelector === 'function') {
          let auto = null
          try {
            auto = scope.querySelector('[data-autofocus]') || scope.querySelector('button')
          } catch {
            auto = null
          }
          if (auto && typeof auto.focus === 'function') {
            try {
              auto.focus()
            } catch {
              /* initial focus is best-effort */
            }
          }
        }
        return () => {
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('keydown', onKey)
          const prev = previous.current
          if (prev && typeof prev.focus === 'function') {
            try {
              prev.focus()
            } catch {
              /* focus restore is best-effort */
            }
          }
        }
      }, [])
      return ref
    }

    /** 通用对话框：360-620px，backdrop blur，ESC / 遮罩关闭，Tab 焦点陷阱，焦点归还。 */
    let dialogSeq = 0
    function Dialog({ title, desc, icon = 'info', tone = 'brand', width = 560, children, footer, onClose }) {
      const ref = useModalFocus(onClose)
      const idRef = useRef('')
      if (!idRef.current) idRef.current = `sw-dialog-${++dialogSeq}`
      const titleId = `${idRef.current}-title`
      const descId = `${idRef.current}-desc`
      return h(
        'div',
        {
          className: 'sw-modal-overlay',
          onMouseDown: (event) => {
            if (event && event.target === event.currentTarget) onClose()
          },
        },
        h(
          'div',
          {
            className: 'sw-modal',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': titleId,
            'aria-describedby': desc ? descId : undefined,
            ref,
            onKeyDown: trapFocus,
            style: { maxWidth: width },
          },
          h(
            'div',
            { className: 'sw-modal-head' },
            h('div', { className: `sw-modal-icon sw-modal-icon--${tone}` }, h(Icon, { name: icon, size: 24 })),
            h('div', { className: 'sw-modal-heading' }, h('h3', { id: titleId, className: 'sw-modal-title' }, title), desc ? h('p', { id: descId, className: 'sw-modal-desc' }, desc) : null),
            h('button', { type: 'button', className: 'sw-icon-btn sw-modal-close', 'aria-label': '关闭', title: '关闭', onClick: onClose }, h(Icon, { name: 'x', size: 16 })),
          ),
          h('div', { className: 'sw-modal-body' }, children),
          footer ? h('div', { className: 'sw-modal-foot' }, footer) : null,
        ),
      )
    }

    /** 确认弹窗：360px、56px 图标容器、backdrop blur、spring 入场、ESC / 遮罩取消、焦点归还。 */
    function ConfirmModal({ title, desc, confirmLabel, onCancel, onConfirm, tone = 'danger', icon = 'trash', confirmIcon }) {
      const ref = useModalFocus(onCancel)
      return h(
        'div',
        {
          className: 'sw-modal-overlay',
          onMouseDown: (event) => {
            if (event && event.target === event.currentTarget) onCancel()
          },
        },
        h(
          'div',
          {
            className: 'sw-confirm',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': 'sw-confirm-title',
            'aria-describedby': 'sw-confirm-desc',
            ref,
            onKeyDown: trapFocus,
          },
          h('div', { className: `sw-confirm-icon${tone === 'brand' ? ' is-brand' : ''}` }, h(Icon, { name: icon, size: 26 })),
          h('h3', { id: 'sw-confirm-title', className: 'sw-confirm-title' }, title),
          h('p', { id: 'sw-confirm-desc', className: 'sw-confirm-desc' }, desc),
          h(
            'div',
            { className: 'sw-confirm-actions' },
            h(Button, { variant: 'secondary', onClick: onCancel, autoFocus: true }, '取消'),
            h(Button, { variant: tone === 'brand' ? 'primary' : 'danger', icon: confirmIcon || (tone === 'brand' ? 'check' : 'trash'), onClick: onConfirm }, confirmLabel),
          ),
        ),
      )
    }

    // ---------------------------------------------------------------- 加载 / 顶栏 / 进度
    function LoadingSkeleton() {
      return h(
        'div',
        { className: 'sw-skeleton', 'aria-busy': 'true' },
        h('span', { className: 'sw-sr-only' }, '加载中…'),
        h('div', { className: 'sw-skel sw-skel-h1' }),
        h('div', { className: 'sw-skel sw-skel-sub' }),
        h('div', { className: 'sw-skel-tabs' }, h('div', { className: 'sw-skel sw-skel-tab' }), h('div', { className: 'sw-skel sw-skel-tab' }), h('div', { className: 'sw-skel sw-skel-tab' })),
        h('div', { className: 'sw-kpis' }, [0, 1, 2, 3].map((index) => h('div', { key: index, className: 'sw-skel sw-skel-kpi' }))),
        h('div', { className: 'sw-skel sw-skel-block' }),
      )
    }

    function TopBar({ scopeLabel, onRefresh }) {
      return h(
        'header',
        { className: 'sw-topbar' },
        h(
          'div',
          { className: 'sw-topbar-inner' },
          h('div', { className: 'sw-brandmark' }, h(SalesIcon, { size: 20 })),
          h(
            'nav',
            { className: 'sw-breadcrumb', 'aria-label': '面包屑' },
            h('span', null, '市场线索'),
            h(Icon, { name: 'chevron-right', size: 16 }),
            h('span', { className: 'sw-breadcrumb-current' }, '工作台'),
          ),
          h('span', { className: 'sw-flex-1' }),
          h('span', { className: 'sw-scope-chip', title: '当前采集范围' }, h(Icon, { name: 'map-pin', size: 16 }), h('span', null, `当前范围：${scopeLabel || '不限地区'}`)),
          onRefresh ? h(Button, { variant: 'secondary', size: 'sm', icon: 'refresh', onClick: onRefresh, title: '刷新' }, '刷新') : null,
        ),
      )
    }

    function Progress({ runtime }) {
      if (!runtime || !runtime.runId) return null
      const done = Number(runtime.done) || 0
      const total = Number(runtime.total) || 0
      const percent = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0
      return h(
        'div',
        { className: 'sw-progress-card', role: 'status', 'aria-live': 'polite' },
        h(
          'div',
          { className: 'sw-progress-head' },
          h('span', { className: 'sw-progress-title' }, h('span', { className: 'sw-spinner sw-spinner--brand', 'aria-hidden': 'true' }), '正在采集…'),
          h('span', { className: 'sw-progress-count sw-num' }, `${done}/${total} 个渠道`),
        ),
        h('div', { className: 'sw-progress-track', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent }, h('div', { className: 'sw-progress-fill', style: { width: `${percent}%` } })),
        runtime.current ? h('div', { className: 'sw-progress-current' }, `当前：${runtime.current}`) : null,
      )
    }


    // ------------------------------------------------------------------ 总览
    function RunSummary({ run }) {
      if (!run) return null
      const tone = run.status === 'failed' ? 'danger' : run.status === 'partial' ? 'warning' : 'success'
      const statusLabel = run.status === 'failed' ? '失败' : run.status === 'partial' ? '部分成功' : '成功'
      const triggerLabel = run.trigger === 'auto' ? '定时' : run.trigger === 'startup' ? '启动补采' : '手动'
      const tasks = Array.isArray(run.tasks) ? run.tasks : []
      const cells = [
        ['新增线索', run.newItems || 0],
        ['其中含电话', run.withPhone || 0],
        ['已存在跳过', run.duplicate || 0],
        ['无联系方式跳过', run.skipped || 0],
        ['地区外跳过', run.outOfRegion || 0],
      ]
      return h(
        'section',
        { className: 'sw-card', 'aria-label': '最近运行' },
        h(
          'div',
          { className: 'sw-card-head' },
          h('div', { className: 'sw-card-heading' }, h('h2', { className: 'sw-card-title sw-card-title--lg' }, '最近运行'), h('p', { className: 'sw-card-sub' }, `${fmtDateTime(run.startedAt)} · ${triggerLabel}`)),
          h(Pill, { tone, dot: true }, statusLabel),
        ),
        h('div', { className: 'sw-mini-grid' }, cells.map(([label, value]) => h(MiniStat, { key: label, label, value: String(value) }))),
        tasks.length > 0
          ? h(
              'div',
              { className: 'sw-task-list' },
              tasks.map((task, index) =>
                h(
                  'div',
                  { key: `${task.channelName}-${index}`, className: 'sw-task-row' },
                  h('span', { className: `sw-task-icon${task.status === 'failed' ? ' is-failed' : ''}` }, h(Icon, { name: task.status === 'failed' ? 'x' : 'check', size: 16 })),
                  h('span', { className: 'sw-task-name' }, task.channelName),
                  h('span', { className: 'sw-task-meta' }, `${task.count || 0} 条线索（${task.withPhone || 0} 有电话）${task.details ? `，${task.details} 详情页` : ''}`),
                  task.error ? h('span', { className: 'sw-task-error' }, task.error) : null,
                ),
              ),
            )
          : null,
      )
    }

    function OverviewTab({ data, onSelectTab }) {
      const stats = data.stats || {}
      const schedule = data.schedule || {}
      const run = stats.lastRun || null
      const topics = data.topics || []
      const channels = data.channels || []
      const onboarding = topics.length === 0 || channels.length === 0
      const lastRunAt = run && run.startedAt ? fmtDateTime(run.startedAt) : '—'
      const dates = stats.dates || []
      const tasks = run && Array.isArray(run.tasks) ? run.tasks : []
      return h(
        'div',
        { className: 'sw-stack' },
        h(Progress, { runtime: data.runtime }),
        onboarding
          ? h(
              'section',
              { className: 'sw-onboarding', 'aria-label': '首次使用引导' },
              h('div', { className: 'sw-onboarding-icon' }, h(Icon, { name: 'sparkles', size: 24 })),
              h(
                'div',
                { className: 'sw-onboarding-main' },
                h('h2', { className: 'sw-onboarding-title' }, '三步开始采集'),
                h('p', { className: 'sw-onboarding-desc' }, '先加渠道（从哪里抓），再加主题与地区（关注什么、收哪里），之后每天定时自动采集；也可以随时在「线索」页点「立即采集」。'),
                h(
                  'div',
                  { className: 'sw-row' },
                  h(Button, { variant: 'primary', icon: 'plus', onClick: () => onSelectTab('channels') }, '① 去添加渠道'),
                  h(Button, { variant: 'secondary', icon: 'plus', onClick: () => onSelectTab('topics') }, '② 去添加主题与地区'),
                ),
              ),
            )
          : null,
        h(
          'section',
          { className: 'sw-kpis', 'aria-label': '关键指标' },
          h(StatCard, { label: '采集主题', value: Number(stats.topics) || 0, unit: '个', icon: 'sliders', tone: 'brand', sub: '标题或摘要命中关键词即进入识别' }),
          h(StatCard, { label: '采集渠道', value: `${stats.enabledChannels || 0} / ${stats.channels || 0}`, unit: '个启用', icon: 'radio', tone: 'success', sub: 'RSS · JSON · 网页列表 · 网页搜索' }),
          h(StatCard, { label: `线索（${stats.today || '—'}，含电话 ${stats.withPhoneToday || 0}）`, value: Number(stats.itemsTotal) || 0, unit: '条', icon: 'inbox', tone: 'brand', numeric: true, sub: `累计线索 ${stats.itemsTotal || 0} 条` }),
          h(StatCard, { label: '下次采集', value: schedule.enabled ? schedule.nextRunLabel || '—' : '已关闭', icon: 'calendar', tone: schedule.enabled ? 'brand' : 'neutral', compact: true, sub: schedule.enabled ? '每天定时自动采集' : '定时采集已关闭' }),
        ),
        h(
          'div',
          { className: 'sw-overview-grid' },
          h(
            'section',
            { className: 'sw-card' },
            h('div', { className: 'sw-card-head' }, h('h2', { className: 'sw-card-title' }, '定时任务'), schedule.enabled ? h(Pill, { tone: 'brand', dot: true }, '已启用') : h(Pill, { tone: 'neutral', dot: true }, '已关闭')),
            h(
              'div',
              { className: 'sw-info-list' },
              h('div', { className: 'sw-info-row' }, h(Icon, { name: 'clock', size: 16 }), h('span', null, `每天 ${schedule.time || '07:30'}（${schedule.timeZone || 'Asia/Shanghai'}）`)),
              h('div', { className: 'sw-info-row' }, h(Icon, { name: 'activity', size: 16 }), h('span', null, `上次采集：${lastRunAt}`)),
              h('div', { className: 'sw-info-row' }, h(Icon, { name: 'map-pin', size: 16 }), h('span', null, `当前范围：${(data.scope && data.scope.label) || '不限地区'}`)),
            ),
          ),
          h(
            'section',
            { className: 'sw-card' },
            h('div', { className: 'sw-card-head' }, h('h2', { className: 'sw-card-title' }, '最近每天的条目数')),
            dates.length > 0
              ? h(
                  'div',
                  { className: 'sw-chips' },
                  dates.slice(0, 10).map((bucket) =>
                    h(
                      'button',
                      { key: bucket.date, type: 'button', className: 'sw-chip', title: `查看 ${bucket.date} 的线索`, onClick: () => onSelectTab('results', bucket.date) },
                      `${bucket.date.slice(5)}（${bucket.count}）`,
                    ),
                  ),
                )
              : h('div', { className: 'sw-muted' }, '还没有采集记录。'),
          ),
        ),
        run
          ? h(RunSummary, { run })
          : h(
              'section',
              { className: 'sw-card' },
              h(EmptyState, { icon: 'inbox', tone: 'neutral', title: '还没有运行过', desc: '配置好渠道和主题后，点「立即采集」跑一次，或等待下一次定时采集。' }),
            ),
        tasks.length > 0
          ? h(
              'section',
              { className: 'sw-card' },
              h('div', { className: 'sw-card-head' }, h('h2', { className: 'sw-card-title' }, '渠道情况')),
              h(
                'div',
                { className: 'sw-task-list', style: { marginTop: 0, paddingTop: 0, borderTop: 'none' } },
                tasks.map((task, index) =>
                  h('div', { key: `${task.channelName}-${index}`, className: 'sw-task-row' }, h('span', { className: 'sw-task-name' }, `${task.channelName} · ${task.count || 0} 条线索（${task.withPhone || 0} 有电话）${task.details ? `，${task.details} 详情页` : ''}`)),
                ),
              ),
            )
          : null,
      )
    }

    // ------------------------------------------------------------------ 采集范围
    function ScopeCard({ data, draft, setDraft, onSave, busy }) {
      const scope = data.scope || {}
      const addRegion = (value) => {
        const text = String(value || '').trim()
        if (!text) return
        if (draft.regions.includes(text)) return
        setDraft({ ...draft, regions: [...draft.regions, text], input: '' })
      }
      const removeRegion = (value) => setDraft({ ...draft, regions: draft.regions.filter((item) => item !== value) })
      const unknownOptions = [
        { value: 'smart', label: '智能判断（推荐）' },
        { value: 'keep', label: '保留：地区不明也留下（更全，可能混入外地）' },
        { value: 'drop', label: '丢弃：只留明确命中地区的' },
      ]
      return h(
        'section',
        { className: 'sw-card sw-scope', 'aria-label': '采集范围' },
        h(
          'div',
          { className: 'sw-card-head' },
          h('div', { className: 'sw-card-heading' }, h('h2', { className: 'sw-card-title' }, '采集范围（地区）'), h('p', { className: 'sw-card-sub' }, `当前范围：${scope.label || '不限地区'}（${(scope.keywords || []).length} 个匹配关键词）。地区可以逐个添加城市，例如呼和浩特市、包头市；也可直接用「内蒙古」覆盖全区。`)),
          h(Pill, { tone: 'warning', icon: 'filter' }, '只保留地区命中范围的线索'),
        ),
        h(
          'div',
          { className: 'sw-scope-tags' },
          draft.regions.map((region) =>
            h(
              'span',
              { key: region, className: 'sw-region-chip' },
              h(Icon, { name: 'map-pin', size: 16 }),
              h('span', null, region),
              h('button', { type: 'button', className: 'sw-region-x', 'aria-label': `移除 ${region}`, title: `移除 ${region}`, onClick: () => removeRegion(region) }, h(Icon, { name: 'x', size: 16 })),
            ),
          ),
          draft.regions.length === 0 ? h('span', { className: 'sw-muted' }, '未设置：不限地区') : null,
        ),
        h(
          'div',
          { className: 'sw-row sw-scope-add' },
          h('input', {
            className: 'sw-input sw-scope-input',
            value: draft.input,
            placeholder: '输入城市或省份，例如：呼和浩特市',
            'aria-label': '添加地区',
            onChange: (event) => setDraft({ ...draft, input: event.target.value }),
            onKeyDown: (event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                addRegion(draft.input)
              }
            },
          }),
          h(Button, { variant: 'secondary', size: 'sm', icon: 'plus', onClick: () => addRegion(draft.input) }, '添加'),
          h(Button, { variant: 'ghost', size: 'sm', icon: 'x', onClick: () => setDraft({ ...draft, regions: [] }) }, '不限地区'),
          h(Button, { variant: 'ghost', size: 'sm', icon: 'map-pin', onClick: () => setDraft({ ...draft, regions: ['内蒙古'] }) }, '用内蒙古全省'),
        ),
        h(
          'div',
          { className: 'sw-row' },
          h('span', { className: 'sw-muted' }, '快捷添加：'),
          REGION_QUICK.filter((city) => !draft.regions.includes(city)).map((city) =>
            h('button', { key: city, type: 'button', className: 'sw-chip sw-chip--dashed', onClick: () => addRegion(city) }, h(Icon, { name: 'plus', size: 16 }), h('span', null, city)),
          ),
        ),
        h(
          'div',
          { className: 'sw-scope-foot' },
          h(
            FieldBox,
            { label: '地区识别不出来时' },
            h(Select, { value: draft.unknown, onChange: (value) => setDraft({ ...draft, unknown: value }), options: unknownOptions, ariaLabel: '地区识别不出来时', style: { width: 300, maxWidth: '100%' } }),
          ),
          h(
            'div',
            { className: 'sw-scope-save' },
            h('span', { className: 'sw-muted' }, `当前：${scope.summary || '不限地区'}`),
            h(Button, { variant: 'primary', icon: 'save', loading: busy === 'scope', disabled: busy === 'scope', onClick: onSave }, '保存范围'),
          ),
        ),
      )
    }

    // ------------------------------------------------------------------ 主题页
    function TopicsTab(props) {
      const { data, form, setForm, onSelect, onNew, onSave, onDelete, busy, dirty, scopeDraft, setScopeDraft, onSaveScope, onCancelConfirm } = props
      const topics = data.topics || []
      const channels = data.channels || []
      const selected = topics.find((topic) => topic.id === form.id) || null
      return h(
        'div',
        { className: 'sw-stack' },
        h(ScopeCard, { data, draft: scopeDraft, setDraft: setScopeDraft, onSave: onSaveScope, busy }),
        h(
          'div',
          { className: 'sw-split' },
          h(
            'aside',
            { className: 'sw-split-side', 'aria-label': '主题列表' },
            h(Button, { variant: 'secondary', icon: 'plus', className: 'sw-btn--block', onClick: onNew }, '＋ 新建主题'),
            topics.length === 0
              ? h('div', { className: 'sw-card sw-empty-small' }, h(EmptyState, { icon: 'sliders', title: '还没有采集主题', desc: '主题决定「关注什么」：标题或摘要命中关键词的页面才会进入线索识别。' }))
              : topics.map((topic) =>
                  h(
                    'button',
                    { key: topic.id, type: 'button', className: `sw-pick${topic.id === form.id ? ' is-active' : ''}`, 'aria-pressed': topic.id === form.id, onClick: () => onSelect(topic.id) },
                    h('div', { className: 'sw-pick-head' }, h('span', { className: 'sw-pick-title' }, topic.name || '未命名主题'), topic.id === form.id ? h('span', { className: 'sw-pick-check' }, h(Icon, { name: 'check', size: 16 })) : null),
                    h('div', { className: 'sw-pick-meta' }, `${(topic.keywords || []).join('、') || '无关键词'}`),
                    h('div', { className: 'sw-pick-meta' }, topic.channelIds && topic.channelIds.length > 0 ? `${topic.channelIds.length} 个渠道` : '全部渠道'),
                  ),
                ),
          ),
          h(
            'div',
            { className: 'sw-split-main' },
            h(
              'section',
              { className: 'sw-card sw-form-card' },
              h('div', { className: 'sw-card-head' }, h('h2', { className: 'sw-card-title' }, form.id ? `编辑主题：${form.name || '未命名'}` : '新建采集主题'), dirty ? h(Pill, { tone: 'warning', dot: true }, '未保存') : null),
              h(
                'div',
                { className: 'sw-form-grid' },
                h(Field, { label: '主题名称' }, h('input', { className: 'sw-input', value: form.name, placeholder: '例如：应急演练行业', onChange: (event) => setForm({ ...form, name: event.target.value }) })),
                h(Field, { label: '关键词', hint: '标题或摘要命中任一关键词即视为相关，多个用顿号分隔。' }, h('input', { className: 'sw-input', value: form.keywords, placeholder: '应急演练、消防、预案、招标', onChange: (event) => setForm({ ...form, keywords: event.target.value }) })),
                h(Field, { label: '备注' }, h('input', { className: 'sw-input', value: form.notes, placeholder: '可选', onChange: (event) => setForm({ ...form, notes: event.target.value }) })),
              ),
              h(
                'div',
                { className: 'sw-field' },
                h('span', { className: 'sw-field-label' }, '关注渠道（不选=全部渠道）'),
                channels.length === 0
                  ? h('div', { className: 'sw-muted' }, '还没有渠道。')
                  : h(
                      'div',
                      { className: 'sw-check-list' },
                      channels.map((channel) =>
                        h(
                          'label',
                          { key: channel.id, className: 'sw-check' },
                          h('input', {
                            type: 'checkbox',
                            checked: form.channelIds.includes(channel.id),
                            onChange: (event) => {
                              const checked = event.target.checked
                              setForm({ ...form, channelIds: checked ? [...form.channelIds, channel.id] : form.channelIds.filter((id) => id !== channel.id) })
                            },
                          }),
                          h('span', null, `${channel.name} · ${channel.typeLabel || channel.type}`),
                        ),
                      ),
                    ),
              ),
              h(
                'div',
                { className: 'sw-form-actions' },
                h(Button, { variant: 'primary', icon: 'save', loading: busy === 'topic-save', disabled: busy === 'topic-save', onClick: onSave }, '保存主题'),
                form.id ? h(Button, { variant: 'danger-ghost', icon: 'trash', onClick: onDelete }, '删除主题') : null,
                selected ? h('span', { className: 'sw-muted' }, `创建于 ${fmtDateTime(selected.createdAt)}`) : null,
              ),
            ),
          ),
        ),
        busy === 'topic-confirm'
          ? h(ConfirmModal, {
              icon: 'trash',
              title: '删除主题',
              desc: `删除主题「${form.name || '未命名'}」后，已采集的线索也会一起删除，且无法恢复。`,
              confirmLabel: '确认删除主题',
              onCancel: onCancelConfirm,
              onConfirm: onDelete,
            })
          : null,
      )
    }

    // ------------------------------------------------------------------ 渠道页
    function PresetCard({ presets, channels, onAdd, onAddAll, busy }) {
      const existing = new Set((channels || []).map((channel) => channel.name))
      const missing = presets.filter((preset) => !existing.has(preset.name))
      return h(
        'section',
        { className: 'sw-card sw-presets', 'aria-label': '常用平台' },
        h(
          'div',
          { className: 'sw-card-head' },
          h(
            'div',
            { className: 'sw-card-heading' },
            h('h2', { className: 'sw-card-title' }, '常用平台（一键添加）'),
            h('p', { className: 'sw-card-sub' }, '已实测过的平台清单：中国政府采购网是服务端渲染、能直接抓；内蒙古各级公共资源交易网站多是 JS 渲染或接口加密，抓不到列表，改用定向搜索覆盖（搜索结果里常有产权交易、政府采购云平台的公告）。'),
          ),
          h(Pill, { tone: 'brand' }, `内置 ${presets.length} 个`),
        ),
        h(
          'div',
          { className: 'sw-preset-list' },
          presets.map((preset) => {
            const has = existing.has(preset.name)
            return h(
              'button',
              { key: preset.name, type: 'button', title: preset.note || '', className: `sw-chip sw-preset${has ? ' is-added' : ''}`, disabled: has || Boolean(busy), onClick: () => onAdd(preset) },
              h(Icon, { name: has ? 'check' : 'plus', size: 16 }),
              h('span', null, preset.name),
            )
          }),
        ),
        missing.length > 0
          ? h('div', { className: 'sw-row' }, h(Button, { variant: 'primary', size: 'sm', icon: 'plus', disabled: Boolean(busy), onClick: onAddAll }, `一键添加全部（${missing.length} 个）`))
          : h('div', { className: 'sw-muted' }, '预置平台都已添加，可直接采集。'),
      )
    }

    function ChannelEditor({ form, setForm, onSave, onDelete, onTest, busy, testResult, dirty }) {
      const set = (patch) => setForm({ ...form, ...patch })
      const isSearch = form.type === 'search'
      const typeHint = (CHANNEL_TYPES.find((item) => item.key === form.type) || {}).hint || ''
      return h(
        'section',
        { className: 'sw-card sw-form-card', 'aria-label': '渠道编辑' },
        h('div', { className: 'sw-card-head' }, h('h2', { className: 'sw-card-title' }, form.id ? `编辑渠道：${form.name || '未命名'}` : '新建采集渠道'), dirty ? h(Pill, { tone: 'warning', dot: true }, '未保存') : null),
        h(
          'div',
          { className: 'sw-form-grid' },
          h(Field, { label: '名称' }, h('input', { className: 'sw-input', value: form.name, placeholder: '例如：应急管理部·通知公告', onChange: (event) => set({ name: event.target.value }) })),
          h(
            FieldBox,
            { label: '渠道类型' },
            h(Select, {
              value: form.type,
              onChange: (value) => set({ type: value }),
              options: CHANNEL_TYPES.map((item) => ({ value: item.key, label: item.label })),
              ariaLabel: '渠道类型',
              style: { width: '100%' },
            }),
          ),
        ),
        h('div', { className: 'sw-muted' }, typeHint),
        isSearch
          ? h(Field, { label: '搜索词', hint: '留空则用主题关键词搜索。' }, h('input', { className: 'sw-input', value: form.query, placeholder: '应急演练 内蒙古 招标', onChange: (event) => set({ query: event.target.value }) }))
          : h(Field, { label: '链接 *' }, h('input', { className: 'sw-input', value: form.url, placeholder: form.type === 'json' ? 'https://api.example.com/list?page=1' : 'https://www.example.com/news/', onChange: (event) => set({ url: event.target.value }) })),
        form.type === 'html'
          ? h(Field, { label: '链接过滤（可选）', hint: '只保留命中该正则的链接，例如 /tzgg/ 或 t\\d{8}_\\d+。' }, h('input', { className: 'sw-input sw-input--mono', value: form.linkPattern, placeholder: '/tzgg/|t\\d{8}_\\d+\\.htm', onChange: (event) => set({ linkPattern: event.target.value }) }))
          : null,
        form.type === 'json'
          ? h(
              'div',
              { className: 'sw-stack', style: { gap: 12 } },
              h(Field, { label: '数组路径（可选）', hint: '例如 data.list；不填会自动找第一个数组。' }, h('input', { className: 'sw-input sw-input--mono', value: form.itemPath, placeholder: 'data.list', onChange: (event) => set({ itemPath: event.target.value }) })),
              h(
                'div',
                { className: 'sw-form-grid' },
                h(Field, { label: '标题字段' }, h('input', { className: 'sw-input sw-input--mono', value: form.fieldTitle, placeholder: 'title', onChange: (event) => set({ fieldTitle: event.target.value }) })),
                h(Field, { label: '链接字段' }, h('input', { className: 'sw-input sw-input--mono', value: form.fieldLink, placeholder: 'link', onChange: (event) => set({ fieldLink: event.target.value }) })),
                h(Field, { label: '时间字段' }, h('input', { className: 'sw-input sw-input--mono', value: form.fieldDate, placeholder: 'publishTime', onChange: (event) => set({ fieldDate: event.target.value }) })),
                h(Field, { label: '摘要字段' }, h('input', { className: 'sw-input sw-input--mono', value: form.fieldSummary, placeholder: 'abstract', onChange: (event) => set({ fieldSummary: event.target.value }) })),
              ),
              h(
                'div',
                { className: 'sw-form-grid' },
                h(Field, { label: '公司字段（名录）' }, h('input', { className: 'sw-input sw-input--mono', value: form.fieldCompany, placeholder: 'orgName', onChange: (event) => set({ fieldCompany: event.target.value }) })),
                h(Field, { label: '联系人字段' }, h('input', { className: 'sw-input sw-input--mono', value: form.fieldContact, placeholder: 'contactPerson', onChange: (event) => set({ fieldContact: event.target.value }) })),
                h(Field, { label: '电话字段' }, h('input', { className: 'sw-input sw-input--mono', value: form.fieldPhone, placeholder: 'contactPhone', onChange: (event) => set({ fieldPhone: event.target.value }) })),
                h(Field, { label: '地区字段' }, h('input', { className: 'sw-input sw-input--mono', value: form.fieldRegion, placeholder: 'provinceCityArea', onChange: (event) => set({ fieldRegion: event.target.value }) })),
              ),
              h(Field, { label: '链接模板（列表只给 ID 时用）', hint: '例如 https://site/detail?id={sourceDataKey}' }, h('input', { className: 'sw-input sw-input--mono', value: form.linkTemplate, placeholder: 'https://site/detail?id={sourceDataKey}', onChange: (event) => set({ linkTemplate: event.target.value }) })),
              h('div', { className: 'sw-muted' }, '填了公司/电话字段就按「名录」处理：字段直映射，不按关键词筛；URL 里可用 {query} 插入查询词。'),
            )
          : null,
        h(
          'div',
          { className: 'sw-form-grid' },
          h(Field, { label: '每次最多取多少条', hint: '单个渠道一次最多产出多少条线索（1-200）。' }, h('input', { className: 'sw-input', type: 'number', min: 1, max: 200, value: form.limit, onChange: (event) => set({ limit: event.target.value }) })),
          h(Field, { label: '每个渠道最多抓几个详情页', hint: '0 表示不抓详情页（更快）。' }, h('input', { className: 'sw-input', type: 'number', min: 0, max: 20, value: form.detailLimit, onChange: (event) => set({ detailLimit: event.target.value }) })),
          h(Field, { label: '地区兜底', hint: '页面里识别不出地区时用。' }, h('input', { className: 'sw-input', value: form.region, placeholder: '呼和浩特市', onChange: (event) => set({ region: event.target.value }) })),
        ),
        h('div', null, h(Check, { checked: form.followDetail, onChange: (value) => set({ followDetail: value }) }, '缺字段时跟进详情页补全联系人/电话')),
        h(Field, { label: '备注' }, h('input', { className: 'sw-input', value: form.note, placeholder: '可选，说明这个渠道的用途', onChange: (event) => set({ note: event.target.value }) })),
        h(
          'div',
          { className: 'sw-form-actions' },
          h(Button, { variant: 'primary', icon: 'save', loading: busy === 'channel-save', disabled: busy === 'channel-save', onClick: onSave }, '保存渠道'),
          h(Button, { variant: 'secondary', icon: 'play', loading: busy === 'channel-test', disabled: busy === 'channel-test', onClick: onTest }, '测试渠道'),
          form.id ? h(Button, { variant: 'danger-ghost', icon: 'trash', onClick: onDelete }, '删除渠道') : null,
        ),
        testResult
          ? h(
              'div',
              { className: `sw-test-result${testResult.success ? '' : ' is-fail'}`, role: 'status' },
              testResult.success
                ? h(
                    React.Fragment,
                    null,
                    h('div', { className: 'sw-row' }, h(Pill, { tone: 'success', icon: 'check-circle' }, '可以识别'), h('span', { className: 'sw-muted sw-num' }, `${testResult.ms || 0} ms`)),
                    h('div', { className: 'sw-muted' }, `${testResult.leadCount || 0} 条线索（${testResult.withPhone || 0} 条有电话）`),
                    (testResult.samples || []).map((sample, index) =>
                      h(
                        'div',
                        { key: index, className: 'sw-sample' },
                        h('div', { className: 'sw-sample-title' }, sample.company || sample.title || '（未识别公司）'),
                        h('div', { className: 'sw-sample-meta' }, `${sample.contact ? `联系人：${sample.contact} ` : ''}${sample.phone ? `电话：${sample.phone} ` : ''}${sample.region || ''}`),
                      ),
                    ),
                  )
                : h('div', { className: 'sw-test-fail' }, testResult.message || '测试失败'),
            )
          : null,
      )
    }

    function ChannelsTab(props) {
      const { data, channelSel, form, setForm, onSelect, onNew, onSave, onDelete, onTest, busy, testResult, dirty, onAddPreset, onAddAllPresets, onCancelConfirm } = props
      const channels = data.channels || []
      return h(
        'div',
        { className: 'sw-stack' },
        h(PresetCard, { presets: CHANNEL_PRESETS, channels, onAdd: onAddPreset, onAddAll: onAddAllPresets, busy }),
        h(
          'div',
          { className: 'sw-split' },
          h(
            'aside',
            { className: 'sw-split-side', 'aria-label': '渠道列表' },
            h(Button, { variant: 'secondary', icon: 'plus', className: 'sw-btn--block', onClick: onNew }, '＋ 新建渠道'),
            channels.length === 0
              ? h('div', { className: 'sw-card sw-empty-small' }, h(EmptyState, { icon: 'radio', title: '还没有渠道', desc: '支持 RSS、JSON 接口、网页列表和网页搜索。' }))
              : channels.map((channel) =>
                  h(
                    'button',
                    { key: channel.id, type: 'button', className: `sw-pick${channel.id === channelSel ? ' is-active' : ''}`, 'aria-pressed': channel.id === channelSel, onClick: () => onSelect(channel.id) },
                    h('div', { className: 'sw-pick-head' }, h('span', { className: 'sw-pick-title' }, channel.name || '未命名渠道'), h(Pill, { tone: channel.enabled ? 'neutral' : 'warning' }, channel.enabled ? channel.typeLabel || channel.type : '已停用')),
                    h('div', { className: 'sw-pick-url' }, channel.url || channel.query || '—'),
                    channel.lastStatus
                      ? h('div', { className: 'sw-pick-meta' }, `${channel.lastStatus === 'ok' ? '成功' : '失败'} · ${channel.lastCount || 0} 条线索 · ${channel.lastWithPhone || 0} 条有电话${channel.lastError ? ` · ${channel.lastError}` : ''}`)
                      : h('div', { className: 'sw-pick-meta' }, '还未运行'),
                  ),
                ),
          ),
          h('div', { className: 'sw-split-main' }, h(ChannelEditor, { form, setForm, onSave, onDelete, onTest, busy, testResult, dirty })),
        ),
        busy === 'channel-confirm'
          ? h(ConfirmModal, {
              icon: 'trash',
              title: '删除渠道',
              desc: `删除渠道「${form.name || '未命名渠道'}」后，已采集的结果会保留。`,
              confirmLabel: '确认删除渠道',
              onCancel: onCancelConfirm,
              onConfirm: onDelete,
            })
          : null,
      )
    }

    // ------------------------------------------------------------------ 定时页
    function ScheduleTab({ data, draft, setDraft, onSave, onRun, busy }) {
      const schedule = data.schedule || {}
      const set = (patch) => setDraft({ ...draft, ...patch })
      return h(
        'div',
        { className: 'sw-stack' },
        h(
          'section',
          { className: 'sw-card sw-form-card' },
          h('div', { className: 'sw-card-head' }, h('h2', { className: 'sw-card-title sw-card-title--lg' }, '定时任务'), h(Pill, { tone: draft.enabled ? 'brand' : 'neutral', dot: true }, draft.enabled ? '已启用' : '已关闭')),
          h(
            'div',
            { className: 'sw-switch-list' },
            h(Switch, { checked: draft.enabled, onChange: (value) => set({ enabled: value }), label: '启用每日定时采集' }),
            h(Switch, { checked: draft.catchUp, onChange: (value) => set({ catchUp: value }), label: '启动时补采错过的时间点' }),
          ),
          h(
            'div',
            { className: 'sw-form-grid' },
            h(Field, { label: '每天几点' }, h('input', { className: 'sw-input sw-input--mono', value: draft.time, placeholder: '07:30', onChange: (event) => set({ time: event.target.value }) })),
            h(Field, { label: '时区' }, h('input', { className: 'sw-input sw-input--mono', value: draft.timeZone, onChange: (event) => set({ timeZone: event.target.value }) })),
            h(Field, { label: '结果保留天数', hint: '超过天数的条目与去重记录会被清理（1-365）。' }, h('input', { className: 'sw-input sw-input--mono', type: 'number', min: 1, max: 365, value: draft.retainDays, onChange: (event) => set({ retainDays: event.target.value }) })),
            h(Field, { label: '单次采集上限（条）', hint: '一次最多收录多少条，避免首次采集把库撑满（10-1000）。' }, h('input', { className: 'sw-input sw-input--mono', type: 'number', min: 10, max: 1000, value: draft.maxItemsPerRun, onChange: (event) => set({ maxItemsPerRun: event.target.value }) })),
          ),
          h(
            'div',
            { className: 'sw-form-actions' },
            h(Button, { variant: 'primary', icon: 'save', loading: busy === 'schedule-save', disabled: busy === 'schedule-save', onClick: onSave }, '保存定时'),
            h(Button, { variant: 'secondary', icon: 'play', loading: busy === 'run', disabled: busy === 'run' || Boolean(data.runtime), onClick: onRun }, '立即采集'),
          ),
        ),
        h(
          'section',
          { className: 'sw-card' },
          h('div', { className: 'sw-card-head' }, h('h2', { className: 'sw-card-title' }, '当前状态')),
          h(
            'div',
            { className: 'sw-kpis sw-kpis--3' },
            h(StatCard, { label: '下次采集', value: schedule.enabled ? schedule.nextRunLabel || '—' : '已关闭', icon: 'calendar', tone: 'brand', compact: true }),
            h(StatCard, { label: '上次采集', value: schedule.lastRunLabel || '—', icon: 'clock', tone: 'neutral', compact: true }),
            h(StatCard, { label: '上次结果', value: schedule.lastRunStatusLabel ? `${schedule.lastRunStatusLabel} · ${schedule.lastRunNew || 0} 条` : '—', icon: 'activity', tone: 'success', compact: true }),
          ),
          h('div', { className: 'sw-note' }, h(Icon, { name: 'info', size: 16 }), h('span', null, '采集是插件自己的计时器：Harness 关闭时不采集，重新打开后如果错过了当天时间点，会在启动约 20 秒后补采一次。')),
        ),
      )
    }


    // ------------------------------------------------------------------ 线索页
    const LEAD_COLUMNS = ['公司名称', '联系人', '联系电话', '地区', '采集时间', '操作']

    const leadLine = (lead) => [lead.company || lead.title || '', lead.contact || '', lead.phone || '', lead.region || '', lead.sourceUrl || ''].join('\t')

    /** 这条线索能不能勾选写入 CRM：必须有电话，且还没同步过。 */
    const selectable = (item) => Boolean(item && item.phone) && item.syncState !== 'synced'

    function LeadRow({ item, onDelete, onShowDetail, busy, selected, onToggleSelect, onCrmPushOne }) {
      const muted = (text) => (text ? text : '—')
      const canSelect = selectable(item)
      const pushing = busy === `crm-one:${item.id}`
      const syncTip = canSelect ? '勾选后可写入 CRM' : item.syncState === 'synced' ? '已同步' : '没有手机号，不能写入 CRM'
      return h(
        'tr',
        { className: `sw-tr${selected ? ' is-selected' : ''}${item.syncState === 'synced' ? ' is-synced' : ''}` },
        h('td', { className: 'sw-td sw-td--check' }, h('input', { type: 'checkbox', checked: selected, disabled: !canSelect, title: syncTip, 'aria-label': `选择线索 ${item.company || item.title || item.id}`, onChange: () => onToggleSelect(item) })),
        h(
          'td',
          { className: 'sw-td sw-td--company' },
          h('div', { className: 'sw-company' }, h('span', { className: 'sw-company-name' }, item.company || item.title || '（未识别公司）'), item.syncState === 'synced' ? h(Pill, { tone: 'success', icon: 'check-circle' }, '已同步') : null),
          item.sourceName ? h('div', { className: 'sw-subline' }, h(Icon, { name: 'globe', size: 16 }), h('span', null, item.sourceName)) : null,
        ),
        h('td', { className: 'sw-td' }, muted(item.contact)),
        h('td', { className: 'sw-td sw-td--phone' }, item.phone ? h('span', { className: 'sw-phone' }, item.phone) : h(Pill, { tone: 'warning' }, '无手机号')),
        h('td', { className: 'sw-td' }, muted(item.region)),
        h('td', { className: 'sw-td sw-td--num sw-num' }, fmtDateTime(item.fetchedAt) || '—'),
        h(
          'td',
          { className: 'sw-td sw-td--actions' },
          item.syncState === 'synced'
            ? null
            : h(Button, { variant: 'secondary', size: 'sm', icon: 'send', loading: pushing, disabled: !canSelect || pushing, title: canSelect ? '把这条线索写入 CRM 线索池' : '没有手机号，不能写入 CRM', onClick: () => onCrmPushOne(item) }, pushing ? '写入中…' : '写入 CRM'),
          h(Button, { variant: 'ghost', size: 'sm', icon: 'eye', onClick: () => onShowDetail(item) }, '详情'),
          h(Button, { variant: 'danger-ghost', size: 'sm', icon: 'trash', onClick: () => onDelete(item) }, '删除'),
        ),
      )
    }

    function LeadTable({ items, onDelete, onShowDetail, busy, selected, onToggleSelect, onSelectAll, onCrmPushOne }) {
      const selectableItems = items.filter(selectable)
      const allSelected = selectableItems.length > 0 && selectableItems.every((item) => selected.includes(item.id))
      return h(
        'div',
        { className: 'sw-table-wrap' },
        h(
          'table',
          { className: 'sw-table' },
          h(
            'thead',
            null,
            h(
              'tr',
              null,
              h(
                'th',
                { className: 'sw-th sw-th--check', scope: 'col' },
                h('input', { type: 'checkbox', checked: allSelected, disabled: selectableItems.length === 0, title: '全选本页可写线索', 'aria-label': '全选本页可写线索', onChange: () => onSelectAll(allSelected ? [] : selectableItems.map((item) => item.id)) }),
              ),
              LEAD_COLUMNS.map((label) =>
                h('th', { key: label, scope: 'col', className: `sw-th${label === '采集时间' || label === '联系电话' ? ' sw-th--num' : ''}${label === '操作' ? ' sw-th--actions' : ''}` }, label),
              ),
            ),
          ),
          h('tbody', null, items.map((item) => h(LeadRow, { key: item.id, item, onDelete, onShowDetail, busy, selected: selected.includes(item.id), onToggleSelect, onCrmPushOne }))),
        ),
      )
    }

    function LeadDetail({ item, onClose, onCopy }) {
      if (!item) return null
      const rowOf = (label, value) =>
        h(
          'div',
          { key: label, className: 'sw-detail-row' },
          h('div', { className: 'sw-detail-label' }, label),
          h('div', { className: 'sw-detail-value' }, value || '—'),
        )
      return h(
        Dialog,
        {
          title: '线索详情',
          icon: 'file-text',
          tone: 'brand',
          width: 560,
          onClose,
          footer: [
            h(Button, { key: 'copy', variant: 'secondary', icon: 'copy', onClick: () => onCopy(item) }, '复制'),
            h(Button, { key: 'close', variant: 'primary', onClick: onClose }, '关闭'),
          ],
        },
        h(
          'div',
          { className: 'sw-detail' },
          rowOf('公司名称', item.company || item.title),
          rowOf('联系人', item.contact),
          rowOf('联系电话', item.phone ? h('span', { className: 'sw-num' }, item.phone) : ''),
          rowOf('地区', item.region),
          rowOf('主题', item.topicName),
          rowOf('渠道', item.sourceName),
          rowOf('采集时间', fmtDateTime(item.fetchedAt) ? h('span', { className: 'sw-num' }, fmtDateTime(item.fetchedAt)) : ''),
          rowOf('发布时间', item.publishedAt),
          rowOf('备注', item.note),
          rowOf(
            '来源网址',
            item.sourceUrl
              ? h('a', { className: 'sw-detail-link', href: item.sourceUrl, target: '_blank', rel: 'noreferrer' }, h(Icon, { name: 'external-link', size: 16 }), h('span', null, item.sourceUrl))
              : '',
          ),
        ),
      )
    }

    /** 预检 / 写入结果里每种状态的文案与语义色调。 */
    function crmStatusLabel(item) {
      switch (item.status) {
        case 'ok':
          return { label: '可写入', tone: 'success' }
        case 'no_phone':
          return { label: '无手机号，跳过', tone: 'warning' }
        case 'dup_phone':
          return { label: '手机号已存在（线索/联系人/客户），已标记同步', tone: 'danger' }
        case 'dup_name':
          return { label: '公司名已存在（线索/客户），已标记同步', tone: 'danger' }
        case 'synced':
          return { label: '已同步过', tone: 'neutral' }
        case 'missing':
          return { label: '线索已被删除', tone: 'neutral' }
        case 'failed':
          return { label: `写入失败${item.error ? `：${item.error}` : ''}`, tone: 'danger' }
        case 'created_no_pool':
          return { label: `已建线索但移入池失败${item.error ? `：${item.error}` : ''}`, tone: 'warning' }
        default:
          return { label: String(item.status || ''), tone: 'neutral' }
      }
    }

    /** CRM 预检弹窗：逐条显示能不能写入，确认后只写入 ok 的行。 */
    function CrmPrecheck({ result, onClose, onConfirm, busy }) {
      if (!result) return null
      const ready = (result.items || []).filter((item) => item.status === 'ok')
      const pushing = busy === 'crm-push'
      return h(
        Dialog,
        {
          title: '写入 CRM 预检',
          icon: 'shield',
          tone: 'brand',
          width: 620,
          onClose,
          footer: [
            h(Button, { key: 'cancel', variant: 'secondary', onClick: onClose }, '关闭'),
            h(Button, { key: 'confirm', variant: 'primary', icon: 'send', loading: pushing, disabled: ready.length === 0 || pushing, onClick: () => onConfirm(ready.map((item) => item.id)) }, pushing ? '写入中…' : `确认写入 ${ready.length} 条`),
          ],
        },
        h(
          'div',
          { className: 'sw-modal-tags' },
          h(Pill, { tone: 'success', dot: true }, `可写入 ${result.ready || 0} 条`),
          h(Pill, { tone: 'danger', dot: true }, `已存在 ${result.duplicated || 0} 条（已标记同步）`),
          h(Pill, { tone: 'warning', dot: true }, `无手机号 ${result.noPhone || 0} 条`),
        ),
        h(
          'div',
          { className: 'sw-modal-list' },
          (result.items || []).map((item) => {
            const meta = crmStatusLabel(item)
            return h(
              'div',
              { key: item.id, className: 'sw-modal-item' },
              h('div', { className: 'sw-modal-item-main' }, h('div', { className: 'sw-modal-item-name' }, item.name || item.id), h('div', { className: 'sw-modal-item-sub sw-num' }, item.phone || '—')),
              h('div', { className: `sw-modal-item-state is-${meta.tone}` }, meta.label),
            )
          }),
        ),
      )
    }

    /** 写入完成后的结果弹窗：成功/失败条数 + 每条原因。 */
    function CrmResult({ result, onClose }) {
      if (!result) return null
      const created = Number(result.created) || 0
      const failed = Number(result.failed) || 0
      const items = result.items || []
      const tone = failed > 0 ? (created > 0 ? 'warning' : 'danger') : 'success'
      const icon = failed > 0 ? (created > 0 ? 'alert-triangle' : 'alert-circle') : 'check-circle'
      return h(
        Dialog,
        {
          title: 'CRM 写入结果',
          icon,
          tone,
          width: 620,
          onClose,
          footer: [h(Button, { key: 'close', variant: 'primary', onClick: onClose }, '关闭')],
        },
        h(
          'div',
          { className: 'sw-modal-tags' },
          h(Pill, { tone: 'success', dot: true }, `成功 ${created} 条`),
          failed > 0 ? h(Pill, { tone: 'danger', dot: true }, `失败 ${failed} 条`) : null,
          items.length > created + failed ? h(Pill, { tone: 'neutral', dot: true }, `跳过 ${items.length - created - failed} 条`) : null,
        ),
        h(
          'div',
          { className: 'sw-modal-list' },
          items.map((item) => {
            const meta = crmStatusLabel(item)
            return h(
              'div',
              { key: item.id, className: 'sw-modal-item' },
              h('div', { className: 'sw-modal-item-main' }, h('div', { className: 'sw-modal-item-name' }, item.name || item.id), h('div', { className: 'sw-modal-item-sub sw-num' }, item.phone || '—')),
              h('div', { className: `sw-modal-item-state is-${meta.tone}` }, meta.label),
            )
          }),
        ),
      )
    }

    /** 右上角全局提示（页面级 / 系统级结果），6 秒后自动消失。 */
    function Toast({ toast, onClose }) {
      const tone = toast.tone === 'danger' ? 'danger' : toast.tone === 'warn' ? 'warning' : toast.tone === 'idle' ? 'info' : 'success'
      const title = toast.title || (toast.tone === 'danger' ? '操作失败' : '操作成功')
      const icon = tone === 'success' ? 'check' : tone === 'danger' ? 'x' : tone === 'warning' ? 'alert-triangle' : 'info'
      return h(
        'div',
        { className: `sw-toast sw-toast--${tone}`, role: tone === 'danger' ? 'alert' : 'status', 'aria-live': tone === 'danger' ? 'assertive' : 'polite' },
        h('span', { className: 'sw-toast-icon' }, h(Icon, { name: icon, size: 16, strokeWidth: tone === 'success' || tone === 'danger' ? 3.4 : 2.6 })),
        h('div', { className: 'sw-toast-main' }, h('div', { className: 'sw-toast-title' }, title), toast.detail ? h('div', { className: 'sw-toast-detail' }, toast.detail) : null),
        h('button', { type: 'button', className: 'sw-toast-close', 'aria-label': '关闭提示', title: '关闭提示', onClick: onClose }, h(Icon, { name: 'x', size: 16 })),
      )
    }

    function ResultsTab(props) {
      const { data, filters, setFilters, results, onLoad, busy, onRun, onClear, onNotice, onDelete, detail, onShowDetail, onCloseDetail, onCopyDetail, crmOptions, crmBusy, selected, onToggleSelect, onSelectAll, onCrmPrecheck, onCrmConfig, crmPre, onCrmClose, onCrmConfirm, onCrmPushOne, onSelectTab, onCancelConfirm } = props
      const dates = (results && results.dates) || (data.stats && data.stats.dates) || []
      const items = (results && results.items) || []
      const total = results ? Number(results.total) || 0 : 0
      const page = results ? Number(results.page) || 1 : 1
      const pages = results ? Math.max(1, Number(results.pages) || 1) : 1
      const pageSize = results ? Number(results.pageSize) || 20 : Number(filters.pageSize) || 20
      const pageSizes = (data.limits && data.limits.pageSizes) || [20, 50, 100]
      const withPhone = items.filter((item) => item.phone).length
      const groups = useMemo(() => {
        const map = new Map()
        for (const item of items) {
          const key = item.topicName || '未分类'
          if (!map.has(key)) map.set(key, [])
          map.get(key).push(item)
        }
        return [...map.entries()]
      }, [results])
      const exportParams = new URLSearchParams()
      if (filters.date) exportParams.set('date', filters.date)
      if (filters.topic) exportParams.set('topic', filters.topic)
      if (filters.q) exportParams.set('q', filters.q)
      if (filters.hasPhone) exportParams.set('hasPhone', '1')
      if (filters.sync && filters.sync !== 'all') exportParams.set('sync', filters.sync)
      const exportUrl = `/data-collector/results/export?${exportParams.toString()}&format=xlsx`
      const apply = (patch) => {
        const next = { ...filters, page: 1, ...patch }
        setFilters(next)
        onLoad(next)
      }
      const goPage = (target) => {
        const next = Math.max(1, Math.min(pages, Number(target) || 1))
        const value = { ...filters, page: next }
        setFilters(value)
        onLoad(value)
      }
      const changePageSize = (size) => {
        const value = { ...filters, page: 1, pageSize: Number(size) || 20 }
        setFilters(value)
        onLoad(value)
      }
      const copyVisible = async () => {
        const lines = items.map(leadLine)
        try {
          if (typeof navigator === 'undefined' || !navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('当前浏览器不支持自动复制')
          await navigator.clipboard.writeText(lines.join('\n'))
          if (typeof onNotice === 'function') onNotice({ tone: 'ok', text: `已复制本页 ${lines.length} 条线索（制表符分隔，可直接粘到 Excel）。` })
        } catch (error) {
          if (typeof onNotice === 'function') onNotice({ tone: 'danger', text: `复制失败：${msg(error)}` })
        }
      }
      const statusTabs = [
        { key: 'all', label: '全部', tone: 'brand' },
        { key: 'today', label: '今日采集', tone: 'brand' },
        { key: 'unsynced', label: '未同步', tone: 'warning' },
        { key: 'synced', label: '已同步', tone: 'success' },
        { key: 'failed', label: '写入失败', tone: 'danger' },
        { key: 'no_phone', label: '无手机号', tone: 'neutral' },
      ]
      const counts = (results && results.statusCounts) || {}
      const topicOptions = [{ value: '', label: '全部主题' }].concat((data.topics || []).map((topic) => ({ value: topic.id, label: topic.name })))
      const poolOptions = crmOptions && crmOptions.pools && crmOptions.pools.length > 0 ? [{ value: '', label: '选择线索池' }].concat(crmOptions.pools.map((pool) => ({ value: pool.id, label: pool.name }))) : null
      const confirmingLead = busy && busy.startsWith('lead-confirm:') ? items.find((item) => `lead-confirm:${item.id}` === busy) || null : null
      const neverCollected = data.stats && data.stats.itemsTotal === 0
      const noChannels = data.stats && data.stats.channels === 0
      const emptyDesc = noChannels
        ? '还没有采集渠道：先到「采集渠道」页签添加一个（RSS / 网页列表 / 网页搜索都可以）。'
        : neverCollected
          ? '还没有任何线索：点「立即采集」跑一次，或等下次定时采集。'
          : '换个日期、换个主题，或清空搜索词再试。'
      const emptyAction = noChannels
        ? h(Button, { variant: 'primary', icon: 'plus', onClick: () => onSelectTab && onSelectTab('channels') }, '去添加渠道')
        : neverCollected
          ? h(Button, { variant: 'primary', icon: 'play', loading: busy === 'run', disabled: busy === 'run' || Boolean(data.runtime), onClick: onRun }, '立即采集')
          : h(Button, { variant: 'secondary', icon: 'x', onClick: () => apply({ date: '', topic: '', q: '', hasPhone: false, sync: 'all' }) }, '清除筛选')
      return h(
        'div',
        { className: 'sw-stack' },
        h(Progress, { runtime: data.runtime }),
        h(
          'section',
          { className: 'sw-card sw-filters', 'aria-label': '线索筛选' },
          h(
            'div',
            { className: 'sw-filter-block' },
            h(
              'div',
              { className: 'sw-chips', role: 'group', 'aria-label': '按同步状态筛选' },
              statusTabs.map((item) => {
                const count = item.key === 'all' ? counts.all : item.key === 'no_phone' ? counts.noPhone : counts[item.key]
                return h(
                  'button',
                  { key: item.key, type: 'button', className: `sw-chip${(filters.sync || 'all') === item.key ? ' is-active' : ''}`, 'aria-pressed': (filters.sync || 'all') === item.key, onClick: () => apply({ sync: item.key }) },
                  h('span', { className: `sw-status-dot sw-status-dot--${item.tone}` }),
                  `${item.label}${typeof count === 'number' ? `（${count}）` : ''}`,
                )
              }),
            ),
            h(
              'div',
              { className: 'sw-chips', role: 'group', 'aria-label': '按采集日期筛选' },
              h('button', { type: 'button', className: `sw-chip${filters.date === '' ? ' is-active' : ''}`, 'aria-pressed': filters.date === '', onClick: () => apply({ date: '' }) }, '全部日期'),
              dates.slice(0, 8).map((bucket) => h('button', { key: bucket.date, type: 'button', className: `sw-chip${filters.date === bucket.date ? ' is-active' : ''}`, 'aria-pressed': filters.date === bucket.date, onClick: () => apply({ date: bucket.date }) }, `${bucket.date.slice(5)}（${bucket.count}）`)),
            ),
          ),
          h(
            'div',
            { className: 'sw-filter-row' },
            h(Select, { value: filters.topic, onChange: (value) => apply({ topic: value }), options: topicOptions, ariaLabel: '按主题筛选', style: { width: 190, flex: '0 0 190px' } }),
            h(
              'div',
              { className: 'sw-search' },
              h(Icon, { name: 'search', size: 16 }),
              h('input', {
                className: 'sw-input sw-search-input',
                value: filters.q,
                placeholder: '搜索公司 / 联系人 / 电话 / 地区 / 来源',
                'aria-label': '搜索线索',
                onChange: (event) => setFilters({ ...filters, q: event.target.value }),
                onKeyDown: (event) => {
                  if (event.key === 'Enter') apply({})
                },
              }),
            ),
            h(Button, { variant: 'primary', size: 'sm', icon: 'search', onClick: () => apply({}) }, '搜索'),
            h(Button, { variant: filters.hasPhone ? 'secondary' : 'ghost', size: 'sm', icon: 'phone', 'aria-pressed': Boolean(filters.hasPhone), onClick: () => apply({ hasPhone: !filters.hasPhone }) }, '只看有电话'),
          ),
          h(
            'div',
            { className: 'sw-form-actions' },
            h(Button, { variant: 'secondary', size: 'sm', icon: 'download', onClick: () => downloadFile(exportUrl) }, '导出 Excel'),
            h(Button, { variant: 'secondary', size: 'sm', icon: 'copy', onClick: copyVisible }, '复制本页'),
            h(Button, { variant: 'ghost', size: 'sm', icon: 'trash', onClick: () => onClear() }, '清空线索'),
            h(Button, { variant: 'primary', size: 'sm', icon: 'play', loading: busy === 'run', disabled: busy === 'run' || Boolean(data.runtime), onClick: onRun }, '立即采集'),
          ),
          h(
            'div',
            { className: 'sw-crm-bar' },
            h(
              'div',
              { className: 'sw-crm-bar-main' },
              crmOptions
                ? crmOptions.configured === false
                  ? h(Pill, { tone: 'neutral' }, 'CRM：未配置')
                  : h(Pill, { tone: crmOptions.writable ? 'success' : 'danger', dot: true }, crmOptions.writable ? 'CRM：可写' : 'CRM：只读')
                : h(Pill, { tone: 'neutral' }, 'CRM：未接入'),
              poolOptions ? h(Select, { value: (crmOptions.crm && crmOptions.crm.poolId) || '', onChange: (value) => onCrmConfig(value), options: poolOptions, ariaLabel: '选择线索池', style: { width: 210 } }) : null,
              h('span', { className: 'sw-muted sw-num' }, `已选 ${selected.length} 条`),
            ),
            h(Button, { variant: 'primary', size: 'sm', icon: 'send', loading: crmBusy === 'precheck', disabled: selected.length === 0 || crmBusy === 'precheck', onClick: onCrmPrecheck }, crmBusy === 'precheck' ? '预检中…' : '写入 CRM'),
          ),
          crmOptions && crmOptions.warnings && crmOptions.warnings.length > 0
            ? h('div', { className: 'sw-inline-error' }, h(Icon, { name: 'alert-triangle', size: 16 }), h('span', null, `CRM 清单拉取失败：${crmOptions.warnings.map((item) => `${item.source}：${item.message}`).join('；')}。可在「CRM」页手动填写 ID。`))
            : null,
        ),
        results === null
          ? busy === 'results'
            ? h('section', { className: 'sw-card' }, h('div', { className: 'sw-row' }, h('span', { className: 'sw-spinner sw-spinner--brand', 'aria-hidden': 'true' }), h('span', { className: 'sw-muted' }, '加载中…')))
            : h('section', { className: 'sw-card' }, h(EmptyState, { icon: 'inbox', tone: 'neutral', title: '还没有加载线索', desc: '点击下方按钮加载线索。', action: h(Button, { variant: 'primary', icon: 'refresh', onClick: () => onLoad(filters) }, '加载线索') }))
          : total === 0
            ? h('section', { className: 'sw-card' }, h(EmptyState, { icon: noChannels ? 'radio' : 'filter', tone: noChannels ? 'brand' : 'neutral', title: '当前筛选下没有线索', desc: emptyDesc, action: emptyAction }))
            : h(
                'div',
                { className: 'sw-results' },
                h(
                  'div',
                  { className: 'sw-results-bar' },
                  h('span', { className: 'sw-results-summary' }, `共 ${total} 条线索 · 第 ${page} / ${pages} 页 · 本页 ${items.length} 条（${withPhone} 条有电话）`),
                  h(
                    'div',
                    { className: 'sw-pager' },
                    h('span', { className: 'sw-muted' }, '每页'),
                    h(Select, { value: String(pageSize), onChange: changePageSize, options: pageSizes.map((size) => ({ value: String(size), label: `${size} 条` })), ariaLabel: '每页条数', style: { width: 108 } }),
                    h(Button, { variant: 'secondary', size: 'sm', icon: 'chevron-left', disabled: page <= 1, onClick: () => goPage(page - 1) }, '上一页'),
                    h('span', { className: 'sw-page-num' }, `${page} / ${pages}`),
                    h(Button, { variant: 'secondary', size: 'sm', iconRight: 'chevron-right', disabled: page >= pages, onClick: () => goPage(page + 1) }, '下一页'),
                  ),
                ),
                groups.map(([topicName, rows]) =>
                  h(
                    'section',
                    { key: topicName, className: 'sw-card sw-lead-group' },
                    h('div', { className: 'sw-lead-group-head' }, h('h2', { className: 'sw-card-title' }, `${topicName}（${rows.length} 条 · ${rows.filter((item) => item.phone).length} 条有电话）`)),
                    h(LeadTable, { items: rows, onDelete, onShowDetail, busy, selected, onToggleSelect, onSelectAll, onCrmPushOne }),
                  ),
                ),
              ),
        detail ? h(LeadDetail, { item: detail, onClose: onCloseDetail, onCopy: onCopyDetail }) : null,
        crmPre ? h(CrmPrecheck, { result: crmPre, onClose: onCrmClose, onConfirm: onCrmConfirm, busy: crmBusy }) : null,
        busy === 'clear-confirm'
          ? h(ConfirmModal, {
              icon: 'trash',
              title: '清空线索',
              desc: '会删除全部线索与去重记录（主题和渠道配置保留），且无法恢复。',
              confirmLabel: '确认清空线索',
              onCancel: onCancelConfirm,
              onConfirm: onClear,
            })
          : null,
        confirmingLead
          ? h(ConfirmModal, {
              icon: 'trash',
              title: '删除线索',
              desc: `删除线索「${confirmingLead.company || confirmingLead.title || confirmingLead.id}」后，同一条线索以后还会被抓回来。`,
              confirmLabel: '确认删除',
              onCancel: onCancelConfirm,
              onConfirm: () => onDelete(confirmingLead),
            })
          : null,
      )
    }


    // ------------------------------------------------------------------ CRM 页
    function CrmTab({ data, crmStatus, crmProbe, crmOptions, busy, onSaveConnection, onTest, onCrmConfig, onRefresh }) {
      const saved = (crmStatus && crmStatus.crm) || {}
      const [form, setForm] = useState({
        baseUrl: saved.baseUrl || '',
        accessKey: '',
        secretKey: '',
        organizationId: saved.organizationId || '',
        readOnly: saved.readOnly !== false,
      })
      const [loadedAt, setLoadedAt] = useState(saved.baseUrl || '')
      const [manualPoolId, setManualPoolId] = useState('')
      const [manualProductId, setManualProductId] = useState('')
      if ((saved.baseUrl || '') !== loadedAt) {
        // 服务端配置变化（首次加载 / 保存后）时同步表单
        setLoadedAt(saved.baseUrl || '')
        setForm({ baseUrl: saved.baseUrl || '', accessKey: '', secretKey: '', organizationId: saved.organizationId || '', readOnly: saved.readOnly !== false })
      }
      const configured = Boolean(crmStatus && crmStatus.configured)
      const writable = saved.readOnly === false
      const probing = busy === 'crm-test'
      const saving = busy === 'crm-connect'
      const set = (patch) => setForm((prev) => ({ ...prev, ...patch }))
      const probe = crmProbe
      const pools = (crmOptions && crmOptions.pools) || []
      const products = (crmOptions && crmOptions.products) || []
      const poolValue = (crmOptions && crmOptions.crm && crmOptions.crm.poolId) || ''
      const productValue = (crmOptions && crmOptions.crm && crmOptions.crm.productId) || ''
      const poolOptions = [{ value: '', label: '选择线索池' }].concat(pools.map((pool) => ({ value: pool.id, label: pool.name })))
      const productOptions = [{ value: '', label: '不指定产品' }].concat(products.map((product) => ({ value: product.id, label: product.name })))
      const probeOkText = probe
        ? probe.ok
          ? `连接正常${(() => {
              const who = probe.identity || {}
              const name = who.name || who.userName || who.userId || who.id || ''
              const phone = who.phone || ''
              return name || phone ? `：${name}${phone ? ` / ${phone}` : ''}` : ''
            })()}`
          : `连接失败：${probe.message || '未知错误'}`
        : ''
      return h(
        'div',
        { className: 'sw-stack' },
        h(
          'section',
          { className: 'sw-card' },
          h(
            'div',
            { className: 'sw-card-head' },
            h(
              'div',
              { className: 'sw-card-heading' },
              h('h2', { className: 'sw-card-title sw-card-title--lg' }, 'CRM 连接'),
              h(
                'div',
                { className: 'sw-row', style: { marginTop: 8 } },
                h(Pill, { tone: writable ? 'danger' : 'success', dot: true }, writable ? '可写：会写入 CRM' : '只读：拒绝写入'),
                saved.baseUrl ? h('span', { className: 'sw-muted sw-mono' }, saved.baseUrl) : h('span', { className: 'sw-muted' }, '还没有服务器地址'),
                saved.accessKey ? h('span', { className: 'sw-muted' }, `Key：${saved.accessKey}`) : null,
              ),
            ),
            h(Pill, { tone: configured ? 'success' : 'warning', dot: true }, configured ? '已配置' : '未配置'),
          ),
          probe ? h(Alert, { tone: probe.ok ? 'success' : 'danger', icon: probe.ok ? 'check-circle' : 'alert-circle', style: { marginBottom: 0, marginTop: 4 } }, probeOkText) : null,
        ),
        h(
          'section',
          { className: 'sw-card sw-form-card' },
          h('div', { className: 'sw-card-head' }, h('h2', { className: 'sw-card-title' }, '服务器与 API Key')),
          h(
            'div',
            { className: 'sw-stack', style: { gap: 12 } },
            h(Field, { label: '服务器地址（产品根地址，例如 https://crm.example.com）' }, h('input', { className: 'sw-input sw-input--mono', value: form.baseUrl, placeholder: 'https://crm.example.com', onChange: (event) => set({ baseUrl: event.target.value }) })),
            h(
              'div',
              { className: 'sw-form-grid' },
              h(
                Field,
                { label: 'Access Key' },
                h('input', { className: 'sw-input', type: 'password', autoComplete: 'off', value: form.accessKey, placeholder: saved.accessKey ? `留空保持不变（当前 ${saved.accessKey}）` : '个人中心 / API Keys 生成', onChange: (event) => set({ accessKey: event.target.value }) }),
              ),
              h(
                Field,
                { label: 'Secret Key' },
                h('input', { className: 'sw-input', type: 'password', autoComplete: 'off', value: form.secretKey, placeholder: saved.secretKey ? `留空保持不变（当前 ${saved.secretKey}）` : '与 Access Key 成对出现', onChange: (event) => set({ secretKey: event.target.value }) }),
              ),
            ),
            Boolean(form.accessKey) !== Boolean(form.secretKey)
              ? h(Alert, { tone: 'danger', icon: 'alert-circle', style: { marginBottom: 0 } }, 'Access Key 与 Secret Key 必须成对填写：只填一项会沿用旧的另一项，保存后很可能出现 401。')
              : null,
            h(Field, { label: '组织 ID（可选，多组织时才需要）' }, h('input', { className: 'sw-input', value: form.organizationId, placeholder: '留空使用默认组织', onChange: (event) => set({ organizationId: event.target.value }) })),
            h(
              'label',
              { className: `sw-readonly${form.readOnly ? '' : ' is-writable'}` },
              h('input', { type: 'checkbox', checked: !form.readOnly, onChange: (event) => set({ readOnly: !event.target.checked }) }),
              h(
                'span',
                null,
                h('span', { className: 'sw-readonly-title' }, form.readOnly ? '只读模式（推荐先保持）' : '允许写入 CRM'),
                h('span', { className: 'sw-readonly-desc' }, form.readOnly ? '只能查重/查询，不会创建线索；确认无误后再取消勾选。' : '取消只读后，预检通过的线索会真正创建到 CRM 的线索池。'),
              ),
            ),
            h(
              'div',
              { className: 'sw-form-actions' },
              h(Button, { variant: 'primary', icon: 'save', loading: saving, disabled: saving || Boolean(form.accessKey) !== Boolean(form.secretKey), onClick: () => onSaveConnection(form) }, saving ? '保存中…' : '保存并测试连接'),
              h(Button, { variant: 'secondary', icon: 'activity', loading: probing, disabled: probing || !configured, onClick: () => onTest() }, probing ? '测试中…' : '测试连接'),
              h(Button, { variant: 'ghost', icon: 'refresh', onClick: () => onRefresh() }, '重新读取状态'),
            ),
            h('div', { className: 'sw-note' }, h(Icon, { name: 'lock', size: 16 }), h('span', null, '配置保存到本机 ~/.dsh/data-collector/crm.json（权限 0600，仅本用户可读）；第一次使用会自动迁移原「Cordys CRM」插件的地址与 Key。')),
          ),
        ),
        h(
          'section',
          { className: 'sw-card sw-form-card' },
          h('div', { className: 'sw-card-head' }, h('h2', { className: 'sw-card-title' }, '写入默认值')),
          h('div', { className: 'sw-muted' }, '写入 CRM 时，线索会先创建再移入这里选中的线索池；意向产品随线索一起写入。'),
          crmOptions && crmOptions.warnings && crmOptions.warnings.length > 0
            ? h(
                Alert,
                { tone: 'danger', icon: 'alert-triangle', style: { marginBottom: 0 } },
                h('div', { style: { fontWeight: 600, marginBottom: 2 } }, '线索池 / 产品清单拉取失败（通常是 API Key 权限不足）'),
                crmOptions.warnings.map((item) => h('div', { key: item.source }, `${item.source}：${item.message}`)),
                h('div', { style: { marginTop: 4 } }, '解决办法：① 让 CRM 管理员给当前账号的「模块设置-更新」与「产品管理-读取」权限；② 或换用管理员 API Key；③ 或者直接在下方手动填写线索池 ID。'),
              )
            : null,
          h(
            'div',
            { className: 'sw-form-grid' },
            h(
              FieldBox,
              { label: '线索池' },
              h(Select, { value: poolValue, onChange: (value) => onCrmConfig(value), options: poolOptions, ariaLabel: '线索池', disabled: !crmOptions || crmOptions.configured === false, style: { width: '100%' } }),
            ),
            h(
              FieldBox,
              { label: '意向产品' },
              h(Select, { value: productValue, onChange: (value) => onCrmConfig(undefined, value), options: productOptions, ariaLabel: '意向产品', disabled: !crmOptions || crmOptions.configured === false, style: { width: '100%' } }),
            ),
          ),
          crmOptions && crmOptions.configured === false ? h('div', { className: 'sw-muted' }, '先保存并测试连接，才会加载线索池与产品。') : null,
          h(
            'div',
            { className: 'sw-form-grid' },
            h(
              FieldBox,
              { label: '手动填写线索池 ID（清单拉不到时用）' },
              h(
                'div',
                { className: 'sw-row' },
                h('input', { className: 'sw-input', style: { flex: '1 1 170px', width: 'auto', minWidth: 0 }, value: manualPoolId, placeholder: '手动填写线索池 ID（清单拉不到时用）', 'aria-label': '手动填写线索池 ID', onChange: (event) => setManualPoolId(event.target.value) }),
                h(Button, { variant: 'secondary', size: 'sm', icon: 'save', onClick: () => onCrmConfig(manualPoolId.trim()) }, '保存线索池 ID'),
              ),
            ),
            h(
              FieldBox,
              { label: '手动填写产品 ID（可选）' },
              h(
                'div',
                { className: 'sw-row' },
                h('input', { className: 'sw-input', style: { flex: '1 1 150px', width: 'auto', minWidth: 0 }, value: manualProductId, placeholder: '手动填写产品 ID（可选）', 'aria-label': '手动填写产品 ID', onChange: (event) => setManualProductId(event.target.value) }),
                h(Button, { variant: 'secondary', size: 'sm', icon: 'save', onClick: () => onCrmConfig(undefined, manualProductId.trim()) }, '保存产品 ID'),
              ),
            ),
          ),
        ),
      )
    }

    // ------------------------------------------------------------------ 主面板
    function CollectorPanel() {
      const [data, setData] = useState(null)
      const [loadError, setLoadError] = useState('')
      const [notice, setNotice] = useState(null)
      const [busy, setBusy] = useState('')
      const [tab, setTab] = useState('overview')
      const [topicSel, setTopicSel] = useState('')
      const [topicForm, setTopicForm] = useState(emptyTopicForm())
      const [channelSel, setChannelSel] = useState('')
      const [channelForm, setChannelForm] = useState(emptyChannelForm())
      const [testResult, setTestResult] = useState(null)
      const [scheduleDraft, setScheduleDraft] = useState(scheduleDraftOf(null))
      const [scopeDraft, setScopeDraft] = useState(scopeDraftOf(null))
      const [filters, setFilters] = useState({ date: '', topic: '', q: '', hasPhone: false, sync: 'all', page: 1, pageSize: 20 })
      const [results, setResults] = useState(null)
      const [detail, setDetail] = useState(null)
      const [selected, setSelected] = useState([])
      const [crmOptions, setCrmOptions] = useState(null)
      const [crmPre, setCrmPre] = useState(null)
      const [crmStatus, setCrmStatus] = useState(null)
      const [crmProbe, setCrmProbe] = useState(null)
      const [toast, setToast] = useState(null)
      const [crmResult, setCrmResult] = useState(null)
      // 页签滑动指示器（仅视觉状态；追加在原有 state 之后，不改变业务 state 顺序）
      const [indicator, setIndicator] = useState({ left: 0, width: 0 })
      // 未保存修改的切换/新建确认（替代 native confirm；只存待确认的意图与原回调）
      const [pendingSwitch, setPendingSwitch] = useState(null)

      const tabsRef = useRef(null)
      const tabRefs = useRef([])

      useEffect(() => {
        if (!toast) return undefined
        const timer = setTimeout(() => setToast(null), 6000)
        return () => clearTimeout(timer)
      }, [toast])

      const topicDirty = data
        ? JSON.stringify(topicForm) !== JSON.stringify(topicFormOf(topicSel === 'new' ? null : (data.topics || []).find((topic) => topic.id === topicSel) || null))
        : false
      const channelDirty = data
        ? JSON.stringify(channelForm) !== JSON.stringify(channelFormOf(channelSel === 'new' ? null : (data.channels || []).find((channel) => channel.id === channelSel) || null))
        : false

      const refresh = useCallback(async (options) => {
        try {
          const next = await getJson('/data-collector/state')
          setData(next)
          setLoadError('')
          if (!options || !options.keepDraft) {
            setScheduleDraft(scheduleDraftOf(next.schedule))
            setScopeDraft(scopeDraftOf(next.scope))
          }
          return next
        } catch (error) {
          setLoadError(errText(error))
          return null
        }
      }, [])

      const loadResults = useCallback(
        async (nextFilters) => {
          const current = nextFilters || filters
          setBusy('results')
          try {
            const params = new URLSearchParams()
            if (current.date) params.set('date', current.date)
            if (current.topic) params.set('topic', current.topic)
            if (current.q) params.set('q', current.q)
            if (current.hasPhone) params.set('hasPhone', '1')
            if (current.sync && current.sync !== 'all') params.set('sync', current.sync)
            params.set('page', String(current.page || 1))
            params.set('pageSize', String(current.pageSize || 20))
            setResults(await getJson(`/data-collector/results?${params.toString()}`))
          } catch (error) {
            setNotice({ tone: 'danger', text: `结果加载失败：${errText(error)}` })
          } finally {
            setBusy('')
          }
        },
        [filters],
      )

      useEffect(() => {
        void refresh()
      }, [refresh])

      // 采集中：每 1.5 秒刷新一次进度，完成后提示并刷新线索
      const runtimeId = data && data.runtime ? data.runtime.runId : ''
      useEffect(() => {
        if (!runtimeId) return undefined
        const previousRunId = data && data.runtime ? data.runtime.runId : ''
        const timer = setInterval(() => {
          void loadResults(filters)
          void refresh({ keepDraft: true }).then((next) => {
            const finished = next && next.stats && next.stats.lastRun
            if (finished && finished.id !== previousRunId) {
              const failed = (finished.tasks || []).filter((task) => task.status === 'failed').length
              setNotice({ tone: finished.status === 'failed' ? 'danger' : 'ok', text: `采集完成：新增 ${finished.newItems || 0} 条线索（${finished.withPhone || 0} 条有电话）${failed > 0 ? `，${failed} 个渠道失败（见总览）` : ''}。` })
            }
          })
        }, 1500)
        return () => clearInterval(timer)
      }, [runtimeId, data, filters, loadResults, refresh])

      // 空闲时每 45 秒同步一次配置（定时采集、其它窗口或 Agent 改的配置都能反映出来）
      useEffect(() => {
        if (runtimeId) return undefined
        const timer = setInterval(() => {
          void refresh({ keepDraft: true })
        }, 45000)
        return () => clearInterval(timer)
      }, [runtimeId, refresh])

      // 页签滑动指示器：量当前选中项相对 tab 容器的位置与宽度（200ms 过渡）。
      useEffect(() => {
        const measure = () => {
          const wrap = tabsRef.current
          const list = tabRefs.current || []
          const index = TAB_IDS.indexOf(tab)
          const el = index >= 0 ? list[index] : null
          if (!wrap || !el || typeof wrap.getBoundingClientRect !== 'function') return
          let next
          if (typeof el.offsetLeft === 'number' && el.offsetWidth) {
            next = { left: el.offsetLeft, width: el.offsetWidth }
          } else {
            const wrapRect = wrap.getBoundingClientRect()
            const elRect = el.getBoundingClientRect()
            next = { left: elRect.left - wrapRect.left, width: elRect.width }
          }
          setIndicator((prev) => (prev && Math.abs(prev.left - next.left) < 0.5 && Math.abs(prev.width - next.width) < 0.5 ? prev : next))
        }
        measure()
        let observer = null
        if (typeof ResizeObserver === 'function' && tabsRef.current) {
          observer = new ResizeObserver(measure)
          observer.observe(tabsRef.current)
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('resize', measure)
          return () => {
            window.removeEventListener('resize', measure)
            if (observer && typeof observer.disconnect === 'function') observer.disconnect()
          }
        }
        return () => {
          if (observer && typeof observer.disconnect === 'function') observer.disconnect()
        }
      }, [tab, data])

      // 未保存修改的确认：改为 MindLink 确认弹窗（取消留在原地，确认后执行原回调）。
      const requestSwitch = (kind, mode, id, run) => setPendingSwitch({ kind, mode, id, run })
      const cancelPendingSwitch = () => setPendingSwitch(null)
      const confirmPendingSwitch = () => {
        const pending = pendingSwitch
        setPendingSwitch(null)
        if (pending && typeof pending.run === 'function') pending.run()
      }

      const selectTab = (id, date) => {
        if (busy.endsWith('-confirm')) setBusy('')
        setTab(id)
        if (id === 'results') {
          const next = { ...filters, date: date === undefined ? filters.date : date, page: 1 }
          setFilters(next)
          void loadResults(next)
          if (!crmOptions && data && data.crmAvailable) void loadCrmOptions()
        }
        if (id === 'crm') {
          void loadCrmStatus()
          void loadCrmOptions()
        }
      }

      // ---- CRM 写入
      const loadCrmOptions = async () => {
        try {
          const options = await getJson('/data-collector/crm/options')
          setCrmOptions(options)
          return options
        } catch (error) {
          setNotice({ tone: 'danger', text: `CRM 配置读取失败：${errText(error)}` })
          return null
        }
      }

      const loadCrmStatus = async () => {
        try {
          const status = await getJson('/data-collector/crm/status')
          setCrmStatus(status)
          return status
        } catch (error) {
          setNotice({ tone: 'danger', text: `CRM 状态读取失败：${errText(error)}` })
          return null
        }
      }

      const testCrm = async (silent = false) => {
        setBusy('crm-test')
        try {
          const probe = await postJson('/data-collector/crm/test', {})
          setCrmProbe(probe)
          if (!silent) {
            setNotice({
              tone: probe.ok ? 'ok' : 'danger',
              text: probe.ok ? `CRM 连接正常${probe.identity && (probe.identity.name || probe.identity.userId) ? `（账号：${probe.identity.name || probe.identity.userId}）` : ''}。` : `CRM 连接失败：${probe.message || '未知错误'}`,
            })
            setToast({
              tone: probe.ok ? 'ok' : 'danger',
              title: probe.ok ? 'CRM 连接正常' : 'CRM 连接失败',
              detail: probe.ok ? '连通与鉴权都已通过，可以开始写入。' : probe.message || '未知错误',
            })
          }
          return probe
        } catch (error) {
          setCrmProbe({ ok: false, message: errText(error) })
          if (!silent) {
            setNotice({ tone: 'danger', text: `CRM 连接失败：${errText(error)}` })
            setToast({ tone: 'danger', title: 'CRM 连接失败', detail: errText(error) })
          }
          return null
        } finally {
          setBusy('')
        }
      }

      /** 保存连接配置（地址 / Key / 只读），保存后自动跑一次连接测试。 */
      const saveCrmConnection = async (form) => {
        setBusy('crm-connect')
        try {
          await postJson('/data-collector/crm/connect', form)
          await loadCrmStatus()
          const probe = await testCrm(true)
          setNotice({
            tone: probe && probe.ok ? 'ok' : 'danger',
            text: probe && probe.ok ? 'CRM 配置已保存，连接正常。' : `CRM 配置已保存，但连接失败：${(probe && probe.message) || '未知错误'}`,
          })
          setToast({
            tone: probe && probe.ok ? 'ok' : 'danger',
            title: probe && probe.ok ? 'CRM 配置已保存' : '配置已保存，但连接失败',
            detail: probe && probe.ok ? '连接正常，可以开始写入线索。' : (probe && probe.message) || '未知错误',
          })
          await loadCrmOptions()
          await refresh({ keepDraft: true })
        } catch (error) {
          setNotice({ tone: 'danger', text: `保存 CRM 配置失败：${errText(error)}` })
        } finally {
          setBusy('')
        }
      }

      const toggleSelect = (item) => {
        setSelected((prev) => (prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id]))
      }

      const openCrmPrecheck = async () => {
        setBusy('crm-precheck')
        try {
          const options = crmOptions || (await loadCrmOptions())
          if (!options || !options.ok) return
          if (!options.writable) {
            setNotice({ tone: 'danger', text: 'CRM 目前是只读模式，写入会被拒绝：先到「CRM」页签取消只读。' })
            return
          }
          if (!options.crm || !options.crm.poolId) {
            setNotice({ tone: 'danger', text: '还没有选择线索池：先在上方选择一个线索池。' })
            return
          }
          setCrmPre(await postJson('/data-collector/crm/precheck', { ids: selected }))
          // 预检会把「CRM 已存在」的线索标记为已同步，刷新列表让行状态立刻更新
          void loadResults(filters)
        } catch (error) {
          setNotice({ tone: 'danger', text: `预检失败：${errText(error)}` })
        } finally {
          setBusy('')
        }
      }

      const saveCrmPool = async (poolId) => {
        const pool = ((crmOptions && crmOptions.pools) || []).find((item) => item.id === poolId)
        try {
          const saved = await postJson('/data-collector/crm/config', { crm: { ...(data.crm || {}), poolId, poolName: (pool && pool.name) || '' } })
          setData(saved.state)
          setCrmOptions((prev) => (prev ? { ...prev, crm: saved.crm } : prev))
          setNotice({ tone: 'ok', text: pool ? `线索池已设为「${pool.name}」。` : '已清除线索池选择。' })
        } catch (error) {
          setNotice({ tone: 'danger', text: `保存线索池失败：${errText(error)}` })
        }
      }

      const saveCrmProduct = async (productId) => {
        const product = ((crmOptions && crmOptions.products) || []).find((item) => item.id === productId)
        try {
          const saved = await postJson('/data-collector/crm/config', { crm: { ...(data.crm || {}), productId, productName: (product && product.name) || '' } })
          setData(saved.state)
          setCrmOptions((prev) => (prev ? { ...prev, crm: saved.crm } : prev))
          setNotice({ tone: 'ok', text: product ? `意向产品已设为「${product.name}」。` : '已清除产品选择。' })
        } catch (error) {
          setNotice({ tone: 'danger', text: `保存产品失败：${errText(error)}` })
        }
      }

      const saveCrmBoth = async (poolId, productId) => {
        if (poolId !== undefined) await saveCrmPool(poolId)
        if (productId !== undefined) await saveCrmProduct(productId)
      }

      const confirmCrmPush = async (ids) => {
        setBusy('crm-push')
        try {
          const outcome = await postJson('/data-collector/crm/push', { ids })
          if (outcome.state) setData(outcome.state)
          const created = Number(outcome.created) || 0
          const failed = Number(outcome.failed) || 0
          setCrmPre(null)
          setCrmResult(outcome)
          setSelected([])
          const firstError = (outcome.items || []).find((item) => item.status === 'failed' || item.status === 'created_no_pool')
          setToast({
            tone: failed > 0 ? (created > 0 ? 'warn' : 'danger') : 'ok',
            title: failed > 0 ? (created > 0 ? `写入部分成功：${created} 条成功，${failed} 条失败` : `写入失败：${failed} 条`) : `写入成功：${created} 条`,
            detail: firstError ? `失败原因：${firstError.error || firstError.name || '未知错误'}` : created > 0 ? '线索已创建并移入线索池，本地标记为「已同步」。' : '没有可写入的线索。',
          })
          setNotice({ tone: outcome.failed ? 'danger' : 'ok', text: `CRM 写入完成：成功 ${created} 条${failed ? `，失败 ${failed} 条` : ''}。` })
          void loadResults(filters)
        } catch (error) {
          setNotice({ tone: 'danger', text: `写入失败：${errText(error)}` })
          setToast({ tone: 'danger', title: 'CRM 写入失败', detail: errText(error) })
        } finally {
          setBusy('')
        }
      }

      /** 单条写入：先预检，通过就直接写；被拦截时弹预检窗口说明原因。 */
      const pushOneToCrm = async (item) => {
        if (!item || !item.id) return
        setBusy(`crm-one:${item.id}`)
        try {
          const options = crmOptions || (await loadCrmOptions())
          if (!options || !options.ok) return
          if (!options.writable) {
            setNotice({ tone: 'danger', text: 'CRM 目前是只读模式，写入会被拒绝：先到「CRM」页签取消只读。' })
            setToast({ tone: 'danger', title: 'CRM 只读', detail: '到「CRM」页签取消只读后才能写入。' })
            return
          }
          if (!options.crm || !options.crm.poolId) {
            setNotice({ tone: 'danger', text: '还没有选择线索池：先在上方选择一个线索池。' })
            setToast({ tone: 'danger', title: '还没有选择线索池', detail: '在「CRM」页签或顶部 CRM 面板选择一个线索池。' })
            return
          }
          const pre = await postJson('/data-collector/crm/precheck', { ids: [item.id] })
          const row = pre && pre.items ? pre.items[0] : null
          if (!row || row.status !== 'ok') {
            // CRM 里已存在：预检已把它标记为已同步，刷新后行上会显示「已同步」
            setCrmPre(pre)
            void loadResults(filters)
            return
          }
          const outcome = await postJson('/data-collector/crm/push', { ids: [item.id] })
          if (outcome.state) setData(outcome.state)
          const rowResult = (outcome.items || [])[0] || {}
          const ok = Number(outcome.created) > 0
          setToast({
            tone: ok ? 'ok' : 'danger',
            title: ok ? '已写入 CRM' : '写入失败',
            detail: ok ? `「${item.company || item.title || item.id}」已创建并移入线索池。` : rowResult.error || '未知错误',
          })
          setNotice({
            tone: outcome.failed ? 'danger' : 'ok',
            text: outcome.failed ? `写入失败：${rowResult.error || '未知错误'}` : `已写入 CRM：「${item.company || item.title || item.id}」`,
          })
          void loadResults(filters)
        } catch (error) {
          setNotice({ tone: 'danger', text: `写入失败：${errText(error)}` })
          setToast({ tone: 'danger', title: 'CRM 写入失败', detail: errText(error) })
        } finally {
          setBusy('')
        }
      }

      const applyTopicSelection = (id) => {
        setTopicSel(id)
        setTopicForm(topicFormOf((data.topics || []).find((topic) => topic.id === id) || null))
      }
      const startEmptyTopic = () => {
        setTopicSel('new')
        setTopicForm(emptyTopicForm())
      }
      const chooseTopic = (id) => {
        if (topicDirty) {
          requestSwitch('topic', 'switch', id, () => applyTopicSelection(id))
          return
        }
        applyTopicSelection(id)
      }
      const startNewTopic = () => {
        if (topicDirty) {
          requestSwitch('topic', 'new', '', startEmptyTopic)
          return
        }
        startEmptyTopic()
      }
      const saveTopic = async () => {
        setBusy('topic-save')
        try {
          const saved = await postJson('/data-collector/topics/save', { topic: { ...topicForm, id: topicForm.id || undefined } })
          setData(saved.state)
          setTopicSel(saved.topic.id)
          setTopicForm(topicFormOf(saved.topic))
          setNotice({ tone: 'ok', text: `主题「${saved.topic.name}」已保存。` })
        } catch (error) {
          setNotice({ tone: 'danger', text: `保存主题失败：${errText(error)}` })
        } finally {
          setBusy('')
        }
      }
      const deleteTopic = async () => {
        if (!topicForm.id) return
        if (busy !== 'topic-confirm') {
          setBusy('topic-confirm')
          setNotice({ tone: 'danger', text: `再点一次「确认删除主题」会删除主题「${topicForm.name}」，已采集的线索也会一起删除。` })
          return
        }
        setBusy('topic-delete')
        try {
          const saved = await postJson('/data-collector/topics/delete', { id: topicForm.id })
          setData(saved.state)
          setTopicSel('')
          setTopicForm(emptyTopicForm())
          setNotice({ tone: 'ok', text: '主题已删除。' })
        } catch (error) {
          setNotice({ tone: 'danger', text: `删除主题失败：${errText(error)}` })
        } finally {
          setBusy('')
        }
      }

      const applyChannelSelection = (id) => {
        setChannelSel(id)
        setChannelForm(channelFormOf((data.channels || []).find((channel) => channel.id === id) || null))
      }
      const startEmptyChannel = () => {
        setChannelSel('new')
        setChannelForm(emptyChannelForm())
      }
      const chooseChannel = (id) => {
        if (channelDirty) {
          requestSwitch('channel', 'switch', id, () => applyChannelSelection(id))
          return
        }
        applyChannelSelection(id)
      }
      const startNewChannel = () => {
        if (channelDirty) {
          requestSwitch('channel', 'new', '', startEmptyChannel)
          return
        }
        startEmptyChannel()
      }
      const saveChannel = async () => {
        setBusy('channel-save')
        try {
          const saved = await postJson('/data-collector/channels/save', { channel: { ...channelForm, id: channelForm.id || undefined } })
          setData(saved.state)
          setChannelSel(saved.channel.id)
          setChannelForm(channelFormOf(saved.channel))
          setNotice({ tone: 'ok', text: `渠道「${saved.channel.name}」已保存。` })
        } catch (error) {
          setNotice({ tone: 'danger', text: `保存渠道失败：${errText(error)}` })
        } finally {
          setBusy('')
        }
      }
      const deleteChannel = async () => {
        if (!channelForm.id) return
        if (busy !== 'channel-confirm') {
          setBusy('channel-confirm')
          setNotice({ tone: 'danger', text: `再点一次「确认删除渠道」会删除渠道「${channelForm.name}」，已采集的结果会保留。` })
          return
        }
        setBusy('channel-delete')
        try {
          const saved = await postJson('/data-collector/channels/delete', { id: channelForm.id })
          setData(saved.state)
          setChannelSel('')
          setChannelForm(emptyChannelForm())
          setNotice({ tone: 'ok', text: '渠道已删除。' })
        } catch (error) {
          setNotice({ tone: 'danger', text: `删除渠道失败：${errText(error)}` })
        } finally {
          setBusy('')
        }
      }
      const testChannel = async () => {
        setBusy('channel-test')
        setTestResult(null)
        try {
          const outcome = await postJson('/data-collector/channels/test', { channel: channelForm })
          setTestResult(outcome)
        } catch (error) {
          setTestResult({ success: false, message: errText(error) })
        } finally {
          setBusy('')
        }
      }

      const addPresetChannel = async (preset) => {
        setBusy(`preset-add:${preset.name}`)
        try {
          const saved = await postJson('/data-collector/channels/save', { channel: preset })
          setData(saved.state)
          setNotice({ tone: 'ok', text: `已添加平台「${saved.channel.name}」。` })
        } catch (error) {
          setNotice({ tone: 'danger', text: `添加「${preset.name}」失败：${errText(error)}` })
        } finally {
          setBusy('')
        }
      }
      const addAllPresets = async () => {
        const existing = new Set((data.channels || []).map((channel) => channel.name))
        const missing = CHANNEL_PRESETS.filter((preset) => !existing.has(preset.name))
        if (missing.length === 0) {
          setNotice({ tone: 'ok', text: '预置平台都已添加。' })
          return
        }
        setBusy('presets-add-all')
        let added = 0
        const failed = []
        let lastState = null
        for (const preset of missing) {
          try {
            const saved = await postJson('/data-collector/channels/save', { channel: preset })
            added += 1
            lastState = saved.state
          } catch (error) {
            failed.push(`${preset.name}：${errText(error)}`)
          }
        }
        if (lastState) setData(lastState)
        else await refresh({ keepDraft: true })
        setNotice({ tone: failed.length > 0 ? 'danger' : 'ok', text: `预置平台：添加 ${added} 个${failed.length > 0 ? `，失败 ${failed.length} 个（${failed.join('；')}）` : ''}。` })
        setBusy('')
      }

      const saveSchedule = async () => {
        setBusy('schedule-save')
        try {
          const saved = await postJson('/data-collector/schedule', { schedule: scheduleDraft })
          setData(saved.state)
          setScheduleDraft(scheduleDraftOf(saved.schedule))
          setNotice({ tone: 'ok', text: '定时任务已保存。' })
        } catch (error) {
          setNotice({ tone: 'danger', text: `保存定时失败：${errText(error)}` })
        } finally {
          setBusy('')
        }
      }
      const saveScopeDraft = async () => {
        setBusy('scope')
        try {
          const saved = await postJson('/data-collector/scope', { scope: { regions: scopeDraft.regions, unknown: scopeDraft.unknown } })
          setData(saved.state)
          setScopeDraft(scopeDraftOf(saved.scope))
          setNotice({ tone: 'ok', text: '采集范围已保存。' })
        } catch (error) {
          setNotice({ tone: 'danger', text: `保存范围失败：${errText(error)}` })
        } finally {
          setBusy('')
        }
      }

      const clearResults = async () => {
        if (busy !== 'clear-confirm') {
          setBusy('clear-confirm')
          setNotice({ tone: 'danger', text: '再点一次「确认清空线索」会删除全部线索与去重记录（主题和渠道配置保留）。' })
          return
        }
        setBusy('clear')
        try {
          const saved = await postJson('/data-collector/results/clear', {})
          setData(saved.state)
          setResults({ ok: true, total: 0, page: 1, pageSize: 20, pages: 1, items: [], dates: [] })
          setDetail(null)
          setNotice({ tone: 'ok', text: `已清空 ${saved.removed} 条线索，下次采集会重新收录当前页面上的条目。` })
        } catch (error) {
          setNotice({ tone: 'danger', text: `清空失败：${errText(error)}` })
        } finally {
          setBusy('')
        }
      }

      const deleteLead = async (item) => {
        if (!item || !item.id) return
        const confirmKey = `lead-confirm:${item.id}`
        if (busy !== confirmKey) {
          setBusy(confirmKey)
          setNotice({ tone: 'danger', text: `再点一次「确认删除」会删除线索「${item.company || item.title || item.id}」，删除后同一条线索以后还会被抓回来。` })
          return
        }
        setBusy('lead-delete')
        try {
          const saved = await postJson('/data-collector/results/delete', { id: item.id })
          setData(saved.state || data)
          if (detail && detail.id === item.id) setDetail(null)
          setNotice({ tone: 'ok', text: '已删除 1 条线索。' })
          void loadResults(filters)
        } catch (error) {
          setNotice({ tone: 'danger', text: `删除失败：${errText(error)}` })
        } finally {
          setBusy('')
        }
      }

      const copyDetail = async (item) => {
        const text = [`公司名称：${item.company || item.title || ''}`, `联系人：${item.contact || ''}`, `联系电话：${item.phone || ''}`, `地区：${item.region || ''}`, `备注：${item.note || ''}`, `来源：${item.sourceUrl || ''}`].join('\n')
        try {
          if (typeof navigator === 'undefined' || !navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('当前浏览器不支持自动复制')
          await navigator.clipboard.writeText(text)
          setNotice({ tone: 'ok', text: '线索详情已复制。' })
        } catch (error) {
          setNotice({ tone: 'danger', text: `复制失败：${msg(error)}` })
        }
      }

      const runNow = async () => {
        setBusy('run')
        setNotice(null)
        try {
          const saved = await postJson('/data-collector/run', {})
          setData(saved.state)
          setNotice({ tone: 'ok', text: '已开始采集，进度会显示在本页顶部。' })
        } catch (error) {
          setNotice({ tone: 'danger', text: `采集失败：${errText(error)}` })
        } finally {
          setBusy('')
        }
      }

      const cancelConfirm = () => {
        if (typeof busy === 'string' && (busy.endsWith('-confirm') || busy.startsWith('lead-confirm:'))) setBusy('')
      }

      if (!data) {
        return h(
          'div',
          { className: 'sw-root' },
          h('style', null, CSS),
          h(TopBar, { scopeLabel: '不限地区', onRefresh: () => void refresh() }),
          h(
            'div',
            { className: 'sw-scroll' },
            h(
              'div',
              { className: 'sw-page' },
              loadError
                ? h(
                    'div',
                    { className: 'sw-card sw-state-card' },
                    h(EmptyState, {
                      icon: 'wifi-off',
                      tone: 'warning',
                      title: '加载失败',
                      desc: `面板数据加载失败：${loadError}`,
                      action: h(Button, { variant: 'primary', icon: 'refresh', onClick: () => void refresh() }, '重试'),
                    }),
                  )
                : h(LoadingSkeleton),
            ),
          ),
        )
      }

      const tabs = [
        { id: 'overview', label: '总览', hint: '上次采集到的线索、下次采集时间与最近运行记录。' },
        { id: 'topics', label: '采集主题', badge: String((data.topics || []).length), hint: '主题决定「关注什么」：标题或摘要命中主题关键词的页面才会进入识别。' },
        {
          id: 'channels',
          label: '采集渠道',
          badge: `${(data.stats && data.stats.enabledChannels) || 0}/${(data.stats && data.stats.channels) || 0}`,
          hint: '渠道决定「从哪里采」：RSS、JSON 接口、网页列表或网页搜索。',
        },
        { id: 'schedule', label: '定时任务', hint: '默认每天早上采集一次；只在 Harness 运行时生效。' },
        { id: 'results', label: '线索', badge: String((data.stats && data.stats.itemsTotal) || 0), hint: '公司名称 / 联系人 / 联系电话 / 地区 / 采集时间，点「详情」看备注与来源，可导出 Excel。' },
        { id: 'crm', label: 'CRM', hint: 'CRM 连接配置与写入默认值：服务器地址、API Key、只读开关、线索池与产品。' },
      ]
      const activeTab = tabs.find((item) => item.id === tab) || tabs[0]
      const scopeLabel = (data.scope && data.scope.label) || '不限地区'

      const onTabKeyDown = (event, index) => {
        const count = tabs.length
        let next = -1
        if (event.key === 'ArrowRight') next = (index + 1) % count
        else if (event.key === 'ArrowLeft') next = (index - 1 + count) % count
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = count - 1
        if (next < 0) return
        event.preventDefault()
        const target = tabs[next]
        if (!target) return
        selectTab(target.id)
        const el = tabRefs.current[next]
        if (el && typeof el.focus === 'function') el.focus()
      }

      const tabStrip = h(
        'div',
        { className: 'sw-tabs-wrap' },
        h(
          'div',
          { className: 'sw-tabs', role: 'tablist', 'aria-label': '市场线索工作台', ref: tabsRef },
          tabs.map((item, index) => {
            const active = item.id === activeTab.id
            return h(
              'button',
              {
                key: item.id,
                type: 'button',
                role: 'tab',
                id: `sw-tab-${item.id}`,
                'aria-selected': active,
                'aria-controls': `sw-panel-${item.id}`,
                tabIndex: active ? 0 : -1,
                ref: (el) => {
                  if (!tabRefs.current) tabRefs.current = []
                  tabRefs.current[index] = el
                },
                className: `sw-tab${active ? ' is-active' : ''}`,
                onClick: () => selectTab(item.id),
                onKeyDown: (event) => onTabKeyDown(event, index),
              },
              h('span', null, item.label),
              item.badge ? h('span', { className: 'sw-tab-badge' }, item.badge) : null,
            )
          }),
          h('span', { className: 'sw-tab-indicator', 'aria-hidden': true, style: { width: indicator.width || 0, transform: `translateX(${indicator.left || 0}px)` } }),
        ),
      )

      let tabContent = null
      if (tab === 'overview') tabContent = h(OverviewTab, { data, onSelectTab: selectTab })
      else if (tab === 'topics')
        tabContent = h(TopicsTab, {
          data,
          topicSel,
          form: topicForm,
          setForm: setTopicForm,
          onSelect: chooseTopic,
          onNew: startNewTopic,
          onSave: saveTopic,
          onDelete: deleteTopic,
          busy,
          dirty: topicDirty,
          scopeDraft,
          setScopeDraft,
          onSaveScope: saveScopeDraft,
          onCancelConfirm: cancelConfirm,
        })
      else if (tab === 'channels')
        tabContent = h(ChannelsTab, {
          data,
          channelSel,
          form: channelForm,
          setForm: setChannelForm,
          onSelect: chooseChannel,
          onNew: startNewChannel,
          onSave: saveChannel,
          onDelete: deleteChannel,
          onTest: testChannel,
          onAddPreset: addPresetChannel,
          onAddAllPresets: addAllPresets,
          busy,
          testResult,
          dirty: channelDirty,
          onCancelConfirm: cancelConfirm,
        })
      else if (tab === 'schedule') tabContent = h(ScheduleTab, { data, draft: scheduleDraft, setDraft: setScheduleDraft, onSave: saveSchedule, onRun: runNow, busy })
      else if (tab === 'crm')
        tabContent = h(CrmTab, {
          data,
          crmStatus,
          crmProbe,
          crmOptions,
          busy,
          onSaveConnection: saveCrmConnection,
          onTest: testCrm,
          onCrmConfig: saveCrmBoth,
          onRefresh: async () => {
            await loadCrmStatus()
            await loadCrmOptions()
            setNotice({ tone: 'ok', text: 'CRM 状态已刷新。' })
          },
        })
      else
        tabContent = h(ResultsTab, {
          data,
          filters,
          setFilters,
          results,
          onLoad: loadResults,
          busy,
          onRun: runNow,
          onClear: clearResults,
          onDelete: deleteLead,
          detail,
          onShowDetail: setDetail,
          onCloseDetail: () => setDetail(null),
          onCopyDetail: copyDetail,
          onNotice: setNotice,
          crmOptions,
          crmBusy: busy === 'crm-precheck' ? 'precheck' : busy === 'crm-push' ? 'crm-push' : '',
          selected,
          onToggleSelect: toggleSelect,
          onSelectAll: setSelected,
          onCrmPrecheck: openCrmPrecheck,
          onCrmConfig: saveCrmPool,
          crmPre,
          onCrmClose: () => setCrmPre(null),
          onCrmConfirm: confirmCrmPush,
          onCrmPushOne: pushOneToCrm,
          onSelectTab: selectTab,
          onCancelConfirm: cancelConfirm,
        })

      const noticeTone = notice ? (notice.tone === 'danger' ? 'danger' : notice.tone === 'warn' ? 'warning' : 'success') : 'success'

      return h(
        'div',
        { className: 'sw-root' },
        h('style', null, CSS),
        h(TopBar, { scopeLabel, onRefresh: () => void refresh() }),
        h(
          'div',
          { className: 'sw-scroll' },
          h(
            'div',
            { className: 'sw-page' },
            h(
              'div',
              { className: 'sw-hero' },
              h('h1', { className: 'sw-h1' }, '市场线索'),
              h('p', { className: 'sw-sub' }, `按主题每天定时抓公开公告，识别成意向客户线索：公司名称 / 联系人 / 联系电话 / 地区 / 备注（网址来源）/ 采集时间。当前范围：${scopeLabel}。`),
            ),
            tabStrip,
            h(
              'div',
              { key: tab, id: `sw-panel-${tab}`, role: 'tabpanel', 'aria-labelledby': `sw-tab-${tab}`, className: 'sw-panel' },
              h('div', { className: 'sw-hint-row' }, h(Icon, { name: 'info', size: 16 }), h('span', null, activeTab.hint)),
              notice ? h(Alert, { tone: noticeTone }, notice.text) : null,
              tabContent,
            ),
            h('div', { className: 'sw-footer' }, `配置：${data.dataFile || ''}｜线索库（SQLite）：${data.dbFile || ''}${data.dbBytes ? `（${Math.round(data.dbBytes / 1024)} KB）` : ''}｜报告目录：${data.reportDir || ''}`),
          ),
        ),
        pendingSwitch
          ? h(ConfirmModal, {
              tone: 'danger',
              icon: 'alert-triangle',
              confirmIcon: 'arrow-right',
              title: '未保存的修改',
              desc: `${pendingSwitch.kind === 'topic' ? '主题' : '渠道'}有未保存的修改，确定${pendingSwitch.mode === 'new' ? '新建' : '切换'}吗？`,
              confirmLabel: `放弃修改并${pendingSwitch.mode === 'new' ? '新建' : '切换'}`,
              onCancel: cancelPendingSwitch,
              onConfirm: confirmPendingSwitch,
            })
          : null,
        crmResult ? h(CrmResult, { result: crmResult, onClose: () => setCrmResult(null) }) : null,
        toast ? h(Toast, { toast, onClose: () => setToast(null) }) : null,
      )
    }

    // ------------------------------------------------------------------ 注册
    const SidebarIcon = () => h(SalesIcon, { size: 16 })

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: 'data-collector', order: 9, label: () => '市场线索' }, SidebarIcon))
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'data-collector' }, CollectorPanel))
      },
    }
  },
})
