import { FormulaKpiConfig } from '../types/kpi';

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'comma' };

export interface FormulaEvalResult {
  ok: boolean;
  value: number | null;
  isDivByZero?: boolean;
  error?: string;
}

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = expr.trim();

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }
    if (ch === ',' || ch === '，') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    // 支持中文符号与常见运算符
    if (ch === '×') {
      tokens.push({ type: 'op', value: '*' });
      i++;
      continue;
    }
    if (ch === '÷') {
      tokens.push({ type: 'op', value: '/' });
      i++;
      continue;
    }
    if (ch === '*' && s[i + 1] === '*') {
      tokens.push({ type: 'op', value: '^' });
      i += 2;
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < s.length && /[0-9.]/.test(s[i])) {
        if (s[i] === '.') dotCount++;
        if (dotCount > 1) throw new Error(`数字格式无效: ${numStr}.`);
        numStr += s[i++];
      }
      // 允许字面量百分号，如 100%
      let val = Number(numStr);
      if (s[i] === '%') {
        val = val / 100;
        i++;
      }
      if (!Number.isFinite(val)) throw new Error(`无效数字: ${numStr}`);
      tokens.push({ type: 'number', value: val });
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let id = '';
      while (i < s.length && /[A-Za-z0-9_]/.test(s[i])) {
        id += s[i++];
      }
      tokens.push({ type: 'ident', value: id.toUpperCase() });
      continue;
    }
    throw new Error(`公式包含不支持的字符: "${ch}"`);
  }
  return tokens;
}

/**
 * 安全递归下降公式计算器（不使用 eval / new Function）
 * 支持: + - * / ^ ()，变量 A~Z，函数 ABS / ROUND / MAX / MIN / FLOOR / CEIL / SAFE_DIV
 */
export function evaluateFormula(
  expression: string,
  variables: Record<string, number>
): FormulaEvalResult {
  const trimmed = (expression || '').trim();
  if (!trimmed) {
    return { ok: false, value: null, error: '请输入计算公式' };
  }

  let tokens: Token[];
  try {
    tokens = tokenize(trimmed);
  } catch (e) {
    return {
      ok: false,
      value: null,
      error: e instanceof Error ? e.message : '公式语法错误'
    };
  }

  let pos = 0;
  let divByZeroFlag = false;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { type: 'op'; value: string }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[*/]$/)) {
      const op = (consume() as { type: 'op'; value: string }).value;
      const right = parsePower();
      if (op === '*') {
        left = left * right;
      } else {
        if (right === 0) {
          divByZeroFlag = true;
          return NaN;
        }
        left = left / right;
      }
    }
    return left;
  }

  function parsePower(): number {
    let base = parseUnary();
    if (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '^') {
      consume();
      const exp = parsePower();
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    const t = peek();
    if (t?.type === 'op' && (t.value === '+' || t.value === '-')) {
      consume();
      const val = parseUnary();
      return t.value === '-' ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const t = peek();
    if (!t) throw new Error('公式不完整，缺少数值或变量');

    if (t.type === 'number') {
      consume();
      return t.value;
    }

    if (t.type === 'paren' && t.value === '(') {
      consume();
      const val = parseExpression();
      const next = peek();
      if (!next || next.type !== 'paren' || next.value !== ')') {
        throw new Error('缺少右括号 ")"');
      }
      consume();
      return val;
    }

    if (t.type === 'ident') {
      consume();
      const name = t.value;
      // 函数调用
      if (peek()?.type === 'paren' && (peek() as { type: 'paren'; value: string }).value === '(') {
        consume();
        const args: number[] = [];
        if (!(peek()?.type === 'paren' && (peek() as { type: 'paren'; value: string }).value === ')')) {
          args.push(parseExpression());
          while (peek()?.type === 'comma') {
            consume();
            args.push(parseExpression());
          }
        }
        const close = peek();
        if (!close || close.type !== 'paren' || close.value !== ')') {
          throw new Error(`函数 ${name} 缺少右括号 ")"`);
        }
        consume();
        return evalBuiltinFn(name, args);
      }

      if (Object.prototype.hasOwnProperty.call(variables, name)) {
        return variables[name];
      }
      throw new Error(`未定义的变量: ${name}`);
    }

    throw new Error('公式语法有误，请检查运算符位置');
  }

  function evalBuiltinFn(name: string, args: number[]): number {
    switch (name) {
      case 'ABS':
        if (args.length < 1) throw new Error('ABS 需要 1 个参数');
        return Math.abs(args[0]);
      case 'ROUND': {
        if (args.length < 1) throw new Error('ROUND 需要至少 1 个参数');
        const digits = args.length >= 2 ? Math.max(0, Math.min(8, Math.round(args[1]))) : 0;
        const factor = Math.pow(10, digits);
        return Math.round(args[0] * factor) / factor;
      }
      case 'FLOOR':
        if (args.length < 1) throw new Error('FLOOR 需要 1 个参数');
        return Math.floor(args[0]);
      case 'CEIL':
        if (args.length < 1) throw new Error('CEIL 需要 1 个参数');
        return Math.ceil(args[0]);
      case 'MAX':
        if (args.length < 1) throw new Error('MAX 需要至少 1 个参数');
        return Math.max(...args);
      case 'MIN':
        if (args.length < 1) throw new Error('MIN 需要至少 1 个参数');
        return Math.min(...args);
      case 'SAFE_DIV': {
        if (args.length < 2) throw new Error('SAFE_DIV 需要 2~3 个参数');
        const fallback = args.length >= 3 ? args[2] : 0;
        return args[1] === 0 ? fallback : args[0] / args[1];
      }
      default:
        throw new Error(`不支持的函数: ${name}`);
    }
  }

  try {
    const result = parseExpression();
    if (pos < tokens.length) {
      return { ok: false, value: null, error: '公式末尾存在多余字符，请检查括号或运算符' };
    }
    if (divByZeroFlag || !Number.isFinite(result)) {
      return { ok: true, value: null, isDivByZero: true };
    }
    return { ok: true, value: result };
  } catch (e) {
    return {
      ok: false,
      value: null,
      error: e instanceof Error ? e.message : '公式计算失败'
    };
  }
}

export interface FormattedDisplay {
  prefix: string;
  numberText: string;
  suffix: string;
  fullText: string;
}

/**
 * 将原始计算结果按用户设置的指标卡格式进行格式化
 */
export function formatKpiValue(
  rawValue: number | null,
  config: Pick<
    FormulaKpiConfig,
    | 'formatMode'
    | 'decimals'
    | 'useGrouping'
    | 'prefix'
    | 'suffix'
    | 'zeroDivBehavior'
    | 'zeroDivCustomText'
  >,
  isDivByZero = false
): FormattedDisplay {
  const decimals = Math.max(0, Math.min(6, Number(config.decimals ?? 2)));

  let numericVal = rawValue;
  if (numericVal === null || !Number.isFinite(numericVal) || isDivByZero) {
    if (config.zeroDivBehavior === 'zero') {
      numericVal = 0;
    } else if (config.zeroDivBehavior === 'custom') {
      const text = config.zeroDivCustomText || '--';
      return { prefix: '', numberText: text, suffix: '', fullText: text };
    } else {
      return { prefix: '', numberText: '--', suffix: '', fullText: '--' };
    }
  }

  let scaled = numericVal;
  let prefix = '';
  let suffix = '';

  switch (config.formatMode) {
    case 'percent':
      scaled = numericVal * 100;
      suffix = '%';
      break;
    case 'percent_raw':
      scaled = numericVal;
      suffix = '%';
      break;
    case 'wan':
      scaled = numericVal / 10000;
      suffix = '万';
      break;
    case 'wan_yuan':
      scaled = numericVal / 10000;
      suffix = '万元';
      break;
    case 'yi':
      scaled = numericVal / 100000000;
      suffix = '亿';
      break;
    case 'yi_yuan':
      scaled = numericVal / 100000000;
      suffix = '亿元';
      break;
    case 'cny':
      scaled = numericVal;
      prefix = '¥';
      break;
    case 'custom':
      scaled = numericVal;
      prefix = config.prefix || '';
      suffix = config.suffix || '';
      break;
    case 'number':
    default:
      scaled = numericVal;
      break;
  }

  // 避免 -0.00
  if (Object.is(scaled, -0) || Math.abs(scaled) < Math.pow(10, -(decimals + 4))) {
    scaled = 0;
  }

  const numberText = scaled.toLocaleString('zh-CN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: config.useGrouping
  });

  return {
    prefix,
    numberText,
    suffix,
    fullText: `${prefix}${numberText}${suffix}`
  };
}

/** 格式化变量明细（简洁自动缩略） */
export function formatCompactNumber(val: number): string {
  if (!Number.isFinite(val)) return '--';
  const abs = Math.abs(val);
  if (abs >= 100000000) {
    return `${(val / 100000000).toLocaleString('zh-CN', { maximumFractionDigits: 2 })}亿`;
  }
  if (abs >= 10000) {
    return `${(val / 10000).toLocaleString('zh-CN', { maximumFractionDigits: 2 })}万`;
  }
  return val.toLocaleString('zh-CN', { maximumFractionDigits: 2 });
}
