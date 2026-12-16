import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeMatrix,
  analyzePropositionalLogic,
  computeBayesTheorem,
  computeCombination,
  computeDefiniteIntegral,
  computeDeterminant,
  computeFactorial,
  computeGcdLcm,
  computeMatrixInverse,
  computeModularPow,
  computeNumericalDerivative,
  computePermutation,
  evaluateMathExpression,
  extractMatricesFromText,
  factorizeInteger,
  predictNumberSeries,
  sampleFunctionPlot,
  solveQuadraticEquation,
} from './mathMatrixEngine';

test('Safe recursive-descent math parser handles functions, powers, constants, and implicit multiplication', () => {
  assert.ok(Math.abs(evaluateMathExpression('2x^2 + 3x - 5', 3) - 22) < 1e-9);
  assert.ok(Math.abs(evaluateMathExpression('sin(pi/2) + cos(0)', 0) - 2) < 1e-9);
  assert.ok(Math.abs(evaluateMathExpression('exp(0) + ln(e)', 0) - 2) < 1e-9);
  assert.ok(Math.abs(evaluateMathExpression('sin(x)^2', Math.PI / 4) - 0.5) < 1e-9);
});

test('5-point stencil derivative and composite Simpson definite integral are accurate', () => {
  const derivSin = computeNumericalDerivative('sin(x)', Math.PI / 3);
  assert.ok(Math.abs(derivSin - Math.cos(Math.PI / 3)) < 1e-7);

  const integralSinSq = computeDefiniteIntegral('sin(x)^2', 0, Math.PI, 240);
  assert.ok(Math.abs(integralSinSq - Math.PI / 2) < 1e-6);

  const plot = sampleFunctionPlot('x^2', -2, 2, 40);
  assert.equal(plot.length, 40);
  assert.ok(Math.abs(plot[0].y - 4) < 1e-9);
});

test('Matrix engine computes exact determinant, eigenvalues, inverse, and commutator', () => {
  const A = [
    [2, 1],
    [1, 2],
  ];
  const B = [
    [0, 1],
    [1, 0],
  ];
  assert.equal(computeDeterminant(A), 3);
  const inv = computeMatrixInverse(A);
  assert.ok(inv);
  assert.ok(Math.abs(inv[0][0] - 2 / 3) < 1e-6);

  const analysis = analyzeMatrix(A, B);
  assert.equal(analysis.determinant, 3);
  assert.equal(analysis.trace, 4);
  assert.equal(analysis.isSymmetric, true);
  assert.ok(analysis.eigenvalues.includes('3') && analysis.eigenvalues.includes('1'));
  // [A, B] = 0 because A = 2I + X commutes with B = X
  assert.deepEqual(analysis.commutator, [
    [0, 0],
    [0, 0],
  ]);

  const parsed = extractMatricesFromText('Analyze [[2, 1], [1, 2]] and [[0, 1], [1, 0]]');
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0], A);
  assert.deepEqual(parsed[1], B);
});

test('QALR deterministic solvers handle quadratics, number series, combinatorics, and number theory', () => {
  const quad = solveQuadraticEquation(1, -5, 6);
  assert.equal(quad.discriminant, 1);
  assert.deepEqual(quad.vertex, { x: 2.5, y: -0.25 });
  assert.ok(quad.roots.includes('3') && quad.roots.includes('2'));

  const quadSeries = predictNumberSeries([2, 6, 12, 20, 30]);
  assert.ok(quadSeries);
  assert.equal(quadSeries.nextTerms[0], 42);

  const geoSeries = predictNumberSeries([3, 9, 27, 81]);
  assert.ok(geoSeries);
  assert.equal(geoSeries.nextTerms[0], 243);

  assert.equal(computeFactorial(6), 720);
  assert.equal(computeCombination(10, 3), 120);
  assert.equal(computePermutation(5, 2), 20);

  const gl = computeGcdLcm(48, 18);
  assert.equal(gl.gcd, 6);
  assert.equal(gl.lcm, 144);
  assert.deepEqual(factorizeInteger(360), [2, 2, 2, 3, 3, 5]);
});

test('Propositional logic, Bayes theorem, and modular exponentiation verifiers are exact', () => {
  const contrapositive = analyzePropositionalLogic('(P -> Q) <-> (~Q -> ~P)');
  assert.equal(contrapositive.classification, 'tautology');
  assert.equal(contrapositive.trueRows, 4);

  const deMorgan = analyzePropositionalLogic('~(P & Q)', '(~P) | (~Q)');
  assert.equal(deMorgan.isEquivalent, true);
  assert.equal(deMorgan.counterexample, null);

  const invalid = analyzePropositionalLogic('P -> Q', 'Q -> P');
  assert.equal(invalid.isEquivalent, false);
  assert.ok(invalid.counterexample !== null);

  const bayes = computeBayesTheorem(0.01, 0.99, 0.05);
  assert.ok(Math.abs(bayes.posteriorAGivenB - 0.16666667) < 1e-6);

  assert.equal(computeModularPow(7, 4, 15), '1');
  assert.equal(computeModularPow(2, 10, 1000), '24');
});

test('Math & discrete solvers reject NaN, Infinity, and fractional bounds cleanly', () => {
  assert.throws(() => computeFactorial(Number.NaN));
  assert.throws(() => computeFactorial(4.5));
  assert.throws(() => computePermutation(Number.NaN, 2));
  assert.throws(() => computeCombination(10, Number.POSITIVE_INFINITY));
  assert.throws(() => computeCombination(10, 2.5));
  assert.throws(() => computeGcdLcm(Number.NaN, 12));
  assert.throws(() => factorizeInteger(Number.POSITIVE_INFINITY));
  assert.throws(() => computeBayesTheorem(Number.NaN, 0.9, 0.1));
  assert.throws(() => computeModularPow(Number.NaN, 2, 5));
  assert.throws(() => computeNumericalDerivative('x^2', Number.NaN));
  assert.equal(computeDefiniteIntegral('sin(x)', 2, 2), 0);
});
