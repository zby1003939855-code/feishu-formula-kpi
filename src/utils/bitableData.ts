import {
  bitable,
  workspace,
  IBase,
  ITable,
  IRecord,
  IConfig,
  IDataCondition
} from '@lark-base-open/js-sdk';
import {
  DatePresetType,
  DEFAULT_KPI_CONFIG,
  FormulaKpiConfig,
  isDateFieldType,
  isDateOperator,
  MetricFilterRule,
  MetricVariable,
  SimpleFieldMeta,
  SimpleTableMeta,
  SimpleViewMeta,
  VariableComputeResult
} from '../types/kpi';

export interface BaseOption {
  token: string;
  name: string;
}

/**
 * 在 Create / Config 模式下获取可用多维表格列表（View 模式绝不调用）
 */
export async function loadAvailableBases(): Promise<BaseOption[]> {
  try {
    if (workspace && typeof workspace.getBaseList === 'function') {
      const res = await workspace.getBaseList({});
      const list = (res?.base_list || []).map((b) => ({
        token: b.token,
        name: b.name || b.token
      }));
      if (list.length > 0) return list;
    }
  } catch {
    // 常规多维表格仪表盘环境无 workspace.getBaseList，自动降级到当前 base
  }
  return [];
}

/**
 * 解析目标 Base 实例（View 模式可直接通过 baseToken 获取，无需调用 getBaseList）
 */
export async function resolveBase(baseToken?: string): Promise<IBase> {
  if (baseToken && workspace && typeof workspace.getBitable === 'function') {
    try {
      const app = await workspace.getBitable(baseToken);
      if (app?.base) return app.base;
    } catch {
      // 降级到当前 bitable.base
    }
  }
  return bitable.base;
}

/**
 * 获取当前 Base 下全部数据表列表（仅在 Create/Config 模式调用）
 */
export async function loadTablesMeta(base: IBase): Promise<SimpleTableMeta[]> {
  const metas = await base.getTableMetaList();
  return metas.map((m) => ({ id: m.id, name: m.name }));
}

/**
 * 检测字段是否为日期或公式/查找引用返回的日期格式
 */
function detectDateLikeField(f: { type: number; property?: unknown }): boolean {
  if (isDateFieldType(f.type)) return true;
  const prop = f.property as Record<string, unknown> | undefined;
  if (!prop) return false;
  // 飞书公式(20)/查找引用(19)的 dataType.type === 5 表示日期结果
  const dataType = prop.dataType as Record<string, unknown> | undefined;
  if (dataType && isDateFieldType(Number(dataType.type))) return true;
  const nestedUi = (dataType?.ui_property || prop.ui_property || prop) as Record<string, unknown> | undefined;
  const fmt = String(nestedUi?.date_formatter || prop.date_formatter || prop.formatter || '');
  if (fmt && /(yyyy|YYYY|MM|dd|DD)/.test(fmt)) return true;
  return false;
}

/**
 * 获取指定表的字段列表和视图列表
 */
export async function loadTableSchema(
  base: IBase,
  tableId: string
): Promise<{ fields: SimpleFieldMeta[]; views: SimpleViewMeta[] }> {
  const table = await base.getTableById(tableId);
  const [fieldMetas, viewMetas] = await Promise.all([
    table.getFieldMetaList(),
    table.getViewMetaList().catch(() => [])
  ]);

  const fields: SimpleFieldMeta[] = fieldMetas.map((f) => {
    const prop = (f as { property?: { options?: Array<{ id: string; name: string; color?: number }> } }).property;
    return {
      id: f.id,
      name: f.name,
      type: f.type,
      isDateLike: detectDateLikeField(f as { type: number; property?: unknown }),
      options: Array.isArray(prop?.options) ? prop.options : undefined
    };
  });

  const views: SimpleViewMeta[] = viewMetas.map((v) => ({
    id: v.id,
    name: v.name
  }));

  return { fields, views };
}

/**
 * 使用官方分页接口 getRecordsByPage 拉取全表记录（突破旧接口 200 条上限，支持最高 50,000 条）
 */
export async function fetchAllRecords(table: ITable): Promise<IRecord[]> {
  const records: IRecord[] = [];
  const seenIds = new Set<string>();
  let pageToken: number | undefined = undefined;
  const MAX_PAGES = 250; // 250 * 200 = 50,000 条

  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await table.getRecordsByPage({
      pageSize: 200,
      ...(pageToken !== undefined ? { pageToken } : {})
    });
    const batch = res?.records || [];
    for (const rec of batch) {
      if (rec?.recordId && !seenIds.has(rec.recordId)) {
        seenIds.add(rec.recordId);
        records.push(rec);
      }
    }
    if (!res?.hasMore || res.pageToken === undefined || res.pageToken === pageToken) {
      break;
    }
    pageToken = res.pageToken;
  }

  return records;
}

/** 将飞书任意单元格值转为可用于文本/筛选比对的字符串数组 */
function extractCellTexts(val: unknown): string[] {
  if (val === null || val === undefined) return [];
  if (typeof val === 'string') {
    const s = val.trim();
    return s ? [s] : [];
  }
  if (typeof val === 'number') {
    return Number.isFinite(val) ? [String(val)] : [];
  }
  if (typeof val === 'boolean') {
    return [val ? 'true' : 'false'];
  }
  if (Array.isArray(val)) {
    const out: string[] = [];
    for (const item of val) {
      out.push(...extractCellTexts(item));
    }
    return out;
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj.text === 'string' && obj.text.trim()) return [obj.text.trim()];
    if (typeof obj.name === 'string' && obj.name.trim()) return [obj.name.trim()];
    if (typeof obj.full_address === 'string' && obj.full_address.trim()) return [obj.full_address.trim()];
    if (Array.isArray(obj.value)) return extractCellTexts(obj.value);
    if (obj.value !== undefined && obj.value !== null) return extractCellTexts(obj.value);
  }
  return [];
}

/** 将飞书单元格值提取为数字（支持数字、货币、进度、公式、查找引用、文本数字） */
function extractCellNumber(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === 'boolean') {
    return val ? 1 : 0;
  }
  if (typeof val === 'string') {
    const cleaned = val.replace(/[,，¥$￥%\s]/g, '');
    if (!cleaned) return null;
    const n = Number(cleaned);
    if (!Number.isFinite(n)) return null;
    return val.includes('%') ? n / 100 : n;
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return null;
    if (val.length === 1) return extractCellNumber(val[0]);
    const joined = extractCellTexts(val).join('');
    const parsed = extractCellNumber(joined);
    if (parsed !== null) return parsed;
    for (const item of val) {
      const n = extractCellNumber(item);
      if (n !== null) return n;
    }
    return null;
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (obj.value !== undefined) return extractCellNumber(obj.value);
    if (obj.text !== undefined) return extractCellNumber(obj.text);
  }
  return null;
}

/**
 * 将飞书任意单元格值（日期/时间戳/公式/查找引用/纯文本日期）智能转为本地日历时间戳（毫秒）
 * 支持: 13位/10位时间戳、YYYY-MM-DD、YYYY/MM/DD、YYYY.MM.DD、YYYY年MM月DD日、YYYYMMDD、ISO字符串
 */
function extractCellTimestamp(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number' && Number.isFinite(val)) {
    if (val > 1e11) return val; // 13 位毫秒时间戳
    if (val > 1e8) return val * 1000; // 10 位秒时间戳
    // 8 位紧凑数字日期如 20261222
    if (val >= 19000101 && val <= 21991231 && Number.isInteger(val)) {
      const s = String(val);
      const d = new Date(Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8)));
      return Number.isNaN(d.getTime()) ? null : d.getTime();
    }
    return null;
  }
  if (typeof val === 'string') {
    const s = val.trim();
    if (!s) return null;
    // 纯 10~13 位时间戳字符串
    if (/^\d{10,13}$/.test(s)) {
      const n = Number(s);
      return s.length === 10 ? n * 1000 : n;
    }
    // 纯 8 位紧凑日期如 "20261222"
    if (/^\d{8}$/.test(s)) {
      const d = new Date(Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8)));
      return Number.isNaN(d.getTime()) ? null : d.getTime();
    }
    // 中文日期如 "2026年12月22日" / "2026年12月22号"
    const cnMatch = s.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/);
    if (cnMatch) {
      const d = new Date(Number(cnMatch[1]), Number(cnMatch[2]) - 1, Number(cnMatch[3]));
      return Number.isNaN(d.getTime()) ? null : d.getTime();
    }
    // 常见分隔符 YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD（允许后面带时分秒）
    const sepMatch = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (sepMatch) {
      const d = new Date(Number(sepMatch[1]), Number(sepMatch[2]) - 1, Number(sepMatch[3]));
      return Number.isNaN(d.getTime()) ? null : d.getTime();
    }
    const parsed = Date.parse(s);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return null;
    // 飞书公式/富文本常返回 [{ type: 'text', text: '2026-12-22' }]
    for (const item of val) {
      const ts = extractCellTimestamp(item);
      if (ts !== null) return ts;
    }
    const joined = extractCellTexts(val).join('').trim();
    if (joined) return extractCellTimestamp(joined);
    return null;
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (obj.value !== undefined) return extractCellTimestamp(obj.value);
    if (obj.text !== undefined) return extractCellTimestamp(obj.text);
  }
  return null;
}

function startOfDayMs(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
}

function endOfDayMs(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
}

function parseYmdLocal(ymdStr: string): Date | null {
  const s = (ymdStr || '').trim().replace(/\//g, '-');
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * 解析动态日期预设或具体日期，返回 [rangeStartMs, rangeEndMs]
 */
function resolveDateRange(
  preset: DatePresetType | undefined,
  exactValue: string
): [number, number] | null {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const day = now.getDate();

  const p = preset || 'exact';
  if (p === 'exact') {
    const d = parseYmdLocal(exactValue);
    if (!d) return null;
    return [startOfDayMs(d), endOfDayMs(d)];
  }

  switch (p) {
    case 'today':
      return [startOfDayMs(now), endOfDayMs(now)];
    case 'tomorrow': {
      const d = new Date(y, m, day + 1);
      return [startOfDayMs(d), endOfDayMs(d)];
    }
    case 'yesterday': {
      const d = new Date(y, m, day - 1);
      return [startOfDayMs(d), endOfDayMs(d)];
    }
    case 'thisWeek': {
      const wd = (now.getDay() + 6) % 7;
      const mon = new Date(y, m, day - wd);
      const sun = new Date(y, m, day - wd + 6);
      return [startOfDayMs(mon), endOfDayMs(sun)];
    }
    case 'lastWeek': {
      const wd = (now.getDay() + 6) % 7;
      const mon = new Date(y, m, day - wd - 7);
      const sun = new Date(y, m, day - wd - 1);
      return [startOfDayMs(mon), endOfDayMs(sun)];
    }
    case 'thisMonth': {
      const first = new Date(y, m, 1);
      const last = new Date(y, m + 1, 0);
      return [startOfDayMs(first), endOfDayMs(last)];
    }
    case 'lastMonth': {
      const first = new Date(y, m - 1, 1);
      const last = new Date(y, m, 0);
      return [startOfDayMs(first), endOfDayMs(last)];
    }
    case 'past7Days': {
      const start = new Date(y, m, day - 6);
      return [startOfDayMs(start), endOfDayMs(now)];
    }
    case 'next7Days': {
      const end = new Date(y, m, day + 6);
      return [startOfDayMs(now), endOfDayMs(end)];
    }
    case 'past30Days': {
      const start = new Date(y, m, day - 29);
      return [startOfDayMs(start), endOfDayMs(now)];
    }
    case 'next30Days': {
      const end = new Date(y, m, day + 29);
      return [startOfDayMs(now), endOfDayMs(end)];
    }
    case 'thisQuarter': {
      const qStartMonth = Math.floor(m / 3) * 3;
      const first = new Date(y, qStartMonth, 1);
      const last = new Date(y, qStartMonth + 3, 0);
      return [startOfDayMs(first), endOfDayMs(last)];
    }
    case 'thisYear': {
      const first = new Date(y, 0, 1);
      const last = new Date(y, 11, 31);
      return [startOfDayMs(first), endOfDayMs(last)];
    }
    case 'lastYear': {
      const first = new Date(y - 1, 0, 1);
      const last = new Date(y - 1, 11, 31);
      return [startOfDayMs(first), endOfDayMs(last)];
    }
    default:
      return null;
  }
}

function matchDateRule(raw: unknown, rule: MetricFilterRule): boolean {
  const cellTs = extractCellTimestamp(raw);
  if (cellTs === null) return false;

  if (rule.operator === 'dateBetween') {
    const startD = parseYmdLocal(rule.value);
    const endD = parseYmdLocal(rule.value2 || '');
    if (!startD && !endD) return true;
    if (startD && cellTs < startOfDayMs(startD)) return false;
    if (endD && cellTs > endOfDayMs(endD)) return false;
    return true;
  }

  const range = resolveDateRange(rule.datePreset, rule.value);
  if (!range) return true;
  const [startMs, endMs] = range;

  switch (rule.operator) {
    case 'dateIs':
      return cellTs >= startMs && cellTs <= endMs;
    case 'dateIsNot':
      return cellTs < startMs || cellTs > endMs;
    case 'dateBefore':
      return cellTs < startMs;
    case 'dateOnOrBefore':
      return cellTs <= endMs;
    case 'dateAfter':
      return cellTs > endMs;
    case 'dateOnOrAfter':
      return cellTs >= startMs;
    default:
      return true;
  }
}

function isCellEmpty(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'string') return val.trim() === '';
  if (Array.isArray(val)) return val.length === 0 || extractCellTexts(val).length === 0;
  if (typeof val === 'boolean') return false;
  if (typeof val === 'number') return !Number.isFinite(val);
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (obj.value !== undefined) return isCellEmpty(obj.value);
    return extractCellTexts(val).length === 0;
  }
  return false;
}

function normalizeBoolInput(s: string): string {
  const low = s.trim().toLowerCase();
  if (['true', '1', '是', '已勾选', '勾选', 'yes'].includes(low)) return 'true';
  if (['false', '0', '否', '未勾选', 'no'].includes(low)) return 'false';
  return low;
}

function matchFilterRule(record: IRecord, rule: MetricFilterRule): boolean {
  if (!rule.fieldId) return true;
  const raw = record.fields?.[rule.fieldId];

  if (rule.operator === 'isEmpty') return isCellEmpty(raw);
  if (rule.operator === 'isNotEmpty') return !isCellEmpty(raw);

  if (isDateOperator(rule.operator) || rule.forceDateMode) {
    return matchDateRule(raw, rule);
  }

  const target = (rule.value ?? '').trim();
  const texts = extractCellTexts(raw);
  const joinedText = texts.join(', ');
  const lowTarget = target.toLowerCase();

  switch (rule.operator) {
    case 'is': {
      if (typeof raw === 'boolean') {
        return String(raw) === normalizeBoolInput(target);
      }
      const numCell = extractCellNumber(raw);
      const numTarget = target !== '' && !Number.isNaN(Number(target)) ? Number(target) : null;
      if (numCell !== null && numTarget !== null) {
        return Math.abs(numCell - numTarget) < 1e-9;
      }
      return (
        texts.some((t) => t.toLowerCase() === lowTarget) ||
        joinedText.toLowerCase() === lowTarget
      );
    }
    case 'isNot': {
      if (typeof raw === 'boolean') {
        return String(raw) !== normalizeBoolInput(target);
      }
      const numCell = extractCellNumber(raw);
      const numTarget = target !== '' && !Number.isNaN(Number(target)) ? Number(target) : null;
      if (numCell !== null && numTarget !== null) {
        return Math.abs(numCell - numTarget) >= 1e-9;
      }
      return (
        !texts.some((t) => t.toLowerCase() === lowTarget) &&
        joinedText.toLowerCase() !== lowTarget
      );
    }
    case 'contains':
      if (!lowTarget) return true;
      return (
        texts.some((t) => t.toLowerCase().includes(lowTarget)) ||
        joinedText.toLowerCase().includes(lowTarget)
      );
    case 'doesNotContain':
      if (!lowTarget) return true;
      return (
        !texts.some((t) => t.toLowerCase().includes(lowTarget)) &&
        !joinedText.toLowerCase().includes(lowTarget)
      );
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte': {
      const cellNum = extractCellNumber(raw);
      const targetNum = Number(target);
      if (cellNum === null || Number.isNaN(targetNum)) return false;
      if (rule.operator === 'gt') return cellNum > targetNum;
      if (rule.operator === 'gte') return cellNum >= targetNum;
      if (rule.operator === 'lt') return cellNum < targetNum;
      return cellNum <= targetNum;
    }
    default:
      return true;
  }
}

function aggregateRecords(records: IRecord[], variable: MetricVariable): number {
  const { aggregation, fieldId } = variable;
  if (aggregation === 'COUNT') {
    return records.length;
  }
  if (!fieldId) return 0;

  if (aggregation === 'COUNTA') {
    let count = 0;
    for (const r of records) {
      if (!isCellEmpty(r.fields?.[fieldId])) count++;
    }
    return count;
  }

  if (aggregation === 'COUNT_DISTINCT') {
    const uniq = new Set<string>();
    for (const r of records) {
      const texts = extractCellTexts(r.fields?.[fieldId]);
      if (texts.length > 0) uniq.add(texts.join('|'));
    }
    return uniq.size;
  }

  const nums: number[] = [];
  for (const r of records) {
    const n = extractCellNumber(r.fields?.[fieldId]);
    if (n !== null && Number.isFinite(n)) {
      nums.push(n);
    }
  }
  if (nums.length === 0) return 0;

  switch (aggregation) {
    case 'SUM':
      return nums.reduce((acc, cur) => acc + cur, 0);
    case 'AVG':
      return nums.reduce((acc, cur) => acc + cur, 0) / nums.length;
    case 'MAX':
      return Math.max(...nums);
    case 'MIN':
      return Math.min(...nums);
    default:
      return 0;
  }
}

/**
 * 批量计算所有变量（同表自动复用缓存，支持跨任意多张数据表 + 视图范围 + 多条件/日期筛选）
 */
export async function computeAllVariables(
  base: IBase,
  variables: MetricVariable[]
): Promise<VariableComputeResult[]> {
  const tableCache = new Map<string, ITable>();
  const recordsCache = new Map<string, IRecord[]>();
  const viewIdsCache = new Map<string, Set<string>>();

  const getTable = async (tableId: string): Promise<ITable> => {
    let tbl = tableCache.get(tableId);
    if (!tbl) {
      tbl = await base.getTableById(tableId);
      tableCache.set(tableId, tbl);
    }
    return tbl;
  };

  const getRecords = async (tableId: string): Promise<IRecord[]> => {
    let recs = recordsCache.get(tableId);
    if (!recs) {
      const tbl = await getTable(tableId);
      recs = await fetchAllRecords(tbl);
      recordsCache.set(tableId, recs);
    }
    return recs;
  };

  const getViewVisibleIds = async (tableId: string, viewId: string): Promise<Set<string> | null> => {
    if (!viewId || viewId === 'ALL') return null;
    const cacheKey = `${tableId}::${viewId}`;
    if (viewIdsCache.has(cacheKey)) {
      return viewIdsCache.get(cacheKey)!;
    }
    try {
      const tbl = await getTable(tableId);
      const view = await tbl.getViewById(viewId);
      const ids = await view.getVisibleRecordIdList();
      const set = new Set<string>(ids.filter((id): id is string => Boolean(id)));
      viewIdsCache.set(cacheKey, set);
      return set;
    } catch {
      return null;
    }
  };

  const results: VariableComputeResult[] = [];

  for (const v of variables) {
    if (!v.tableId) {
      results.push({
        key: v.key,
        label: v.label || `指标 ${v.key}`,
        value: 0,
        matchedCount: 0,
        totalCount: 0,
        error: '未选择数据表'
      });
      continue;
    }
    if (v.aggregation !== 'COUNT' && !v.fieldId) {
      results.push({
        key: v.key,
        label: v.label || `指标 ${v.key}`,
        value: 0,
        matchedCount: 0,
        totalCount: 0,
        error: '未选择统计字段'
      });
      continue;
    }

    try {
      const allRecords = await getRecords(v.tableId);
      const visibleIds = await getViewVisibleIds(v.tableId, v.viewId);
      const scopedRecords = visibleIds
        ? allRecords.filter((r) => visibleIds.has(r.recordId))
        : allRecords;

      const activeFilters = (v.filters || []).filter((f) => Boolean(f.fieldId));
      const matchedRecords =
        activeFilters.length === 0
          ? scopedRecords
          : scopedRecords.filter((rec) =>
              v.filterLogic === 'or'
                ? activeFilters.some((rule) => matchFilterRule(rec, rule))
                : activeFilters.every((rule) => matchFilterRule(rec, rule))
            );

      const value = aggregateRecords(matchedRecords, v);
      results.push({
        key: v.key,
        label: v.label || `指标 ${v.key}`,
        value,
        matchedCount: matchedRecords.length,
        totalCount: scopedRecords.length
      });
    } catch (e) {
      results.push({
        key: v.key,
        label: v.label || `指标 ${v.key}`,
        value: 0,
        matchedCount: 0,
        totalCount: 0,
        error: e instanceof Error ? e.message : '读取表数据失败'
      });
    }
  }

  return results;
}

/**
 * 解析飞书 dashboard.getConfig() 中保存的扁平化配置
 */
export function parseKpiConfig(rawConfig: IConfig | null | undefined): FormulaKpiConfig {
  const custom = rawConfig?.customConfig as Record<string, unknown> | undefined;
  if (custom && typeof custom.cfg === 'string') {
    try {
      const parsed = JSON.parse(custom.cfg) as Partial<FormulaKpiConfig>;
      return {
        ...DEFAULT_KPI_CONFIG,
        ...parsed,
        thresholdColor: {
          ...DEFAULT_KPI_CONFIG.thresholdColor,
          ...(parsed.thresholdColor || {})
        },
        variables:
          Array.isArray(parsed.variables) && parsed.variables.length > 0
            ? parsed.variables
            : DEFAULT_KPI_CONFIG.variables
      };
    } catch {
      // ignore malformed JSON
    }
  }
  return { ...DEFAULT_KPI_CONFIG };
}

/**
 * 保存配置到飞书 Dashboard
 */
export async function saveKpiConfigToDashboard(config: FormulaKpiConfig): Promise<void> {
  const base = await resolveBase(config.baseToken);
  const tableIds = Array.from(
    new Set(config.variables.map((v) => v.tableId).filter(Boolean))
  );

  const dataConditions: IDataCondition[] = [];
  for (const tableId of tableIds) {
    let fallbackFieldId = config.variables.find((v) => v.tableId === tableId && v.fieldId)?.fieldId;
    if (!fallbackFieldId) {
      try {
        const tbl = await base.getTableById(tableId);
        const fields = await tbl.getFieldMetaList();
        fallbackFieldId = fields[0]?.id;
      } catch {
        // ignore
      }
    }
    const cond: IDataCondition = {
      tableId,
      ...(config.baseToken ? { baseToken: config.baseToken } : {}),
      ...(fallbackFieldId ? { groups: [{ fieldId: fallbackFieldId }] } : {})
    };
    dataConditions.push(cond);
  }

  const payload: IConfig = {
    dataConditions,
    customConfig: {
      v: '1',
      title: config.title || '跨表公式指标',
      formula: config.formula || '',
      cfg: JSON.stringify(config)
    }
  };

  await bitable.dashboard.saveConfig(payload);
}
