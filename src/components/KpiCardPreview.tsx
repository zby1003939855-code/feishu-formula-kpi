import React from 'react';
import { Spin, Tag, Tooltip } from '@douyinfe/semi-ui';
import { FormulaKpiConfig, VariableComputeResult } from '../types/kpi';
import {
  FormulaEvalResult,
  formatCompactNumber,
  formatKpiValue
} from '../utils/formulaEngine';

interface KpiCardPreviewProps {
  config: FormulaKpiConfig;
  variableResults: VariableComputeResult[];
  formulaResult: FormulaEvalResult;
  loading: boolean;
  isConfigMode: boolean;
  chartBgColor?: string;
  isDark?: boolean;
}

export const KpiCardPreview: React.FC<KpiCardPreviewProps> = ({
  config,
  variableResults,
  formulaResult,
  loading,
  isConfigMode,
  chartBgColor,
  isDark
}) => {
  const formatted = formatKpiValue(
    formulaResult.ok ? formulaResult.value : null,
    config,
    Boolean(formulaResult.isDivByZero)
  );

  // 计算阈值条件变色
  let resolvedColor = config.valueColor || (isDark ? '#ebebeb' : '#1f2329');
  if (
    isDark &&
    (!config.valueColor || config.valueColor.toLowerCase() === '#1f2329')
  ) {
    resolvedColor = '#f0f0f0';
  }
  if (
    config.thresholdColor?.enabled &&
    formulaResult.ok &&
    formulaResult.value !== null &&
    !formulaResult.isDivByZero
  ) {
    const val = formulaResult.value;
    const highNum =
      config.thresholdColor.highThreshold.trim() !== ''
        ? Number(config.thresholdColor.highThreshold)
        : NaN;
    const lowNum =
      config.thresholdColor.lowThreshold.trim() !== ''
        ? Number(config.thresholdColor.lowThreshold)
        : NaN;

    if (!Number.isNaN(highNum) && val >= highNum) {
      resolvedColor = config.thresholdColor.highColor || '#00b42a';
    } else if (!Number.isNaN(lowNum) && val < lowNum) {
      resolvedColor = config.thresholdColor.lowColor || '#f54a45';
    }
  }

  const sizeClass =
    config.valueSize === 'md'
      ? 'kpi-val-md'
      : config.valueSize === 'lg'
        ? 'kpi-val-lg'
        : config.valueSize === 'xl'
          ? 'kpi-val-xl'
          : 'kpi-val-auto';

  const alignClass = config.align === 'center' ? 'kpi-align-center' : 'kpi-align-left';

  const hasUnconfigured = config.variables.every((v) => !v.tableId);

  return (
    <div
      className={`kpi-stage ${alignClass}`}
      style={chartBgColor ? { backgroundColor: chartBgColor } : undefined}
    >
      <div className="kpi-card-inner">
        {config.showTitle && (config.title || config.subtitle) && (
          <div className="kpi-header">
            {config.title && <div className="kpi-title">{config.title}</div>}
            {config.subtitle && <div className="kpi-subtitle">{config.subtitle}</div>}
          </div>
        )}

        <div className="kpi-body">
          {loading ? (
            <div className="kpi-loading">
              <Spin size="middle" />
            </div>
          ) : hasUnconfigured ? (
            <div className="kpi-placeholder">
              <div className="kpi-placeholder-num">--</div>
              {isConfigMode && (
                <div className="kpi-placeholder-hint">
                  请在右侧选择数据表与字段，并填写公式
                </div>
              )}
            </div>
          ) : !formulaResult.ok ? (
            <div className="kpi-error-box">
              <div className="kpi-placeholder-num">--</div>
              {isConfigMode && (
                <div className="kpi-error-msg">{formulaResult.error || '公式计算异常'}</div>
              )}
            </div>
          ) : (
            <div
              className={`kpi-value-row ${sizeClass}`}
              style={{ color: resolvedColor }}
              title={formatted.fullText}
            >
              {formatted.prefix && <span className="kpi-affix kpi-prefix">{formatted.prefix}</span>}
              <span className="kpi-number">{formatted.numberText}</span>
              {formatted.suffix && <span className="kpi-affix kpi-suffix">{formatted.suffix}</span>}
            </div>
          )}
        </div>

        {config.showBreakdown && variableResults.length > 0 && !hasUnconfigured && (
          <div className="kpi-breakdown">
            {variableResults.map((vr) => (
              <Tooltip
                key={vr.key}
                content={
                  vr.error
                    ? `${vr.label}: ${vr.error}`
                    : `${vr.label} (${vr.key}) = ${vr.value.toLocaleString('zh-CN', { maximumFractionDigits: 4 })}（命中 ${vr.matchedCount}/${vr.totalCount} 条）`
                }
              >
                <Tag
                  size="small"
                  color={vr.error ? 'red' : 'grey'}
                  type="light"
                  className="kpi-breakdown-tag"
                >
                  <span className="kpi-breakdown-label">{vr.label || vr.key}</span>
                  <span className="kpi-breakdown-val">
                    {vr.error ? '未配置' : formatCompactNumber(vr.value)}
                  </span>
                </Tag>
              </Tooltip>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
