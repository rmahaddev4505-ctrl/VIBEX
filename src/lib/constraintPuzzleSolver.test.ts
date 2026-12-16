import test from 'node:test';
import assert from 'node:assert/strict';
import {
  digitProduct,
  isPrime,
  smallestMultipleGreaterThan,
  solveConstraintPuzzle,
  stripInlineLatex,
} from './constraintPuzzleSolver';

test('stripInlineLatex cleans inline LaTeX delimiters around numbers', () => {
  assert.equal(
    stripInlineLatex('less than \\(100\\) and divided by \\(7\\), remainder is $4$.'),
    'less than 100 and divided by 7, remainder is 4.'
  );
});

test('number theory helpers verify primality, digit products, and smallest multiples', () => {
  assert.equal(isPrime(42), false);
  assert.equal(isPrime(47), true);
  assert.equal(isPrime(13), true);
  assert.equal(digitProduct(81), 8);
  assert.equal(smallestMultipleGreaterThan(11, 18), 22);
  assert.equal(smallestMultipleGreaterThan(11, 53), 55);
  assert.equal(smallestMultipleGreaterThan(11, 88), 99);
});

test('solveConstraintPuzzle proves the Aarav/Bhavna/Chirag/Diya puzzle has no valid solution', () => {
  const prompt = `Four friends—Aarav, Bhavna, Chirag, and Diya—each choose a distinct positive integer less than \\(100\\). They give the following clues about their numbers:
1. Aarav: "When my number is divided by \\(7\\), the remainder is \\(4\\). When divided by \\(5\\), the remainder is \\(3\\)."
2. Bhavna: "My number is the smallest multiple of \\(11\\) that is greater than Aarav's number."
3. Chirag: "My number is a prime number, and the sum of Aarav's, Bhavna's, and my numbers is \\(150\\)."
4. Diya: "The product of the digits of my number equals the difference between Bhavna's number and Chirag's number. Also, my number is greater than \\(50\\)."
What are the four numbers chosen by Aarav, Bhavna, Chirag, and Diya?`;

  const res = solveConstraintPuzzle(prompt);
  assert.ok(res);
  assert.equal(res.solved, true);
  assert.equal(res.isContradiction, true);
  assert.equal(res.solutions.length, 0);
  // Verifies all three CRT candidates (18, 53, 88) and the 42 / 13 contradictions are explained
  assert.match(res.markdown, /No valid solution exists/i);
  assert.match(res.markdown, /18.*53.*88/);
  assert.match(res.markdown, /42/);
  assert.match(res.markdown, /13/);
  // Also verifies closest valid single-number typo corrections (sum 149 and 151)
  assert.match(res.markdown, /149/);
  assert.match(res.markdown, /41/);
  assert.match(res.markdown, /72/);
  assert.match(res.markdown, /151/);
  assert.match(res.markdown, /43/);
  assert.match(res.markdown, /62/);
});

test('solveConstraintPuzzle finds exact unique solution when a valid solution exists', () => {
  const solvablePrompt = `Four friends—Aarav, Bhavna, Chirag, and Diya—each choose a distinct positive integer less than \\(100\\). They give the following clues about their numbers:
1. Aarav: "When my number is divided by \\(7\\), the remainder is \\(4\\). When divided by \\(5\\), the remainder is \\(3\\)."
2. Bhavna: "My number is the smallest multiple of \\(11\\) that is greater than Aarav's number."
3. Chirag: "My number is a prime number, and the sum of Aarav's, Bhavna's, and my numbers is \\(155\\)."
4. Diya: "The product of the digits of my number equals the difference between Bhavna's number and Chirag's number. Also, my number is greater than \\(50\\)."
What are the four numbers chosen by Aarav, Bhavna, Chirag, and Diya?`;

  const res = solveConstraintPuzzle(solvablePrompt);
  assert.ok(res);
  assert.equal(res.solved, true);
  assert.equal(res.isContradiction, false);
  assert.equal(res.solutions.length, 1);
  assert.deepEqual(res.solutions[0], {
    Aarav: 53,
    Bhavna: 55,
    Chirag: 47,
    Diya: 81,
  });
  const diyaRow = res.markdown.split('\n').find((line) => line.startsWith('| **Diya**'));
  assert.ok(diyaRow, 'Expected Diya row in verified solution table');
  assert.equal((diyaRow.match(/\|/g) ?? []).length, 4, 'Table row must not contain unescaped pipes inside cells');
  assert.match(diyaRow, /\\lvert.*Bhavna.*Chirag.*\\rvert/);
});

test('solveConstraintPuzzle handles single-variable Chinese Remainder Theorem queries', () => {
  const res = solveConstraintPuzzle(
    'Find a positive integer less than 100 that when divided by 7, the remainder is 4, and when divided by 5, the remainder is 3.'
  );
  assert.ok(res);
  assert.equal(res.isContradiction, false);
  assert.deepEqual(
    res.solutions.map((s) => s.x),
    [18, 53, 88]
  );
});

test('solveConstraintPuzzle handles Google AI Overview bold markdown, NBSP, and CRLF copy-paste', () => {
  const pasted = [
    'Four friends—Aarav, Bhavna, Chirag, and Diya—each choose a distinct positive integer less than\u00A0\\(100\\).',
    '1. **Aarav:** “When my number is divided by \\(7\\), the remainder is \\(4\\). When divided by \\(5\\), the remainder is \\(3\\).”',
    '2. **Bhavna:** “My number is the smallest multiple of \\(11\\) that is greater than Aarav’s number.”',
    '3. **Chirag:** “My number is a prime number, and the sum of Aarav’s, Bhavna’s, and my numbers is \\(150\\).”',
    '4. **Diya:** “The product of the digits of my number equals the difference between Bhavna’s number and Chirag’s number. Also, my number is greater than \\(50\\).”',
    'What are the four numbers chosen by Aarav, Bhavna, Chirag, and Diya?',
  ].join('\r\n');

  const res = solveConstraintPuzzle(pasted);
  assert.ok(res);
  assert.equal(res.isContradiction, true);
  assert.equal(res.solutions.length, 0);
});

test('solveConstraintPuzzle proves the Aman/Bina/Chetan finite-list puzzle is contradictory and shows closest valid answers', () => {
  const prompt = `Three friends—Aman, Bina, and Chetan—each choose a different number from the list: 4, 7, 10.
1. Aman: "My number is an odd number."
2. Bina: "My number is greater than Aman's number."
3. Chetan: "My number is not 4."
Which number did each friend choose?`;

  const res = solveConstraintPuzzle(prompt);
  assert.ok(res);
  assert.equal(res.solved, true);
  assert.equal(res.isContradiction, true);
  assert.equal(res.solutions.length, 0);
  assert.match(res.markdown, /No valid solution exists/i);
  assert.match(res.markdown, /Aman/);
  assert.match(res.markdown, /Bina/);
  assert.match(res.markdown, /Chetan/);
  assert.match(res.markdown, /Closest Valid Answer/i);
  assert.match(res.markdown, /\| \*\*7\*\* \| \*\*10\*\* \| \*\*4\*\* \|/);
});

test('solveConstraintPuzzle finds exact unique solution for solvable finite-list puzzles', () => {
  const prompt = `Three friends—Aman, Bina, and Chetan—each choose a different number from the list: 4, 7, 10.
1. Aman: "My number is an odd number."
2. Bina: "My number is greater than Aman's number."
3. Chetan: "My number is not 10."
Which number did each friend choose?`;

  const res = solveConstraintPuzzle(prompt);
  assert.ok(res);
  assert.equal(res.solved, true);
  assert.equal(res.isContradiction, false);
  assert.equal(res.solutions.length, 1);
  assert.deepEqual(res.solutions[0], { Aman: 7, Bina: 10, Chetan: 4 });
});

test('solveConstraintPuzzle returns null rather than dropping unsupported clue constraints', () => {
  const unsupportedMulti = `Three friends—Aman, Bina, and Chetan—each choose a positive integer less than 100.
1. Aman: "My number is prime."
2. Bina: "My number is the cube of an integer."
3. Chetan: "The ratio of my number to Aman's number is 3:2."
What are their numbers?`;
  assert.equal(solveConstraintPuzzle(unsupportedMulti), null);

  const unsupportedSingleCrt =
    'Find a positive integer less than 100 that leaves remainder 4 when divided by 7, remainder 3 when divided by 5, and the sum of its digits is 9.';
  assert.equal(solveConstraintPuzzle(unsupportedSingleCrt), null);
});

test('solveSingleVariableCrt respects parity constraints accurately', () => {
  const evenCrt = solveConstraintPuzzle(
    'Find a positive integer less than 100 that leaves remainder 4 when divided by 7, remainder 3 when divided by 5, and is even.'
  );
  assert.ok(evenCrt);
  assert.deepEqual(
    evenCrt.solutions.map((s) => s.x),
    [18, 88]
  );
});

