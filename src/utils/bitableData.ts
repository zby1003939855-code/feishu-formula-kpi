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
  DEFAULT_KPI_CONFIG,
  FormulaKpiConfig,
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
    // 飞书公式/查找引用常返回 [{ type: 'text', text: '123' }] 或 [123, 456]
    if (val.length === 0) return null;
    if (val.length === 1) return extractCellNumber(val[0]);
    // 多个文本片段拼合尝试解析
    const joined = extractCellTexts(val).join('');
    const parsed = extractCellNumber(joined);
    if (parsed !== null) return parsed;
    // 否则取第一个可解析数字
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
 * 批量计算所有变量（同表自动复用缓存，支持跨任意多张数据表 + 视图范围 + 多条件筛选）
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
 * 保存配置到飞书 Dashboard（采用已验证的扁平字符串 customConfig + 有效 dataConditions，确保弹窗正常关闭且表变更自动触发刷新）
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

  // 若用户尚未选表，仍保证数组结构安全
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
