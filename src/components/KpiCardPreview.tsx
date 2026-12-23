import React, { useEffect, useRef, useState } from 'react';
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
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 300, h: 160 });

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setBoxSize({ w: rect.width, h: rect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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

  const hasUnconfigured = config.variables.every((v) => !v.tableId);
  const showHeader = Boolean(config.showTitle && (config.title || config.subtitle));
  const showBreakdownRow = Boolean(
    config.showBreakdown && variableResults.length > 0 && !hasUnconfigured
  );
  const isPureNumber = !showHeader && !showBreakdownRow;

  // 根据容器宽高和字符长度动态计算最饱满的原生指标卡字号（对标飞书原生指标卡视觉冲击力）
  const computeAutoFontSize = (): number => {
    const availW = Math.max(120, boxSize.w - (isPureNumber ? 24 : 36));
    const reservedH = (showHeader ? (config.subtitle ? 48 : 30) : 0) + (showBreakdownRow ? 34 : 0);
    const availH = Math.max(48, boxSize.h - (isPureNumber ? 16 : 32) - reservedH);
    const charCount = Math.max(3, formatted.fullText.length);
    const byWidth = (availW / (charCount * 0.62));
    const byHeight = availH * 0.78;
    return Math.round(Math.max(34, Math.min(96, byWidth, byHeight)));
  };

  const fixedFontMap: Record<string, number> = {
    md: 42,
    lg: 56,
    xl: 72,
    xxl: 88
  };

  const resolvedFontSize =
    config.valueSize === 'auto'
      ? computeAutoFontSize()
      : fixedFontMap[config.valueSize] || 56;

  const alignClass = config.align === 'center' ? 'kpi-align-center' : 'kpi-align-left';

  return (
    <div
      ref={stageRef}
      className={`kpi-stage ${alignClass} ${isPureNumber ? 'kpi-pure-mode' : ''}`}
      style={chartBgColor ? { backgroundColor: chartBgColor } : undefined}
    >
      <div className="kpi-card-inner">
        {showHeader && (
          <div className="kpi-header">
            {config.title && (
              <div
                className="kpi-title"
                style={config.titleColor ? { color: config.titleColor } : undefined}
              >
                {config.title}
              </div>
            )}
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
              className="kpi-value-row"
              style={{ color: resolvedColor, fontSize: `${resolvedFontSize}px` }}
              title={formatted.fullText}
            >
              {formatted.prefix && <span className="kpi-affix kpi-prefix">{formatted.prefix}</span>}
              <span className="kpi-number">{formatted.numberText}</span>
              {formatted.suffix && <span className="kpi-affix kpi-suffix">{formatted.suffix}</span>}
            </div>
          )}
        </div>

        {showBreakdownRow && (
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
