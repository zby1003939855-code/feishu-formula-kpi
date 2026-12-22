import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { bitable, DashboardState, ThemeModeType } from '@lark-base-open/js-sdk';
import { Toast } from '@douyinfe/semi-ui';
import {
  DEFAULT_KPI_CONFIG,
  FormulaKpiConfig,
  SimpleFieldMeta,
  SimpleTableMeta,
  SimpleViewMeta,
  VariableComputeResult
} from './types/kpi';
import {
  BaseOption,
  computeAllVariables,
  loadAvailableBases,
  loadTableSchema,
  loadTablesMeta,
  parseKpiConfig,
  resolveBase,
  saveKpiConfigToDashboard
} from './utils/bitableData';
import { evaluateFormula } from './utils/formulaEngine';
import { KpiCardPreview } from './components/KpiCardPreview';
import { ConfigSidebar } from './components/ConfigSidebar';

interface TableSchemaCache {
  fields: SimpleFieldMeta[];
  views: SimpleViewMeta[];
}

export default function App() {
  const [dashState, setDashState] = useState<DashboardState>(DashboardState.View);
  const [config, setConfig] = useState<FormulaKpiConfig>(DEFAULT_KPI_CONFIG);
  const [bases, setBases] = useState<BaseOption[]>([]);
  const [tables, setTables] = useState<SimpleTableMeta[]>([]);
  const [schemaMap, setSchemaMap] = useState<Record<string, TableSchemaCache>>({});
  const [variableResults, setVariableResults] = useState<VariableComputeResult[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [chartBgColor, setChartBgColor] = useState<string | undefined>(undefined);
  const [isDark, setIsDark] = useState<boolean>(false);

  const schemaLoadingRef = useRef<Set<string>>(new Set());
  const isConfigMode =
    dashState === DashboardState.Create || dashState === DashboardState.Config;

  // 同步飞书仪表盘主题（浅色/深色 + 背景色）
  const applyTheme = useCallback((theme: ThemeModeType | string, bg?: string) => {
    const dark = theme === ThemeModeType.DARK || theme === 'DARK';
    setIsDark(dark);
    if (dark) {
      document.body.setAttribute('theme-mode', 'dark');
    } else {
      document.body.removeAttribute('theme-mode');
    }
    if (bg) setChartBgColor(bg);
  }, []);

  // 按需加载某个表的字段和视图（仅 Config/Create 模式使用）
  const ensureTableSchema = useCallback(
    async (tableId: string, baseTokenOverride?: string) => {
      if (!tableId || schemaLoadingRef.current.has(tableId)) return;
      schemaLoadingRef.current.add(tableId);
      try {
        const base = await resolveBase(baseTokenOverride ?? config.baseToken);
        const schema = await loadTableSchema(base, tableId);
        setSchemaMap((prev) => ({ ...prev, [tableId]: schema }));
      } catch {
        // ignore
      } finally {
        schemaLoadingRef.current.delete(tableId);
      }
    },
    [config.baseToken]
  );

  // 初始化：读取仪表盘状态、主题、已保存配置
  useEffect(() => {
    let mounted = true;

    async function init() {
      try {
        const state = bitable.dashboard.state;
        if (mounted) setDashState(state);

        // 同步主题
        try {
          const themeInfo = await bitable.dashboard.getTheme();
          if (mounted && themeInfo) {
            applyTheme(themeInfo.theme, themeInfo.chartBgColor);
          }
        } catch {
          // ignore
        }

        // 读取配置（Create 模式可能还没有配置）
        let loadedCfg = { ...DEFAULT_KPI_CONFIG };
        if (state !== DashboardState.Create) {
          try {
            const rawCfg = await bitable.dashboard.getConfig();
            loadedCfg = parseKpiConfig(rawCfg);
          } catch {
            // ignore
          }
        }

        // 仅在 Create / Config 模式拉取多维表格与数据表清单（View 模式严禁调用 getTableMetaList）
        if (state === DashboardState.Create || state === DashboardState.Config) {
          const baseList = await loadAvailableBases();
          if (mounted) setBases(baseList);

          const activeBaseToken = loadedCfg.baseToken || baseList[0]?.token || '';
          if (activeBaseToken && !loadedCfg.baseToken) {
            loadedCfg = { ...loadedCfg, baseToken: activeBaseToken };
          }

          const base = await resolveBase(activeBaseToken);
          const tbls = await loadTablesMeta(base);
          if (mounted) setTables(tbls);

          // 若是新建状态且变量尚未绑定表，默认选中第一张表方便用户直接上手
          if (state === DashboardState.Create && tbls.length > 0) {
            loadedCfg = {
              ...loadedCfg,
              variables: loadedCfg.variables.map((v) =>
                v.tableId ? v : { ...v, tableId: tbls[0].id }
              )
            };
          }

          // 预加载当前配置涉及到的表的字段与视图
          const usedTableIds = Array.from(
            new Set(loadedCfg.variables.map((v) => v.tableId).filter(Boolean))
          );
          const nextSchema: Record<string, TableSchemaCache> = {};
          await Promise.all(
            usedTableIds.map(async (tid) => {
              try {
                nextSchema[tid] = await loadTableSchema(base, tid);
              } catch {
                // ignore
              }
            })
          );
          if (mounted) setSchemaMap(nextSchema);
        }

        if (mounted) setConfig(loadedCfg);
      } catch {
        // ignore
      }
    }

    init();

    // 监听飞书主题/配置/数据变化
    const offTheme = bitable.dashboard.onThemeChange((e) => {
      if (e?.data) applyTheme(e.data.theme, e.data.chartBgColor);
    });
    const offConfig = bitable.dashboard.onConfigChange((e) => {
      if (e?.data) {
        setConfig(parseKpiConfig(e.data));
      }
    });

    return () => {
      mounted = false;
      offTheme?.();
      offConfig?.();
    };
  }, [applyTheme]);

  // 计算变量值（防抖，避免输入筛选值时高频请求）
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const offData = bitable.dashboard.onDataChange(() => {
      setRefreshTick((t) => t + 1);
    });
    return () => {
      offData?.();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      const hasAnyTable = config.variables.some((v) => Boolean(v.tableId));
      if (!hasAnyTable) {
        if (!cancelled) {
          setVariableResults([]);
          setLoading(false);
          bitable.dashboard.setRendered().catch(() => {});
        }
        return;
      }

      if (!cancelled) setLoading(true);
      try {
        const base = await resolveBase(config.baseToken);
        const results = await computeAllVariables(base, config.variables);
        if (!cancelled) {
          setVariableResults(results);
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) {
          setLoading(false);
          bitable.dashboard.setRendered().catch(() => {});
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [config.baseToken, config.variables, refreshTick]);

  // 实时计算公式
  const formulaResult = useMemo(() => {
    const varMap: Record<string, number> = {};
    for (const r of variableResults) {
      varMap[r.key.toUpperCase()] = r.value;
    }
    return evaluateFormula(config.formula, varMap);
  }, [config.formula, variableResults]);

  // 切换多维表格（仅应用模式多 Base 场景）
  const handleBaseChange = useCallback(async (newBaseToken: string) => {
    const base = await resolveBase(newBaseToken);
    const tbls = await loadTablesMeta(base);
    setTables(tbls);
    setSchemaMap({});
    schemaLoadingRef.current.clear();
    const firstTid = tbls[0]?.id || '';
    if (firstTid) {
      const schema = await loadTableSchema(base, firstTid).catch(() => null);
      if (schema) setSchemaMap({ [firstTid]: schema });
    }
    setConfig((prev) => ({
      ...prev,
      baseToken: newBaseToken,
      variables: prev.variables.map((v) => ({
        ...v,
        tableId: firstTid,
        viewId: 'ALL',
        fieldId: '',
        filters: []
      }))
    }));
  }, []);

  // 保存配置
  const handleSave = useCallback(async () => {
    if (!config.formula.trim()) {
      Toast.warning('请先填写计算公式');
      return;
    }
    if (!config.variables.some((v) => v.tableId)) {
      Toast.warning('请至少为一个变量选择数据表');
      return;
    }
    setSaving(true);
    try {
      await saveKpiConfigToDashboard(config);
      Toast.success('指标卡配置已保存');
    } catch (e) {
      Toast.error(e instanceof Error ? `保存失败：${e.message}` : '保存配置失败');
    } finally {
      setSaving(false);
    }
  }, [config]);

  return (
    <div className={`app-shell ${isConfigMode ? 'mode-config' : 'mode-view'}`}>
      <div className="app-preview-pane">
        <KpiCardPreview
          config={config}
          variableResults={variableResults}
          formulaResult={formulaResult}
          loading={loading}
          isConfigMode={isConfigMode}
          chartBgColor={chartBgColor}
          isDark={isDark}
        />
      </div>

      {isConfigMode && (
        <ConfigSidebar
          config={config}
          bases={bases}
          tables={tables}
          schemaMap={schemaMap}
          variableResults={variableResults}
          formulaResult={formulaResult}
          saving={saving}
          onChange={setConfig}
          onBaseChange={handleBaseChange}
          onEnsureTableSchema={(tid) => ensureTableSchema(tid)}
          onSave={handleSave}
        />
      )}
    </div>
  );
}
