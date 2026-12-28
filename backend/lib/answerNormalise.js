// backend/lib/answerNormalise.js
// Rational-number and LaTeX aware answer normalisation and matching helper.

function gcd(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

function reduceRational(num, den) {
  if (den === 0n) return null;
  let n = num;
  let d = den;
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const g = gcd(n, d);
  return { num: n / g, den: d / g };
}

function stripOuterMathDelimiters(str) {
  let s = str.trim();
  const pairs = [
    ['$$', '$$'],
    ['$', '$'],
    ['\\[', '\\]'],
    ['\\(', '\\)'],
  ];
  for (const [open, close] of pairs) {
    if (s.startsWith(open) && s.endsWith(close) && s.length > open.length + close.length) {
      s = s.slice(open.length, -close.length).trim();
    }
  }
  return s;
}

function replaceLatexFractions(str) {
  let s = str;
  // Iteratively expand \frac{a}{b}, \dfrac{a}{b}, \tfrac{a}{b}
  const braced = /\\[dt]?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g;
  for (let i = 0; i < 4; i++) {
    const next = s.replace(braced, '($1)/($2)');
    if (next === s) break;
    s = next;
  }
  // Handle single-char unbraced \frac12 or \frac 1 2
  s = s.replace(/\\[dt]?frac\s*(\d)\s*(\d)/g, '($1)/($2)');
  return s;
}

function cleanLatexText(raw) {
  if (raw === null || raw === undefined) return '';
  let s = stripOuterMathDelimiters(String(raw));
  // Strip common formatting commands while keeping inner content
  s = s.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\s*\{([^{}]*)\}/g, '$1');
  s = s.replace(/\\(?:left|right|displaystyle|textstyle)\b/g, '');
  s = s.replace(/\\[,;! ]/g, ' ');
  s = s.replace(/\\cdot|\\times/g, '*');
  s = s.replace(/\\div/g, '/');
  s = s.replace(/−|–|—/g, '-');
  s = s.replace(/×/g, '*');
  s = s.replace(/÷/g, '/');
  s = replaceLatexFractions(s);
  s = s.replace(/\$+/g, '');
  s = s.replace(/\s+/g, ' ').trim().toLowerCase();
  return s;
}

function unwrapParens(str) {
  let s = str.trim();
  while (s.startsWith('(') && s.endsWith(')')) {
    let depth = 0;
    let balanced = true;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '(') depth++;
      else if (s[i] === ')') depth--;
      if (depth === 0 && i < s.length - 1) {
        balanced = false;
        break;
      }
    }
    if (balanced) s = s.slice(1, -1).trim();
    else break;
  }
  return s;
}

function parseDecimal(str) {
  const m = str.match(/^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))$/);
  if (!m) return null;
  const sign = m[1] === '-' ? -1n : 1n;
  const intPart = m[2] || '0';
  const fracPart = m[3] || m[4] || '';
  const digits = intPart + fracPart;
  const den = 10n ** BigInt(fracPart.length);
  return reduceRational(sign * BigInt(digits), den);
}

/**
 * Parses an integer, decimal, fraction, or mixed number into an exact reduced
 * rational `{ num: BigInt, den: BigInt }`, or `null` if not a simple rational.
 */
export function parseRational(raw) {
  const cleaned = unwrapParens(cleanLatexText(raw));
  if (!cleaned) return null;

  // Mixed number: e.g. "1 1/2" or "-2 3/4"
  const mixed = cleaned.match(/^([+-]?\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed) {
    const whole = BigInt(mixed[1]);
    const num = BigInt(mixed[2]);
    const den = BigInt(mixed[3]);
    if (den === 0n) return null;
    const sign = whole < 0n || mixed[1].startsWith('-') ? -1n : 1n;
    const absWhole = whole < 0n ? -whole : whole;
    return reduceRational(sign * (absWhole * den + num), den);
  }

  // Fraction: e.g. "1/2", "(1)/(2)", "-3/4"
  const slashIdx = cleaned.indexOf('/');
  if (slashIdx !== -1 && cleaned.indexOf('/', slashIdx + 1) === -1) {
    const left = unwrapParens(cleaned.slice(0, slashIdx).trim());
    const right = unwrapParens(cleaned.slice(slashIdx + 1).trim());
    const numR = parseDecimal(left);
    const denR = parseDecimal(right);
    if (numR && denR && denR.num !== 0n) {
      return reduceRational(numR.num * denR.den, numR.den * denR.num);
    }
    return null;
  }

  return parseDecimal(cleaned);
}

/**
 * Normalises an answer string for comparison.
 * Exact rationals are reduced to canonical `"p/q"` (or `"p"` when denominator is 1).
 */
export function normaliseAnswer(raw) {
  const cleaned = cleanLatexText(raw);
  if (!cleaned) return '';
  const rational = parseRational(cleaned);
  if (rational) {
    return rational.den === 1n ? rational.num.toString() : `${rational.num}/${rational.den}`;
  }
  return unwrapParens(cleaned).replace(/\s*=\s*/g, '=').replace(/\s*,\s*/g, ',').replace(/\s+/g, ' ');
}

/**
 * Returns true when two answers match after rational-aware LaTeX normalisation.
 */
export function answersMatch(a, b) {
  if (a === null || a === undefined || b === null || b === undefined) return false;
  const na = normaliseAnswer(a);
  const nb = normaliseAnswer(b);
  if (!na || !nb) return false;
  return na === nb;
}

function stripTrailingPunctuation(s) {
  return s.replace(/[.,;!?]+$/g, '').trim();
}

function dropLeadingSingleVarEquals(s) {
  // Drop leading "x = " (single letter variable) when the variable does not appear on the RHS
  const m = s.match(/^([a-z])\s*=\s*(.+)$/);
  if (!m) return s;
  const [, variable, rhs] = m;
  const varRegex = new RegExp(`\\b${variable}\\b`, 'i');
  if (varRegex.test(rhs)) return s;
  return rhs.trim();
}

/**
 * Checks whether two answers are equivalent:
 * 1. Exact rational/numeric equivalence first (e.g. 0.5 == 1/2 == \frac{1}{2}).
 * 2. Otherwise normalised string equality: lowercase, strip spaces & trailing
 *    punctuation, unify minus signs, drop leading "x =" when it is the only variable.
 */
export function answersEquivalent(a, b) {
  if (a === null || a === undefined || b === null || b === undefined) return false;

  const cleanA = stripTrailingPunctuation(cleanLatexText(a));
  const cleanB = stripTrailingPunctuation(cleanLatexText(b));
  if (!cleanA || !cleanB) return false;

  const rhsA = dropLeadingSingleVarEquals(cleanA);
  const rhsB = dropLeadingSingleVarEquals(cleanB);

  // 1. Numeric/rational equivalence first
  const rA = parseRational(rhsA);
  const rB = parseRational(rhsB);
  if (rA && rB) {
    return rA.num * rB.den === rB.num * rA.den;
  }

  // 2. Normalised string equality (strip all spaces & trailing punctuation)
  const strA = rhsA.replace(/\s+/g, '').replace(/[.,;!?]+$/g, '');
  const strB = rhsB.replace(/\s+/g, '').replace(/[.,;!?]+$/g, '');
  return strA.length > 0 && strA === strB;
}
