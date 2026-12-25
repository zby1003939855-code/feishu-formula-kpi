export type AggregationType =
  | 'SUM'
  | 'AVG'
  | 'COUNT'
  | 'COUNTA'
  | 'COUNT_DISTINCT'
  | 'MAX'
  | 'MIN';

export type FilterOperatorType =
  | 'is'
  | 'isNot'
  | 'contains'
  | 'doesNotContain'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'isEmpty'
  | 'isNotEmpty'
  | 'dateIs'
  | 'dateIsNot'
  | 'dateBefore'
  | 'dateOnOrBefore'
  | 'dateAfter'
  | 'dateOnOrAfter'
  | 'dateBetween';

export type DatePresetType =
  | 'exact'
  | 'today'
  | 'tomorrow'
  | 'yesterday'
  | 'thisWeek'
  | 'lastWeek'
  | 'thisMonth'
  | 'lastMonth'
  | 'past7Days'
  | 'next7Days'
  | 'past30Days'
  | 'next30Days'
  | 'thisQuarter'
  | 'thisYear'
  | 'lastYear';

export type FilterLogic = 'and' | 'or';

export interface MetricFilterRule {
  id: string;
  fieldId: string;
  operator: FilterOperatorType;
  /** 文本/数值，或日期起值 (YYYY-MM-DD) */
  value: string;
  /** 日期“介于”结束值 (YYYY-MM-DD) */
  value2?: string;
  /** 日期快捷选项（默认 exact 具体日期） */
  datePreset?: DatePresetType;
  /** 强制按日期模式筛选（适用于公式/查找引用/文本存储日期的场景） */
  forceDateMode?: boolean;
}

export interface MetricVariable {
  /** 变量代号，如 A, B, C... 用于公式引用 */
  key: string;
  /** 变量说明，如 "本月回款总额" */
  label: string;
  /** 所属多维表格数据表 ID */
  tableId: string;
  /** 数据范围：ALL 表示全表，否则为 viewId */
  viewId: string;
  /** 聚合方式 */
  aggregation: AggregationType;
  /** 统计字段 ID（COUNT 时可为空） */
  fieldId: string;
  /** 筛选逻辑：且 / 或 */
  filterLogic: FilterLogic;
  /** 筛选条件列表 */
  filters: MetricFilterRule[];
}

export type NumberFormatMode =
  | 'number'
  | 'percent'
  | 'percent_raw'
  | 'wan'
  | 'wan_yuan'
  | 'yi'
  | 'yi_yuan'
  | 'cny'
  | 'custom';

export type ZeroDivBehavior = 'dash' | 'zero' | 'custom';

export type CardAlign = 'left' | 'center';
export type CardValueSize = 'auto' | 'md' | 'lg' | 'xl' | 'xxl';

export interface ThresholdColorRule {
  enabled: boolean;
  /** 阈值（与计算后的原始结果比较，如百分比 0.8 或原值 10000） */
  highThreshold: string;
  highColor: string;
  lowThreshold: string;
  lowColor: string;
}

export interface FormulaKpiConfig {
  baseToken: string;
  title: string;
  subtitle: string;
  showTitle: boolean;
  titleColor?: string;
  /** 指标变量列表（可跨不同数据表） */
  variables: MetricVariable[];
  /** 计算公式，如 "A / B" 或 "(A - B) / B" */
  formula: string;
  /** 分母为0或无效时的显示策略 */
  zeroDivBehavior: ZeroDivBehavior;
  zeroDivCustomText: string;
  /** 数值显示格式 */
  formatMode: NumberFormatMode;
  /** 保留小数位数 0~4 */
  decimals: number;
  /** 是否显示千分位分隔符 */
  useGrouping: boolean;
  /** 自定义前缀/后缀 */
  prefix: string;
  suffix: string;
  /** 样式与外观 */
  align: CardAlign;
  valueSize: CardValueSize;
  valueColor: string;
  /** 是否在指标下方显示参与计算的变量明细 */
  showBreakdown: boolean;
  /** 阈值自动变色 */
  thresholdColor: ThresholdColorRule;
}

export interface FieldOptionItem {
  id: string;
  name: string;
  color?: number;
}

export interface SimpleFieldMeta {
  id: string;
  name: string;
  type: number;
  /** 是否为日期类型或公式/引用返回的日期格式 */
  isDateLike?: boolean;
  options?: FieldOptionItem[];
}

export interface SimpleViewMeta {
  id: string;
  name: string;
}

export interface SimpleTableMeta {
  id: string;
  name: string;
}

export interface VariableComputeResult {
  key: string;
  label: string;
  value: number;
  matchedCount: number;
  totalCount: number;
  error?: string;
}

/** 飞书日期类型字段判断（5=日期, 1001=创建时间, 1002=最后更新时间） */
export function isDateFieldType(fieldType?: number): boolean {
  return fieldType === 5 || fieldType === 1001 || fieldType === 1002;
}

export function isDateLikeField(field?: SimpleFieldMeta): boolean {
  if (!field) return false;
  return isDateFieldType(field.type) || Boolean(field.isDateLike);
}

export function isDateOperator(op: FilterOperatorType): boolean {
  return (
    op === 'dateIs' ||
    op === 'dateIsNot' ||
    op === 'dateBefore' ||
    op === 'dateOnOrBefore' ||
    op === 'dateAfter' ||
    op === 'dateOnOrAfter' ||
    op === 'dateBetween'
  );
}

export const DEFAULT_KPI_CONFIG: FormulaKpiConfig = {
  baseToken: '',
  title: '跨表公式指标',
  subtitle: '',
  showTitle: true,
  titleColor: '#646a73',
  variables: [
    {
      key: 'A',
      label: '指标 A',
      tableId: '',
      viewId: 'ALL',
      aggregation: 'SUM',
      fieldId: '',
      filterLogic: 'and',
      filters: []
    },
    {
      key: 'B',
      label: '指标 B',
      tableId: '',
      viewId: 'ALL',
      aggregation: 'SUM',
      fieldId: '',
      filterLogic: 'and',
      filters: []
    }
  ],
  formula: 'A / B',
  zeroDivBehavior: 'dash',
  zeroDivCustomText: '--',
  formatMode: 'percent',
  decimals: 2,
  useGrouping: true,
  prefix: '',
  suffix: '',
  align: 'center',
  valueSize: 'auto',
  valueColor: '#1f2329',
  showBreakdown: false,
  thresholdColor: {
    enabled: false,
    highThreshold: '',
    highColor: '#00b42a',
    lowThreshold: '',
    lowColor: '#f54a45'
  }
};
