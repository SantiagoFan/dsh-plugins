/**
 * Client half of @mindlink-ai/dsh-strategy-dept.
 *
 * 在左侧边栏注册「战略企划部」入口（sidebar.panellist），主面板挂同名页面（main，
 * key 必须与侧边栏 id 一致）。面板只通过同源 /strategy-dept/* 只读路由跟 Host 通信：
 *   GET /strategy-dept/workbench   固定产出的最新文件、本周周次、团队组织关系
 *   GET /strategy-dept/file?...    读取某份产出的全文
 *   GET/POST /strategy-dept/config 读取 / 保存部门配置
 *   POST /strategy-dept/schedules/install  创建缺失的定时任务
 *
 * 视觉：按《Design System: 思链科技 MindLink v2.0》落地——
 *   - 单一品牌色 #3662EC，只用于交互元素；语义色只表达状态
 *   - 三层背景：页面 #F7F9FD / 卡片 #FFFFFF / 品牌区 #F5F8FF
 *   - Noto Sans SC（中文）+ Inter（英文 / 数字，tabular-nums）
 *   - 圆角 4/8/12/999；微蓝单层阴影；内联 SVG 图标（2px 描边，16/20/24）
 *   - 200ms ease-out 默认节奏；120ms 交互；320ms 模态；尊重 prefers-reduced-motion
 *   - 不出现左侧装饰色条、emoji 功能图标、9/10/11px 字号
 *
 * 布局要点：DSH 的主面板容器是 overflow:hidden 的 flex 列，面板必须自己撑满并内部滚动：
 * 外层 flex:1 + min-height:0 + overflow:hidden，内层 overflow:auto + scrollbar-gutter:stable。
 * 顶部 64px 信息条固定；页面主体与页签在内部滚动，页签吸顶。
 *
 * 面板只读：所有落盘由会话里的 Agent 完成，这里不改任何数据文件（部门设置页除外，
 * 由用户点击按钮显式保存配置）。
 */

window.__ModuleLoader__.load({
  id: '@mindlink-ai/dsh-strategy-dept',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    const NS = 'strategyDept'
    const PANEL_ID = 'strategy-dept'
    const POLL_MS = 30000
    const TAB_IDS = ['team', 'schedules', 'deliverables', 'prompts', 'config']

    const ZH = {
      panel: '战略企划部',
      title: '战略企划部工作台',
      crumbWorkbench: '工作台',
      subtitle: '公司的「外部感知 + 内部对齐」中枢：有判断权，没有业务执行权。产出由会话里的 Agent 写入，这里只读。',
      refresh: '刷新',
      refreshing: '刷新中…',
      connected: '数据目录可用',
      unconfigured: '未配置目录',
      rootMissing: '目录不可用',
      statWeek: '本周',
      statWeekSub: '当前工作周',
      statFiles: '产出文件',
      statFilesSub: '最近产出文件',
      statMembers: '团队成员',
      statMembersSub: '负责人 + 成员',
      statRoot: '数据目录',
      statRootSub: '只读扫描',
      statRootBadSub: '请检查数据目录',
      unitFiles: '个',
      unitMembers: '位',
      ready: '可用',
      notReady: '不可用',
      team: '团队组织架构',
      teamHint: '负责人派单、成员交回，成员之间不直接派单。',
      delegate: 'subagent 派单',
      handBack: 'send_message 交回',
      leadBadge: '主会话',
      depth: '深度',
      prefixHint: '任务板前缀',
      teamSource: '关系来源',
      tabTeam: '部门架构',
      tabSchedules: '定时任务',
      tabDeliverables: '固定产出',
      tabPrompts: '本周口令',
      schedules: '定时任务',
      schedulesHint: '部门固定节奏；由 DSH「定时任务」页管理，这里只读。',
      scheduleAll: '全部定时任务',
      scheduleAllTail: '条',
      scheduleCreated: '已建',
      scheduleMissing: '未建',
      scheduleNext: '下次',
      scheduleOverdue: '已过计划时间',
      scheduleActive: '运行中',
      schedulePaused: '已暂停',
      scheduleEnded: '已结束',
      scheduleTargetNew: '每次新建会话',
      scheduleTargetHere: '投递到本会话',
      scheduleWechat: '结果推送微信',
      scheduleCreateHint: '尚未创建，点下方按钮即可创建；也可到左侧「定时任务」页管理。',
      scheduleUnavailable: '定时任务服务未就绪',
      scheduleOther: '其他部门任务',
      scheduleInstall: '一键创建缺失任务',
      scheduleInstallOne: '创建此任务',
      scheduleInstalling: '创建中…',
      scheduleInstallHint: '按「负责人预设 + 每次新建会话」创建，已存在的按标题跳过。',
      scheduleInstallDone: '已创建',
      scheduleInstallSkipped: '跳过',
      scheduleInstallErrors: '失败',
      schedulePreset: '预设',
      scheduleWorkspace: '工作目录',
      schedulePushOn: '推送微信',
      schedulePushOff: '不推送微信',
      scheduleReady: '任务已齐',
      deliverables: '固定产出',
      deliverablesHint: '点文件名展开全文；卡片显示最新一份的摘要。',
      noFiles: '还没有产出',
      noFilesHint: '负责人派单后，成员会把结果写进这个目录。',
      goPrompts: '查看本周口令',
      moreFiles: '还有',
      moreFilesTail: '个文件',
      viewAllFiles: '展开全部',
      collapseFiles: '收起',
      prompts: '本周口令',
      promptsHint: '点「复制」后发到新会话，负责人会自己派单给成员。',
      copy: '复制',
      copied: '已复制',
      copiedToast: '已复制到剪贴板',
      copyFailed: '复制失败',
      copyFailedToast: '复制失败，请手动选择文本',
      output: '产出',
      writeScope: '写作用域',
      dataRoot: '数据目录',
      generatedAt: '数据时间',
      readOnly: '只读',
      loadFailed: '工作台数据读取失败',
      loadFailedDesc: '请检查数据目录配置后重试。',
      retry: '重试',
      loading: '正在读取战略企划部工作台…',
      fileFailed: '文件读取失败',
      fileLoading: '读取中…',
      expandFile: '展开全文',
      collapseFile: '收起全文',
      truncated: '内容过长，仅显示前 40 万字符',
      manual: '部门最小运行手册',
      manualMissing: '未找到',
      weekLabel: '本周',
      pluginLabel: '插件',
      tabConfig: '部门设置',
      configHint: '第三方交付时先改公司名与调研方向；保存后「一键创建」的新任务才会用新内容，已建任务需删除重建。',
      configSourceFile: '配置来自文件',
      configSourceDefault: '内置默认（本公司口径，建议初始化）',
      configFile: '配置文件',
      configSave: '保存并生效',
      configSaving: '保存中…',
      configSaved: '已保存',
      configReset: '写入空白模板',
      configResetHint: '写入后原配置被覆盖，用于第三方首次配置。',
      configEditHint: '保存后立即生效；仅影响之后新建的任务。',
      configResetConfirm: '确定用空白模板覆盖当前 部门配置.json？',
      configResetTitle: '覆盖当前配置？',
      configResetConfirmOk: '覆盖并重置',
      cancel: '取消',
      configJson: '配置 JSON（改完点保存）',
      configInvalid: 'JSON 格式错误',
      configLoadFailed: '配置读取失败',
      configResearch: '调研方向',
      configBusiness: '业务口径',
      configKnowledge: '知识库',
      configTenant: '公司 / 部门',
      configTopics: '监测主题',
      configCompetitors: '竞品',
      configIndustries: '重点行业',
      configRegions: '重点区域',
      configProducts: '产品线',
      configCrm: 'CRM 工具',
      configTiers: 'SaaS 套餐',
      configKbOn: '已接入',
      configKbOff: '未接入（提示词切换为无知识库模式）',
      configKbTools: '检索工具',
      configKbCategories: '允许引用分类',
      configPolicy: '每日政策情报',
      configRefresh: '重新读取',
      configHostOutdated: 'Host 端仍是旧版本，完全退出并重开 DSH 后配置接口才可用',
      fieldCompany: '公司',
      fieldDepartment: '部门',
      fieldMembers: '成员',
      fieldWordLimit: '字数上限',
      fieldCrmWindow: 'CRM 窗口',
      fieldStatus: '状态',
      fieldName: '名称',
      fieldTime: '时间',
      fieldMaxItems: '条数上限',
      unitDays: '天',
      statusOn: '开启',
      statusOff: '关闭',
      configTimeout: '请求超时（15 秒），未收到 Host 响应',
    }

    const EN = {
      panel: 'Strategy dept',
      title: 'Strategy department workbench',
      crumbWorkbench: 'Workbench',
      subtitle:
        'The external-sensing and internal-alignment hub: it judges, it does not execute. Files are written by agents in sessions; this panel is read-only.',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      connected: 'Data folder reachable',
      unconfigured: 'No folder configured',
      rootMissing: 'Folder unavailable',
      statWeek: 'Week',
      statWeekSub: 'Current work week',
      statFiles: 'Deliverable files',
      statFilesSub: 'Recent deliverables',
      statMembers: 'Team members',
      statMembersSub: 'Lead + members',
      statRoot: 'Data folder',
      statRootSub: 'Read-only scan',
      statRootBadSub: 'Check the data folder',
      unitFiles: '',
      unitMembers: '',
      ready: 'ready',
      notReady: 'unavailable',
      team: 'Team org chart',
      teamHint: 'The lead dispatches, members report back; members never dispatch to each other.',
      delegate: 'subagent dispatch',
      handBack: 'send_message report',
      leadBadge: 'main session',
      depth: 'depth',
      prefixHint: 'Task board prefixes',
      teamSource: 'Relations from',
      tabTeam: 'Org chart',
      tabSchedules: 'Schedules',
      tabDeliverables: 'Deliverables',
      tabPrompts: 'Prompts',
      tabConfig: 'Settings',
      schedules: 'Scheduled tasks',
      schedulesHint: 'The department\u2019s cadences; managed in the DSH Schedule page, read-only here.',
      scheduleAll: 'All scheduled tasks',
      scheduleAllTail: '',
      scheduleCreated: 'created',
      scheduleMissing: 'not created',
      scheduleNext: 'next',
      scheduleOverdue: 'scheduled time passed',
      scheduleActive: 'active',
      schedulePaused: 'paused',
      scheduleEnded: 'ended',
      scheduleTargetNew: 'new session each run',
      scheduleTargetHere: 'this session',
      scheduleWechat: 'report to WeChat',
      scheduleCreateHint: 'Not created yet — use the button below, or manage it in the Schedule page.',
      scheduleUnavailable: 'Schedule service not ready',
      scheduleOther: 'Other department tasks',
      scheduleInstall: 'Create missing tasks',
      scheduleInstallOne: 'Create this task',
      scheduleInstalling: 'Creating…',
      scheduleInstallHint: 'Created with the lead preset and a new session per run; existing ones are skipped by title.',
      scheduleInstallDone: 'created',
      scheduleInstallSkipped: 'skipped',
      scheduleInstallErrors: 'failed',
      schedulePreset: 'preset',
      scheduleWorkspace: 'Workspace',
      schedulePushOn: 'WeChat push',
      schedulePushOff: 'No WeChat push',
      scheduleReady: 'All tasks ready',
      deliverables: 'Deliverables',
      deliverablesHint: 'Click a file name to expand it; each card previews the latest file.',
      noFiles: 'No deliverables yet',
      noFilesHint: 'Members write results here after the lead dispatches work.',
      goPrompts: 'View this week\u2019s prompts',
      moreFiles: 'More',
      moreFilesTail: 'files',
      viewAllFiles: 'Show all',
      collapseFiles: 'Collapse',
      prompts: 'Prompts this week',
      promptsHint: 'Copy one and send it to a new session; the lead dispatches to members.',
      copy: 'Copy',
      copied: 'Copied',
      copiedToast: 'Copied to clipboard',
      copyFailed: 'Copy failed',
      copyFailedToast: 'Copy failed — select the text and copy manually',
      output: 'Output',
      writeScope: 'Write scope',
      dataRoot: 'Data folder',
      generatedAt: 'Data time',
      readOnly: 'Read-only',
      loadFailed: 'Could not load the workbench',
      loadFailedDesc: 'Check the data folder setting and try again.',
      retry: 'Retry',
      loading: 'Loading the strategy department workbench…',
      fileFailed: 'Could not read the file',
      fileLoading: 'Reading…',
      expandFile: 'Expand',
      collapseFile: 'Collapse',
      truncated: 'Content too long; showing the first 400k characters',
      manual: 'Minimum runbook',
      manualMissing: 'not found',
      weekLabel: 'Week',
      pluginLabel: 'Plugin',
      tabConfig: 'Settings',
      configHint: 'For a new deployment, change the company and research topics first; only newly created tasks pick up the changes.',
      configSourceFile: 'Config from file',
      configSourceDefault: 'Built-in defaults (initialise before handoff)',
      configFile: 'Config file',
      configSave: 'Save and apply',
      configSaving: 'Saving…',
      configSaved: 'Saved',
      configReset: 'Write blank template',
      configResetHint: 'Overwrites the current config; intended for first-time setup.',
      configEditHint: 'Takes effect on save; only tasks created afterwards use the new content.',
      configResetConfirm: 'Overwrite the current department config with a blank template?',
      configResetTitle: 'Overwrite current config?',
      configResetConfirmOk: 'Overwrite and reset',
      cancel: 'Cancel',
      configJson: 'Config JSON (edit, then save)',
      configInvalid: 'Invalid JSON',
      configLoadFailed: 'Could not read the config',
      configResearch: 'Research focus',
      configBusiness: 'Business scope',
      configKnowledge: 'Knowledge base',
      configTenant: 'Company / department',
      configTopics: 'Topics',
      configCompetitors: 'Competitors',
      configIndustries: 'Industries',
      configRegions: 'Regions',
      configProducts: 'Products',
      configCrm: 'CRM tools',
      configTiers: 'SaaS tiers',
      configKbOn: 'Connected',
      configKbOff: 'Not connected (prompts switch to no-KB mode)',
      configKbTools: 'Retrieval tools',
      configKbCategories: 'Allowed categories',
      configPolicy: 'Daily policy intel',
      configRefresh: 'Reload',
      configHostOutdated: 'The Host is still an older version; fully quit and reopen DSH to enable the config API',
      fieldCompany: 'Company',
      fieldDepartment: 'Department',
      fieldMembers: 'Members',
      fieldWordLimit: 'Word limit',
      fieldCrmWindow: 'CRM window',
      fieldStatus: 'Status',
      fieldName: 'Name',
      fieldTime: 'Time',
      fieldMaxItems: 'Max items',
      unitDays: 'days',
      statusOn: 'On',
      statusOff: 'Off',
      configTimeout: 'Request timed out after 15 seconds; the Host did not respond',
    }

    const DICTS = { zh: ZH, en: EN }
    let translate = null
    const t = (key) => {
      try {
        if (translate) {
          const text = translate(key)
          if (typeof text === 'string' && text && text !== key) return text
        }
      } catch {
        /* fall through to the Chinese dictionary */
      }
      return ZH[key] || key
    }

    // ---------------------------------------------------------------- 设计 Token
    // MindLink v2.0：作用域限定在 .sd-root，不污染宿主 DSH 页面。
    const CSS = `
.sd-root {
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
  --du-warning-soft: #FAC814;
  --du-warning-soft-bg: #FFFBEB;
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
.sd-root *, .sd-root *::before, .sd-root *::after { box-sizing: border-box; }
.sd-root button { font-family: inherit; }
.sd-root ::selection { background: #D5DFFA; color: #0F1B3C; }
.sd-root ::-webkit-scrollbar { width: 10px; height: 10px; }
.sd-root ::-webkit-scrollbar-track { background: transparent; }
.sd-root ::-webkit-scrollbar-thumb { background: #D5DFFA; border: 2px solid transparent; background-clip: content-box; border-radius: 999px; }
.sd-root ::-webkit-scrollbar-thumb:hover { background: #ADBDED; border: 2px solid transparent; background-clip: content-box; }
.sd-mono, .sd-num { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; }
.sd-flex-1 { flex: 1 1 auto; }
.sd-mt-12 { margin-top: 12px; }
.sd-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }

/* ---------- Top bar (64px) ---------- */
.sd-topbar { flex: none; height: 64px; background: var(--du-card-bg); border-bottom: 1px solid var(--du-line); display: flex; align-items: center; padding: 0 32px; }
.sd-topbar-inner { width: 100%; max-width: 1400px; margin: 0 auto; display: flex; align-items: center; gap: 12px; min-width: 0; }
.sd-brandmark { width: 30px; height: 30px; border-radius: 8px; background: linear-gradient(135deg, #3662EC 0%, #4A74F0 100%); color: #fff; display: inline-flex; align-items: center; justify-content: center; flex: none; box-shadow: 0 2px 6px rgba(54,98,236,.24); }
.sd-breadcrumb { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--du-text-3); min-width: 0; white-space: nowrap; }
.sd-breadcrumb-root { color: var(--du-text-3); font-weight: 400; }
.sd-breadcrumb-current { color: var(--du-text-2); font-weight: 500; }
.sd-breadcrumb svg { color: var(--du-text-4); }
.sd-week-chip { display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 10px; border-radius: 999px; background: var(--du-brand-bg); color: var(--du-brand); font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; font-weight: 500; white-space: nowrap; }
.sd-week-chip svg { color: var(--du-brand); }

/* ---------- Scroll & page ---------- */
.sd-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; scrollbar-gutter: stable; }
.sd-page { width: 100%; max-width: 1400px; margin: 0 auto; padding: 28px 32px 40px; }

/* ---------- Hero ---------- */
.sd-hero { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; margin-bottom: 24px; animation: sd-rise var(--du-dur-normal) var(--du-ease-out) both; }
.sd-hero-main { min-width: 0; }
.sd-h1 { margin: 0; font-family: var(--du-font-zh); font-size: 32px; font-weight: 600; line-height: 1.25; letter-spacing: -.005em; color: var(--du-text-1); }
.sd-sub { margin: 8px 0 0; max-width: 820px; font-size: 14px; line-height: 1.6; color: var(--du-text-2); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.sd-hero-side { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; flex: none; padding-top: 2px; }
.sd-generated { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); font-variant-numeric: tabular-nums; white-space: nowrap; }
.sd-generated svg { color: var(--du-text-4); }

/* ---------- KPI ---------- */
.sd-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; margin-bottom: 24px; }
.sd-kpi { background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh); padding: 20px; min-width: 0; animation: sd-rise var(--du-dur-normal) var(--du-ease-out) both; }
.sd-kpi:nth-child(2) { animation-delay: 40ms; }
.sd-kpi:nth-child(3) { animation-delay: 80ms; }
.sd-kpi:nth-child(4) { animation-delay: 120ms; }
.sd-kpi-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.sd-kpi-icon { width: 32px; height: 32px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); }
.sd-kpi-icon.is-success { background: var(--du-success-bg); color: var(--du-success); }
.sd-kpi-icon.is-warning { background: var(--du-warning-bg); color: var(--du-warning); }
.sd-kpi-label { font-size: 12px; line-height: 1.5; color: var(--du-text-3); letter-spacing: .01em; }
.sd-kpi-value { display: flex; align-items: baseline; gap: 4px; font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 28px; font-weight: 600; line-height: 1.15; letter-spacing: -.01em; color: var(--du-text-1); }
.sd-kpi-value.is-compact { font-size: 24px; }
.sd-kpi-value .unit { font-family: var(--du-font-zh); font-size: 17px; font-weight: 400; color: var(--du-text-3); letter-spacing: 0; }
.sd-kpi-sub { margin-top: 6px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }

/* ---------- Tabs ---------- */
.sd-tabs-wrap { position: sticky; top: 0; z-index: 20; background: var(--du-page-bg); border-bottom: 1px solid var(--du-line); margin-bottom: 18px; }
.sd-tabs { position: relative; display: flex; align-items: flex-end; gap: 28px; overflow-x: auto; scrollbar-width: none; }
.sd-tabs::-webkit-scrollbar { display: none; }
.sd-tab { position: relative; display: inline-flex; align-items: center; gap: 7px; height: 46px; padding: 0 1px; border: none; background: transparent; color: var(--du-text-3); font-size: 14px; font-weight: 400; line-height: 1; cursor: pointer; white-space: nowrap; transition: color var(--du-dur-fast) var(--du-ease-default); }
.sd-tab:hover { color: var(--du-text-1); }
.sd-tab.is-active { color: var(--du-brand); font-weight: 600; }
.sd-tab:focus-visible { outline: none; box-shadow: var(--du-sh-focus); border-radius: 6px; }
.sd-tab-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: var(--du-brand-bg); color: var(--du-brand); font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; font-weight: 500; line-height: 1; transition: background-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.sd-tab:hover .sd-tab-badge { background: var(--du-brand-bg); color: var(--du-brand-press); }
.sd-tab.is-active .sd-tab-badge { background: var(--du-brand); color: #fff; }
.sd-tab-indicator { position: absolute; left: 0; bottom: 0; height: 2px; border-radius: 2px 2px 0 0; background: var(--du-brand); transition: transform var(--du-dur-normal) var(--du-ease-default), width var(--du-dur-normal) var(--du-ease-default); pointer-events: none; }
.sd-panel-anim { animation: sd-fade var(--du-dur-normal) var(--du-ease-out) both; }
.sd-hint-row { display: flex; align-items: flex-start; gap: 8px; margin-bottom: 16px; font-size: 13px; line-height: 1.6; color: var(--du-text-3); }
.sd-hint-row svg { color: var(--du-text-4); margin-top: 3px; }

/* ---------- Cards & typography ---------- */
.sd-card { background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh); }
.sd-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
.sd-card-title { margin: 0; font-family: var(--du-font-zh); font-size: 18px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.sd-card-sub { margin-top: 3px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); display: flex; align-items: center; gap: 4px; flex-wrap: wrap; word-break: break-all; }
.sd-card-sub svg { color: var(--du-text-4); }
.sd-section-title { margin: 0; font-family: var(--du-font-zh); font-size: 16px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.sd-inline-code { font-family: var(--du-font-mono); font-size: 12px; line-height: 1.5; color: var(--du-text-3); background: var(--du-page-bg); border: 1px solid var(--du-line-soft); border-radius: 4px; padding: 1px 5px; word-break: break-all; }
.sd-tile { width: 36px; height: 36px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); }
.sd-tile--sm { width: 32px; height: 32px; border-radius: 8px; }
.sd-tile--success { background: var(--du-success-bg); color: var(--du-success); }
.sd-tile--warning { background: var(--du-warning-bg); color: var(--du-warning); }
.sd-tile--neutral { background: var(--du-page-bg); color: var(--du-text-3); }
.sd-tile--danger { background: var(--du-danger-bg); color: var(--du-danger); }

/* ---------- Tags ---------- */
.sd-tag { display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px; border-radius: 4px; font-size: 12px; font-weight: 500; line-height: 1; white-space: nowrap; }
.sd-tag--brand { color: var(--du-brand); background: var(--du-brand-bg); }
.sd-tag--success { color: var(--du-success); background: var(--du-success-bg); }
.sd-tag--warning { color: var(--du-warning); background: var(--du-warning-bg); }
.sd-tag--danger { color: var(--du-danger); background: var(--du-danger-bg); }
.sd-tag--neutral { color: var(--du-text-3); background: var(--du-page-bg); }
.sd-tag .sd-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: none; }

/* ---------- Buttons ---------- */
.sd-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 36px; padding: 0 16px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--du-text-2); font-size: 13px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer; user-select: none; transition: background-color var(--du-dur-fast) var(--du-ease-default), border-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default), transform var(--du-dur-fast) var(--du-ease-default); }
.sd-btn--sm { height: 32px; padding: 0 12px; font-size: 12px; }
.sd-btn:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.sd-btn--primary { background: var(--du-brand); border-color: var(--du-brand); color: #fff; }
.sd-btn--primary:hover:not(:disabled) { background: var(--du-brand-hover); border-color: var(--du-brand-hover); box-shadow: 0 6px 16px rgba(54,98,236,.28); transform: translateY(-1px); }
.sd-btn--primary:active:not(:disabled) { background: var(--du-brand-press); border-color: var(--du-brand-press); box-shadow: none; transform: translateY(0); }
.sd-btn--primary:disabled { background: var(--du-brand-disable); border-color: var(--du-brand-disable); color: #fff; opacity: .7; cursor: not-allowed; }
.sd-btn--secondary { background: #fff; border-color: var(--du-brand); color: var(--du-brand); }
.sd-btn--secondary:hover:not(:disabled) { background: var(--du-brand-bg); }
.sd-btn--secondary:active:not(:disabled) { background: var(--du-brand-bg); transform: scale(.98); }
.sd-btn--secondary:disabled { color: var(--du-brand-disable); border-color: var(--du-line); background: #fff; opacity: .7; cursor: not-allowed; }
.sd-btn--ghost { background: transparent; border-color: transparent; color: var(--du-text-2); }
.sd-btn--ghost:hover:not(:disabled) { background: var(--du-brand-tint); color: var(--du-brand); }
.sd-btn--ghost:active:not(:disabled) { background: var(--du-brand-bg); transform: scale(.98); }
.sd-btn--ghost:disabled { color: var(--du-text-4); opacity: .7; cursor: not-allowed; }
.sd-btn--danger-ghost { background: #fff; border-color: var(--du-line-danger); color: var(--du-danger); }
.sd-btn--danger-ghost:hover:not(:disabled) { background: var(--du-danger-bg); }
.sd-btn--danger-ghost:active:not(:disabled) { background: var(--du-danger-bg); transform: scale(.98); }
.sd-btn--danger-ghost:disabled { color: var(--du-text-4); border-color: var(--du-line); opacity: .7; cursor: not-allowed; }
.sd-btn--danger { background: var(--du-danger); border-color: var(--du-danger); color: #fff; }
.sd-btn--danger:hover:not(:disabled) { background: var(--du-danger-hover); border-color: var(--du-danger-hover); box-shadow: 0 6px 16px rgba(255,66,69,.28); transform: translateY(-1px); }
.sd-btn--danger:active:not(:disabled) { background: var(--du-danger-press); border-color: var(--du-danger-press); box-shadow: none; transform: translateY(0); }
.sd-btn--danger:disabled { opacity: .7; cursor: not-allowed; }
.sd-btn--success { background: var(--du-success-bg); border-color: var(--du-success); color: var(--du-success); }
.sd-btn--success:hover:not(:disabled) { background: var(--du-success-bg); }
.sd-spinner { width: 14px; height: 14px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; display: inline-block; flex: none; animation: sd-spin .8s linear infinite; }

/* ---------- Alerts ---------- */
.sd-alert { display: flex; align-items: flex-start; gap: 9px; padding: 12px 14px; border-radius: 10px; font-size: 13px; line-height: 1.6; color: var(--du-text-1); word-break: break-word; }
.sd-alert > svg { margin-top: 2px; }
.sd-alert--info { background: var(--du-brand-bg); }
.sd-alert--info > svg { color: var(--du-brand); }
.sd-alert--success { background: var(--du-success-bg); }
.sd-alert--success > svg { color: var(--du-success); }
.sd-alert--danger { background: var(--du-danger-bg); }
.sd-alert--danger > svg { color: var(--du-danger); }
.sd-alert--warning { background: var(--du-warning-bg); }
.sd-alert--warning > svg { color: var(--du-warning); }

/* ---------- Empty state ---------- */
.sd-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 48px 24px; }
.sd-empty-icon { width: 72px; height: 72px; border-radius: 16px; display: flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); margin-bottom: 12px; }
.sd-empty-icon.is-warning { background: var(--du-warning-bg); color: var(--du-warning); }
.sd-empty-icon.is-danger { background: var(--du-danger-bg); color: var(--du-danger); }
.sd-empty-icon.is-neutral { background: var(--du-page-bg); color: var(--du-text-3); }
.sd-empty-title { font-size: 16px; font-weight: 600; line-height: 1.5; color: var(--du-text-1); }
.sd-empty-desc { margin-top: 8px; max-width: 360px; font-size: 13px; line-height: 1.6; color: var(--du-text-3); }
.sd-empty-action { margin-top: 20px; }
.sd-state-card { max-width: 640px; margin: 24px auto 0; padding: 24px 24px 20px; }
.sd-state-card .sd-empty { padding: 20px 8px 8px; }
.sd-error-detail { margin-top: 12px; padding: 10px 12px; border-radius: 8px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); font-size: 12px; line-height: 1.6; color: var(--du-text-3); word-break: break-all; text-align: left; }

/* ---------- Loading skeleton ---------- */
.sd-skeleton { padding-top: 0; }
.sd-skel { border-radius: 8px; background: linear-gradient(90deg, #EEF2FA 0%, #F7F9FD 40%, #EEF2FA 80%); background-size: 800px 100%; animation: sd-shimmer 1.4s linear infinite; }
.sd-skel-h1 { width: 280px; max-width: 70%; height: 36px; border-radius: 10px; }
.sd-skel-sub { width: min(620px, 82%); height: 16px; margin-top: 14px; }
.sd-skel-kpi { height: 128px; border-radius: 12px; }
.sd-skel-tabs { display: flex; align-items: flex-end; gap: 28px; height: 46px; margin-top: 28px; border-bottom: 1px solid var(--du-line); }
.sd-skel-tab { width: 78px; height: 16px; margin-bottom: 14px; }
.sd-skel-block { height: 320px; margin-top: 20px; border-radius: 12px; }

/* ---------- Org chart ---------- */
.sd-org { background: var(--du-card-bg); border: 1px solid var(--du-line-soft); border-radius: 12px; box-shadow: var(--du-sh); padding: 28px 28px 20px; }
.sd-org-top { display: flex; justify-content: center; }
.sd-agent { width: 100%; max-width: 360px; min-width: 0; background: #fff; border: 1px solid var(--du-line); border-radius: 12px; box-shadow: var(--du-sh-sm); padding: 16px 18px; text-align: left; transition: box-shadow var(--du-dur-normal) var(--du-ease-out), border-color var(--du-dur-normal) var(--du-ease-out); }
.sd-agent.is-lead { max-width: 440px; background: linear-gradient(135deg, var(--du-brand-bg) 0%, var(--du-brand-tint) 100%); border-color: var(--du-line-brand); box-shadow: var(--du-sh); }
.sd-agent-head { display: flex; align-items: flex-start; gap: 10px; flex-wrap: wrap; }
.sd-avatar { width: 36px; height: 36px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; flex: none; background: var(--du-brand-bg); color: var(--du-brand); }
.sd-avatar.is-lead { background: linear-gradient(135deg, #3662EC 0%, #4A74F0 100%); color: #fff; box-shadow: 0 4px 10px rgba(54,98,236,.22); }
.sd-agent-id { flex: 1 1 140px; min-width: 0; }
.sd-agent-name-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.sd-agent-name { font-family: var(--du-font-zh); font-size: 16px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.sd-agent-summary { margin-top: 2px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.sd-agent-duty { margin-top: 10px; font-size: 13px; line-height: 1.65; color: var(--du-text-2); }
.sd-agent-output { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 10px; padding: 7px 9px; border-radius: 8px; background: rgba(255,255,255,.74); border: 1px solid var(--du-line-soft); font-size: 12px; line-height: 1.5; color: var(--du-text-2); }
.sd-agent.is-lead .sd-agent-output { background: #fff; border-color: var(--du-line-brand); }
.sd-agent-output-label { color: var(--du-text-3); }
.sd-agent-output svg { color: var(--du-text-4); }
.sd-agent-hint { display: inline-flex; align-items: center; gap: 4px; margin-top: 8px; font-size: 12px; font-weight: 500; line-height: 1.5; color: var(--du-brand); }
.sd-org-connector { position: relative; height: 44px; display: flex; align-items: center; justify-content: center; }
.sd-org-connector::before { content: ""; position: absolute; left: 50%; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--du-line-brand); }
.sd-delegate-pill { position: relative; z-index: 1; display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 12px; border-radius: 999px; background: #fff; border: 1px solid var(--du-line-brand); color: var(--du-brand); font-size: 12px; font-weight: 500; line-height: 1; white-space: nowrap; box-shadow: var(--du-sh-sm); }
.sd-org-branches { position: relative; width: 100%; }
.sd-org-members { display: flex; align-items: flex-start; gap: 0; }
.sd-org-member { position: relative; flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; padding: 0 12px; }
.sd-org-member::before { content: ""; position: absolute; top: 0; left: 0; right: 50%; height: 2px; background: var(--du-line-brand); }
.sd-org-member::after { content: ""; position: absolute; top: 0; left: 50%; right: 0; height: 2px; background: var(--du-line-brand); }
.sd-org-member:first-child::before { display: none; }
.sd-org-member:last-child::after { display: none; }
.sd-org-stem { width: 2px; height: 18px; background: var(--du-line-brand); }
.sd-org-drop { color: var(--du-brand); margin: 0 0 4px; display: flex; }
.sd-org-foot { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 22px; padding-top: 16px; border-top: 1px solid var(--du-line-soft); font-size: 12px; line-height: 1.6; color: var(--du-text-3); }
.sd-org-foot-source { color: var(--du-text-4); word-break: break-all; }

/* ---------- Schedules ---------- */
.sd-toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; }
.sd-toolbar-info { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; line-height: 1.5; color: var(--du-text-2); }
.sd-toolbar-info svg { color: var(--du-text-3); }
.sd-toolbar-info b { font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-weight: 600; color: var(--du-text-1); }
.sd-card-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; align-items: stretch; }
.sd-schedule-card { padding: 18px 18px 16px; display: flex; flex-direction: column; min-width: 0; }
.sd-schedule-card.is-missing { background: var(--du-page-bg); border: 1px dashed var(--du-line); box-shadow: none; }
.sd-schedule-head { display: flex; align-items: flex-start; gap: 12px; }
.sd-schedule-heading { flex: 1 1 auto; min-width: 0; }
.sd-next { display: flex; align-items: center; gap: 7px; margin-top: 12px; padding: 8px 10px; border-radius: 8px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.sd-next svg { color: var(--du-brand); }
.sd-next.is-overdue svg { color: var(--du-warning); }
.sd-next-time { margin-left: auto; font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 13px; font-weight: 600; color: var(--du-text-1); }
.sd-next.is-overdue .sd-next-time { color: var(--du-text-2); }
.sd-schedule-hint { display: flex; align-items: flex-start; gap: 6px; margin-top: 12px; padding: 8px 10px; border-radius: 8px; background: var(--du-warning-bg); font-size: 12px; line-height: 1.6; color: var(--du-text-2); }
.sd-schedule-hint svg { color: var(--du-warning); margin-top: 2px; }
.sd-rrule { display: block; margin-top: 10px; padding: 6px 8px; border-radius: 6px; background: rgba(247,249,253,.7); border: 1px solid var(--du-line-soft); font-family: var(--du-font-mono); font-size: 12px; line-height: 1.5; color: var(--du-text-3); word-break: break-all; }
.sd-schedule-card.is-missing .sd-rrule { background: rgba(255,255,255,.72); }
.sd-schedule-title { margin-top: 8px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); word-break: break-all; }
.sd-schedule-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.sd-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.sd-note-row { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-top: 14px; font-size: 12px; line-height: 1.6; color: var(--du-text-3); }
.sd-note { display: inline-flex; align-items: center; gap: 4px; min-width: 0; word-break: break-all; }
.sd-note svg { color: var(--du-text-4); }
.sd-other-tasks { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 12px; font-size: 12px; line-height: 1.6; color: var(--du-text-3); }
.sd-chip { display: inline-flex; align-items: center; height: 24px; padding: 0 8px; border-radius: 6px; background: #fff; border: 1px solid var(--du-line); font-size: 12px; line-height: 1; color: var(--du-text-2); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd-chip--button { cursor: pointer; transition: background-color var(--du-dur-fast) var(--du-ease-default), border-color var(--du-dur-fast) var(--du-ease-default), color var(--du-dur-fast) var(--du-ease-default); }
.sd-chip--button:hover { background: var(--du-brand-tint); color: var(--du-brand); border-color: var(--du-line-brand); }
.sd-chip--button:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.sd-chip.is-active { background: var(--du-brand-bg); color: var(--du-brand); border-color: var(--du-line-brand); }
.sd-chip--toggle { border-style: dashed; color: var(--du-brand); background: transparent; }

/* ---------- Deliverables ---------- */
.sd-deliverable { padding: 20px; display: flex; flex-direction: column; min-width: 0; }
.sd-deliverable-head { display: flex; align-items: flex-start; gap: 12px; }
.sd-deliverable-heading { flex: 1 1 auto; min-width: 0; }
.sd-meta-line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-top: 4px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }
.sd-meta-line svg { color: var(--du-text-4); }
.sd-meta-dot { width: 3px; height: 3px; border-radius: 50%; background: var(--du-text-5); flex: none; }
.sd-deliverable-format { margin-top: 12px; font-size: 13px; line-height: 1.6; color: var(--du-text-2); }
.sd-file-area { margin-top: 12px; display: flex; flex-direction: column; min-width: 0; }
.sd-file-row { appearance: none; width: 100%; display: flex; align-items: center; gap: 8px; padding: 9px 10px; border-radius: 8px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); color: var(--du-text-1); font-size: 13px; font-weight: 500; line-height: 1.5; text-align: left; cursor: pointer; transition: background-color var(--du-dur-fast) var(--du-ease-default), border-color var(--du-dur-fast) var(--du-ease-default); }
.sd-file-row:hover { background: var(--du-brand-tint); border-color: var(--du-line-brand); }
.sd-file-row:focus-visible { outline: none; box-shadow: var(--du-sh-focus); }
.sd-file-row.is-open { background: var(--du-brand-tint); border-color: var(--du-line-brand); }
.sd-file-chevron { display: inline-flex; color: var(--du-text-3); flex: none; transition: transform var(--du-dur-normal) var(--du-ease-default), color var(--du-dur-normal) var(--du-ease-default); }
.sd-file-row.is-open .sd-file-chevron { transform: rotate(90deg); color: var(--du-brand); }
.sd-file-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd-file-row.is-open .sd-file-name { color: var(--du-brand); }
.sd-file-meta { flex: none; display: inline-flex; align-items: center; gap: 6px; font-family: var(--du-font-mono); font-variant-numeric: tabular-nums; font-size: 12px; font-weight: 400; line-height: 1.5; color: var(--du-text-3); white-space: nowrap; }
.sd-file-excerpt { margin-top: 10px; font-size: 13px; line-height: 1.7; color: var(--du-text-2); display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.sd-file-content { margin: 8px 0 0; padding: 14px 16px; border-radius: 8px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); color: var(--du-text-1); font-family: var(--du-font-en), var(--du-font-zh); font-size: 13px; line-height: 1.8; white-space: pre-wrap; word-break: break-word; max-height: 360px; overflow: auto; }
.sd-file-loading { display: flex; align-items: center; gap: 8px; margin-top: 8px; padding: 12px 14px; border-radius: 8px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); font-size: 13px; line-height: 1.5; color: var(--du-text-3); }
.sd-file-error { margin-top: 8px; }
.sd-more-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 10px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); }

/* ---------- Prompts ---------- */
.sd-prompt { padding: 20px; display: flex; flex-direction: column; min-width: 0; }
.sd-prompt-head { display: flex; align-items: flex-start; gap: 12px; }
.sd-prompt-heading { flex: 1 1 auto; min-width: 0; }
.sd-prompt-time { display: inline-flex; align-items: center; gap: 4px; margin-bottom: 2px; font-size: 12px; line-height: 1.5; color: var(--du-text-3); font-variant-numeric: tabular-nums; }
.sd-prompt-time svg { color: var(--du-text-4); }
.sd-prompt-text { flex: 1 1 auto; margin: 14px 0 0; padding: 14px 16px; border-radius: 8px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); color: var(--du-text-1); font-family: var(--du-font-en), var(--du-font-zh); font-size: 13px; line-height: 1.75; white-space: pre-wrap; word-break: break-word; }
.sd-copy-wrap { position: relative; display: inline-flex; flex: none; }
.sd-anchored-toast { position: absolute; left: 50%; bottom: calc(100% + 12px); transform: translate3d(-50%, 4px, 0) scale(.98); transform-origin: 50% 100%; opacity: 0; pointer-events: none; display: inline-flex; align-items: center; gap: 6px; padding: 8px 12px 8px 9px; border-radius: 10px; background: #fff; border: 1px solid var(--du-line-soft); box-shadow: var(--du-sh-lg); font-size: 12px; line-height: 1.4; color: var(--du-text-1); white-space: nowrap; z-index: 30; transition: opacity 180ms var(--du-ease-out), transform 280ms var(--du-ease-out); }
.sd-anchored-toast.is-show { opacity: 1; transform: translate3d(-50%, 0, 0) scale(1); }
.sd-toast-icon { width: 24px; height: 24px; border-radius: 50%; background: var(--du-success); color: #fff; display: inline-flex; align-items: center; justify-content: center; flex: none; }
.sd-toast-icon.is-danger { background: var(--du-danger); }

/* ---------- Config ---------- */
.sd-config-file { padding: 20px; margin-bottom: 16px; }
.sd-config-file-head { display: flex; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
.sd-config-file-heading { flex: 1 1 240px; min-width: 0; }
.sd-path { display: inline-block; margin-top: 6px; padding: 3px 8px; border-radius: 6px; background: var(--du-page-bg); border: 1px solid var(--du-line-soft); font-family: var(--du-font-mono); font-size: 12px; line-height: 1.6; color: var(--du-text-3); word-break: break-all; }
.sd-config-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; margin-bottom: 16px; align-items: start; }
.sd-config-section { padding: 18px; min-width: 0; }
.sd-config-section-head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.sd-config-rows { display: flex; flex-direction: column; }
.sd-config-row { display: grid; grid-template-columns: 86px minmax(0, 1fr); gap: 8px; align-items: start; padding: 6px 0; }
.sd-config-row + .sd-config-row { border-top: 1px solid var(--du-line-soft); }
.sd-config-label { font-size: 12px; line-height: 1.65; color: var(--du-text-3); }
.sd-config-value { font-size: 13px; line-height: 1.65; color: var(--du-text-1); word-break: break-all; }
.sd-config-editor { padding: 20px; }
.sd-editor-head { display: flex; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
.sd-editor-heading { flex: 1 1 240px; min-width: 0; }
.sd-editor-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sd-textarea { display: block; width: 100%; min-height: 340px; margin-top: 14px; padding: 12px 14px; border: 1px solid var(--du-line); border-radius: 8px; background: #fff; color: var(--du-text-1); font-family: var(--du-font-mono); font-size: 13px; line-height: 1.65; resize: vertical; outline: none; transition: border-color var(--du-dur-fast) var(--du-ease-default), box-shadow var(--du-dur-fast) var(--du-ease-default); }
.sd-textarea:hover { border-color: var(--du-text-4); }
.sd-textarea:focus { border-color: var(--du-brand); box-shadow: var(--du-sh-focus); }
.sd-textarea::placeholder { color: var(--du-text-4); }

/* ---------- Footer ---------- */
.sd-footer { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; margin-top: 24px; padding-top: 16px; border-top: 1px solid var(--du-line-soft); font-size: 12px; line-height: 1.6; color: var(--du-text-3); }
.sd-foot-item { display: inline-flex; align-items: center; gap: 4px; min-width: 0; word-break: break-all; }
.sd-foot-item.is-success svg { color: var(--du-success); }
.sd-foot-item.is-warning svg { color: var(--du-warning); }

/* ---------- Modal ---------- */
.sd-modal-overlay { position: fixed; inset: 0; z-index: 2000; display: flex; align-items: center; justify-content: center; padding: 24px; background: rgba(15,27,60,.35); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); animation: sd-fade var(--du-dur-normal) var(--du-ease-out) both; }
.sd-modal { width: 100%; max-width: 360px; background: #fff; border-radius: 14px; padding: 28px 24px 20px; box-shadow: var(--du-sh-xl); text-align: center; animation: sd-modal-in var(--du-dur-slow) var(--du-ease-spring) both; }
.sd-modal-icon { width: 56px; height: 56px; margin: 0 auto 14px; border-radius: 14px; display: flex; align-items: center; justify-content: center; background: var(--du-danger-bg); color: var(--du-danger); }
.sd-modal-title { margin: 0; font-family: var(--du-font-zh); font-size: 18px; font-weight: 600; line-height: 1.4; color: var(--du-text-1); }
.sd-modal-desc { margin: 8px auto 0; max-width: 280px; font-size: 13px; line-height: 1.6; color: var(--du-text-2); }
.sd-modal-actions { display: flex; justify-content: center; gap: 10px; margin-top: 22px; }
.sd-modal-actions .sd-btn { flex: 1 1 0; }

/* ---------- Motion ---------- */
@keyframes sd-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
@keyframes sd-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes sd-modal-in { from { opacity: 0; transform: scale(.85); } to { opacity: 1; transform: scale(1); } }
@keyframes sd-spin { to { transform: rotate(360deg); } }
@keyframes sd-shimmer { 0% { background-position: -400px 0; } 100% { background-position: 400px 0; } }

/* ---------- Responsive ---------- */
@media (max-width: 1100px) {
  .sd-topbar { padding: 0 24px; }
  .sd-page { padding: 24px 24px 36px; }
  .sd-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 760px) {
  .sd-hero { flex-direction: column; gap: 12px; }
  .sd-hero-side { flex-direction: row; align-items: center; flex-wrap: wrap; padding-top: 0; }
  .sd-org { padding: 20px 14px 16px; }
  .sd-org-members { flex-direction: column; align-items: center; gap: 8px; }
  .sd-org-member { width: 100%; max-width: 440px; padding: 0; }
  .sd-org-member::before, .sd-org-member::after { display: none; }
  .sd-org-connector { height: 32px; }
  .sd-config-grid { grid-template-columns: 1fr; }
  .sd-editor-actions { width: 100%; }
}
@media (max-width: 640px) {
  .sd-topbar { height: auto; min-height: 64px; padding: 10px 16px; }
  .sd-topbar-inner { flex-wrap: wrap; row-gap: 8px; }
  .sd-breadcrumb { display: none; }
  .sd-page { padding: 20px 16px 32px; }
  .sd-h1 { font-size: 24px; }
  .sd-kpis { grid-template-columns: 1fr; gap: 12px; }
  .sd-kpi-value { font-size: 24px; }
  .sd-kpi-value.is-compact { font-size: 22px; }
  .sd-tabs { gap: 20px; }
  .sd-card-grid { grid-template-columns: 1fr; }
  .sd-card-title { font-size: 16px; }
  .sd-btn { height: 44px; }
  .sd-btn--sm { height: 36px; }
  .sd-file-row { flex-wrap: wrap; }
  .sd-file-meta { width: 100%; padding-left: 24px; }
  .sd-empty { padding: 32px 12px; }
  .sd-modal-actions { flex-direction: column-reverse; }
  .sd-modal-actions .sd-btn { width: 100%; flex: none; }
}
@media (prefers-reduced-motion: reduce) {
  .sd-root *, .sd-root *::before, .sd-root *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; scroll-behavior: auto !important; }
}
@media (prefers-reduced-transparency: reduce) {
  .sd-modal-overlay { backdrop-filter: none; -webkit-backdrop-filter: none; background: rgba(15,27,60,.6); }
}
`

    // ---------------------------------------------------------------- 基础工具
    const cx = (...parts) => parts.filter(Boolean).join(' ')

    const msg = (cause) => {
      if (!cause) return '未知错误'
      if (typeof cause === 'string') return cause
      return String(cause.message || cause)
    }

    function fmtTime(value) {
      const stamp = typeof value === 'number' ? value : Date.parse(value)
      if (!Number.isFinite(stamp)) return '—'
      const date = new Date(stamp)
      if (Number.isNaN(date.getTime())) return '—'
      const pad = (n) => String(n).padStart(2, '0')
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }

    function fmtSize(bytes) {
      const value = Number(bytes) || 0
      if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`
      return `${value} B`
    }

    async function getJson(url) {
      const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data || data.ok === false) {
        throw new Error((data && data.error) || `${response.status} ${response.statusText}`)
      }
      return data
    }

    function fallbackCopy(text) {
      const area = document.createElement('textarea')
      area.value = text
      area.setAttribute('readonly', '')
      area.style.position = 'fixed'
      area.style.top = '-1000px'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(area)
      if (!ok) throw new Error('copy failed')
    }

    // ---------------------------------------------------------------- 内联 SVG 图标
    // 统一 24 viewBox、fill:none、stroke:currentColor、2px 圆角描边；尺寸只用 16 / 20 / 24 / 26 / 32。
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
      users: [
        ['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }],
        ['circle', { cx: 9, cy: 7, r: 4 }],
        ['path', { d: 'M22 21v-2a4 4 0 0 0-3-3.87' }],
        ['path', { d: 'M16 3.13a4 4 0 0 1 0 7.75' }],
      ],
      user: [['circle', { cx: 12, cy: 8, r: 5 }], ['path', { d: 'M20 21a8 8 0 0 0-16 0' }]],
      'file-text': [
        ['path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }],
        ['path', { d: 'M14 2v6h6' }],
        ['path', { d: 'M16 13H8' }],
        ['path', { d: 'M16 17H8' }],
        ['path', { d: 'M10 9H8' }],
      ],
      folder: [['path', { d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z' }]],
      'message-square': [['path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }]],
      copy: [
        ['rect', { x: 8, y: 8, width: 14, height: 14, rx: 2, ry: 2 }],
        ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2' }],
      ],
      check: [['path', { d: 'M20 6 9 17l-5-5' }]],
      'chevron-right': [['path', { d: 'm9 18 6-6-6-6' }]],
      'arrow-down': [['path', { d: 'M12 5v14' }], ['path', { d: 'm19 12-7 7-7-7' }]],
      'arrow-up': [['path', { d: 'M12 19V5' }], ['path', { d: 'm5 12 7-7 7 7' }]],
      'arrow-right': [['path', { d: 'M5 12h14' }], ['path', { d: 'm12 5 7 7-7 7' }]],
      info: [
        ['circle', { cx: 12, cy: 12, r: 10 }],
        ['path', { d: 'M12 16v-4' }],
        ['path', { d: 'M12 8h.01' }],
      ],
      'alert-triangle': [
        ['path', { d: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z' }],
        ['path', { d: 'M12 9v4' }],
        ['path', { d: 'M12 17h.01' }],
      ],
      'alert-circle': [
        ['circle', { cx: 12, cy: 12, r: 10 }],
        ['path', { d: 'M12 8v4' }],
        ['path', { d: 'M12 16h.01' }],
      ],
      'check-circle': [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'm8.5 12.5 2.5 2.5 4.5-5.5' }]],
      x: [['path', { d: 'M18 6 6 18' }], ['path', { d: 'm6 6 12 12' }]],
      lock: [
        ['rect', { x: 3, y: 11, width: 18, height: 11, rx: 2, ry: 2 }],
        ['path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }],
      ],
      trash: [
        ['path', { d: 'M3 6h18' }],
        ['path', { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6' }],
        ['path', { d: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' }],
        ['path', { d: 'M10 11v6' }],
        ['path', { d: 'M14 11v6' }],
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
      code: [['path', { d: 'M16 18 22 12 16 6' }], ['path', { d: 'M8 6 2 12 8 18' }]],
      building: [
        ['rect', { x: 4, y: 2, width: 16, height: 20, rx: 2, ry: 2 }],
        ['path', { d: 'M9 22v-4h6v4' }],
        ['path', { d: 'M8 6h.01' }],
        ['path', { d: 'M16 6h.01' }],
        ['path', { d: 'M12 6h.01' }],
        ['path', { d: 'M12 10h.01' }],
        ['path', { d: 'M12 14h.01' }],
        ['path', { d: 'M16 10h.01' }],
        ['path', { d: 'M16 14h.01' }],
        ['path', { d: 'M8 10h.01' }],
        ['path', { d: 'M8 14h.01' }],
      ],
      compass: [
        ['circle', { cx: 12, cy: 12, r: 10 }],
        ['path', { d: 'm16.24 7.76-2.12 6.36-6.36 2.12 2.12-6.36 6.36-2.12z' }],
      ],
      briefcase: [
        ['rect', { x: 2, y: 7, width: 20, height: 14, rx: 2, ry: 2 }],
        ['path', { d: 'M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16' }],
      ],
      'book-open': [
        ['path', { d: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z' }],
        ['path', { d: 'M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z' }],
      ],
      book: [
        ['path', { d: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20' }],
        ['path', { d: 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z' }],
      ],
      sparkles: [
        ['path', { d: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z' }],
        ['path', { d: 'M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z' }],
        ['path', { d: 'M5 3v4' }],
        ['path', { d: 'M3 5h4' }],
      ],
      landmark: [
        ['path', { d: 'M3 22h18' }],
        ['path', { d: 'M6 18v-7' }],
        ['path', { d: 'M10 18v-7' }],
        ['path', { d: 'M14 18v-7' }],
        ['path', { d: 'M18 18v-7' }],
        ['path', { d: 'M12 2 20 7H4z' }],
      ],
      'bar-chart': [['path', { d: 'M3 3v18h18' }], ['path', { d: 'M18 17V9' }], ['path', { d: 'M13 17V5' }], ['path', { d: 'M8 17v-3' }]],
      clipboard: [
        ['rect', { x: 8, y: 2, width: 8, height: 4, rx: 1, ry: 1 }],
        ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2' }],
        ['path', { d: 'M12 11h4' }],
        ['path', { d: 'M12 16h4' }],
        ['path', { d: 'M8 11h.01' }],
        ['path', { d: 'M8 16h.01' }],
      ],
      send: [['path', { d: 'm22 2-7 20-4-9-9-4Z' }], ['path', { d: 'M22 2 11 13' }]],
      search: [['circle', { cx: 11, cy: 11, r: 8 }], ['path', { d: 'm21 21-4.35-4.35' }]],
      'wifi-off': [
        ['path', { d: 'M2 2l20 20' }],
        ['path', { d: 'M8.5 16.5a5 5 0 0 1 7 0' }],
        ['path', { d: 'M5 12.55a10 10 0 0 1 5.17-2.69' }],
        ['path', { d: 'M19 12.55a10 10 0 0 0-5.5-2.74' }],
        ['path', { d: 'M2 8.82a15 15 0 0 1 4.17-2.65' }],
        ['path', { d: 'M22 8.82a15 15 0 0 0-11.28-4.6' }],
        ['path', { d: 'M12 20h.01' }],
      ],
      'plus-circle': [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 8v8' }], ['path', { d: 'M8 12h8' }]],
      save: [
        ['path', { d: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z' }],
        ['path', { d: 'M17 21v-8H7v8' }],
        ['path', { d: 'M7 3v5h8' }],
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

    /** 左侧边栏入口图标：罗盘，2px 描边。 */
    function StrategyIcon({ size = 16 }) {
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
          'aria-hidden': true,
          focusable: 'false',
        },
        h('circle', { cx: 12, cy: 12, r: 8.4 }),
        h('path', { d: 'M12 3.9 14.3 12 12 20.1 9.7 12Z' }),
        h('circle', { cx: 12, cy: 12, r: 1.1, fill: 'currentColor', stroke: 'none' }),
      )
    }

    // ---------------------------------------------------------------- 基础组件
    function Pill({ tone = 'neutral', children, icon, dot = false, style }) {
      return h(
        'span',
        { className: `sd-tag sd-tag--${tone}`, style },
        dot ? h('span', { className: 'sd-dot' }) : null,
        icon ? h(Icon, { name: icon, size: 16 }) : null,
        children,
      )
    }

    function Button({ variant = 'ghost', size = 'md', icon, loading = false, disabled = false, onClick, title, children, autoFocus }) {
      return h(
        'button',
        {
          type: 'button',
          title,
          disabled: disabled || loading,
          onClick,
          autoFocus: Boolean(autoFocus),
          'aria-busy': loading || undefined,
          className: cx('sd-btn', `sd-btn--${variant}`, size === 'sm' && 'sd-btn--sm'),
        },
        loading ? h('span', { className: 'sd-spinner', 'aria-hidden': true }) : icon ? h(Icon, { name: icon, size: size === 'sm' ? 16 : 16 }) : null,
        children ? h('span', null, children) : null,
      )
    }

    function Alert({ tone = 'info', icon, children, style }) {
      const fallback = tone === 'success' ? 'check-circle' : tone === 'danger' ? 'alert-circle' : tone === 'warning' ? 'alert-triangle' : 'info'
      return h(
        'div',
        { className: `sd-alert sd-alert--${tone}`, role: tone === 'danger' ? 'alert' : 'status', style },
        h(Icon, { name: icon || fallback, size: 18 }),
        h('div', { className: 'sd-alert-body' }, children),
      )
    }

    function EmptyState({ icon = 'plus-circle', tone = 'brand', title, desc, action }) {
      return h(
        'div',
        { className: 'sd-empty' },
        h('div', { className: `sd-empty-icon${tone === 'brand' ? '' : ` is-${tone}`}` }, h(Icon, { name: icon, size: 32 })),
        h('div', { className: 'sd-empty-title' }, title),
        desc ? h('div', { className: 'sd-empty-desc' }, desc) : null,
        action ? h('div', { className: 'sd-empty-action' }, action) : null,
      )
    }

    /** 数字 count-up：渲染最终值作为首帧，effect 里从 0 滚到目标值（1.2s ease-out）。 */
    function AnimatedNumber({ value }) {
      const ref = useRef(null)
      useEffect(() => {
        const el = ref.current
        if (!el) return
        const target = Number(value) || 0
        const reduced =
          typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches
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
      return h('span', { ref, className: 'sd-num' }, String(Number(value) || 0))
    }

    function StatCard({ label, value, unit, icon, tone = 'brand', sub, numeric = false, compact = false }) {
      return h(
        'div',
        { className: 'sd-kpi' },
        h(
          'div',
          { className: 'sd-kpi-head' },
          h('div', { className: `sd-kpi-icon${tone === 'brand' ? '' : ` is-${tone}`}` }, h(Icon, { name: icon, size: 20 })),
          h('div', { className: 'sd-kpi-label' }, label),
        ),
        h(
          'div',
          { className: `sd-kpi-value${compact ? ' is-compact' : ''}` },
          numeric ? h(AnimatedNumber, { value }) : String(value),
          unit ? h('span', { className: 'unit' }, unit) : null,
        ),
        sub ? h('div', { className: 'sd-kpi-sub' }, sub) : null,
      )
    }

    function TopBar({ department, weekIso, statusTone, statusText, loading = false, onRefresh }) {
      return h(
        'header',
        { className: 'sd-topbar' },
        h(
          'div',
          { className: 'sd-topbar-inner' },
          h('div', { className: 'sd-brandmark' }, h(StrategyIcon, { size: 20 })),
          h(
            'nav',
            { className: 'sd-breadcrumb', 'aria-label': 'breadcrumb' },
            h('span', { className: 'sd-breadcrumb-root' }, department || t('panel')),
            h(Icon, { name: 'chevron-right', size: 16 }),
            h('span', { className: 'sd-breadcrumb-current' }, t('crumbWorkbench')),
          ),
          h('span', { className: 'sd-flex-1' }),
          statusText ? h(Pill, { tone: statusTone || 'neutral', dot: true }, statusText) : null,
          weekIso ? h('span', { className: 'sd-week-chip' }, h(Icon, { name: 'calendar', size: 16 }), weekIso) : null,
          onRefresh
            ? h(
                Button,
                { variant: 'primary', icon: 'refresh', loading, disabled: loading, onClick: onRefresh, title: t('refresh') },
                loading ? t('refreshing') : t('refresh'),
              )
            : null,
        ),
      )
    }

    // ---------------------------------------------------------------- 组织节点
    const MEMBER_ICON = { 'strategy-lead': 'compass', researcher: 'search', analyst: 'bar-chart' }

    function AgentCard({ node, lead = false, hint }) {
      const icon = MEMBER_ICON[node.id] || (lead ? 'compass' : 'user')
      return h(
        'div',
        { className: `sd-agent${lead ? ' is-lead' : ''}` },
        h(
          'div',
          { className: 'sd-agent-head' },
          h('div', { className: `sd-avatar${lead ? ' is-lead' : ''}` }, h(Icon, { name: icon, size: 20 })),
          h(
            'div',
            { className: 'sd-agent-id' },
            h(
              'div',
              { className: 'sd-agent-name-row' },
              h('span', { className: 'sd-agent-name' }, node.name),
              h('code', { className: 'sd-inline-code' }, node.id),
            ),
            node.summary ? h('div', { className: 'sd-agent-summary' }, node.summary) : null,
          ),
          lead ? h(Pill, { tone: 'brand', dot: true }, t('leadBadge')) : null,
        ),
        node.duty ? h('div', { className: 'sd-agent-duty' }, node.duty) : null,
        h(
          'div',
          { className: 'sd-agent-output' },
          h('span', { className: 'sd-agent-output-label' }, t('output')),
          h('span', null, node.output || '—'),
          h(Icon, { name: 'arrow-right', size: 16 }),
          h('code', { className: 'sd-inline-code' }, node.write || '—'),
        ),
        hint ? h('div', { className: 'sd-agent-hint' }, h(Icon, { name: 'arrow-up', size: 16 }), hint) : null,
      )
    }

    // ---------------------------------------------------------------- 产出卡片
    const DELIVERABLE_ICON = { research: 'sparkles', policy: 'landmark', reports: 'bar-chart', weekly: 'clipboard', orders: 'send' }

    function DeliverableCard({ item, openKey, fileState, onToggleFile, onGoPrompts }) {
      const [showAllFiles, setShowAllFiles] = useState(false)
      const files = Array.isArray(item.files) ? item.files : []
      const latest = files[0] || null
      const listedFiles = showAllFiles ? files.slice(1) : files.slice(1, 4)
      const prefix = `${item.id}:`
      const openRel = typeof openKey === 'string' && openKey.startsWith(prefix) ? openKey.slice(prefix.length) : ''
      const openFile = openRel ? files.find((file) => file.relPath === openRel) || null : null
      const latestOpen = Boolean(openFile && latest && openFile.relPath === latest.relPath)

      const content = openFile
        ? fileState.loading
          ? h('div', { className: 'sd-file-loading', role: 'status' }, h('span', { className: 'sd-spinner', 'aria-hidden': true }), t('fileLoading'))
          : fileState.error
            ? h('div', { className: 'sd-file-error' }, h(Alert, { tone: 'danger' }, `${t('fileFailed')}：${fileState.error}`))
            : h(
                'pre',
                { className: 'sd-file-content' },
                (fileState.content || '') + (fileState.truncated ? `\n\n（${t('truncated')}）` : ''),
              )
        : null

      return h(
        'div',
        { className: 'sd-card sd-deliverable' },
        h(
          'div',
          { className: 'sd-deliverable-head' },
          h('div', { className: 'sd-tile' }, h(Icon, { name: DELIVERABLE_ICON[item.id] || 'file-text', size: 20 })),
          h(
            'div',
            { className: 'sd-deliverable-heading' },
            h(
              'div',
              { className: 'sd-title-row' },
              h('h3', { className: 'sd-card-title' }, item.label),
              item.cadence ? h(Pill, { tone: 'neutral' }, item.cadence) : null,
            ),
            h(
              'div',
              { className: 'sd-meta-line' },
              h(Icon, { name: 'user', size: 16 }),
              h('span', null, item.ownerName),
              h('span', { className: 'sd-meta-dot' }),
              h('span', { className: 'sd-mono' }, item.dir),
            ),
          ),
        ),
        item.format ? h('div', { className: 'sd-deliverable-format' }, item.format) : null,

        files.length === 0
          ? h(EmptyState, {
              icon: 'plus-circle',
              title: t('noFiles'),
              desc: t('noFilesHint'),
              action: onGoPrompts
                ? h(Button, { variant: 'primary', icon: 'message-square', onClick: onGoPrompts }, t('goPrompts'))
                : null,
            })
          : h(
              'div',
              { className: 'sd-file-area' },
              latest
                ? h(
                    'button',
                    {
                      type: 'button',
                      title: latest.relPath,
                      className: `sd-file-row${latestOpen ? ' is-open' : ''}`,
                      'aria-expanded': latestOpen,
                      onClick: () => onToggleFile(item.id, latest),
                    },
                    h('span', { className: 'sd-file-chevron' }, h(Icon, { name: 'chevron-right', size: 16 })),
                    h('span', { className: 'sd-file-name' }, latest.title || latest.name),
                    h(
                      'span',
                      { className: 'sd-file-meta' },
                      h('span', null, fmtTime(latest.updated)),
                      h('span', null, fmtSize(latest.size)),
                    ),
                  )
                : null,
              latestOpen ? content : null,
              !openFile
                ? h('div', { className: 'sd-file-excerpt' }, (latest && latest.excerpt) || '—')
                : null,
              files.length > 1
                ? h(
                    'div',
                    { className: 'sd-more-row' },
                    h('span', null, `${t('moreFiles')} ${Math.max(0, files.length - 1)} ${t('moreFilesTail')}：`),
                    listedFiles.map((file) =>
                      h(
                        'button',
                        {
                          key: file.relPath,
                          type: 'button',
                          title: file.relPath,
                          className: `sd-chip sd-chip--button${openFile && openFile.relPath === file.relPath ? ' is-active' : ''}`,
                          'aria-expanded': Boolean(openFile && openFile.relPath === file.relPath),
                          onClick: () => onToggleFile(item.id, file),
                        },
                        `${file.name} · ${fmtTime(file.updated)}`,
                      ),
                    ),
                    files.length > 4
                      ? h(
                          'button',
                          {
                            type: 'button',
                            className: 'sd-chip sd-chip--button sd-chip--toggle',
                            'aria-expanded': showAllFiles,
                            onClick: () => setShowAllFiles((value) => !value),
                          },
                          showAllFiles ? t('collapseFiles') : t('viewAllFiles'),
                        )
                      : null,
                  )
                : null,
              openFile && !latestOpen ? content : null,
            ),
      )
    }

    // ---------------------------------------------------------------- 定时任务卡片
    function ScheduleCard({ item, presetName, onInstall, installing = false }) {
      const created = Boolean(item.created)
      const status = String(item.status || '')
      const tone = !created ? 'warning' : status === 'active' ? 'success' : status === 'paused' ? 'warning' : 'neutral'
      const statusText = !created
        ? t('scheduleMissing')
        : status === 'active'
          ? t('scheduleActive')
          : status === 'paused'
            ? t('schedulePaused')
            : t('scheduleEnded')
      const tileTone = !created ? 'warning' : status === 'active' ? 'success' : status === 'paused' ? 'warning' : 'neutral'
      const targetText =
        created && item.targetKind === 'session' ? t('scheduleTargetHere') : created ? t('scheduleTargetNew') : ''
      const nextStamp = item.nextRun ? Date.parse(item.nextRun) : NaN
      const overdue = Number.isFinite(nextStamp) && nextStamp < Date.now()

      return h(
        'div',
        { className: `sd-card sd-schedule-card${created ? '' : ' is-missing'}` },
        h(
          'div',
          { className: 'sd-schedule-head' },
          h('div', { className: `sd-tile sd-tile--${tileTone}` }, h(Icon, { name: 'calendar', size: 20 })),
          h(
            'div',
            { className: 'sd-schedule-heading' },
            h(
              'div',
              { className: 'sd-title-row' },
              h('h3', { className: 'sd-card-title' }, item.label),
              h(Pill, { tone }, statusText),
            ),
            h('div', { className: 'sd-card-sub' }, h(Icon, { name: 'clock', size: 16 }), item.cadence),
          ),
        ),
        created
          ? h(
              'div',
              { className: `sd-next${overdue ? ' is-overdue' : ''}` },
              h(Icon, { name: 'clock', size: 16 }),
              h('span', null, overdue ? t('scheduleOverdue') : t('scheduleNext')),
              h('span', { className: 'sd-next-time' }, item.nextRun ? fmtTime(item.nextRun) : '—'),
            )
          : h('div', { className: 'sd-schedule-hint' }, h(Icon, { name: 'info', size: 16 }), h('span', null, t('scheduleCreateHint'))),
        !created
          ? h(
              'div',
              { className: 'sd-schedule-actions' },
              h(
                Button,
                { variant: 'secondary', size: 'sm', icon: 'plus-circle', loading: installing, disabled: installing, onClick: () => onInstall && onInstall(item.id) },
                t('scheduleInstallOne'),
              ),
            )
          : null,
        item.rrule ? h('code', { className: 'sd-rrule' }, item.rrule) : null,
        created && item.title && item.title !== item.label ? h('div', { className: 'sd-schedule-title' }, item.title) : null,
        h(
          'div',
          { className: 'sd-tags' },
          item.wechat ? h(Pill, { tone: 'brand', icon: 'send' }, t('scheduleWechat')) : null,
          targetText ? h(Pill, { tone: 'neutral' }, targetText) : null,
          created && presetName ? h(Pill, { tone: 'neutral' }, `${t('schedulePreset')} ${presetName}`) : null,
        ),
      )
    }

    // ---------------------------------------------------------------- 加载骨架
    function LoadingSkeleton() {
      return h(
        'div',
        { className: 'sd-skeleton', role: 'status', 'aria-busy': 'true' },
        h('span', { className: 'sd-sr-only' }, t('loading')),
        h('div', { className: 'sd-skel sd-skel-h1' }),
        h('div', { className: 'sd-skel sd-skel-sub' }),
        h(
          'div',
          { className: 'sd-kpis' },
          [0, 1, 2, 3].map((index) => h('div', { key: index, className: 'sd-skel sd-skel-kpi' })),
        ),
        h(
          'div',
          { className: 'sd-skel-tabs' },
          [0, 1, 2, 3].map((index) => h('div', { key: index, className: 'sd-skel sd-skel-tab', style: { width: index === 0 ? 86 : 72 } })),
        ),
        h('div', { className: 'sd-skel sd-skel-block' }),
      )
    }

    // ------------------------------------------------------------ 主面板
    function WorkbenchPanel() {
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(true)
      const [openKey, setOpenKey] = useState('')
      const [fileState, setFileState] = useState({ loading: false, content: '', error: '', truncated: false })
      const [copied, setCopied] = useState('')
      const [copyFailed, setCopyFailed] = useState('')
      const [installing, setInstalling] = useState(false)
      const [installNotice, setInstallNotice] = useState(null)
      const [tab, setTab] = useState('team')
      // 部门设置页签：配置文件内容 + 编辑态 + 保存提示
      const [configData, setConfigData] = useState(null)
      const [configText, setConfigText] = useState('')
      const [configNotice, setConfigNotice] = useState(null)
      const [configBusy, setConfigBusy] = useState('')
      const [indicator, setIndicator] = useState({ left: 0, width: 0 })
      const [confirmReset, setConfirmReset] = useState(false)

      const alive = useRef(true)
      const copyTimer = useRef(null)
      const fileRequest = useRef(0)
      const configRequested = useRef(false)
      const tabsRef = useRef(null)
      const tabRefs = useRef([])
      const scrollRef = useRef(null)
      const previousFocus = useRef(null)

      const load = useCallback(async (force) => {
        if (force) setLoading(true)
        try {
          const next = await getJson(`/strategy-dept/workbench${force ? '?refresh=1' : ''}`)
          if (!alive.current) return
          if (next && typeof next === 'object') setData(next)
          setError('')
        } catch (cause) {
          if (!alive.current) return
          setError(msg(cause))
        } finally {
          if (alive.current) setLoading(false)
        }
      }, [])

      useEffect(() => {
        alive.current = true
        load(false)
        const timer = setInterval(() => {
          if (alive.current) load(false)
        }, POLL_MS)
        return () => {
          alive.current = false
          clearInterval(timer)
          if (copyTimer.current) clearTimeout(copyTimer.current)
        }
      }, [load])

      const toggleFile = useCallback(
        async (deliverableId, file) => {
          const key = `${deliverableId}:${file.relPath}`
          if (openKey === key) {
            setOpenKey('')
            return
          }
          setOpenKey(key)
          const request = fileRequest.current + 1
          fileRequest.current = request
          setFileState({ loading: true, content: '', error: '', truncated: false })
          try {
            const result = await getJson(`/strategy-dept/file?path=${encodeURIComponent(file.relPath)}`)
            if (!alive.current || fileRequest.current !== request) return
            setFileState({
              loading: false,
              content: String(result.content || ''),
              error: '',
              truncated: Boolean(result.truncated),
            })
          } catch (cause) {
            if (!alive.current || fileRequest.current !== request) return
            setFileState({ loading: false, content: '', error: msg(cause), truncated: false })
          }
        },
        [openKey],
      )

      const copy = useCallback(async (id, text) => {
        const markCopied = () => {
          setCopied(id)
          setCopyFailed('')
        }
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(text)
          } else {
            fallbackCopy(text)
          }
          markCopied()
        } catch {
          try {
            fallbackCopy(text)
            markCopied()
          } catch {
            setCopied('')
            setCopyFailed(id)
          }
        }
        if (copyTimer.current) clearTimeout(copyTimer.current)
        copyTimer.current = setTimeout(() => {
          if (alive.current) {
            setCopied('')
            setCopyFailed('')
          }
        }, 2200)
      }, [])

      // 一键创建缺失的部门定时任务（Host 端按标题幂等，重复点不会重复建）。
      const installTasks = useCallback(async (ids) => {
        setInstalling(true)
        setInstallNotice(null)
        try {
          const response = await fetch('/strategy-dept/schedules/install', {
            method: 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(Array.isArray(ids) && ids.length ? { ids } : {}),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || !payload || payload.ok === false) {
            const detail =
              (payload && (payload.error || (payload.result && payload.result.error))) || `${response.status} ${response.statusText}`
            throw new Error(detail)
          }
          const result = (payload && payload.result) || {}
          const created = Array.isArray(result.created) ? result.created.length : 0
          const skipped = Array.isArray(result.skipped) ? result.skipped.length : 0
          const failed = Array.isArray(result.errors) ? result.errors.length : 0
          const parts = [`${t('scheduleInstallDone')} ${created}`, `${t('scheduleInstallSkipped')} ${skipped}`]
          if (failed) parts.push(`${t('scheduleInstallErrors')} ${failed}`)
          setInstallNotice({ kind: failed ? 'err' : 'ok', text: parts.join('，') })
          await load(true)
        } catch (cause) {
          if (alive.current) setInstallNotice({ kind: 'err', text: `${t('scheduleInstall')}：${msg(cause)}` })
        } finally {
          if (alive.current) setInstalling(false)
        }
      }, [load])

      // 部门设置：读取 / 保存 部门配置.json（写操作由用户点按钮触发，Host 做同源校验）。
      const loadConfig = useCallback(async () => {
        setConfigBusy('load')
        setConfigNotice(null)
        try {
          const next = await getJson('/strategy-dept/config')
          if (!alive.current) return
          setConfigData(next)
          setConfigText(JSON.stringify(next.config, null, 2))
        } catch (cause) {
          if (!alive.current) return
          const detail = msg(cause)
          // 旧版 Host 没有 /config 路由（404 unknown route）：明确提示，不要反复重试
          const outdated = /unknown route|404|405|method not allowed/i.test(detail)
          setConfigNotice({
            kind: 'err',
            text: outdated ? `${t('configHostOutdated')}（${detail}）` : `${t('configLoadFailed')}：${detail}`,
          })
        } finally {
          if (alive.current) setConfigBusy('')
        }
      }, [])

      const saveConfig = useCallback(
        async (payload) => {
          setConfigBusy('save')
          setConfigNotice(null)
          const controller = typeof AbortController === 'function' ? new AbortController() : null
          const timer = controller ? setTimeout(() => controller.abort(), 15000) : null
          try {
            const response = await fetch('/strategy-dept/config', {
              method: 'POST',
              credentials: 'same-origin',
              cache: 'no-store',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(payload),
              signal: controller ? controller.signal : undefined,
            })
            const body = await response.json().catch(() => null)
            if (!response.ok || !body || body.ok === false) {
              const detail = (body && (body.error || (body.result && body.result.error))) || `${response.status} ${response.statusText}`
              throw new Error(detail)
            }
            await loadConfig()
            await load(true)
            if (alive.current) setConfigNotice({ kind: 'ok', text: t('configSaved') })
          } catch (cause) {
            if (alive.current) {
              const aborted = Boolean(controller && controller.signal && controller.signal.aborted)
              const detail = aborted ? t('configTimeout') : msg(cause)
              setConfigNotice({ kind: 'err', text: `${t('configSave')}：${detail}` })
            }
          } finally {
            if (timer) clearTimeout(timer)
            if (alive.current) setConfigBusy('')
          }
        },
        [load, loadConfig],
      )

      const persistConfig = useCallback(() => {
        let parsed
        try {
          parsed = JSON.parse(configText)
        } catch (cause) {
          setConfigNotice({ kind: 'err', text: `${t('configInvalid')}：${msg(cause)}` })
          return
        }
        saveConfig({ config: parsed })
      }, [configText, saveConfig])

      const requestReset = useCallback(() => setConfirmReset(true), [])
      const doReset = useCallback(() => {
        setConfirmReset(false)
        saveConfig({ reset: true })
      }, [saveConfig])

      // 切到「部门设置」时自动读取一次；失败后不再自动重试，避免旧版 Host 下无限轮询把按钮卡在「保存中」。
      useEffect(() => {
        if (tab !== 'config' || configRequested.current) return
        configRequested.current = true
        loadConfig()
      }, [tab, loadConfig])

      // 页签滑动指示器：量当前选中项相对 tab 容器的位置与宽度。
      useEffect(() => {
        const measure = () => {
          const wrap = tabsRef.current
          const list = tabRefs.current || []
          const index = TAB_IDS.indexOf(tab)
          const el = index >= 0 ? list[index] : null
          if (!wrap || !el || typeof wrap.getBoundingClientRect !== 'function') return
          // offsetLeft 相对已定位的 .sd-tabs（不受横向滚动影响）；退化时再用 rect。
          let next
          if (typeof el.offsetLeft === 'number' && el.offsetWidth) {
            next = { left: el.offsetLeft, width: el.offsetWidth }
          } else {
            const wrapRect = wrap.getBoundingClientRect()
            const elRect = el.getBoundingClientRect()
            next = { left: elRect.left - wrapRect.left, width: elRect.width }
          }
          setIndicator((prev) =>
            prev && Math.abs(prev.left - next.left) < 0.5 && Math.abs(prev.width - next.width) < 0.5 ? prev : next,
          )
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
            if (observer) observer.disconnect()
          }
        }
        return () => {
          if (observer) observer.disconnect()
        }
      }, [tab, data])

      // 覆盖配置确认弹窗：ESC 关闭，关闭后把焦点还给触发按钮。
      useEffect(() => {
        if (!confirmReset) return
        if (typeof document !== 'undefined') previousFocus.current = document.activeElement
        const onKey = (event) => {
          if (event.key === 'Escape') setConfirmReset(false)
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('keydown', onKey)
        return () => {
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('keydown', onKey)
          }
          const prev = previousFocus.current
          if (prev && typeof prev.focus === 'function') {
            try {
              prev.focus()
            } catch {
              /* focus restore is best-effort */
            }
          }
        }
      }, [confirmReset])

      // 尚未取到数据：同一套滚动容器，避免顶栏位置跳动
      if (!data) {
        return h(
          'div',
          { className: 'sd-root' },
          h('style', null, CSS),
          h(TopBar, { department: '', loading: false }),
          h(
            'div',
            { className: 'sd-scroll' },
            h(
              'div',
              { className: 'sd-page' },
              error
                ? h(
                    'div',
                    { className: 'sd-card sd-state-card' },
                    h(EmptyState, {
                      icon: 'wifi-off',
                      tone: 'warning',
                      title: t('loadFailed'),
                      desc: t('loadFailedDesc'),
                      action: h(Button, { variant: 'primary', icon: 'refresh', onClick: () => load(true) }, t('retry')),
                    }),
                    error ? h('div', { className: 'sd-error-detail sd-mono' }, error) : null,
                  )
                : h(LoadingSkeleton),
            ),
          ),
        )
      }

      const root = data.root && typeof data.root === 'object' ? data.root : {}
      const deliverables = Array.isArray(data.deliverables) ? data.deliverables : []
      const roles = Array.isArray(data.roles) ? data.roles : []
      const week = data.week && typeof data.week === 'object' ? data.week : {}
      const manual = data.manual && typeof data.manual === 'object' ? data.manual : {}
      // 交付配置：公司名/部门名/口令全部来自 Host，client 不再写死。
      const tenant = data.tenant && typeof data.tenant === 'object' ? data.tenant : {}
      const prompts =
        data.settings && Array.isArray(data.settings.prompts) && data.settings.prompts.length
          ? data.settings.prompts
          : DEFAULT_PROMPTS
      const configInfo = data.config && typeof data.config === 'object' ? data.config : {}
      const configSource = (data.settings && data.settings.configSource) || ''

      // 团队组织关系：优先用 Host 从预设 bundle 读到的真实派单关系，读不到就用角色列表推。
      const team = data.team && typeof data.team === 'object' ? data.team : null
      const byId = new Map(roles.map((role) => [role.id, role]))
      const rootId = (team && team.rootId) || (roles[0] && roles[0].id) || ''
      const declaredMembers = team && Array.isArray(team.members) ? team.members : []
      const memberIds = declaredMembers.length ? declaredMembers : roles.map((role) => role.id).filter((id) => id !== rootId)
      const rootNode = byId.get(rootId) || roles[0] || null
      const memberNodes = memberIds.map((id) => byId.get(id)).filter(Boolean)
      const maxDepth = team && team.maxDepth !== undefined && team.maxDepth !== null ? team.maxDepth : 1
      const prefixes = team && Array.isArray(team.prefixes) ? team.prefixes : []
      const totalFiles = Number(data.totalFiles) || 0
      const memberCount = memberNodes.length + (rootNode ? 1 : 0)

      // 定时任务：Host 从 DSH 定时任务表里挑出的部门任务 + 三条应有节奏的建成情况。
      const schedules = data.schedules && typeof data.schedules === 'object' ? data.schedules : null
      const scheduleExpected = schedules && Array.isArray(schedules.expected) ? schedules.expected : []
      const scheduleTotal = schedules && schedules.total !== undefined ? Number(schedules.total) || 0 : 0
      const scheduleExtras =
        schedules && Array.isArray(schedules.department) ? schedules.department.filter((entry) => !entry.cadenceId) : []
      const scheduleMissing = scheduleExpected.filter((item) => !item.created).length

      const statusTone = root.exists ? 'success' : 'warning'
      const statusText = root.exists ? t('connected') : root.path ? t('rootMissing') : t('unconfigured')

      // 顶部固定 64px 信息条（DSH 的侧栏不动，本页只做工作区内容）
      const topbar = h(TopBar, {
        department: tenant.department || '',
        weekIso: week.iso || '',
        statusTone,
        statusText,
        loading,
        onRefresh: () => load(true),
      })

      // 页面标题区：32px 页标题 + 副标题 + 只读 / 数据时间
      const hero = h(
        'div',
        { className: 'sd-hero' },
        h(
          'div',
          { className: 'sd-hero-main' },
          h('h1', { className: 'sd-h1' }, tenant.department ? `${tenant.department}工作台` : t('title')),
          h('p', { className: 'sd-sub' }, tenant.tagline || t('subtitle')),
        ),
        h(
          'div',
          { className: 'sd-hero-side' },
          h(Pill, { tone: 'neutral', icon: 'lock' }, t('readOnly')),
          h('span', { className: 'sd-generated' }, h(Icon, { name: 'clock', size: 16 }), `${t('generatedAt')} ${fmtTime(data.generatedAt)}`),
        ),
      )

      // KPI 数据卡：标签 12px、数字 28px Inter tabular-nums、数字 count-up、入场 stagger。
      const kpiRow = h(
        'section',
        { className: 'sd-kpis' },
        h(StatCard, {
          label: t('statWeek'),
          value: week.iso || '—',
          icon: 'calendar',
          compact: true,
          sub: week.label || t('statWeekSub'),
        }),
        h(StatCard, {
          label: t('statFiles'),
          value: totalFiles,
          numeric: true,
          unit: t('unitFiles'),
          icon: 'file-text',
          sub: t('statFilesSub'),
        }),
        h(StatCard, {
          label: t('statMembers'),
          value: memberCount,
          numeric: true,
          unit: t('unitMembers'),
          icon: 'users',
          sub: t('statMembersSub'),
        }),
        h(StatCard, {
          label: t('statRoot'),
          value: root.exists ? t('ready') : t('notReady'),
          icon: root.exists ? 'folder' : 'alert-triangle',
          tone: root.exists ? 'success' : 'warning',
          sub: root.exists ? t('statRootSub') : t('statRootBadSub'),
        }),
      )

      // tab 定义：第一个是部门架构
      const tabs = [
        { id: 'team', label: t('tabTeam'), badge: String(memberCount), hint: t('teamHint') },
        {
          id: 'schedules',
          label: t('tabSchedules'),
          badge: `${Math.max(0, scheduleExpected.length - scheduleMissing)}/${scheduleExpected.length}`,
          hint: t('schedulesHint'),
        },
        { id: 'deliverables', label: t('tabDeliverables'), badge: String(totalFiles), hint: t('deliverablesHint') },
        { id: 'prompts', label: t('tabPrompts'), badge: String(prompts.length), hint: t('promptsHint') },
        { id: 'config', label: t('tabConfig'), badge: 'JSON', hint: t('configHint') },
      ]
      const activeTab = tabs.find((item) => item.id === tab) || tabs[0]

      // 切页签时回到页面顶部，避免停留在上一个页签的滚动位置读不到新页签开头。
      const selectTab = (nextTab) => {
        setTab(nextTab)
        const scroller = scrollRef.current
        if (scroller && typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: 0 })
      }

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
        { className: 'sd-tabs-wrap' },
        h(
          'div',
          { className: 'sd-tabs', role: 'tablist', 'aria-label': t('title'), ref: tabsRef },
          tabs.map((item, index) => {
            const active = item.id === activeTab.id
            return h(
              'button',
              {
                key: item.id,
                type: 'button',
                role: 'tab',
                id: `sd-tab-${item.id}`,
                'aria-selected': active,
                'aria-controls': `sd-panel-${item.id}`,
                tabIndex: active ? 0 : -1,
                ref: (el) => {
                  if (!tabRefs.current) tabRefs.current = []
                  tabRefs.current[index] = el
                },
                className: `sd-tab${active ? ' is-active' : ''}`,
                onClick: () => selectTab(item.id),
                onKeyDown: (event) => onTabKeyDown(event, index),
              },
              h('span', null, item.label),
              item.badge ? h('span', { className: 'sd-tab-badge' }, item.badge) : null,
            )
          }),
          h('span', {
            className: 'sd-tab-indicator',
            'aria-hidden': true,
            style: { width: indicator.width || 0, transform: `translateX(${indicator.left || 0}px)` },
          }),
        ),
      )

      // ---- tab 1：部门架构（组织架构图，MindLink 200ms 入场）
      const teamTab = h(
        'section',
        { className: 'sd-org', 'aria-label': t('team') },
        h('div', { className: 'sd-org-top' }, rootNode ? h(AgentCard, { node: rootNode, lead: true }) : null),
        memberNodes.length
          ? h(
              'div',
              { className: 'sd-org-connector' },
              h(
                'span',
                { className: 'sd-delegate-pill' },
                h(Icon, { name: 'arrow-down', size: 16 }),
                `${t('delegate')} · ${t('depth')} ${maxDepth}`,
              ),
            )
          : null,
        memberNodes.length
          ? h(
              'div',
              { className: 'sd-org-branches' },
              h(
                'div',
                { className: 'sd-org-members' },
                memberNodes.map((node) =>
                  h(
                    'div',
                    { key: node.id, className: 'sd-org-member' },
                    h('div', { className: 'sd-org-stem' }),
                    h('div', { className: 'sd-org-drop' }, h(Icon, { name: 'arrow-down', size: 16 })),
                    h(AgentCard, { node, hint: t('handBack') }),
                  ),
                ),
              ),
            )
          : null,
        prefixes.length || (team && team.source)
          ? h(
              'div',
              { className: 'sd-org-foot' },
              prefixes.length ? h('span', null, `${t('prefixHint')}：`) : null,
              prefixes.map((prefix) => h('span', { key: prefix, className: 'sd-tag sd-tag--neutral sd-mono' }, prefix)),
              h('span', { className: 'sd-flex-1' }),
              team && team.source ? h('span', { className: 'sd-org-foot-source' }, `${t('teamSource')}：${team.source}`) : null,
            )
          : null,
      )

      // ---- tab 2：定时任务
      const schedulesTab = h(
        'div',
        null,
        h(
          'div',
          { className: 'sd-toolbar' },
          h(
            'div',
            { className: 'sd-toolbar-info' },
            h(Icon, { name: 'calendar', size: 16 }),
            h('span', null, t('scheduleAll')),
            h('b', null, String(scheduleTotal)),
            h('span', null, t('scheduleAllTail')),
          ),
          h('span', { className: 'sd-flex-1' }),
          schedules && schedules.available && scheduleMissing > 0
            ? h(
                Button,
                { variant: 'primary', icon: 'plus-circle', loading: installing, disabled: installing, onClick: () => installTasks() },
                installing ? t('scheduleInstalling') : `${t('scheduleInstall')}（${scheduleMissing}）`,
              )
            : null,
          schedules && schedules.available && scheduleMissing === 0
            ? h(Pill, { tone: 'success', icon: 'check-circle', dot: true }, t('scheduleReady'))
            : null,
        ),
        schedules && schedules.error
          ? h('div', { className: 'sd-mt-12', style: { marginBottom: 12 } }, h(Alert, { tone: 'warning' }, `${t('scheduleUnavailable')}：${schedules.error}`))
          : null,
        installNotice
          ? h(
              'div',
              { className: 'sd-mt-12', style: { marginBottom: 12 } },
              h(Alert, { tone: installNotice.kind === 'ok' ? 'success' : 'danger' }, installNotice.text),
            )
          : null,
        h(
          'div',
          { className: 'sd-card-grid' },
          scheduleExpected.map((item) =>
            h(ScheduleCard, {
              key: item.id,
              item,
              presetName: item.preset ? (byId.get(item.preset) || {}).name || item.preset : '',
              installing,
              onInstall: (id) => installTasks([id]),
            }),
          ),
        ),
        h(
          'div',
          { className: 'sd-note-row' },
          h('span', { className: 'sd-note' }, h(Icon, { name: 'info', size: 16 }), t('scheduleInstallHint')),
          data.settings && data.settings.workspace
            ? h('span', { className: 'sd-note' }, h(Icon, { name: 'folder', size: 16 }), `${t('scheduleWorkspace')} ${data.settings.workspace}`)
            : null,
          data.settings && data.settings.agentPreset
            ? h('span', { className: 'sd-note' }, h(Icon, { name: 'sparkles', size: 16 }), `${t('schedulePreset')} ${data.settings.agentPreset}`)
            : null,
          data.settings
            ? h('span', { className: 'sd-note' }, h(Icon, { name: 'send', size: 16 }), data.settings.wechatPush ? t('schedulePushOn') : t('schedulePushOff'))
            : null,
        ),
        scheduleExtras.length
          ? h(
              'div',
              { className: 'sd-other-tasks' },
              h('span', null, `${t('scheduleOther')}：`),
              scheduleExtras.map((entry) =>
                h(
                  'span',
                  { key: entry.id, className: 'sd-chip' },
                  `${entry.title}（${entry.scheduledAtLocal ? fmtTime(entry.scheduledAtLocal) : '—'}）`,
                ),
              ),
            )
          : null,
      )

      // ---- tab 3：固定产出
      const deliverablesTab = deliverables.length
        ? h(
            'div',
            { className: 'sd-card-grid' },
            deliverables.map((item) =>
              h(DeliverableCard, {
                key: item.id,
                item,
                openKey,
                fileState,
                onToggleFile: toggleFile,
                onGoPrompts: () => selectTab('prompts'),
              }),
            ),
          )
        : h(
            'div',
            { className: 'sd-card sd-state-card' },
            h(EmptyState, {
              icon: 'plus-circle',
              title: t('noFiles'),
              desc: t('noFilesHint'),
              action: h(Button, { variant: 'primary', icon: 'message-square', onClick: () => selectTab('prompts') }, t('goPrompts')),
            }),
          )

      // ---- tab 4：本周口令（文案由 Host 按 部门配置.json 生成）
      const PROMPT_ICON = { research: 'search', policy: 'landmark', reports: 'bar-chart', weekly: 'clipboard' }
      const promptsTab = h(
        React.Fragment,
        null,
        h(
          'span',
          { className: 'sd-sr-only', role: 'status', 'aria-live': 'polite' },
          copied ? t('copiedToast') : copyFailed ? t('copyFailedToast') : '',
        ),
        h(
          'div',
          { className: 'sd-card-grid' },
          prompts.map((prompt) => {
            const parts = String(prompt.label || '').split(' · ')
            const hasTime = parts.length > 1
            const timeText = hasTime ? parts[0] : ''
            const titleText = hasTime ? parts.slice(1).join(' · ') : prompt.label
            const isCopied = copied === prompt.id
            const isCopyFailed = copyFailed === prompt.id
            const copyShown = isCopied || isCopyFailed
            return h(
              'div',
              { key: prompt.id, className: 'sd-card sd-prompt' },
              h(
                'div',
                { className: 'sd-prompt-head' },
                h('div', { className: 'sd-tile' }, h(Icon, { name: PROMPT_ICON[prompt.id] || 'message-square', size: 20 })),
                h(
                  'div',
                  { className: 'sd-prompt-heading' },
                  timeText ? h('div', { className: 'sd-prompt-time' }, h(Icon, { name: 'clock', size: 16 }), timeText) : null,
                  h('h3', { className: 'sd-card-title' }, titleText),
                ),
                h(
                  'span',
                  { className: 'sd-copy-wrap' },
                  h(
                    Button,
                    {
                      size: 'sm',
                      variant: isCopied ? 'success' : isCopyFailed ? 'danger-ghost' : 'secondary',
                      icon: isCopied ? 'check' : isCopyFailed ? 'alert-circle' : 'copy',
                      onClick: () => copy(prompt.id, prompt.text),
                      title: t('copy'),
                    },
                    isCopied ? t('copied') : isCopyFailed ? t('copyFailed') : t('copy'),
                  ),
                  h(
                    'span',
                    { className: `sd-anchored-toast${copyShown ? ' is-show' : ''}`, 'aria-hidden': 'true' },
                    h(
                      'span',
                      { className: `sd-toast-icon${isCopyFailed ? ' is-danger' : ''}` },
                      h(Icon, { name: isCopyFailed ? 'alert-circle' : 'check', size: 16, strokeWidth: 3 }),
                    ),
                    isCopyFailed ? t('copyFailedToast') : t('copiedToast'),
                  ),
                ),
              ),
              h('pre', { className: 'sd-prompt-text' }, prompt.text),
            )
          }),
        ),
      )

      // ---- tab 5：部门设置（第三方交付时唯一需要改内容的地方）
      const cfg = configData && configData.config ? configData.config : configInfo
      const cfgTenant = (cfg && cfg.tenant) || {}
      const cfgMembers = cfgTenant.members || {}
      const cfgResearch = (cfg && cfg.research) || {}
      const cfgBusiness = (cfg && cfg.business) || {}
      const cfgKnowledge = (cfg && cfg.knowledge) || {}
      const cfgPolicy = (cfg && cfg.policy) || {}
      const listText = (value) => (Array.isArray(value) && value.length ? value.join('、') : '—')
      const configSection = (title, icon, rows) =>
        h(
          'section',
          { className: 'sd-card sd-config-section' },
          h(
            'div',
            { className: 'sd-config-section-head' },
            h('div', { className: 'sd-tile sd-tile--sm' }, h(Icon, { name: icon, size: 16 })),
            h('h3', { className: 'sd-section-title' }, title),
          ),
          h(
            'div',
            { className: 'sd-config-rows' },
            rows.map((row, index) =>
              h(
                'div',
                { key: index, className: 'sd-config-row' },
                h('div', { className: 'sd-config-label' }, row.label),
                h('div', { className: 'sd-config-value' }, row.value),
              ),
            ),
          ),
        )
      const configTab = h(
        'div',
        null,
        h(
          'section',
          { className: 'sd-card sd-config-file' },
          h(
            'div',
            { className: 'sd-config-file-head' },
            h('div', { className: 'sd-tile' }, h(Icon, { name: 'sliders', size: 20 })),
            h(
              'div',
              { className: 'sd-config-file-heading' },
              h(
                'div',
                { className: 'sd-title-row' },
                h('h3', { className: 'sd-card-title' }, t('configFile')),
                h(
                  Pill,
                  { tone: configSource === 'file' ? 'success' : 'warning', dot: true },
                  configSource === 'file' ? t('configSourceFile') : t('configSourceDefault'),
                ),
              ),
              h('code', { className: 'sd-path' }, (configData && configData.file) || (data.settings && data.settings.configFile) || '—'),
            ),
            h(
              Button,
              {
                variant: 'secondary',
                size: 'sm',
                icon: 'refresh',
                loading: configBusy === 'load',
                disabled: Boolean(configBusy),
                onClick: loadConfig,
              },
              t('configRefresh'),
            ),
          ),
          configData && configData.error
            ? h('div', { className: 'sd-mt-12' }, h(Alert, { tone: 'warning' }, configData.error))
            : null,
        ),
        h(
          'div',
          { className: 'sd-config-grid' },
          configSection(t('configTenant'), 'building', [
            { label: t('fieldCompany'), value: cfgTenant.company || '—' },
            { label: t('fieldDepartment'), value: cfgTenant.department || '—' },
            { label: t('fieldMembers'), value: listText([cfgMembers.lead || '—', cfgMembers.researcher || '—', cfgMembers.analyst || '—']) },
          ]),
          configSection(t('configResearch'), 'compass', [
            { label: t('configTopics'), value: listText(cfgResearch.topics) },
            { label: t('configCompetitors'), value: listText(cfgResearch.competitors) },
            { label: t('configIndustries'), value: listText(cfgResearch.industries) },
            { label: t('configRegions'), value: listText(cfgResearch.regions) },
            { label: t('fieldWordLimit'), value: cfgResearch.wordLimit ? String(cfgResearch.wordLimit) : '—' },
          ]),
          configSection(t('configBusiness'), 'briefcase', [
            { label: t('configProducts'), value: listText(cfgBusiness.products) },
            { label: t('configCrm'), value: listText(cfgBusiness.crmTools) },
            { label: t('configTiers'), value: listText(cfgBusiness.saasTiers) },
            { label: t('fieldCrmWindow'), value: cfgBusiness.crmWindowDays ? `${cfgBusiness.crmWindowDays} ${t('unitDays')}` : '—' },
          ]),
          configSection(t('configKnowledge'), 'book-open', [
            {
              label: t('fieldStatus'),
              value: cfgKnowledge.enabled
                ? h(Pill, { tone: 'success', dot: true }, t('configKbOn'))
                : h(Pill, { tone: 'neutral' }, t('configKbOff')),
            },
            { label: t('fieldName'), value: cfgKnowledge.label || '—' },
            { label: t('configKbTools'), value: (cfgKnowledge.tools && cfgKnowledge.tools.search) || '—' },
            { label: t('configKbCategories'), value: listText(cfgKnowledge.categories) },
          ]),
          configSection(t('configPolicy'), 'calendar', [
            { label: t('fieldStatus'), value: cfgPolicy.enabled ? h(Pill, { tone: 'success', dot: true }, t('statusOn')) : h(Pill, { tone: 'neutral' }, t('statusOff')) },
            { label: t('fieldTime'), value: cfgPolicy.time || '—' },
            { label: t('configRegions'), value: listText(cfgPolicy.regions) },
            { label: t('configTopics'), value: listText(cfgPolicy.topics) },
            { label: t('fieldMaxItems'), value: cfgPolicy.maxItems ? String(cfgPolicy.maxItems) : '—' },
          ]),
        ),
        h(
          'section',
          { className: 'sd-card sd-config-editor' },
          h(
            'div',
            { className: 'sd-editor-head' },
            h('div', { className: 'sd-tile' }, h(Icon, { name: 'code', size: 20 })),
            h(
              'div',
              { className: 'sd-editor-heading' },
              h('h3', { className: 'sd-card-title' }, t('configJson')),
              h('div', { className: 'sd-card-sub' }, t('configEditHint')),
            ),
            h(
              'div',
              { className: 'sd-editor-actions' },
              h(
                Button,
                { variant: 'danger-ghost', icon: 'trash', disabled: Boolean(configBusy), title: t('configResetHint'), onClick: requestReset },
                t('configReset'),
              ),
              h(
                Button,
                {
                  variant: 'primary',
                  icon: 'save',
                  loading: configBusy === 'save',
                  disabled: Boolean(configBusy) || !configData,
                  onClick: persistConfig,
                },
                configBusy === 'save' ? t('configSaving') : t('configSave'),
              ),
            ),
          ),
          configNotice
            ? h(
                'div',
                { className: 'sd-mt-12' },
                h(Alert, { tone: configNotice.kind === 'ok' ? 'success' : 'danger' }, configNotice.text),
              )
            : null,
          h('textarea', {
            className: 'sd-textarea',
            value: configText,
            spellCheck: false,
            'aria-label': t('configJson'),
            placeholder: configBusy === 'load' && !configData ? '…' : '',
            onChange: (event) => setConfigText(event.target.value),
          }),
        ),
      )

      // 页脚
      const footerBlock = h(
        'footer',
        { className: 'sd-footer' },
        h(
          'span',
          { className: `sd-foot-item ${manual.exists ? 'is-success' : 'is-warning'}` },
          h(Icon, { name: manual.exists ? 'book' : 'alert-triangle', size: 16 }),
          `${t('manual')}：${manual.exists ? manual.path : t('manualMissing')}`,
        ),
        configSource === 'default'
          ? h('span', { className: 'sd-foot-item is-warning' }, h(Icon, { name: 'alert-triangle', size: 16 }), t('configSourceDefault'))
          : null,
        h('span', { className: 'sd-foot-item' }, `${t('pluginLabel')} ${data.plugin && data.plugin.version ? `v${data.plugin.version}` : ''}`),
        h('span', { className: 'sd-foot-item' }, h(Icon, { name: 'lock', size: 16 }), t('readOnly')),
      )

      // 覆盖配置确认弹窗（MindLink Confirm：360px、56px 图标容器、backdrop blur、spring 入场）
      const modal = confirmReset
        ? h(
            'div',
            {
              className: 'sd-modal-overlay',
              onMouseDown: (event) => {
                if (event.target === event.currentTarget) setConfirmReset(false)
              },
            },
            h(
              'div',
              {
                className: 'sd-modal',
                role: 'dialog',
                'aria-modal': 'true',
                'aria-labelledby': 'sd-confirm-title',
                'aria-describedby': 'sd-confirm-desc',
                onKeyDown: (event) => {
                  if (event.key !== 'Tab') return
                  const scope = event.currentTarget
                  if (!scope || typeof scope.querySelectorAll !== 'function') return
                  const nodes = scope.querySelectorAll('button:not([disabled])')
                  if (!nodes.length) return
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
                },
              },
              h('div', { className: 'sd-modal-icon' }, h(Icon, { name: 'trash', size: 26 })),
              h('h3', { id: 'sd-confirm-title', className: 'sd-modal-title' }, t('configResetTitle')),
              h('p', { id: 'sd-confirm-desc', className: 'sd-modal-desc' }, t('configResetConfirm')),
              h(
                'div',
                { className: 'sd-modal-actions' },
                h(Button, { variant: 'secondary', onClick: () => setConfirmReset(false), autoFocus: true }, t('cancel')),
                h(Button, { variant: 'danger', icon: 'trash', onClick: doReset }, t('configResetConfirmOk')),
              ),
            ),
          )
        : null

      return h(
        'div',
        { className: 'sd-root' },
        h('style', null, CSS),
        topbar,
        h(
          'div',
          { className: 'sd-scroll', ref: scrollRef },
          h(
            'div',
            { className: 'sd-page' },
            hero,
            error ? h(Alert, { tone: 'danger', style: { marginBottom: 16 } }, `${t('loadFailed')}：${error}`) : null,
            kpiRow,
            tabStrip,
            h(
              'div',
              {
                key: activeTab.id,
                id: `sd-panel-${activeTab.id}`,
                role: 'tabpanel',
                'aria-labelledby': `sd-tab-${activeTab.id}`,
                className: 'sd-panel-anim',
              },
              h('div', { className: 'sd-hint-row' }, h(Icon, { name: 'info', size: 16 }), h('span', null, activeTab.hint)),
              activeTab.id === 'team' ? teamTab : null,
              activeTab.id === 'schedules' ? schedulesTab : null,
              activeTab.id === 'deliverables' ? deliverablesTab : null,
              activeTab.id === 'prompts' ? promptsTab : null,
              activeTab.id === 'config' ? configTab : null,
              footerBlock,
            ),
          ),
        ),
        modal,
      )
    }

    // ------------------------------------------------------------ 兜底口令
    // Host 未返回 settings.prompts 时的兜底（旧版 Host / 接口异常）。
    // 正常路径：Host 按 部门配置.json 生成三段口令，client 只负责渲染。
    const DEFAULT_PROMPTS = [
      {
        id: 'research',
        label: '周一 10:00 · 情报简报',
        text: [
          '本周情报简报：范围是（安全生产/应急管理政策、AI Agent 企业落地、应急演练竞品），',
          '重点看（矿山、能源、政府园区）。700 字以内，每条必须带来源 URL。',
          '另外回答一个问题：本周有没有值得进的行业机会？',
        ].join('\n'),
      },
      {
        id: 'reports',
        label: '每月 1 日 · 经营快照',
        text: [
          '出本月经营快照：用 CRM 查最近 90 天商机、合同、回款，按行业和产品线分组；',
          'SaaS 侧看套餐分布与升级情况。口径写清楚，缺数据的地方标【数据缺口】。',
        ].join('\n'),
      },
      {
        id: 'weekly',
        label: '每周五 16:00 · 部门周报',
        text: '把本周 researcher 和 analyst 的产出合成部门周报：3 条判断 + 1 个待拍板（A/B 与代价）。\n不确定的降为观察项，不要凑数。',
      },
    ]

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        try {
          ctx.effect(() => ctx.locale.register(NS, DICTS), 'strategy-dept: dictionaries')
          translate = ctx.locale.bind(NS)
        } catch (error) {
          translate = null
          ctx.logger?.warn?.(`[strategy-dept] 注册文案失败，回退中文：${error?.message ?? error}`)
        }

        // 左侧菜单入口（图标）与对应的主面板；id 必须与 main 的 key 一致。
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            { name: 'sidebar.panellist', id: PANEL_ID, order: 8, label: () => t('panel'), locale: NS },
            StrategyIcon,
          ),
        )
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, WorkbenchPanel))
      },
    }
  },
})
