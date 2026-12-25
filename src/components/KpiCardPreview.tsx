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

const KPI_FONT_FAMILY =
  "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Helvetica Neue', 'Microsoft YaHei', sans-serif";

let measureCanvasCtx: CanvasRenderingContext2D | null = null;

function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!measureCanvasCtx) {
    const canvas = document.createElement('canvas');
    measureCanvasCtx = canvas.getContext('2d');
  }
  return measureCanvasCtx;
}

/** 精确测量在 100px 基准字号下，前缀 + 数值 + 后缀 的实际像素宽度 */
function measureKpiWidthAt100(prefix: string, numberText: string, suffix: string): number {
  const ctx = getMeasureCtx();
  if (ctx) {
    let total = 0;
    if (prefix) {
      ctx.font = `700 54px ${KPI_FONT_FAMILY}`;
      total += ctx.measureText(prefix).width + 3;
    }
    ctx.font = `700 100px ${KPI_FONT_FAMILY}`;
    // 计入 letter-spacing: -0.03em 的微缩
    const numW = ctx.measureText(numberText).width - Math.max(0, numberText.length - 1) * 2.5;
    total += Math.max(40, numW);
    if (suffix) {
      ctx.font = `700 54px ${KPI_FONT_FAMILY}`;
      total += ctx.measureText(suffix).width + 3;
    }
    return Math.max(60, total);
  }

  // 兜底估算（按字符视觉权重计算）
  const weight = (str: string, scale: number) =>
    Array.from(str).reduce((acc, ch) => {
      if (ch === '.' || ch === ',' || ch === ':') return acc + 28 * scale;
      if (ch === '%' || ch === '¥' || ch === '$') return acc + 82 * scale;
      if (/[\u4e00-\u9fa5]/.test(ch)) return acc + 96 * scale;
      return acc + 58 * scale;
    }, 0);

  return Math.max(
    60,
    weight(prefix, 0.54) + weight(numberText, 1) + weight(suffix, 0.54)
  );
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
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 280, h: 140 });

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const initRect = el.getBoundingClientRect();
    if (initRect.width > 0 && initRect.height > 0) {
      setBoxSize({ w: initRect.width, h: initRect.height });
    }
    if (typeof ResizeObserver === 'undefined') return;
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

  const titleFontSize = Math.round(Math.max(13, Math.min(18, boxSize.h * 0.115)));

  // 极限自适应铺满算法：几乎零留白，按实际渲染像素宽度和剩余高度最大化放大
  const computeAutoFontSize = (): number => {
    const availW = Math.max(80, boxSize.w - 8);
    const headerH = showHeader
      ? Math.round(titleFontSize * 1.25) + (config.subtitle ? 18 : 0) + 4
      : 0;
    const breakdownH = showBreakdownRow ? 28 : 0;
    const availH = Math.max(36, boxSize.h - 4 - headerH - breakdownH);

    const widthAt100 = measureKpiWidthAt100(
      formatted.prefix,
      formatted.numberText,
      formatted.suffix
    );

    const byWidth = (availW / widthAt100) * 100 * 0.95;
    const byHeight = availH * 0.94;
    return Math.round(Math.max(28, Math.min(220, byWidth, byHeight)));
  };

  const fixedFontMap: Record<string, number> = {
    md: 42,
    lg: 56,
    xl: 72,
    xxl: 96
  };

  const resolvedFontSize =
    config.valueSize === 'auto'
      ? computeAutoFontSize()
      : fixedFontMap[config.valueSize] || 56;

  const alignClass = config.align === 'left' ? 'kpi-align-left' : 'kpi-align-center';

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
                style={{
                  fontSize: `${titleFontSize}px`,
                  ...(config.titleColor ? { color: config.titleColor } : {})
                }}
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
