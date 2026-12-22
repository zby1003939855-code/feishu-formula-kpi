import React, { useMemo } from 'react';
import {
  Button,
  Input,
  Radio,
  RadioGroup,
  Select,
  Switch,
  TabPane,
  Tabs,
  Tag
} from '@douyinfe/semi-ui';
import {
  IconDelete,
  IconPlus
} from '@douyinfe/semi-icons';
import {
  AggregationType,
  FilterOperatorType,
  FormulaKpiConfig,
  MetricFilterRule,
  MetricVariable,
  NumberFormatMode,
  SimpleFieldMeta,
  SimpleTableMeta,
  SimpleViewMeta,
  VariableComputeResult
} from '../types/kpi';
import { BaseOption } from '../utils/bitableData';
import { FormulaEvalResult, formatCompactNumber } from '../utils/formulaEngine';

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
  { value: 'SUM', label: '求和 (SUM)' },
  { value: 'AVG', label: '平均值 (AVG)' },
  { value: 'COUNT', label: '记录条数 (COUNT)' },
  { value: 'COUNTA', label: '非空计数 (COUNTA)' },
  { value: 'COUNT_DISTINCT', label: '去重计数 (DISTINCT)' },
  { value: 'MAX', label: '最大值 (MAX)' },
  { value: 'MIN', label: '最小值 (MIN)' }
];

const OPERATOR_OPTIONS: Array<{ value: FilterOperatorType; label: string }> = [
  { value: 'is', label: '等于' },
  { value: 'isNot', label: '不等于' },
  { value: 'contains', label: '包含' },
  { value: 'doesNotContain', label: '不包含' },
  { value: 'gt', label: '大于' },
  { value: 'gte', label: '大于等于' },
  { value: 'lt', label: '小于' },
  { value: 'lte', label: '小于等于' },
  { value: 'isEmpty', label: '为空' },
  { value: 'isNotEmpty', label: '不为空' }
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
  { label: '飞书蓝', value: '#3370ff' },
  { label: '翡翠绿', value: '#00b42a' },
  { label: '活力橙', value: '#ff7d00' },
  { label: '警示红', value: '#f54a45' },
  { label: '优雅紫', value: '#722ed1' }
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

  const addFilterRule = (varIdx: number) => {
    const v = config.variables[varIdx];
    const fields = schemaMap[v.tableId]?.fields || [];
    const newRule: MetricFilterRule = {
      id: `f_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      fieldId: fields[0]?.id || '',
      operator: 'is',
      value: ''
    };
    updateVariable(varIdx, { filters: [...(v.filters || []), newRule] });
  };

  const updateFilterRule = (
    varIdx: number,
    ruleId: string,
    patch: Partial<MetricFilterRule>
  ) => {
    const v = config.variables[varIdx];
    const nextFilters = (v.filters || []).map((f) =>
      f.id === ruleId ? { ...f, ...patch } : f
    );
    updateVariable(varIdx, { filters: nextFilters });
  };

  const removeFilterRule = (varIdx: number, ruleId: string) => {
    const v = config.variables[varIdx];
    updateVariable(varIdx, {
      filters: (v.filters || []).filter((f) => f.id !== ruleId)
    });
  };

  const appendToFormula = (snippet: string) => {
    const cur = config.formula || '';
    const sep = cur && !cur.endsWith(' ') && !cur.endsWith('(') && !snippet.startsWith(')') ? ' ' : '';
    onChange({ ...config, formula: `${cur}${sep}${snippet}` });
  };

  return (
    <div className="config-sidebar">
      <div className="config-sidebar-header">
        <span className="config-sidebar-title">跨表公式指标卡</span>
        <Tag size="small" color="blue" type="light">
          v1.0
        </Tag>
      </div>

      <div className="config-sidebar-body">
        <Tabs type="line" size="small" defaultActiveKey="data" className="config-tabs">
          {/* Tab 1: 数据与公式 */}
          <TabPane tab="数据与公式" itemKey="data">
            <div className="config-section">
              {bases.length > 0 && (
                <div className="form-item">
                  <div className="form-label">多维表格</div>
                  <Select
                    value={config.baseToken || undefined}
                    placeholder="选择多维表格"
                    style={{ width: '100%' }}
                    onChange={(val) => onBaseChange(String(val))}
                    optionList={bases.map((b) => ({ value: b.token, label: b.name }))}
                  />
                </div>
              )}

              <div className="section-row-between">
                <div className="form-label" style={{ marginBottom: 0 }}>
                  数据变量（支持跨多张表）
                </div>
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

              <div className="var-list">
                {config.variables.map((v, idx) => {
                  const schema = schemaMap[v.tableId];
                  const fields = schema?.fields || [];
                  const views = schema?.views || [];
                  const res = resultMap[v.key];

                  return (
                    <div key={v.key} className="var-card">
                      <div className="var-card-head">
                        <div className="var-card-head-left">
                          <Tag color="blue" size="small" type="solid">
                            {v.key}
                          </Tag>
                          <Input
                            size="small"
                            value={v.label}
                            placeholder={`指标 ${v.key} 名称`}
                            onChange={(val) => updateVariable(idx, { label: val })}
                            style={{ width: 120 }}
                          />
                        </div>
                        <div className="var-card-head-right">
                          <span className="var-preview-val" title="当前计算值">
                            {res && !res.error ? `= ${formatCompactNumber(res.value)}` : '--'}
                          </span>
                          {config.variables.length > 1 && (
                            <Button
                              size="small"
                              theme="borderless"
                              type="danger"
                              icon={<IconDelete />}
                              onClick={() => removeVariable(idx)}
                            />
                          )}
                        </div>
                      </div>

                      <div className="var-grid-2">
                        <div>
                          <div className="mini-label">数据表</div>
                          <Select
                            size="small"
                            style={{ width: '100%' }}
                            placeholder="选择数据表"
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
                        <div>
                          <div className="mini-label">数据范围</div>
                          <Select
                            size="small"
                            style={{ width: '100%' }}
                            value={v.viewId || 'ALL'}
                            disabled={!v.tableId}
                            onChange={(val) => updateVariable(idx, { viewId: String(val) })}
                            optionList={[
                              { value: 'ALL', label: '全部记录' },
                              ...views.map((vw) => ({
                                value: vw.id,
                                label: `视图：${vw.name}`
                              }))
                            ]}
                          />
                        </div>
                      </div>

                      <div className="var-grid-2" style={{ marginTop: 8 }}>
                        <div>
                          <div className="mini-label">汇总方式</div>
                          <Select
                            size="small"
                            style={{ width: '100%' }}
                            value={v.aggregation}
                            onChange={(val) =>
                              updateVariable(idx, { aggregation: val as AggregationType })
                            }
                            optionList={AGG_OPTIONS}
                          />
                        </div>
                        <div>
                          <div className="mini-label">统计字段</div>
                          <Select
                            size="small"
                            style={{ width: '100%' }}
                            placeholder={v.aggregation === 'COUNT' ? '按记录计数无需选字段' : '选择字段'}
                            disabled={!v.tableId || v.aggregation === 'COUNT'}
                            value={v.fieldId || undefined}
                            onChange={(val) => updateVariable(idx, { fieldId: String(val) })}
                            optionList={fields.map((f) => ({
                              value: f.id,
                              label: f.name
                            }))}
                          />
                        </div>
                      </div>

                      {/* 条件筛选区 */}
                      <div className="filter-block">
                        <div className="filter-block-head">
                          <span className="mini-label" style={{ marginBottom: 0 }}>
                            筛选条件 {v.filters.length > 0 ? `(${v.filters.length})` : ''}
                          </span>
                          <div className="filter-block-actions">
                            {v.filters.length > 1 && (
                              <Select
                                size="small"
                                value={v.filterLogic}
                                onChange={(val) =>
                                  updateVariable(idx, {
                                    filterLogic: val as 'and' | 'or'
                                  })
                                }
                                style={{ width: 64 }}
                                optionList={[
                                  { value: 'and', label: '且' },
                                  { value: 'or', label: '或' }
                                ]}
                              />
                            )}
                            <Button
                              size="small"
                              theme="borderless"
                              icon={<IconPlus />}
                              disabled={!v.tableId}
                              onClick={() => addFilterRule(idx)}
                            >
                              加条件
                            </Button>
                          </div>
                        </div>

                        {v.filters.map((rule) => {
                          const targetField = fields.find((f) => f.id === rule.fieldId);
                          const needValue =
                            rule.operator !== 'isEmpty' && rule.operator !== 'isNotEmpty';
                          const hasOptions =
                            Array.isArray(targetField?.options) &&
                            targetField!.options!.length > 0 &&
                            (rule.operator === 'is' ||
                              rule.operator === 'isNot' ||
                              rule.operator === 'contains' ||
                              rule.operator === 'doesNotContain');
                          const isCheckbox = targetField?.type === 7;

                          return (
                            <div key={rule.id} className="filter-rule-row">
                              <Select
                                size="small"
                                style={{ width: 92 }}
                                placeholder="字段"
                                value={rule.fieldId || undefined}
                                onChange={(val) =>
                                  updateFilterRule(idx, rule.id, {
                                    fieldId: String(val),
                                    value: ''
                                  })
                                }
                                optionList={fields.map((f) => ({
                                  value: f.id,
                                  label: f.name
                                }))}
                              />
                              <Select
                                size="small"
                                style={{ width: 78 }}
                                value={rule.operator}
                                onChange={(val) =>
                                  updateFilterRule(idx, rule.id, {
                                    operator: val as FilterOperatorType
                                  })
                                }
                                optionList={OPERATOR_OPTIONS}
                              />
                              {needValue && (
                                <>
                                  {isCheckbox ? (
                                    <Select
                                      size="small"
                                      style={{ flex: 1, minWidth: 68 }}
                                      placeholder="状态"
                                      value={rule.value || undefined}
                                      onChange={(val) =>
                                        updateFilterRule(idx, rule.id, {
                                          value: String(val)
                                        })
                                      }
                                      optionList={[
                                        { value: 'true', label: '已勾选' },
                                        { value: 'false', label: '未勾选' }
                                      ]}
                                    />
                                  ) : hasOptions ? (
                                    <Select
                                      size="small"
                                      style={{ flex: 1, minWidth: 68 }}
                                      placeholder="选选项"
                                      filter
                                      allowCreate
                                      value={rule.value || undefined}
                                      onChange={(val) =>
                                        updateFilterRule(idx, rule.id, {
                                          value: String(val)
                                        })
                                      }
                                      optionList={targetField!.options!.map((o) => ({
                                        value: o.name,
                                        label: o.name
                                      }))}
                                    />
                                  ) : (
                                    <Input
                                      size="small"
                                      style={{ flex: 1, minWidth: 68 }}
                                      placeholder="输入值"
                                      value={rule.value}
                                      onChange={(val) =>
                                        updateFilterRule(idx, rule.id, { value: val })
                                      }
                                    />
                                  )}
                                </>
                              )}
                              <Button
                                size="small"
                                theme="borderless"
                                type="tertiary"
                                icon={<IconDelete />}
                                onClick={() => removeFilterRule(idx, rule.id)}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 公式编辑区 */}
              <div className="formula-editor-box">
                <div className="form-label">计算公式</div>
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
                  <span className="mini-label" style={{ marginBottom: 0 }}>
                    常用：
                  </span>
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
            </div>
          </TabPane>

          {/* Tab 2: 格式 */}
          <TabPane tab="格式" itemKey="format">
            <div className="config-section">
              <div className="form-item">
                <div className="form-label">数值显示格式</div>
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
              </div>

              <div className="form-item">
                <div className="form-label">保留小数位数</div>
                <RadioGroup
                  type="button"
                  buttonSize="small"
                  value={config.decimals}
                  onChange={(e) =>
                    onChange({ ...config, decimals: Number(e.target.value) })
                  }
                >
                  <Radio value={0}>整数</Radio>
                  <Radio value={1}>1位</Radio>
                  <Radio value={2}>2位</Radio>
                  <Radio value={3}>3位</Radio>
                  <Radio value={4}>4位</Radio>
                </RadioGroup>
              </div>

              <div className="form-item switch-row">
                <span className="form-label" style={{ marginBottom: 0 }}>
                  显示千分位分隔符 (1,234)
                </span>
                <Switch
                  size="small"
                  checked={config.useGrouping}
                  onChange={(checked) => onChange({ ...config, useGrouping: checked })}
                />
              </div>

              {config.formatMode === 'custom' && (
                <div className="var-grid-2" style={{ marginBottom: 14 }}>
                  <div>
                    <div className="form-label">前缀</div>
                    <Input
                      size="small"
                      placeholder="如 ¥ 或 +"
                      value={config.prefix}
                      onChange={(val) => onChange({ ...config, prefix: val })}
                    />
                  </div>
                  <div>
                    <div className="form-label">后缀</div>
                    <Input
                      size="small"
                      placeholder="如 单 / 人 / 天"
                      value={config.suffix}
                      onChange={(val) => onChange({ ...config, suffix: val })}
                    />
                  </div>
                </div>
              )}

              <div className="form-item">
                <div className="form-label">分母为 0 或无数据时显示</div>
                <RadioGroup
                  type="button"
                  buttonSize="small"
                  value={config.zeroDivBehavior}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      zeroDivBehavior: e.target.value as 'dash' | 'zero' | 'custom'
                    })
                  }
                >
                  <Radio value="dash">显示 --</Radio>
                  <Radio value="zero">按 0 显示</Radio>
                  <Radio value="custom">自定义</Radio>
                </RadioGroup>
                {config.zeroDivBehavior === 'custom' && (
                  <Input
                    size="small"
                    style={{ marginTop: 8 }}
                    placeholder="如：暂无数据"
                    value={config.zeroDivCustomText}
                    onChange={(val) =>
                      onChange({ ...config, zeroDivCustomText: val })
                    }
                  />
                )}
              </div>
            </div>
          </TabPane>

          {/* Tab 3: 样式 */}
          <TabPane tab="样式" itemKey="style">
            <div className="config-section">
              <div className="form-item switch-row">
                <span className="form-label" style={{ marginBottom: 0 }}>
                  显示卡片标题
                </span>
                <Switch
                  size="small"
                  checked={config.showTitle}
                  onChange={(checked) => onChange({ ...config, showTitle: checked })}
                />
              </div>

              {config.showTitle && (
                <>
                  <div className="form-item">
                    <div className="form-label">指标标题</div>
                    <Input
                      placeholder="输入指标卡名称"
                      value={config.title}
                      onChange={(val) => onChange({ ...config, title: val })}
                    />
                  </div>
                  <div className="form-item">
                    <div className="form-label">副标题 / 口径说明（选填）</div>
                    <Input
                      placeholder="如：本月回款 / 本月目标"
                      value={config.subtitle}
                      onChange={(val) => onChange({ ...config, subtitle: val })}
                    />
                  </div>
                </>
              )}

              <div className="form-item switch-row">
                <span className="form-label" style={{ marginBottom: 0 }}>
                  下方展示各变量明细
                </span>
                <Switch
                  size="small"
                  checked={config.showBreakdown}
                  onChange={(checked) =>
                    onChange({ ...config, showBreakdown: checked })
                  }
                />
              </div>

              <div className="form-item">
                <div className="form-label">对齐方式</div>
                <RadioGroup
                  type="button"
                  buttonSize="small"
                  value={config.align}
                  onChange={(e) =>
                    onChange({ ...config, align: e.target.value as 'left' | 'center' })
                  }
                >
                  <Radio value="left">左对齐</Radio>
                  <Radio value="center">居中对齐</Radio>
                </RadioGroup>
              </div>

              <div className="form-item">
                <div className="form-label">数字字号</div>
                <RadioGroup
                  type="button"
                  buttonSize="small"
                  value={config.valueSize}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      valueSize: e.target.value as 'auto' | 'md' | 'lg' | 'xl'
                    })
                  }
                >
                  <Radio value="auto">自适应</Radio>
                  <Radio value="md">标准</Radio>
                  <Radio value="lg">大号</Radio>
                  <Radio value="xl">超大</Radio>
                </RadioGroup>
              </div>

              <div className="form-item">
                <div className="form-label">数字颜色</div>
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

              <div className="form-item switch-row">
                <span className="form-label" style={{ marginBottom: 0 }}>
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
                    <div className="mini-label">达标值 (≥ 变绿)</div>
                    <Input
                      size="small"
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
                    <div className="mini-label">预警值 (&lt; 变红)</div>
                    <Input
                      size="small"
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
          loading={saving}
          onClick={onSave}
        >
          确定
        </Button>
      </div>
    </div>
  );
};
