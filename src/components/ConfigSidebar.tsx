import React, { useMemo, useState } from 'react';
import {
  Button,
  Checkbox,
  Input,
  Select,
  Switch,
  TabPane,
  Tabs
} from '@douyinfe/semi-ui';
import {
  IconDelete,
  IconFilter,
  IconGridView,
  IconPlus
} from '@douyinfe/semi-icons';
import {
  AggregationType,
  CardAlign,
  CardValueSize,
  FormulaKpiConfig,
  MetricVariable,
  NumberFormatMode,
  SimpleFieldMeta,
  SimpleTableMeta,
  SimpleViewMeta,
  VariableComputeResult
} from '../types/kpi';
import { BaseOption } from '../utils/bitableData';
import { FormulaEvalResult, formatCompactNumber } from '../utils/formulaEngine';
import { FilterModal } from './FilterModal';

interface TableSchemaCache {
  fields: SimpleFieldMeta[];
  views: SimpleViewMeta[];
}

interface ConfigSidebarProps {
  config: FormulaKpiConfig;
  bases: BaseOption[];
  tables: SimpleTableMeta[];
  schemaMap: Record<string, TableSchemaCache>;
  variableResults: VariableComputeResult[];
  formulaResult: FormulaEvalResult;
  saving: boolean;
  onChange: (next: FormulaKpiConfig) => void;
  onBaseChange: (baseToken: string) => void;
  onEnsureTableSchema: (tableId: string) => void;
  onSave: () => void;
}

const AGG_OPTIONS: Array<{ value: AggregationType; label: string }> = [
  { value: 'SUM', label: '求和' },
  { value: 'AVG', label: '平均值' },
  { value: 'COUNT', label: '统计记录总数' },
  { value: 'COUNTA', label: '非空记录数' },
  { value: 'COUNT_DISTINCT', label: '去重计数' },
  { value: 'MAX', label: '最大值' },
  { value: 'MIN', label: '最小值' }
];

const FORMAT_OPTIONS: Array<{ value: NumberFormatMode; label: string; example: string }> = [
  { value: 'number', label: '数字（千分位）', example: '12,345.67' },
  { value: 'percent', label: '百分比 (%)', example: '0.356 → 35.60%' },
  { value: 'percent_raw', label: '百分比（原值不×100）', example: '35.6 → 35.60%' },
  { value: 'wan', label: '万', example: '125000 → 12.50万' },
  { value: 'wan_yuan', label: '万元', example: '125000 → 12.50万元' },
  { value: 'yi', label: '亿', example: '125000000 → 1.25亿' },
  { value: 'yi_yuan', label: '亿元', example: '125000000 → 1.25亿元' },
  { value: 'cny', label: '人民币 (¥)', example: '¥12,345.67' },
  { value: 'custom', label: '自定义前后缀', example: '前缀 + 数字 + 后缀' }
];

const COLOR_SWATCHES = [
  { label: '默认黑', value: '#1f2329' },
  { label: '深砖红', value: '#b80000' },
  { label: '飞书蓝', value: '#3370ff' },
  { label: '翡翠绿', value: '#00b42a' },
  { label: '活力橙', value: '#ff7d00' },
  { label: '警示红', value: '#f54a45' },
  { label: '优雅紫', value: '#722ed1' }
];

const TITLE_COLOR_SWATCHES = [
  { label: '默认灰', value: '#646a73' },
  { label: '深黑', value: '#1f2329' },
  { label: '深砖红', value: '#b80000' },
  { label: '飞书蓝', value: '#3370ff' },
  { label: '翡翠绿', value: '#00b42a' }
];

const VAR_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

export const ConfigSidebar: React.FC<ConfigSidebarProps> = ({
  config,
  bases,
  tables,
  schemaMap,
  variableResults,
  formulaResult,
  saving,
  onChange,
  onBaseChange,
  onEnsureTableSchema,
  onSave
}) => {
  const [filterModalVarIdx, setFilterModalVarIdx] = useState<number | null>(null);

  const resultMap = useMemo(() => {
    const m: Record<string, VariableComputeResult> = {};
    for (const r of variableResults) m[r.key] = r;
    return m;
  }, [variableResults]);

  const updateVariable = (idx: number, patch: Partial<MetricVariable>) => {
    const nextVars = config.variables.map((v, i) => (i === idx ? { ...v, ...patch } : v));
    onChange({ ...config, variables: nextVars });
  };

  const addVariable = () => {
    const used = new Set(config.variables.map((v) => v.key));
    const nextKey = VAR_KEYS.find((k) => !used.has(k));
    if (!nextKey) return;
    const defaultTableId = tables[0]?.id || '';
    if (defaultTableId) onEnsureTableSchema(defaultTableId);
    onChange({
      ...config,
      variables: [
        ...config.variables,
        {
          key: nextKey,
          label: `指标 ${nextKey}`,
          tableId: defaultTableId,
          viewId: 'ALL',
          aggregation: 'SUM',
          fieldId: '',
          filterLogic: 'and',
          filters: []
        }
      ]
    });
  };

  const removeVariable = (idx: number) => {
    if (config.variables.length <= 1) return;
    const nextVars = config.variables.filter((_, i) => i !== idx);
    onChange({ ...config, variables: nextVars });
  };

  const appendToFormula = (snippet: string) => {
    const cur = config.formula || '';
    const sep =
      cur && !cur.endsWith(' ') && !cur.endsWith('(') && !snippet.startsWith(')')
        ? ' '
        : '';
    onChange({ ...config, formula: `${cur}${sep}${snippet}` });
  };

  const activeFilterVar =
    filterModalVarIdx !== null ? config.variables[filterModalVarIdx] : null;
  const activeFilterFields = activeFilterVar
    ? schemaMap[activeFilterVar.tableId]?.fields || []
    : [];

  return (
    <div className="config-sidebar">
      <div className="config-sidebar-header">
        <span className="config-sidebar-title">跨表公式指标卡</span>
      </div>

      <div className="config-sidebar-body">
        <Tabs type="line" size="medium" defaultActiveKey="basic" className="feishu-config-tabs">
          {/* Tab 1: 基础配置（对标飞书原生进度图/指标卡配置视觉） */}
          <TabPane tab="基础配置" itemKey="basic">
            <div className="feishu-config-stack">
              {/* 标题区 */}
              <div className="feishu-field-group">
                <div className="feishu-label">标题</div>
                <Input
                  size="default"
                  placeholder="输入指标名称（如：派单转化率）"
                  value={config.title}
                  onChange={(val) => onChange({ ...config, title: val })}
                />
                <div className="feishu-checkbox-row">
                  <Checkbox
                    checked={config.showTitle}
                    onChange={(e) =>
                      onChange({ ...config, showTitle: Boolean(e.target.checked) })
                    }
                  >
                    显示标题
                  </Checkbox>
                  <Checkbox
                    checked={config.showBreakdown}
                    onChange={(e) =>
                      onChange({ ...config, showBreakdown: Boolean(e.target.checked) })
                    }
                  >
                    显示变量明细
                  </Checkbox>
                </div>
              </div>

              {bases.length > 0 && (
                <>
                  <div className="feishu-divider" />
                  <div className="feishu-field-group">
                    <div className="feishu-label">多维表格</div>
                    <Select
                      value={config.baseToken || undefined}
                      placeholder="选择多维表格"
                      style={{ width: '100%' }}
                      onChange={(val) => onBaseChange(String(val))}
                      optionList={bases.map((b) => ({ value: b.token, label: b.name }))}
                    />
                  </div>
                </>
              )}

              <div className="feishu-divider" />

              {/* 数据变量区 */}
              <div className="feishu-field-group">
                <div className="feishu-row-between">
                  <span className="feishu-label" style={{ marginBottom: 0 }}>
                    数据来源（可跨表）
                  </span>
                  {config.variables.length < VAR_KEYS.length && (
                    <Button
                      size="small"
                      theme="borderless"
                      icon={<IconPlus />}
                      onClick={addVariable}
                    >
                      添加变量
                    </Button>
                  )}
                </div>

                <div className="feishu-var-stack">
                  {config.variables.map((v, idx) => {
                    const schema = schemaMap[v.tableId];
                    const fields = schema?.fields || [];
                    const views = schema?.views || [];
                    const res = resultMap[v.key];
                    const filterCount = (v.filters || []).filter((f) => Boolean(f.fieldId)).length;

                    return (
                      <div key={v.key} className="feishu-var-box">
                        <div className="feishu-var-box-header">
                          <div className="feishu-var-title-group">
                            <span className="feishu-var-badge">{v.key}</span>
                            <Input
                              size="small"
                              className="feishu-var-name-input"
                              value={v.label}
                              placeholder={`指标 ${v.key}`}
                              onChange={(val) => updateVariable(idx, { label: val })}
                            />
                          </div>
                          <div className="feishu-var-actions">
                            <span className="feishu-var-val" title="当前统计值">
                              {res && !res.error ? formatCompactNumber(res.value) : '--'}
                            </span>
                            {config.variables.length > 1 && (
                              <Button
                                size="small"
                                theme="borderless"
                                type="tertiary"
                                icon={<IconDelete />}
                                onClick={() => removeVariable(idx)}
                              />
                            )}
                          </div>
                        </div>

                        <div className="feishu-sub-field">
                          <div className="feishu-sub-label">数据表</div>
                          <Select
                            style={{ width: '100%' }}
                            placeholder="选择数据表"
                            prefix={<IconGridView style={{ color: '#646a73' }} />}
                            value={v.tableId || undefined}
                            onChange={(val) => {
                              const tid = String(val);
                              onEnsureTableSchema(tid);
                              updateVariable(idx, {
                                tableId: tid,
                                viewId: 'ALL',
                                fieldId: '',
                                filters: []
                              });
                            }}
                            optionList={tables.map((t) => ({
                              value: t.id,
                              label: t.name
                            }))}
                          />
                        </div>

                        <div className="feishu-sub-field">
                          <div className="feishu-sub-label">数据范围</div>
                          <div className="feishu-scope-row">
                            <Select
                              style={{ flex: 1, minWidth: 0 }}
                              value={v.viewId || 'ALL'}
                              disabled={!v.tableId}
                              onChange={(val) => updateVariable(idx, { viewId: String(val) })}
                              optionList={[
                                { value: 'ALL', label: '全部数据' },
                                ...views.map((vw) => ({
                                  value: vw.id,
                                  label: vw.name
                                }))
                              ]}
                            />
                            <button
                              type="button"
                              className={`feishu-filter-trigger ${filterCount > 0 ? 'has-filter' : ''}`}
                              disabled={!v.tableId}
                              onClick={() => {
                                onEnsureTableSchema(v.tableId);
                                setFilterModalVarIdx(idx);
                              }}
                            >
                              <IconFilter size="small" />
                              <span>{filterCount > 0 ? `筛选 (${filterCount})` : '筛选'}</span>
                            </button>
                          </div>
                        </div>

                        <div className="feishu-sub-field">
                          <div className="feishu-sub-label">数值</div>
                          <div className="feishu-metric-row">
                            <Select
                              style={{ width: v.aggregation === 'COUNT' ? '100%' : 122, flexShrink: 0 }}
                              value={v.aggregation}
                              onChange={(val) =>
                                updateVariable(idx, { aggregation: val as AggregationType })
                              }
                              optionList={AGG_OPTIONS}
                            />
                            {v.aggregation !== 'COUNT' && (
                              <Select
                                style={{ flex: 1, minWidth: 0 }}
                                placeholder="选择字段"
                                filter
                                disabled={!v.tableId}
                                value={v.fieldId || undefined}
                                onChange={(val) => updateVariable(idx, { fieldId: String(val) })}
                                optionList={fields.map((f) => ({
                                  value: f.id,
                                  label: f.name
                                }))}
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="feishu-divider" />

              {/* 计算公式区 */}
              <div className="feishu-field-group">
                <div className="feishu-label">计算公式</div>
                <Input
                  value={config.formula}
                  placeholder="例如：A / B 或 (A - B) / B"
                  onChange={(val) => onChange({ ...config, formula: val })}
                />
                <div className="formula-pills">
                  {config.variables.map((v) => (
                    <button
                      key={v.key}
                      type="button"
                      className="formula-pill var-pill"
                      onClick={() => appendToFormula(v.key)}
                    >
                      {v.key}
                    </button>
                  ))}
                  {['+', '-', '*', '/', '(', ')'].map((op) => (
                    <button
                      key={op}
                      type="button"
                      className="formula-pill op-pill"
                      onClick={() => appendToFormula(op)}
                    >
                      {op === '*' ? '×' : op === '/' ? '÷' : op}
                    </button>
                  ))}
                </div>
                <div className="formula-presets">
                  {[
                    { label: '占比 A/B', expr: 'A / B' },
                    { label: '增长率 (A-B)/B', expr: '(A - B) / B' },
                    { label: '差值 A-B', expr: 'A - B' },
                    { label: '合计 A+B', expr: 'A + B' }
                  ].map((p) => (
                    <button
                      key={p.expr}
                      type="button"
                      className="preset-chip"
                      onClick={() => onChange({ ...config, formula: p.expr })}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                {!formulaResult.ok && (
                  <div className="formula-err-tip">{formulaResult.error}</div>
                )}
              </div>

              <div className="feishu-divider" />

              {/* 数字格式（直接放在基础配置底部，对标图3！） */}
              <div className="feishu-field-group">
                <div className="feishu-label">数字格式</div>
                <Select
                  style={{ width: '100%' }}
                  value={config.formatMode}
                  onChange={(val) =>
                    onChange({ ...config, formatMode: val as NumberFormatMode })
                  }
                  optionList={FORMAT_OPTIONS.map((o) => ({
                    value: o.value,
                    label: `${o.label}  (${o.example})`
                  }))}
                />

                <div className="feishu-sub-label" style={{ marginTop: 8 }}>
                  小数位数
                </div>
                <div className="feishu-segmented">
                  {[
                    { v: 0, l: '整数' },
                    { v: 1, l: '1位' },
                    { v: 2, l: '2位' },
                    { v: 3, l: '3位' },
                    { v: 4, l: '4位' }
                  ].map((item) => (
                    <button
                      key={item.v}
                      type="button"
                      className={`feishu-seg-btn ${config.decimals === item.v ? 'active' : ''}`}
                      onClick={() => onChange({ ...config, decimals: item.v })}
                    >
                      {item.l}
                    </button>
                  ))}
                </div>

                {config.formatMode === 'custom' && (
                  <div className="var-grid-2" style={{ marginTop: 8 }}>
                    <Input
                      placeholder="前缀（如 ¥）"
                      value={config.prefix}
                      onChange={(val) => onChange({ ...config, prefix: val })}
                    />
                    <Input
                      placeholder="后缀（如 单）"
                      value={config.suffix}
                      onChange={(val) => onChange({ ...config, suffix: val })}
                    />
                  </div>
                )}
              </div>
            </div>
          </TabPane>

          {/* Tab 2: 自定义配置（样式、颜色、字号、阈值变色） */}
          <TabPane tab="自定义配置" itemKey="custom">
            <div className="feishu-config-stack">
              <div className="feishu-field-group">
                <div className="feishu-label">对齐方式</div>
                <div className="feishu-segmented">
                  {(
                    [
                      { v: 'left', l: '左对齐' },
                      { v: 'center', l: '居中对齐' }
                    ] as Array<{ v: CardAlign; l: string }>
                  ).map((item) => (
                    <button
                      key={item.v}
                      type="button"
                      className={`feishu-seg-btn ${config.align === item.v ? 'active' : ''}`}
                      onClick={() => onChange({ ...config, align: item.v })}
                    >
                      {item.l}
                    </button>
                  ))}
                </div>
              </div>

              <div className="feishu-field-group">
                <div className="feishu-label">数字字号</div>
                <div className="feishu-segmented">
                  {(
                    [
                      { v: 'auto', l: '自适应' },
                      { v: 'md', l: '标准' },
                      { v: 'lg', l: '大号' },
                      { v: 'xl', l: '超大' },
                      { v: 'xxl', l: '特大' }
                    ] as Array<{ v: CardValueSize; l: string }>
                  ).map((item) => (
                    <button
                      key={item.v}
                      type="button"
                      className={`feishu-seg-btn ${config.valueSize === item.v ? 'active' : ''}`}
                      onClick={() => onChange({ ...config, valueSize: item.v })}
                    >
                      {item.l}
                    </button>
                  ))}
                </div>
              </div>

              <div className="feishu-field-group">
                <div className="feishu-label">数字颜色</div>
                <div className="color-swatch-row">
                  {COLOR_SWATCHES.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      title={c.label}
                      className={`color-swatch ${
                        config.valueColor === c.value ? 'active' : ''
                      }`}
                      style={{ backgroundColor: c.value }}
                      onClick={() => onChange({ ...config, valueColor: c.value })}
                    />
                  ))}
                </div>
              </div>

              <div className="feishu-field-group">
                <div className="feishu-label">标题颜色</div>
                <div className="color-swatch-row">
                  {TITLE_COLOR_SWATCHES.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      title={c.label}
                      className={`color-swatch ${
                        (config.titleColor || '#646a73') === c.value ? 'active' : ''
                      }`}
                      style={{ backgroundColor: c.value }}
                      onClick={() => onChange({ ...config, titleColor: c.value })}
                    />
                  ))}
                </div>
              </div>

              <div className="feishu-field-group">
                <div className="feishu-label">副标题 / 口径说明（选填）</div>
                <Input
                  placeholder="留空则不占任何高度"
                  value={config.subtitle}
                  onChange={(val) => onChange({ ...config, subtitle: val })}
                />
              </div>

              <div className="feishu-divider" />

              <div className="feishu-switch-row">
                <span className="feishu-label" style={{ marginBottom: 0 }}>
                  千分位分隔符 (1,234)
                </span>
                <Switch
                  size="small"
                  checked={config.useGrouping}
                  onChange={(checked) => onChange({ ...config, useGrouping: checked })}
                />
              </div>

              <div className="feishu-field-group">
                <div className="feishu-label">分母为 0 或无数据时显示</div>
                <div className="feishu-segmented">
                  {(
                    [
                      { v: 'dash', l: '显示 --' },
                      { v: 'zero', l: '按 0 显示' },
                      { v: 'custom', l: '自定义' }
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.v}
                      type="button"
                      className={`feishu-seg-btn ${config.zeroDivBehavior === item.v ? 'active' : ''}`}
                      onClick={() => onChange({ ...config, zeroDivBehavior: item.v })}
                    >
                      {item.l}
                    </button>
                  ))}
                </div>
                {config.zeroDivBehavior === 'custom' && (
                  <Input
                    style={{ marginTop: 8 }}
                    placeholder="如：暂无数据"
                    value={config.zeroDivCustomText}
                    onChange={(val) =>
                      onChange({ ...config, zeroDivCustomText: val })
                    }
                  />
                )}
              </div>

              <div className="feishu-divider" />

              <div className="feishu-switch-row">
                <span className="feishu-label" style={{ marginBottom: 0 }}>
                  按阈值自动变色（达标绿 / 预警红）
                </span>
                <Switch
                  size="small"
                  checked={config.thresholdColor.enabled}
                  onChange={(checked) =>
                    onChange({
                      ...config,
                      thresholdColor: { ...config.thresholdColor, enabled: checked }
                    })
                  }
                />
              </div>

              {config.thresholdColor.enabled && (
                <div className="var-grid-2">
                  <div>
                    <div className="feishu-sub-label">达标值 (≥ 变绿)</div>
                    <Input
                      placeholder="如 0.8 或 10000"
                      value={config.thresholdColor.highThreshold}
                      onChange={(val) =>
                        onChange({
                          ...config,
                          thresholdColor: {
                            ...config.thresholdColor,
                            highThreshold: val
                          }
                        })
                      }
                    />
                  </div>
                  <div>
                    <div className="feishu-sub-label">预警值 (&lt; 变红)</div>
                    <Input
                      placeholder="如 0.5 或 5000"
                      value={config.thresholdColor.lowThreshold}
                      onChange={(val) =>
                        onChange({
                          ...config,
                          thresholdColor: {
                            ...config.thresholdColor,
                            lowThreshold: val
                          }
                        })
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          </TabPane>
        </Tabs>
      </div>

      <div className="config-sidebar-footer">
        <Button
          theme="solid"
          type="primary"
          block
          size="large"
          loading={saving}
          onClick={onSave}
        >
          确定
        </Button>
      </div>

      {activeFilterVar && filterModalVarIdx !== null && (
        <FilterModal
          visible={true}
          variableLabel={`${activeFilterVar.key} · ${activeFilterVar.label || `指标 ${activeFilterVar.key}`}`}
          fields={activeFilterFields}
          filterLogic={activeFilterVar.filterLogic}
          filters={activeFilterVar.filters || []}
          onClose={() => setFilterModalVarIdx(null)}
          onChange={(nextLogic, nextFilters) =>
            updateVariable(filterModalVarIdx, {
              filterLogic: nextLogic,
              filters: nextFilters
            })
          }
        />
      )}
    </div>
  );
};
