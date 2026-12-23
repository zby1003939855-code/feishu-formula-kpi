import React from 'react';
import { Button, DatePicker, Input, Modal, Select } from '@douyinfe/semi-ui';
import { IconDelete, IconPlus } from '@douyinfe/semi-icons';
import {
  DatePresetType,
  FilterLogic,
  FilterOperatorType,
  isDateFieldType,
  isDateOperator,
  MetricFilterRule,
  SimpleFieldMeta
} from '../types/kpi';

interface FilterModalProps {
  visible: boolean;
  variableLabel: string;
  fields: SimpleFieldMeta[];
  filterLogic: FilterLogic;
  filters: MetricFilterRule[];
  onClose: () => void;
  onChange: (nextLogic: FilterLogic, nextFilters: MetricFilterRule[]) => void;
}

const GENERAL_OPERATORS: Array<{ value: FilterOperatorType; label: string }> = [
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

const DATE_OPERATORS: Array<{ value: FilterOperatorType; label: string }> = [
  { value: 'dateIs', label: '等于' },
  { value: 'dateIsNot', label: '不等于' },
  { value: 'dateBefore', label: '早于' },
  { value: 'dateOnOrBefore', label: '早于或等于' },
  { value: 'dateAfter', label: '晚于' },
  { value: 'dateOnOrAfter', label: '晚于或等于' },
  { value: 'dateBetween', label: '介于' },
  { value: 'isEmpty', label: '为空' },
  { value: 'isNotEmpty', label: '不为空' }
];

const DATE_PRESET_OPTIONS: Array<{ value: DatePresetType; label: string }> = [
  { value: 'exact', label: '具体日期' },
  { value: 'today', label: '今天' },
  { value: 'tomorrow', label: '明天' },
  { value: 'yesterday', label: '昨天' },
  { value: 'thisWeek', label: '本周' },
  { value: 'lastWeek', label: '上周' },
  { value: 'thisMonth', label: '本月' },
  { value: 'lastMonth', label: '上月' },
  { value: 'past7Days', label: '过去 7 天内' },
  { value: 'next7Days', label: '未来 7 天内' },
  { value: 'past30Days', label: '过去 30 天内' },
  { value: 'next30Days', label: '未来 30 天内' },
  { value: 'thisQuarter', label: '本季度' },
  { value: 'thisYear', label: '今年' },
  { value: 'lastYear', label: '去年' }
];

function formatDateToYmd(d: Date | string | number | undefined): string {
  if (!d) return '';
  if (typeof d === 'string') return d.slice(0, 10);
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const FilterModal: React.FC<FilterModalProps> = ({
  visible,
  variableLabel,
  fields,
  filterLogic,
  filters,
  onClose,
  onChange
}) => {
  const handleAddRule = () => {
    const first = fields[0];
    const isDate = isDateFieldType(first?.type);
    const newRule: MetricFilterRule = {
      id: `f_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      fieldId: first?.id || '',
      operator: isDate ? 'dateIs' : 'is',
      value: '',
      ...(isDate ? { datePreset: 'thisMonth' as DatePresetType } : {})
    };
    onChange(filterLogic, [...filters, newRule]);
  };

  const handleUpdateRule = (ruleId: string, patch: Partial<MetricFilterRule>) => {
    const next = filters.map((r) => (r.id === ruleId ? { ...r, ...patch } : r));
    onChange(filterLogic, next);
  };

  const handleRemoveRule = (ruleId: string) => {
    onChange(
      filterLogic,
      filters.filter((r) => r.id !== ruleId)
    );
  };

  return (
    <Modal
      visible={visible}
      onCancel={onClose}
      onOk={onClose}
      okText="完成"
      cancelButtonProps={{ style: { display: 'none' } }}
      title={`设置筛选条件 · ${variableLabel}`}
      width={600}
      centered
      className="feishu-filter-modal"
    >
      <div className="filter-modal-body">
        {filters.length > 1 && (
          <div className="filter-logic-bar">
            <span>符合以下</span>
            <Select
              size="small"
              value={filterLogic}
              style={{ width: 92 }}
              onChange={(val) => onChange(val as FilterLogic, filters)}
              optionList={[
                { value: 'and', label: '所有条件' },
                { value: 'or', label: '任一条件' }
              ]}
            />
          </div>
        )}

        {filters.length === 0 ? (
          <div className="filter-empty-state">
            暂无筛选条件，当前将统计所选范围内的全部记录
          </div>
        ) : (
          <div className="filter-modal-rows">
            {filters.map((rule) => {
              const targetField = fields.find((f) => f.id === rule.fieldId);
              const dateField = isDateFieldType(targetField?.type) || isDateOperator(rule.operator);
              const needValue =
                rule.operator !== 'isEmpty' && rule.operator !== 'isNotEmpty';
              const isCheckbox = targetField?.type === 7;
              const hasOptions =
                !dateField &&
                Array.isArray(targetField?.options) &&
                targetField!.options!.length > 0 &&
                (rule.operator === 'is' ||
                  rule.operator === 'isNot' ||
                  rule.operator === 'contains' ||
                  rule.operator === 'doesNotContain');

              return (
                <div key={rule.id} className="filter-modal-row">
                  <Select
                    style={{ width: 150, flexShrink: 0 }}
                    placeholder="选择字段"
                    filter
                    value={rule.fieldId || undefined}
                    onChange={(val) => {
                      const fid = String(val);
                      const f = fields.find((item) => item.id === fid);
                      const isDate = isDateFieldType(f?.type);
                      handleUpdateRule(rule.id, {
                        fieldId: fid,
                        operator: isDate ? 'dateIs' : 'is',
                        value: '',
                        value2: '',
                        datePreset: isDate ? 'thisMonth' : undefined
                      });
                    }}
                    optionList={fields.map((f) => ({
                      value: f.id,
                      label: isDateFieldType(f.type) ? `📅 ${f.name}` : f.name
                    }))}
                  />

                  <Select
                    style={{ width: 112, flexShrink: 0 }}
                    value={rule.operator}
                    onChange={(val) => {
                      const nextOp = val as FilterOperatorType;
                      handleUpdateRule(rule.id, {
                        operator: nextOp,
                        ...(nextOp === 'dateBetween'
                          ? { datePreset: 'exact' }
                          : isDateOperator(nextOp) && !rule.datePreset
                            ? { datePreset: 'thisMonth' }
                            : {})
                      });
                    }}
                    optionList={dateField ? DATE_OPERATORS : GENERAL_OPERATORS}
                  />

                  {needValue && (
                    <div className="filter-value-cell">
                      {dateField ? (
                        rule.operator === 'dateBetween' ? (
                          <div className="date-between-group">
                            <DatePicker
                              type="date"
                              placeholder="开始日期"
                              value={rule.value || undefined}
                              style={{ width: 124 }}
                              onChange={(_d, ds) =>
                                handleUpdateRule(rule.id, {
                                  value: formatDateToYmd(ds as string)
                                })
                              }
                            />
                            <span className="date-sep">至</span>
                            <DatePicker
                              type="date"
                              placeholder="结束日期"
                              value={rule.value2 || undefined}
                              style={{ width: 124 }}
                              onChange={(_d, ds) =>
                                handleUpdateRule(rule.id, {
                                  value2: formatDateToYmd(ds as string)
                                })
                              }
                            />
                          </div>
                        ) : (
                          <div className="date-single-group">
                            <Select
                              style={{
                                width: (rule.datePreset || 'exact') === 'exact' ? 108 : '100%'
                              }}
                              value={rule.datePreset || 'exact'}
                              onChange={(val) =>
                                handleUpdateRule(rule.id, {
                                  datePreset: val as DatePresetType
                                })
                              }
                              optionList={DATE_PRESET_OPTIONS}
                            />
                            {(rule.datePreset || 'exact') === 'exact' && (
                              <DatePicker
                                type="date"
                                placeholder="选择日期"
                                value={rule.value || undefined}
                                style={{ flex: 1, minWidth: 126 }}
                                onChange={(_d, ds) =>
                                  handleUpdateRule(rule.id, {
                                    value: formatDateToYmd(ds as string)
                                  })
                                }
                              />
                            )}
                          </div>
                        )
                      ) : isCheckbox ? (
                        <Select
                          style={{ width: '100%' }}
                          placeholder="选择状态"
                          value={rule.value || undefined}
                          onChange={(val) =>
                            handleUpdateRule(rule.id, { value: String(val) })
                          }
                          optionList={[
                            { value: 'true', label: '已勾选' },
                            { value: 'false', label: '未勾选' }
                          ]}
                        />
                      ) : hasOptions ? (
                        <Select
                          style={{ width: '100%' }}
                          placeholder="选择选项"
                          filter
                          allowCreate
                          value={rule.value || undefined}
                          onChange={(val) =>
                            handleUpdateRule(rule.id, { value: String(val) })
                          }
                          optionList={targetField!.options!.map((o) => ({
                            value: o.name,
                            label: o.name
                          }))}
                        />
                      ) : (
                        <Input
                          style={{ width: '100%' }}
                          placeholder="输入条件值"
                          value={rule.value}
                          onChange={(val) =>
                            handleUpdateRule(rule.id, { value: val })
                          }
                        />
                      )}
                    </div>
                  )}

                  <Button
                    theme="borderless"
                    type="tertiary"
                    icon={<IconDelete />}
                    onClick={() => handleRemoveRule(rule.id)}
                  />
                </div>
              );
            })}
          </div>
        )}

        <div className="filter-modal-add">
          <Button
            theme="borderless"
            icon={<IconPlus />}
            disabled={fields.length === 0}
            onClick={handleAddRule}
          >
            添加条件
          </Button>
        </div>
      </div>
    </Modal>
  );
};
