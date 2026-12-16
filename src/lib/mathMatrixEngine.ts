export interface MatrixAnalysis {
  matrixA: number[][];
  matrixB?: number[][];
  rows: number;
  cols: number;
  determinant: number;
  trace: number;
  eigenvalues: string[];
  isSymmetric: boolean;
  isUnitary: boolean;
  inverse: number[][] | null;
  product: number[][] | null;
  commutator: number[][] | null;
}

interface Token {
  type: 'number' | 'ident' | 'op' | 'lparen' | 'rparen' | 'comma';
  value: string;
}

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  phi: (1 + Math.sqrt(5)) / 2,
  tau: Math.PI * 2,
  sqrt2: Math.SQRT2,
  hbar: 1.054571817e-34,
  c: 299792458,
};

function factorial(n: number): number {
  if (!Number.isFinite(n) || n < 0 || n > 170) return Number.NaN;
  const k = Math.round(n);
  if (Math.abs(n - k) > 1e-9) return Number.NaN;
  let acc = 1;
  for (let i = 2; i <= k; i++) acc *= i;
  return acc;
}

const FUNCTIONS: Record<string, (arg: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  ln: Math.log,
  log: Math.log10,
  log10: Math.log10,
  log2: Math.log2,
  exp: Math.exp,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  fact: factorial,
};

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = expr.replace(/\*\*/g, '^').replace(/π/g, 'pi').trim();

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = '';
      while (i < s.length && /[0-9.]/.test(s[i])) {
        num += s[i++];
      }
      if (i < s.length && (s[i] === 'e' || s[i] === 'E') && /[0-9+-]/.test(s[i + 1] ?? '')) {
        num += s[i++];
        if (s[i] === '+' || s[i] === '-') num += s[i++];
        while (i < s.length && /[0-9]/.test(s[i])) num += s[i++];
      }
      tokens.push({ type: 'number', value: num });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) {
        id += s[i++];
      }
      tokens.push({ type: 'ident', value: id.toLowerCase() });
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen', value: ch });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ch });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', value: ch });
      i++;
      continue;
    }
    throw new Error(`Unsupported character "${ch}" in expression.`);
  }

  // Insert implicit multiplication (e.g., 2x, 3pi, 2(x+1), (x+1)(x-1), x sin(x))
  const expanded: Token[] = [];
  for (let idx = 0; idx < tokens.length; idx++) {
    const cur = tokens[idx];
    const prev = expanded[expanded.length - 1];
    if (prev) {
      const prevIsVal =
        prev.type === 'number' ||
        prev.type === 'rparen' ||
        (prev.type === 'ident' && !(prev.value in FUNCTIONS));
      const curStartsVal = cur.type === 'ident' || cur.type === 'lparen' || cur.type === 'number';
      if (prevIsVal && curStartsVal) {
        expanded.push({ type: 'op', value: '*' });
      }
    }
    expanded.push(cur);
  }
  return expanded;
}

/**
 * Safe recursive-descent math expression evaluator (no eval / Function).
 */
export function evaluateMathExpression(expr: string, xValue = 0): number {
  const tokens = tokenize(expr);
  if (tokens.length === 0) {
    throw new Error('Expression is empty.');
  }
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseAddSub(): number {
    let left = parseMulDiv();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMulDiv(): number {
    let left = parseUnary();
    while (peek()?.type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parseUnary();
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePower();
  }

  function parsePower(): number {
    const base = parsePrimary();
    if (peek()?.type === 'op' && peek().value === '^') {
      consume();
      const exponent = parseUnary();
      return Math.pow(base, exponent);
    }
    return base;
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression.');

    if (tok.type === 'number') {
      consume();
      const val = Number(tok.value);
      if (!Number.isFinite(val)) throw new Error(`Invalid number: ${tok.value}`);
      return val;
    }

    if (tok.type === 'ident') {
      consume();
      if (tok.value === 'x' || tok.value === 't') {
        return xValue;
      }
      if (tok.value in CONSTANTS) {
        return CONSTANTS[tok.value];
      }
      if (tok.value in FUNCTIONS) {
        if (peek()?.type !== 'lparen') {
          throw new Error(`Expected "(" after function ${tok.value}`);
        }
        consume();
        const arg = parseAddSub();
        if (peek()?.type !== 'rparen') {
          throw new Error(`Missing closing ")" for ${tok.value}`);
        }
        consume();
        return FUNCTIONS[tok.value](arg);
      }
      throw new Error(`Unknown identifier "${tok.value}"`);
    }

    if (tok.type === 'lparen') {
      consume();
      const val = parseAddSub();
      if (peek()?.type !== 'rparen') {
        throw new Error('Unmatched opening parenthesis "(".');
      }
      consume();
      return val;
    }

    throw new Error(`Unexpected token "${tok.value}"`);
  }

  const result = parseAddSub();
  if (pos < tokens.length) {
    throw new Error(`Unexpected trailing token "${tokens[pos].value}"`);
  }
  return result;
}

export function computeNumericalDerivative(expr: string, x0: number): number {
  if (!Number.isFinite(x0)) {
    throw new Error('Evaluation point x0 must be finite.');
  }
  const h = 1e-4;
  const f = (x: number) => evaluateMathExpression(expr, x);
  // 5-point stencil O(h^4)
  const deriv = (-f(x0 + 2 * h) + 8 * f(x0 + h) - 8 * f(x0 - h) + f(x0 - 2 * h)) / (12 * h);
  return Math.abs(deriv) < 1e-11 ? 0 : deriv;
}

export function computeDefiniteIntegral(expr: string, a: number, b: number, steps = 200): number {
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    throw new Error('Integral bounds must be finite numbers.');
  }
  if (a === b) return 0;
  const safeSteps = Math.max(2, Math.floor(Number.isFinite(steps) ? steps : 200));
  const n = safeSteps % 2 === 0 ? safeSteps : safeSteps + 1;
  const h = (b - a) / n;
  const f = (x: number) => evaluateMathExpression(expr, x);
  let sum = f(a) + f(b);
  for (let i = 1; i < n; i++) {
    const val = f(a + i * h);
    if (!Number.isFinite(val)) continue;
    sum += (i % 2 === 0 ? 2 : 4) * val;
  }
  const result = (h / 3) * sum;
  return Math.abs(result) < 1e-11 ? 0 : result;
}

export function sampleFunctionPlot(
  expr: string,
  xMin = -6,
  xMax = 6,
  sampleCount = 96
): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  const count = Math.max(16, Math.min(200, sampleCount));
  const step = (xMax - xMin) / (count - 1);
  for (let i = 0; i < count; i++) {
    const x = xMin + i * step;
    try {
      const y = evaluateMathExpression(expr, x);
      if (Number.isFinite(y) && Math.abs(y) < 1e6) {
        points.push({ x, y });
      }
    } catch {
      // skip singularities
    }
  }
  return points;
}

export function multiplyMatrices(A: number[][], B: number[][]): number[][] | null {
  if (A.length === 0 || B.length === 0 || A[0].length !== B.length) return null;
  const rows = A.length;
  const cols = B[0].length;
  const inner = B.length;
  const out: number[][] = Array.from({ length: rows }, () => Array(cols).fill(0));
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      let s = 0;
      for (let k = 0; k < inner; k++) {
        s += A[i][k] * B[k][j];
      }
      out[i][j] = Math.abs(s) < 1e-11 ? 0 : s;
    }
  }
  return out;
}

export function computeDeterminant(matrix: number[][]): number {
  const n = matrix.length;
  if (n === 0 || matrix.some((row) => row.length !== n)) {
    throw new Error('Determinant requires a square matrix.');
  }
  if (n === 1) return matrix[0][0];
  if (n === 2) return matrix[0][0] * matrix[1][1] - matrix[0][1] * matrix[1][0];
  if (n === 3) {
    const [[a, b, c], [d, e, f], [g, h, i]] = matrix;
    return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  }
  // Gaussian elimination with partial pivoting
  const M = matrix.map((r) => r.slice());
  let det = 1;
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(M[r][i]) > Math.abs(M[pivot][i])) pivot = r;
    }
    if (Math.abs(M[pivot][i]) < 1e-12) return 0;
    if (pivot !== i) {
      const tmp = M[i];
      M[i] = M[pivot];
      M[pivot] = tmp;
      det = -det;
    }
    det *= M[i][i];
    for (let r = i + 1; r < n; r++) {
      const factor = M[r][i] / M[i][i];
      for (let c = i + 1; c < n; c++) {
        M[r][c] -= factor * M[i][c];
      }
    }
  }
  return Math.abs(det) < 1e-11 ? 0 : det;
}

export function computeMatrixInverse(matrix: number[][]): number[][] | null {
  const n = matrix.length;
  if (n === 0 || matrix.some((row) => row.length !== n)) return null;
  const det = computeDeterminant(matrix);
  if (Math.abs(det) < 1e-10) return null;

  // Gauss-Jordan elimination
  const aug = matrix.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(aug[r][i]) > Math.abs(aug[pivot][i])) pivot = r;
    }
    if (Math.abs(aug[pivot][i]) < 1e-12) return null;
    if (pivot !== i) {
      const tmp = aug[i];
      aug[i] = aug[pivot];
      aug[pivot] = tmp;
    }
    const diag = aug[i][i];
    for (let c = 0; c < 2 * n; c++) aug[i][c] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const factor = aug[r][i];
      for (let c = 0; c < 2 * n; c++) aug[r][c] -= factor * aug[i][c];
    }
  }

  return aug.map((row) =>
    row.slice(n).map((v) => (Math.abs(v) < 1e-10 ? 0 : Number(v.toFixed(6))))
  );
}

function formatNum(v: number): string {
  const clean = Math.abs(v) < 1e-9 ? 0 : v;
  return Number.isInteger(clean) ? String(clean) : clean.toFixed(4).replace(/\.?0+$/, '');
}

function computeEigenvaluesFormatted(matrix: number[][]): string[] {
  const n = matrix.length;
  if (n === 1) return [formatNum(matrix[0][0])];
  if (n === 2) {
    const tr = matrix[0][0] + matrix[1][1];
    const det = matrix[0][0] * matrix[1][1] - matrix[0][1] * matrix[1][0];
    const disc = tr * tr - 4 * det;
    if (disc >= -1e-10) {
      const root = Math.sqrt(Math.max(0, disc));
      const l1 = (tr + root) / 2;
      const l2 = (tr - root) / 2;
      return [formatNum(l1), formatNum(l2)];
    }
    const re = tr / 2;
    const im = Math.sqrt(-disc) / 2;
    return [`${formatNum(re)} + ${formatNum(im)}i`, `${formatNum(re)} - ${formatNum(im)}i`];
  }

  // Symmetric 3x3+ or general real QR iteration
  let A = matrix.map((r) => r.slice());
  for (let iter = 0; iter < 120; iter++) {
    // Gram-Schmidt QR decomposition
    const Q: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
    const R: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
    for (let j = 0; j < n; j++) {
      const v = A.map((row) => row[j]);
      for (let i = 0; i < j; i++) {
        let dot = 0;
        for (let k = 0; k < n; k++) dot += Q[k][i] * v[k];
        R[i][j] = dot;
        for (let k = 0; k < n; k++) v[k] -= dot * Q[k][i];
      }
      const norm = Math.sqrt(v.reduce((acc, val) => acc + val * val, 0));
      if (norm < 1e-12) break;
      R[j][j] = norm;
      for (let k = 0; k < n; k++) Q[k][j] = v[k] / norm;
    }
    const next = multiplyMatrices(R, Q);
    if (!next) break;
    A = next;
  }

  let maxSubDiag = 0;
  for (let i = 1; i < n; i++) {
    for (let j = 0; j < i; j++) {
      maxSubDiag = Math.max(maxSubDiag, Math.abs(A[i][j]));
    }
  }
  if (maxSubDiag > 1e-2) {
    return [`≈ ${formatNum(A[0][0])} (complex/quasi-triangular block)`];
  }

  return Array.from({ length: n }, (_, i) => formatNum(A[i][i]));
}

export function analyzeMatrix(matrixA: number[][], matrixB?: number[][]): MatrixAnalysis {
  const n = matrixA.length;
  if (n === 0 || n > 6 || matrixA.some((row) => row.length !== n)) {
    throw new Error('Matrix must be a non-empty square matrix (up to 6x6).');
  }

  const determinant = computeDeterminant(matrixA);
  const trace = matrixA.reduce((acc, row, i) => acc + row[i], 0);
  const inverse = computeMatrixInverse(matrixA);
  const eigenvalues = computeEigenvaluesFormatted(matrixA);

  let isSymmetric = true;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (Math.abs(matrixA[i][j] - matrixA[j][i]) > 1e-6) {
        isSymmetric = false;
      }
    }
  }

  const transpose = matrixA[0].map((_, j) => matrixA.map((row) => row[j]));
  const ata = multiplyMatrices(transpose, matrixA);
  let isUnitary = Boolean(ata);
  if (ata) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const expected = i === j ? 1 : 0;
        if (Math.abs(ata[i][j] - expected) > 1e-5) isUnitary = false;
      }
    }
  }

  let product: number[][] | null = null;
  let commutator: number[][] | null = null;
  if (matrixB && matrixB.length === n && matrixB.every((r) => r.length === n)) {
    const ab = multiplyMatrices(matrixA, matrixB);
    const ba = multiplyMatrices(matrixB, matrixA);
    product = ab;
    if (ab && ba) {
      commutator = ab.map((row, i) =>
        row.map((val, j) => {
          const d = val - ba[i][j];
          return Math.abs(d) < 1e-10 ? 0 : Number(d.toFixed(6));
        })
      );
    }
  }

  return {
    matrixA,
    matrixB,
    rows: n,
    cols: n,
    determinant: Math.abs(determinant) < 1e-10 ? 0 : Number(determinant.toFixed(6)),
    trace: Math.abs(trace) < 1e-10 ? 0 : Number(trace.toFixed(6)),
    eigenvalues,
    isSymmetric,
    isUnitary,
    inverse,
    product,
    commutator,
  };
}

export function extractMatricesFromText(text: string): number[][][] {
  const matches = text.match(/\[\s*\[[\s\S]*?\]\s*\]/g);
  if (!matches) return [];
  const matrices: number[][][] = [];
  for (const raw of matches) {
    try {
      const parsed = JSON.parse(raw);
      if (
        Array.isArray(parsed) &&
        parsed.length > 0 &&
        parsed.every(
          (r: unknown) =>
            Array.isArray(r) &&
            r.length === parsed.length &&
            r.every((v: unknown) => typeof v === 'number' && Number.isFinite(v))
        )
      ) {
        matrices.push(parsed as number[][]);
      }
    } catch {
      // ignore invalid bracket groups
    }
  }
  return matrices;
}

export interface QuadraticSolution {
  a: number;
  b: number;
  c: number;
  discriminant: number;
  roots: string[];
  vertex: { x: number; y: number };
}

export function solveQuadraticEquation(a: number, b: number, c: number): QuadraticSolution {
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) < 1e-12) {
      throw new Error('Degenerate equation: both a and b are zero.');
    }
    const r = -c / b;
    return {
      a,
      b,
      c,
      discriminant: 0,
      roots: [formatNum(r)],
      vertex: { x: r, y: 0 },
    };
  }
  const disc = b * b - 4 * a * c;
  const vx = -b / (2 * a);
  const vy = a * vx * vx + b * vx + c;
  let roots: string[];
  if (disc > 1e-10) {
    const sq = Math.sqrt(disc);
    roots = [formatNum((-b + sq) / (2 * a)), formatNum((-b - sq) / (2 * a))];
  } else if (Math.abs(disc) <= 1e-10) {
    roots = [formatNum(vx)];
  } else {
    const im = Math.sqrt(-disc) / (2 * Math.abs(a));
    roots = [`${formatNum(vx)} + ${formatNum(im)}i`, `${formatNum(vx)} - ${formatNum(im)}i`];
  }
  return {
    a,
    b,
    c,
    discriminant: Number(disc.toFixed(6)),
    roots,
    vertex: { x: Number(vx.toFixed(6)), y: Number(vy.toFixed(6)) },
  };
}

export interface NumberSeriesPrediction {
  patternType: string;
  rule: string;
  nextTerms: number[];
}

/**
 * Deterministic QALR Number Series analyzer: detects arithmetic, geometric,
 * Fibonacci-like, alternating, and up to 3rd-order polynomial finite-difference progressions.
 */
export function predictNumberSeries(terms: number[]): NumberSeriesPrediction | null {
  if (terms.length < 3) return null;

  // 1. Check geometric ratio (all non-zero)
  if (terms.every((t) => Math.abs(t) > 1e-9)) {
    const ratio = terms[1] / terms[0];
    const isGeom = terms.every((t, i) => i === 0 || Math.abs(t / terms[i - 1] - ratio) < 1e-6);
    if (isGeom && Math.abs(ratio - 1) > 1e-6) {
      const last = terms[terms.length - 1];
      const next1 = Number((last * ratio).toFixed(6));
      const next2 = Number((next1 * ratio).toFixed(6));
      return {
        patternType: 'Geometric Progression (GP)',
        rule: `a_n = a_{n-1} × ${formatNum(ratio)}`,
        nextTerms: [next1, next2],
      };
    }
  }

  // 2. Check Fibonacci-like recurrence a_n = a_{n-1} + a_{n-2}
  if (terms.length >= 4) {
    const isFib = terms.slice(2).every((t, i) => Math.abs(t - (terms[i] + terms[i + 1])) < 1e-6);
    if (isFib) {
      const n1 = terms[terms.length - 1] + terms[terms.length - 2];
      const n2 = n1 + terms[terms.length - 1];
      return {
        patternType: 'Fibonacci Recurrence',
        rule: 'a_n = a_{n-1} + a_{n-2}',
        nextTerms: [Number(n1.toFixed(6)), Number(n2.toFixed(6))],
      };
    }
  }

  // 3. Finite-difference table (order 1 = AP, order 2 = quadratic, order 3 = cubic)
  const diffs: number[][] = [terms.slice()];
  const maxOrder = Math.min(3, terms.length - 2);
  for (let order = 1; order <= maxOrder; order++) {
    const prev = diffs[order - 1];
    const curr: number[] = [];
    for (let i = 1; i < prev.length; i++) {
      curr.push(Number((prev[i] - prev[i - 1]).toFixed(6)));
    }
    diffs.push(curr);
    const first = curr[0];
    if (curr.length >= 2 && curr.every((v) => Math.abs(v - first) < 1e-6)) {
      // Extrapolate 2 next terms up the difference pyramid
      const ext = diffs.map((row) => row.slice());
      for (let step = 0; step < 2; step++) {
        ext[order].push(first);
        for (let lvl = order - 1; lvl >= 0; lvl--) {
          const base = ext[lvl][ext[lvl].length - 1];
          const delta = ext[lvl + 1][ext[lvl + 1].length - 1];
          ext[lvl].push(Number((base + delta).toFixed(6)));
        }
      }
      const label =
        order === 1
          ? 'Arithmetic Progression (AP)'
          : order === 2
            ? 'Quadratic Difference Series (2nd-order)'
            : 'Cubic Difference Series (3rd-order)';
      return {
        patternType: label,
        rule: `Constant ${order === 1 ? '1st' : order === 2 ? '2nd' : '3rd'} difference Δ = ${formatNum(first)}`,
        nextTerms: ext[0].slice(terms.length),
      };
    }
  }

  return null;
}

export function computeFactorial(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > 170) {
    throw new Error('Factorial requires an integer n with 0 <= n <= 170.');
  }
  let acc = 1;
  for (let i = 2; i <= n; i++) acc *= i;
  return acc;
}

export function computePermutation(n: number, r: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0 || r > n) {
    throw new Error('Invalid permutation bounds: require integers 0 <= r <= n.');
  }
  let acc = 1;
  for (let i = 0; i < r; i++) acc *= n - i;
  return acc;
}

export function computeCombination(n: number, r: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0 || r > n) {
    throw new Error('Invalid combination bounds: require integers 0 <= r <= n.');
  }
  const k = Math.min(r, n - r);
  let acc = 1;
  for (let i = 1; i <= k; i++) {
    acc = (acc * (n - k + i)) / i;
  }
  return Math.round(acc);
}

export function computeGcdLcm(a: number, b: number): { gcd: number; lcm: number } {
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    throw new Error('GCD/LCM inputs must be finite numbers.');
  }
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  const origX = x;
  const origY = y;
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  const gcd = x || 1;
  const lcm = origX === 0 || origY === 0 ? 0 : Math.abs((origX / gcd) * origY);
  return { gcd, lcm };
}

export function factorizeInteger(n: number): number[] {
  if (!Number.isFinite(n)) {
    throw new Error('Factorization input must be a finite integer.');
  }
  let rem = Math.abs(Math.trunc(n));
  if (rem < 2) return [rem];
  const factors: number[] = [];
  let d = 2;
  while (d * d <= rem && d <= 1_000_000) {
    while (rem % d === 0) {
      factors.push(d);
      rem = Math.floor(rem / d);
    }
    d += d === 2 ? 1 : 2;
  }
  if (rem > 1) factors.push(rem);
  return factors;
}

export interface PropositionalLogicAnalysis {
  formula: string;
  variables: string[];
  classification: 'tautology' | 'contradiction' | 'contingency';
  trueRows: number;
  totalRows: number;
  truthTable: { assignment: Record<string, boolean>; value: boolean }[];
  comparedWith?: string;
  isEquivalent?: boolean;
  counterexample?: Record<string, boolean> | null;
}

interface LogicToken {
  type: 'var' | 'const' | 'not' | 'and' | 'or' | 'xor' | 'implies' | 'iff' | 'lparen' | 'rparen';
  value: string;
}

function tokenizeLogicFormula(formula: string): LogicToken[] {
  const s = formula
    .replace(/<->|<=>|⇔|↔|\biff\b/gi, ' ⇔ ')
    .replace(/->|=>|⇒|→|\bimplies\b/gi, ' ⇒ ')
    .replace(/&&|∧|&|\band\b/gi, ' & ')
    .replace(/\|\||∨|\||\bor\b/gi, ' | ')
    .replace(/⊕|\bxor\b|\^/gi, ' ^ ')
    .replace(/¬|~|!|\bnot\b/gi, ' ! ')
    .trim();

  const tokens: LogicToken[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen', value: '(' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ')' });
      i++;
      continue;
    }
    if (ch === '⇔') {
      tokens.push({ type: 'iff', value: '<=>' });
      i++;
      continue;
    }
    if (ch === '⇒') {
      tokens.push({ type: 'implies', value: '=>' });
      i++;
      continue;
    }
    if (ch === '!') {
      tokens.push({ type: 'not', value: '!' });
      i++;
      continue;
    }
    if (ch === '&') {
      tokens.push({ type: 'and', value: '&' });
      i++;
      continue;
    }
    if (ch === '|') {
      tokens.push({ type: 'or', value: '|' });
      i++;
      continue;
    }
    if (ch === '^') {
      tokens.push({ type: 'xor', value: '^' });
      i++;
      continue;
    }
    if (/[a-zA-Z0-9_]/.test(ch)) {
      let ident = '';
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) {
        ident += s[i++];
      }
      const upper = ident.toUpperCase();
      if (upper === 'TRUE' || upper === '1' || upper === 'T') {
        tokens.push({ type: 'const', value: '1' });
      } else if (upper === 'FALSE' || upper === '0' || upper === 'F') {
        tokens.push({ type: 'const', value: '0' });
      } else {
        tokens.push({ type: 'var', value: upper });
      }
      continue;
    }
    throw new Error(`Unsupported logic symbol "${ch}".`);
  }
  return tokens;
}

function evaluateLogicTokens(tokens: LogicToken[], env: Record<string, boolean>): boolean {
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseIff(): boolean {
    let left = parseImplies();
    while (peek()?.type === 'iff') {
      consume();
      const right = parseImplies();
      left = left === right;
    }
    return left;
  }

  function parseImplies(): boolean {
    const left = parseOr();
    if (peek()?.type === 'implies') {
      consume();
      const right = parseImplies(); // right-associative
      return !left || right;
    }
    return left;
  }

  function parseOr(): boolean {
    let left = parseXor();
    while (peek()?.type === 'or') {
      consume();
      const right = parseXor();
      left = left || right;
    }
    return left;
  }

  function parseXor(): boolean {
    let left = parseAnd();
    while (peek()?.type === 'xor') {
      consume();
      const right = parseAnd();
      left = left !== right;
    }
    return left;
  }

  function parseAnd(): boolean {
    let left = parseNot();
    while (peek()?.type === 'and') {
      consume();
      const right = parseNot();
      left = left && right;
    }
    return left;
  }

  function parseNot(): boolean {
    if (peek()?.type === 'not') {
      consume();
      return !parseNot();
    }
    return parseAtom();
  }

  function parseAtom(): boolean {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of logic formula.');
    if (tok.type === 'const') {
      consume();
      return tok.value === '1';
    }
    if (tok.type === 'var') {
      consume();
      return Boolean(env[tok.value]);
    }
    if (tok.type === 'lparen') {
      consume();
      const val = parseIff();
      if (peek()?.type !== 'rparen') {
        throw new Error('Missing closing parenthesis ")" in logic formula.');
      }
      consume();
      return val;
    }
    throw new Error(`Unexpected logic token "${tok.value}".`);
  }

  const result = parseIff();
  if (pos < tokens.length) {
    throw new Error(`Unexpected trailing logic token "${tokens[pos].value}".`);
  }
  return result;
}

/**
 * Deterministic propositional logic truth-table & logical-equivalence analyzer.
 * Supports up to 6 variables (64 truth-table rows) safely without eval().
 */
export function analyzePropositionalLogic(
  formula: string,
  compareWith?: string
): PropositionalLogicAnalysis {
  const tokensA = tokenizeLogicFormula(formula);
  if (tokensA.length === 0) throw new Error('Logic formula is empty.');
  const tokensB = compareWith && compareWith.trim() ? tokenizeLogicFormula(compareWith) : null;

  const varSet = new Set<string>();
  for (const t of tokensA) {
    if (t.type === 'var') varSet.add(t.value);
  }
  if (tokensB) {
    for (const t of tokensB) {
      if (t.type === 'var') varSet.add(t.value);
    }
  }

  const variables = Array.from(varSet).sort();
  if (variables.length > 6) {
    throw new Error('Truth-table verifier supports up to 6 distinct propositional variables.');
  }

  const totalRows = 1 << variables.length;
  const truthTable: { assignment: Record<string, boolean>; value: boolean }[] = [];
  let trueRows = 0;
  let isEquivalent = tokensB ? true : undefined;
  let counterexample: Record<string, boolean> | null | undefined = tokensB ? null : undefined;

  for (let mask = 0; mask < totalRows; mask++) {
    const assignment: Record<string, boolean> = {};
    for (let i = 0; i < variables.length; i++) {
      // Standard truth-table order: T before F
      const bit = (mask >> (variables.length - 1 - i)) & 1;
      assignment[variables[i]] = bit === 0;
    }
    const valA = evaluateLogicTokens(tokensA, assignment);
    if (valA) trueRows++;
    truthTable.push({ assignment, value: valA });

    if (tokensB) {
      const valB = evaluateLogicTokens(tokensB, assignment);
      if (valA !== valB && isEquivalent) {
        isEquivalent = false;
        counterexample = assignment;
      }
    }
  }

  const classification: 'tautology' | 'contradiction' | 'contingency' =
    trueRows === totalRows ? 'tautology' : trueRows === 0 ? 'contradiction' : 'contingency';

  return {
    formula: formula.trim(),
    variables,
    classification,
    trueRows,
    totalRows,
    truthTable,
    ...(compareWith && compareWith.trim()
      ? { comparedWith: compareWith.trim(), isEquivalent, counterexample }
      : {}),
  };
}

export interface BayesResult {
  priorA: number;
  likelihoodBGivenA: number;
  falsePositiveBGivenNotA: number;
  evidenceB: number;
  posteriorAGivenB: number;
  posteriorNotAGivenB: number;
}

export function computeBayesTheorem(
  priorA: number,
  likelihoodBGivenA: number,
  falsePositiveBGivenNotA: number
): BayesResult {
  if (
    !Number.isFinite(priorA) ||
    !Number.isFinite(likelihoodBGivenA) ||
    !Number.isFinite(falsePositiveBGivenNotA) ||
    priorA < 0 ||
    priorA > 1 ||
    likelihoodBGivenA < 0 ||
    likelihoodBGivenA > 1 ||
    falsePositiveBGivenNotA < 0 ||
    falsePositiveBGivenNotA > 1
  ) {
    throw new Error('All Bayes probabilities must be finite numbers in [0, 1].');
  }
  const evidenceB = likelihoodBGivenA * priorA + falsePositiveBGivenNotA * (1 - priorA);
  if (evidenceB <= 0) {
    throw new Error('Total evidence P(B) is zero; posterior P(A|B) is undefined.');
  }
  const posteriorAGivenB = (likelihoodBGivenA * priorA) / evidenceB;
  return {
    priorA,
    likelihoodBGivenA,
    falsePositiveBGivenNotA,
    evidenceB: Number(evidenceB.toFixed(8)),
    posteriorAGivenB: Number(posteriorAGivenB.toFixed(8)),
    posteriorNotAGivenB: Number((1 - posteriorAGivenB).toFixed(8)),
  };
}

export function computeModularPow(base: number, exponent: number, modulus: number): string {
  if (!Number.isInteger(base) || !Number.isInteger(exponent) || !Number.isInteger(modulus)) {
    throw new Error('Base, exponent, and modulus must be finite integers.');
  }
  const m = BigInt(modulus);
  if (m <= 0n) throw new Error('Modulus must be a positive integer.');
  if (exponent < 0) throw new Error('Exponent must be a non-negative integer.');
  let b = ((BigInt(base) % m) + m) % m;
  let e = BigInt(exponent);
  let res = 1n % m;
  while (e > 0n) {
    if ((e & 1n) === 1n) {
      res = (res * b) % m;
    }
    b = (b * b) % m;
    e >>= 1n;
  }
  return res.toString();
}


