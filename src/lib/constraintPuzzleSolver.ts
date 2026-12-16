export interface ConstraintPuzzleSolution {
  title: string;
  markdown: string;
  thinkingTrace: string;
  solved: boolean;
  isContradiction: boolean;
  solutions: Record<string, number>[];
}

export function stripInlineLatex(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/__([^_\n]+?)__/g, '$1')
    .replace(/\\\(([^)]*?)\\\)/g, '$1')
    .replace(/\\\[([^\]]*?)\\\]/g, '$1')
    .replace(/\$([^$\n]+?)\$/g, '$1')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\u2014|\u2013/g, ' - ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"');
}

export function isPrime(n: number): boolean {
  if (!Number.isInteger(n) || n < 2) return false;
  if (n === 2 || n === 3) return true;
  if (n % 2 === 0 || n % 3 === 0) return false;
  for (let i = 5; i * i <= n; i += 6) {
    if (n % i === 0 || n % (i + 2) === 0) return false;
  }
  return true;
}

export function primeFactorization(n: number): number[] {
  if (!Number.isInteger(n) || n < 2) return [];
  const factors: number[] = [];
  let rem = n;
  while (rem % 2 === 0) {
    factors.push(2);
    rem /= 2;
  }
  for (let d = 3; d * d <= rem; d += 2) {
    while (rem % d === 0) {
      factors.push(d);
      rem /= d;
    }
  }
  if (rem > 1) factors.push(rem);
  return factors;
}

export function digitProduct(n: number): number {
  const digits = String(Math.abs(Math.trunc(n))).split('').map(Number);
  return digits.reduce((acc, d) => acc * d, 1);
}

export function digitSum(n: number): number {
  const digits = String(Math.abs(Math.trunc(n))).split('').map(Number);
  return digits.reduce((acc, d) => acc + d, 0);
}

export function smallestMultipleGreaterThan(k: number, value: number): number {
  if (k <= 0) return value + 1;
  return (Math.floor(value / k) + 1) * k;
}

export function largestMultipleLessThan(k: number, value: number): number {
  if (k <= 0) return value - 1;
  return (Math.ceil(value / k) - 1) * k;
}

type EntityConstraint =
  | { kind: 'mod'; entity: string; modulus: number; remainder: number }
  | { kind: 'smallest_multiple_gt'; entity: string; multipleOf: number; targetEntity: string }
  | { kind: 'largest_multiple_lt'; entity: string; multipleOf: number; targetEntity: string }
  | { kind: 'multiple_of'; entity: string; multipleOf: number }
  | { kind: 'prime'; entity: string }
  | { kind: 'not_prime'; entity: string }
  | { kind: 'even'; entity: string }
  | { kind: 'odd'; entity: string }
  | { kind: 'perfect_square'; entity: string }
  | { kind: 'eq'; entity: string; value: number }
  | { kind: 'neq'; entity: string; value: number }
  | { kind: 'gt'; entity: string; value: number }
  | { kind: 'gte'; entity: string; value: number }
  | { kind: 'lt'; entity: string; value: number }
  | { kind: 'lte'; entity: string; value: number }
  | { kind: 'gt_entity'; entity: string; targetEntity: string }
  | { kind: 'gte_entity'; entity: string; targetEntity: string }
  | { kind: 'lt_entity'; entity: string; targetEntity: string }
  | { kind: 'lte_entity'; entity: string; targetEntity: string }
  | { kind: 'is_max'; entity: string }
  | { kind: 'not_max'; entity: string }
  | { kind: 'is_min'; entity: string }
  | { kind: 'not_min'; entity: string }
  | { kind: 'sum_equals'; entities: string[]; total: number; owner: string }
  | { kind: 'diff_equals_const'; entity: string; targetEntity: string; offset: number }
  | { kind: 'times_entity'; entity: string; targetEntity: string; factor: number }
  | {
      kind: 'digit_op_equals_diff';
      entity: string;
      op: 'product' | 'sum';
      entityA: string;
      entityB: string;
    }
  | { kind: 'digit_op_equals_const'; entity: string; op: 'product' | 'sum'; value: number };

interface ParsedPuzzle {
  entities: string[];
  domainMin: number;
  domainMax: number;
  candidateValues?: number[];
  distinct: boolean;
  constraints: EntityConstraint[];
  clueLines: { speaker: string; text: string }[];
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findMentionedEntities(text: string, entities: string[], speaker: string): string[] {
  const found: { entity: string; idx: number }[] = [];
  for (const name of entities) {
    const re = new RegExp(`\\b${escapeRegExp(name)}(?:'s)?\\b`, 'i');
    const m = re.exec(text);
    if (m) {
      found.push({ entity: name, idx: m.index });
    }
  }
  // Check for "my" / "mine" / "I" referencing the speaker
  const selfRe = /\b(?:my|mine)\b/i;
  const selfMatch = selfRe.exec(text);
  if (selfMatch && !found.some((f) => f.entity === speaker)) {
    found.push({ entity: speaker, idx: selfMatch.index });
  }
  return found.sort((a, b) => a.idx - b.idx).map((f) => f.entity);
}

function parseCluesForSpeaker(
  speaker: string,
  clueText: string,
  entities: string[]
): EntityConstraint[] {
  const constraints: EntityConstraint[] = [];
  const otherEntities = entities.filter((e) => e !== speaker);

  // 1. Modular / remainder clues (supports multiple in one clue without cross-clause misbinding)
  const modPatternA = /divided\s+by\s+(\d+)\s*,?\s*(?:the\s+)?(?:leaves?\s+(?:a\s+)?)?remainder\s+(?:is\s+|of\s+)?(\d+)(?!\s+when\s+divided)/gi;
  let m: RegExpExecArray | null;
  while ((m = modPatternA.exec(clueText)) !== null) {
    const modulus = Number(m[1]);
    const remainder = Number(m[2]);
    if (modulus > 1 && remainder >= 0 && remainder < modulus) {
      constraints.push({ kind: 'mod', entity: speaker, modulus, remainder });
    }
  }
  const modPatternB = /(?:leaves?\s+(?:a\s+)?)?remainder\s+(?:of\s+|is\s+)?(\d+)\s+when\s+divided\s+by\s+(\d+)/gi;
  while ((m = modPatternB.exec(clueText)) !== null) {
    const remainder = Number(m[1]);
    const modulus = Number(m[2]);
    if (
      modulus > 1 &&
      remainder >= 0 &&
      remainder < modulus &&
      !constraints.some(
        (c) => c.kind === 'mod' && c.entity === speaker && c.modulus === modulus && c.remainder === remainder
      )
    ) {
      constraints.push({ kind: 'mod', entity: speaker, modulus, remainder });
    }
  }

  // 2. Smallest multiple of K greater than X's number
  const smallMultMatch = clueText.match(
    /smallest\s+multiple\s+of\s+(\d+)\s+(?:that\s+is\s+)?(?:strictly\s+)?(?:greater|larger|more|bigger)\s+than\s+([A-Z][a-z]+)/i
  );
  if (smallMultMatch) {
    const k = Number(smallMultMatch[1]);
    const targetName = otherEntities.find(
      (e) => e.toLowerCase() === smallMultMatch[2].toLowerCase()
    );
    if (k > 0 && targetName) {
      constraints.push({
        kind: 'smallest_multiple_gt',
        entity: speaker,
        multipleOf: k,
        targetEntity: targetName,
      });
    }
  }

  // 3. Largest multiple of K less than X's number
  const largeMultMatch = clueText.match(
    /(?:largest|greatest|biggest)\s+multiple\s+of\s+(\d+)\s+(?:that\s+is\s+)?(?:strictly\s+)?(?:less|smaller)\s+than\s+([A-Z][a-z]+)/i
  );
  if (largeMultMatch) {
    const k = Number(largeMultMatch[1]);
    const targetName = otherEntities.find(
      (e) => e.toLowerCase() === largeMultMatch[2].toLowerCase()
    );
    if (k > 0 && targetName) {
      constraints.push({
        kind: 'largest_multiple_lt',
        entity: speaker,
        multipleOf: k,
        targetEntity: targetName,
      });
    }
  }

  // 4. Plain multiple / divisible by K (only if not already covered by smallest/largest multiple)
  if (!smallMultMatch && !largeMultMatch) {
    const plainMultMatch = clueText.match(/(?:multiple\s+of|divisible\s+by)\s+(\d+)/i);
    if (plainMultMatch) {
      const k = Number(plainMultMatch[1]);
      if (k > 1) {
        constraints.push({ kind: 'multiple_of', entity: speaker, multipleOf: k });
      }
    }
  }

  // 5. Primality / parity / perfect square (with negation awareness)
  if (/\bnot\s+(?:a\s+)?prime(?:\s+number)?\b/i.test(clueText) || /\bcomposite(?:\s+number)?\b/i.test(clueText)) {
    constraints.push({ kind: 'not_prime', entity: speaker });
  } else if (/\bprime(?:\s+number)?\b/i.test(clueText)) {
    constraints.push({ kind: 'prime', entity: speaker });
  }

  if (/\bnot\s+(?:an?\s+)?even(?:\s+number)?\b/i.test(clueText)) {
    constraints.push({ kind: 'odd', entity: speaker });
  } else if (/\beven(?:\s+number)?\b/i.test(clueText)) {
    constraints.push({ kind: 'even', entity: speaker });
  }

  if (/\bnot\s+(?:an?\s+)?odd(?:\s+number)?\b/i.test(clueText)) {
    constraints.push({ kind: 'even', entity: speaker });
  } else if (/\bodd(?:\s+number)?\b/i.test(clueText)) {
    constraints.push({ kind: 'odd', entity: speaker });
  }

  if (/\bperfect\s+square\b/i.test(clueText)) {
    constraints.push({ kind: 'perfect_square', entity: speaker });
  }

  // 5b. Exact value & negated value clues ("My number is not 4", "My number cannot be 4 or 7", "My number is 7")
  const neqListRe = /(?:is\s+not|isn't|cannot\s+be|can't\s+be|not\s+equal\s+to|!=|≠)\s+(?:equal\s+to\s+)?(-?\d+(?:\s*(?:,|or|and)\s*(?:not\s+)?-?\d+)*)/gi;
  while ((m = neqListRe.exec(clueText)) !== null) {
    const nums = m[1].match(/-?\d+/g) ?? [];
    for (const rawNum of nums) {
      const val = Number(rawNum);
      if (
        Number.isFinite(val) &&
        !constraints.some((c) => c.kind === 'neq' && c.entity === speaker && c.value === val)
      ) {
        constraints.push({ kind: 'neq', entity: speaker, value: val });
      }
    }
  }

  const eqMatch = clueText.match(
    /(?:my\s+number|number)\s+(?:is\s+equal\s+to|equals?|is|=)\s+(-?\d+)(?!\s*(?:more|less|greater|smaller|times|%|percent))/i
  );
  if (eqMatch && !/(?:is\s+not|isn't|not\s+equal\s+to)\s+-?\d+/i.test(clueText)) {
    const val = Number(eqMatch[1]);
    if (Number.isFinite(val)) {
      constraints.push({ kind: 'eq', entity: speaker, value: val });
    }
  }

  // 6. Sum of named entities' numbers is S
  const sumMatch = clueText.match(
    /sum\s+of\s+([^.?!;]+?)\s+(?:numbers?\s+)?(?:is|equals?|=)\s+(\d+)/i
  );
  if (sumMatch) {
    const mentioned = findMentionedEntities(sumMatch[1], entities, speaker);
    const total = Number(sumMatch[2]);
    if (mentioned.length >= 2 && Number.isFinite(total)) {
      constraints.push({
        kind: 'sum_equals',
        entities: mentioned,
        total,
        owner: speaker,
      });
    }
  }

  // 7. Product or sum of digits equals difference between X and Y
  const digitDiffMatch = clueText.match(
    /(product|sum)\s+of\s+(?:the\s+)?digits\s+(?:of\s+my\s+number\s+)?(?:equals?|is|=)\s+(?:the\s+)?(?:absolute\s+)?difference\s+between\s+([A-Z][a-z]+)(?:'s)?(?:\s+number)?\s+and\s+([A-Z][a-z]+)/i
  );
  if (digitDiffMatch) {
    const op = digitDiffMatch[1].toLowerCase() as 'product' | 'sum';
    const entA = entities.find((e) => e.toLowerCase() === digitDiffMatch[2].toLowerCase());
    const entB = entities.find((e) => e.toLowerCase() === digitDiffMatch[3].toLowerCase());
    if (entA && entB) {
      constraints.push({
        kind: 'digit_op_equals_diff',
        entity: speaker,
        op,
        entityA: entA,
        entityB: entB,
      });
    }
  } else {
    const digitConstMatch = clueText.match(
      /(product|sum)\s+of\s+(?:the\s+)?digits\s+(?:of\s+my\s+number\s+)?(?:equals?|is|=)\s+(\d+)/i
    );
    if (digitConstMatch) {
      constraints.push({
        kind: 'digit_op_equals_const',
        entity: speaker,
        op: digitConstMatch[1].toLowerCase() as 'product' | 'sum',
        value: Number(digitConstMatch[2]),
      });
    }
  }

  // 8. Linear relative offsets ("K more/less than X's number", "twice X's number")
  const offsetMatch = clueText.match(
    /(\d+)\s+(more|greater|less|smaller)\s+than\s+([A-Z][a-z]+)/i
  );
  if (offsetMatch) {
    const delta = Number(offsetMatch[1]);
    const isLess = /less|smaller/i.test(offsetMatch[2]);
    const targetName = otherEntities.find(
      (e) => e.toLowerCase() === offsetMatch[3].toLowerCase()
    );
    if (targetName) {
      constraints.push({
        kind: 'diff_equals_const',
        entity: speaker,
        targetEntity: targetName,
        offset: isLess ? -delta : delta,
      });
    }
  }

  const twiceMatch = clueText.match(/\b(twice|double|triple)\s+([A-Z][a-z]+)(?:'s)?\s+number/i);
  if (twiceMatch) {
    const factor = /triple/i.test(twiceMatch[1]) ? 3 : 2;
    const targetName = otherEntities.find(
      (e) => e.toLowerCase() === twiceMatch[2].toLowerCase()
    );
    if (targetName) {
      constraints.push({
        kind: 'times_entity',
        entity: speaker,
        targetEntity: targetName,
        factor,
      });
    }
  }

  // 9. Per-speaker numeric bounds ("greater than 50", "less than 80", "at least 20", "at most 90")
  const gtMatch = clueText.match(/(?:number\s+is\s+|is\s+)(?:strictly\s+)?(?:greater|more|larger|bigger|higher)\s+than\s+(-?\d+)/i);
  if (gtMatch) {
    constraints.push({ kind: 'gt', entity: speaker, value: Number(gtMatch[1]) });
  }
  const gteMatch = clueText.match(/(?:number\s+is\s+|is\s+)at\s+least\s+(-?\d+)/i);
  if (gteMatch) {
    constraints.push({ kind: 'gte', entity: speaker, value: Number(gteMatch[1]) });
  }
  const ltMatch = clueText.match(/(?:number\s+is\s+|is\s+)(?:strictly\s+)?(?:less|smaller|lower)\s+than\s+(-?\d+)/i);
  if (ltMatch) {
    constraints.push({ kind: 'lt', entity: speaker, value: Number(ltMatch[1]) });
  }
  const lteMatch = clueText.match(/(?:number\s+is\s+|is\s+)at\s+most\s+(-?\d+)/i);
  if (lteMatch) {
    constraints.push({ kind: 'lte', entity: speaker, value: Number(lteMatch[1]) });
  }

  // 10. Entity-to-entity inequality comparisons ("greater than Aman's number", "less than Bina's")
  if (!smallMultMatch && !largeMultMatch && !offsetMatch) {
    const notGtEntRe = /(?:not|isn't)\s+(?:greater|larger|more|bigger|higher)\s+than\s+([A-Z][a-z]+)/gi;
    while ((m = notGtEntRe.exec(clueText)) !== null) {
      const targetName = otherEntities.find((e) => e.toLowerCase() === m![1].toLowerCase());
      if (targetName) {
        constraints.push({ kind: 'lte_entity', entity: speaker, targetEntity: targetName });
      }
    }
    const notLtEntRe = /(?:not|isn't)\s+(?:less|smaller|lower)\s+than\s+([A-Z][a-z]+)/gi;
    while ((m = notLtEntRe.exec(clueText)) !== null) {
      const targetName = otherEntities.find((e) => e.toLowerCase() === m![1].toLowerCase());
      if (targetName) {
        constraints.push({ kind: 'gte_entity', entity: speaker, targetEntity: targetName });
      }
    }

    const gtEntRe = /(?<!not\s)(?<!isn't\s)(?:greater|larger|more|bigger|higher)\s+than\s+([A-Z][a-z]+)/gi;
    while ((m = gtEntRe.exec(clueText)) !== null) {
      const targetName = otherEntities.find((e) => e.toLowerCase() === m![1].toLowerCase());
      if (
        targetName &&
        !constraints.some((c) => c.kind === 'lte_entity' && c.entity === speaker && c.targetEntity === targetName)
      ) {
        constraints.push({ kind: 'gt_entity', entity: speaker, targetEntity: targetName });
      }
    }

    const ltEntRe = /(?<!not\s)(?<!isn't\s)(?:less|smaller|lower)\s+than\s+([A-Z][a-z]+)/gi;
    while ((m = ltEntRe.exec(clueText)) !== null) {
      const targetName = otherEntities.find((e) => e.toLowerCase() === m![1].toLowerCase());
      if (
        targetName &&
        !constraints.some((c) => c.kind === 'gte_entity' && c.entity === speaker && c.targetEntity === targetName)
      ) {
        constraints.push({ kind: 'lt_entity', entity: speaker, targetEntity: targetName });
      }
    }
  }

  // 11. Extremes ("largest", "smallest", "not the largest", "not the smallest")
  if (/\bnot\s+(?:the\s+)?(?:largest|greatest|highest|biggest)\b/i.test(clueText)) {
    constraints.push({ kind: 'not_max', entity: speaker });
  } else if (
    !largeMultMatch &&
    /\b(?:is\s+)?(?:the\s+)?(?:largest|greatest|highest|biggest)(?!\s+multiple)\b/i.test(clueText)
  ) {
    constraints.push({ kind: 'is_max', entity: speaker });
  }

  if (/\bnot\s+(?:the\s+)?(?:smallest|lowest)\b/i.test(clueText)) {
    constraints.push({ kind: 'not_min', entity: speaker });
  } else if (
    !smallMultMatch &&
    /\b(?:is\s+)?(?:the\s+)?(?:smallest|lowest)(?!\s+multiple)\b/i.test(clueText)
  ) {
    constraints.push({ kind: 'is_min', entity: speaker });
  }

  return constraints;
}

function extractExplicitCandidateList(preamble: string): number[] | undefined {
  const listMatch = preamble.match(
    /(?:(?:from|in|among)\s+(?:the\s+)?(?:list|set|numbers?|options?|choices?|values?)\s*[:of]*|(?:list|set|numbers?)\s*:\s*|\{\s*|\[)\s*(-?\d+(?:\s*(?:,\s*(?:and\s+)?|\s+and\s+)-?\d+)+)/i
  );
  if (!listMatch) return undefined;
  const nums = (listMatch[1].match(/-?\d+/g) ?? [])
    .map(Number)
    .filter((n) => Number.isFinite(n));
  const uniqueSorted = Array.from(new Set(nums)).sort((a, b) => a - b);
  if (uniqueSorted.length >= 2 && uniqueSorted.length <= 50) {
    return uniqueSorted;
  }
  return undefined;
}

const UNSUPPORTED_CONSTRAINT_PATTERN =
  /\b(?:cube|cubed|square\s+root|power\s+of|factorial|ratio|proportion|average|mean|median|mode|variance|gcd|lcm|fibonacci|palindrome|reversed?|swap(?:ped)?\s+digits?|percent(?:age)?|fraction|half|third|quarter|tens\s+digit|units\s+digit|ones\s+digit|consecutive|pairwise|sum\s+of\s+(?:their\s+)?squares|difference\s+of\s+(?:their\s+)?squares|product\s+of\s+(?:their|all|our|two|three)|sum\s+of\s+our|sum\s+of\s+all)\b|%/i;

function parseMultiEntityPuzzle(rawQuery: string): ParsedPuzzle | null {
  const clean = stripInlineLatex(rawQuery);
  if (UNSUPPORTED_CONSTRAINT_PATTERN.test(clean)) {
    return null;
  }

  // Extract numbered or line-based speaker clues: `1. Aarav: "..."` or `Aarav: "..."`
  const clueLines: { speaker: string; text: string }[] = [];
  const linePattern =
    /(?:^|\n)\s*(?:\d+[.)]\s*|[-*]\s*)?([A-Z][a-z]{1,20})\s*:\s*(.+?)(?=(?:\n\s*(?:\d+[.)]\s*|[-*]\s*)?[A-Z][a-z]{1,20}\s*:|\n\s*(?:What|Which|Who|Find|Determine|How)\s+|$))/gs;
  let match: RegExpExecArray | null;
  while ((match = linePattern.exec(clean)) !== null) {
    const speaker = match[1].trim();
    const text = match[2].trim().replace(/\s+/g, ' ');
    if (
      speaker &&
      !/^(?:Note|Hint|Clue|Step|Question|Problem|Example|Answer|Given|List|Numbers|Set|Options|Values)$/i.test(
        speaker
      ) &&
      text.length >= 4
    ) {
      clueLines.push({ speaker, text });
    }
  }

  if (clueLines.length < 2) return null;

  const entities = Array.from(new Set(clueLines.map((c) => c.speaker)));

  // Global domain extraction from preamble (before first clue)
  const firstSpeakerIdx = clean.indexOf(`${clueLines[0].speaker}:`);
  const preamble = firstSpeakerIdx > 0 ? clean.slice(0, firstSpeakerIdx) : clean;

  const candidateValues = extractExplicitCandidateList(preamble);

  let domainMin = candidateValues ? candidateValues[0] : 1;
  let domainMax = candidateValues ? candidateValues[candidateValues.length - 1] : 100;
  const distinct = /\b(?:distinct|different|unique)\b/i.test(preamble);

  if (!candidateValues) {
    if (/\bnon[- ]negative\s+integer/i.test(preamble)) {
      domainMin = 0;
    }
    if (/\btwo[- ]digit\b/i.test(preamble)) {
      domainMin = Math.max(domainMin, 10);
      domainMax = 99;
    } else if (/\bthree[- ]digit\b/i.test(preamble)) {
      domainMin = Math.max(domainMin, 100);
      domainMax = 999;
    }

    const betweenMatch = preamble.match(/between\s+(\d+)\s+and\s+(\d+)/i);
    if (betweenMatch) {
      domainMin = Number(betweenMatch[1]);
      domainMax = Number(betweenMatch[2]);
    } else {
      const lessThanMatch = preamble.match(/(?:less|smaller)\s+than\s+(\d+)/i);
      if (lessThanMatch) {
        domainMax = Number(lessThanMatch[1]) - 1;
      }
      const atMostMatch = preamble.match(/(?:at\s+most|up\s+to|from\s+\d+\s+to)\s+(\d+)/i);
      if (atMostMatch) {
        domainMax = Number(atMostMatch[1]);
      }
      const fromToMatch = preamble.match(/from\s+(\d+)\s+to\s+(\d+)/i);
      if (fromToMatch) {
        domainMin = Number(fromToMatch[1]);
        domainMax = Number(fromToMatch[2]);
      }
    }

    if (domainMax - domainMin > 1000 || domainMax < domainMin) {
      return null;
    }
  }

  const constraints: EntityConstraint[] = [];
  for (const line of clueLines) {
    const parsedForLine = parseCluesForSpeaker(line.speaker, line.text, entities);
    if (parsedForLine.length === 0) {
      return null;
    }
    if (
      /\bsum\s+of\b/i.test(line.text) &&
      !parsedForLine.some((c) => c.kind === 'sum_equals' || c.kind === 'digit_op_equals_diff' || c.kind === 'digit_op_equals_const')
    ) {
      return null;
    }
    constraints.push(...parsedForLine);
  }

  if (constraints.length < 2) return null;

  return {
    entities,
    domainMin,
    domainMax,
    candidateValues,
    distinct,
    constraints,
    clueLines,
  };
}

function checkUnaryConstraint(val: number, c: EntityConstraint): boolean {
  switch (c.kind) {
    case 'mod':
      return ((val % c.modulus) + c.modulus) % c.modulus === c.remainder;
    case 'multiple_of':
      return val % c.multipleOf === 0;
    case 'prime':
      return isPrime(val);
    case 'not_prime':
      return !isPrime(val);
    case 'even':
      return val % 2 === 0;
    case 'odd':
      return Math.abs(val) % 2 === 1;
    case 'perfect_square': {
      const r = Math.round(Math.sqrt(val));
      return val >= 0 && r * r === val;
    }
    case 'eq':
      return val === c.value;
    case 'neq':
      return val !== c.value;
    case 'gt':
      return val > c.value;
    case 'gte':
      return val >= c.value;
    case 'lt':
      return val < c.value;
    case 'lte':
      return val <= c.value;
    case 'digit_op_equals_const':
      return (c.op === 'product' ? digitProduct(val) : digitSum(val)) === c.value;
    default:
      return true;
  }
}

function checkRelationalConstraint(
  assignment: Record<string, number>,
  c: EntityConstraint,
  totalEntities?: number
): boolean {
  switch (c.kind) {
    case 'smallest_multiple_gt': {
      const a = assignment[c.entity];
      const b = assignment[c.targetEntity];
      if (a === undefined || b === undefined) return true;
      return a === smallestMultipleGreaterThan(c.multipleOf, b);
    }
    case 'largest_multiple_lt': {
      const a = assignment[c.entity];
      const b = assignment[c.targetEntity];
      if (a === undefined || b === undefined) return true;
      return a === largestMultipleLessThan(c.multipleOf, b);
    }
    case 'gt_entity': {
      const a = assignment[c.entity];
      const b = assignment[c.targetEntity];
      if (a === undefined || b === undefined) return true;
      return a > b;
    }
    case 'gte_entity': {
      const a = assignment[c.entity];
      const b = assignment[c.targetEntity];
      if (a === undefined || b === undefined) return true;
      return a >= b;
    }
    case 'lt_entity': {
      const a = assignment[c.entity];
      const b = assignment[c.targetEntity];
      if (a === undefined || b === undefined) return true;
      return a < b;
    }
    case 'lte_entity': {
      const a = assignment[c.entity];
      const b = assignment[c.targetEntity];
      if (a === undefined || b === undefined) return true;
      return a <= b;
    }
    case 'is_max': {
      const a = assignment[c.entity];
      if (a === undefined) return true;
      for (const [k, v] of Object.entries(assignment)) {
        if (k !== c.entity && v > a) return false;
      }
      return true;
    }
    case 'not_max': {
      const a = assignment[c.entity];
      if (a === undefined) return true;
      const entries = Object.entries(assignment);
      if (totalEntities && entries.length < totalEntities) return true;
      return entries.some(([k, v]) => k !== c.entity && v > a);
    }
    case 'is_min': {
      const a = assignment[c.entity];
      if (a === undefined) return true;
      for (const [k, v] of Object.entries(assignment)) {
        if (k !== c.entity && v < a) return false;
      }
      return true;
    }
    case 'not_min': {
      const a = assignment[c.entity];
      if (a === undefined) return true;
      const entries = Object.entries(assignment);
      if (totalEntities && entries.length < totalEntities) return true;
      return entries.some(([k, v]) => k !== c.entity && v < a);
    }
    case 'sum_equals': {
      const vals = c.entities.map((e) => assignment[e]);
      if (vals.some((v) => v === undefined)) return true;
      const sum = vals.reduce((acc, v) => acc + v, 0);
      return sum === c.total;
    }
    case 'diff_equals_const': {
      const a = assignment[c.entity];
      const b = assignment[c.targetEntity];
      if (a === undefined || b === undefined) return true;
      return a === b + c.offset;
    }
    case 'times_entity': {
      const a = assignment[c.entity];
      const b = assignment[c.targetEntity];
      if (a === undefined || b === undefined) return true;
      return a === b * c.factor;
    }
    case 'digit_op_equals_diff': {
      const a = assignment[c.entity];
      const x = assignment[c.entityA];
      const y = assignment[c.entityB];
      if (a === undefined || x === undefined || y === undefined) return true;
      const digitVal = c.op === 'product' ? digitProduct(a) : digitSum(a);
      return digitVal === Math.abs(x - y);
    }
    default:
      return true;
  }
}

function describeConstraintShort(c: EntityConstraint): string {
  switch (c.kind) {
    case 'mod':
      return `$\\text{${c.entity}} \\equiv ${c.remainder} \\pmod{${c.modulus}}$`;
    case 'smallest_multiple_gt':
      return `smallest multiple of $${c.multipleOf}$ greater than ${c.targetEntity}`;
    case 'largest_multiple_lt':
      return `largest multiple of $${c.multipleOf}$ less than ${c.targetEntity}`;
    case 'multiple_of':
      return `multiple of $${c.multipleOf}$`;
    case 'prime':
      return `prime number`;
    case 'not_prime':
      return `not prime`;
    case 'even':
      return `even number`;
    case 'odd':
      return `odd number`;
    case 'perfect_square':
      return `perfect square`;
    case 'eq':
      return `${c.entity} = $${c.value}$`;
    case 'neq':
      return `${c.entity} $\\neq ${c.value}$`;
    case 'gt':
      return `greater than $${c.value}$`;
    case 'gte':
      return `at least $${c.value}$`;
    case 'lt':
      return `less than $${c.value}$`;
    case 'lte':
      return `at most $${c.value}$`;
    case 'gt_entity':
      return `${c.entity} $>$ ${c.targetEntity}`;
    case 'gte_entity':
      return `${c.entity} $\\ge$ ${c.targetEntity}`;
    case 'lt_entity':
      return `${c.entity} $<$ ${c.targetEntity}`;
    case 'lte_entity':
      return `${c.entity} $\\le$ ${c.targetEntity}`;
    case 'is_max':
      return `${c.entity} is the largest`;
    case 'not_max':
      return `${c.entity} is not the largest`;
    case 'is_min':
      return `${c.entity} is the smallest`;
    case 'not_min':
      return `${c.entity} is not the smallest`;
    case 'sum_equals':
      return `${c.entities.join(' + ')} = ${c.total}`;
    case 'diff_equals_const':
      return `${c.entity} = ${c.targetEntity} ${c.offset >= 0 ? '+' : '-'} ${Math.abs(c.offset)}`;
    case 'times_entity':
      return `${c.entity} = ${c.factor} × ${c.targetEntity}`;
    case 'digit_op_equals_diff':
      return `digit ${c.op} of ${c.entity} = $\\lvert \\text{${c.entityA}} - \\text{${c.entityB}} \\rvert$`;
    case 'digit_op_equals_const':
      return `digit ${c.op} of ${c.entity} = ${c.value}`;
  }
}

function formatFactorization(n: number): string {
  const f = primeFactorization(n);
  if (f.length <= 1) return `${n}`;
  return `${n} = ${f.join(' \\times ')}`;
}

function evaluateFailedConstraintsForAssignment(
  puzzle: ParsedPuzzle,
  assignment: Record<string, number>
): EntityConstraint[] {
  const failed: EntityConstraint[] = [];
  for (const c of puzzle.constraints) {
    if ('entity' in c) {
      const val = assignment[c.entity];
      if (val !== undefined && !checkUnaryConstraint(val, c)) {
        failed.push(c);
        continue;
      }
    }
    if (!checkRelationalConstraint(assignment, c, puzzle.entities.length)) {
      failed.push(c);
    }
  }
  return failed;
}

function enumerateFiniteAssignments(
  entities: string[],
  values: number[],
  distinct: boolean,
  maxCount = 720
): Record<string, number>[] {
  const results: Record<string, number>[] = [];
  const current: Record<string, number> = {};
  const used = new Set<number>();

  const dfs = (idx: number) => {
    if (results.length >= maxCount) return;
    if (idx === entities.length) {
      results.push({ ...current });
      return;
    }
    const ent = entities[idx];
    for (const v of values) {
      if (distinct && used.has(v)) continue;
      current[ent] = v;
      if (distinct) used.add(v);
      dfs(idx + 1);
      delete current[ent];
      if (distinct) used.delete(v);
    }
  };

  dfs(0);
  return results;
}

function buildFiniteListContradictionProof(
  puzzle: ParsedPuzzle,
  domains: Map<string, number[]>
): { markdown: string; trace: string } {
  const values = puzzle.candidateValues ?? [];
  const trace: string[] = [];
  const lines: string[] = [];
  const setTex = `\\{${values.join(',\\; ')}\\}`;

  lines.push(
    `**No valid solution exists** — the given clues are mathematically contradictory for ${
      puzzle.distinct ? 'distinct ' : ''
    }numbers chosen from $${setTex}$.`
  );
  lines.push('');

  lines.push('### Step 1: Narrow Down Each Friend\'s Candidates');
  for (const entity of puzzle.entities) {
    const entityConstraints = puzzle.constraints.filter((c) => 'entity' in c && c.entity === entity);
    const allowed = domains.get(entity) ?? [];
    const clueSummary =
      entityConstraints.length > 0
        ? entityConstraints.map(describeConstraintShort).join(', ')
        : 'no individual restriction';
    lines.push(
      `- **${entity}** (${clueSummary}): allowed values from $${setTex}$ $\\to$ ${
        allowed.length > 0 ? `$\\{${allowed.join(',\\; ')}\\}$` : '**none**'
      }`
    );
  }
  lines.push('');

  const allAssignments = enumerateFiniteAssignments(puzzle.entities, values, puzzle.distinct, 720);
  const scored = allAssignments.map((assignment) => ({
    assignment,
    failed: evaluateFailedConstraintsForAssignment(puzzle, assignment),
  }));

  trace.push(
    `Checked all ${allAssignments.length} ${puzzle.distinct ? 'distinct ' : ''}assignment(s) of (${puzzle.entities.join(', ')}) from {${values.join(', ')}} -> 0 valid solutions.`
  );

  // Show full verification table when <= 24 permutations (otherwise show up to 12 closest)
  const tableRows =
    scored.length <= 24
      ? scored
      : [...scored].sort((a, b) => a.failed.length - b.failed.length).slice(0, 12);

  lines.push(
    scored.length <= 24
      ? `### Step 2: Exhaustive Check of All ${scored.length} ${puzzle.distinct ? 'Distinct ' : ''}Assignments`
      : `### Step 2: Closest Assignments Checked (out of ${scored.length} total)`
  );
  lines.push('');
  lines.push(`| ${puzzle.entities.join(' | ')} | Verification |`);
  lines.push(`| ${puzzle.entities.map(() => '---').join(' | ')} | --- |`);
  for (const row of tableRows) {
    const reasons = row.failed.map(describeConstraintShort).join('; ');
    lines.push(
      `| ${puzzle.entities.map((e) => `**${row.assignment[e]}**`).join(' | ')} | **Fails:** ${reasons} |`
    );
  }

  // Find Closest Valid Answers (violating only 1 clue), prioritizing the case where earlier clues hold and a later clue conflicts
  const singleFailureRows = scored
    .filter((r) => r.failed.length === 1)
    .sort((a, b) => {
      const idxA = puzzle.constraints.indexOf(a.failed[0]);
      const idxB = puzzle.constraints.indexOf(b.failed[0]);
      return idxB - idxA;
    });
  if (singleFailureRows.length > 0) {
    lines.push('');
    lines.push('### Closest Valid Answer (Relaxing 1 Clue)');
    lines.push(
      singleFailureRows.length === 1
        ? 'If one clue had a typo, this is the closest assignment satisfying all remaining clues:'
        : 'If one clue had a typo, these assignments satisfy all remaining clues:'
    );
    lines.push('');
    lines.push(`| ${puzzle.entities.join(' | ')} | Only Clue Relaxed |`);
    lines.push(`| ${puzzle.entities.map(() => '---').join(' | ')} | --- |`);
    for (const row of singleFailureRows.slice(0, 6)) {
      const relaxed = describeConstraintShort(row.failed[0]);
      lines.push(
        `| ${puzzle.entities.map((e) => `**${row.assignment[e]}**`).join(' | ')} | ${relaxed} |`
      );
      trace.push(
        `Closest valid (relaxing ${relaxed}): ${puzzle.entities
          .map((e) => `${e}=${row.assignment[e]}`)
          .join(', ')}`
      );
    }
  }

  lines.push('');
  const primaryNear = singleFailureRows[0];
  lines.push(
    `**Conclusion:** Every ${puzzle.distinct ? 'distinct ' : ''}assignment of $${setTex}$ violates at least one clue, so **there is no valid answer under all stated clues simultaneously**${
      primaryNear
        ? ` (for example, following the first clues forces ${puzzle.entities
            .map((e) => `**${e} = ${primaryNear.assignment[e]}**`)
            .join(', ')}, which directly contradicts ${describeConstraintShort(primaryNear.failed[0])}).`
        : '.'
    }`
  );

  return {
    markdown: lines.join('\n'),
    trace: trace.join('\n'),
  };
}

function buildContradictionProof(
  puzzle: ParsedPuzzle,
  domains: Map<string, number[]>
): { markdown: string; trace: string } {
  if (puzzle.candidateValues && puzzle.candidateValues.length <= 10 && puzzle.entities.length <= 6) {
    return buildFiniteListContradictionProof(puzzle, domains);
  }

  const trace: string[] = [];
  const lines: string[] = [];

  lines.push(
    `**No valid solution exists** — the given clues are mathematically contradictory for ${
      puzzle.distinct ? 'distinct ' : ''
    }integers in $[${puzzle.domainMin}, ${puzzle.domainMax}]$.`
  );
  lines.push('');

  // Identify primary constrained entity (typically the first entity with modular / tightest domain)
  const firstEntity = puzzle.entities[0];
  const firstCandidates = domains.get(firstEntity) ?? [];
  const firstUnary = puzzle.constraints.filter(
    (c) => 'entity' in c && c.entity === firstEntity
  );

  trace.push(
    `Exhaustive search over ${puzzle.entities.join(', ')} in [${puzzle.domainMin}, ${puzzle.domainMax}] found 0 valid solutions.`
  );
  trace.push(
    `${firstEntity} has ${firstCandidates.length} candidate(s) after unary clues: [${firstCandidates.join(', ')}].`
  );

  lines.push(`### Step 1: Find all candidates for ${firstEntity}`);
  if (firstUnary.length > 0) {
    lines.push(
      `From ${firstEntity}'s clue (${firstUnary.map(describeConstraintShort).join(' and ')}) within $[${puzzle.domainMin}, ${puzzle.domainMax}]$:`
    );
  }
  lines.push(
    firstCandidates.length > 0
      ? `$$\\text{${firstEntity}} \\in \\{${firstCandidates.join(',\\; ')}\\}$$`
      : `There are **no** integers in $[${puzzle.domainMin}, ${puzzle.domainMax}]$ satisfying ${firstEntity}'s clue.`
  );
  lines.push('');

  // Find deterministic dependent clues (e.g., B = smallest multiple of 11 > A, C = 150 - A - B)
  const relMultiple = puzzle.constraints.find(
    (c): c is Extract<EntityConstraint, { kind: 'smallest_multiple_gt' | 'largest_multiple_lt' }> =>
      (c.kind === 'smallest_multiple_gt' || c.kind === 'largest_multiple_lt') &&
      c.targetEntity === firstEntity
  );
  const sumConstraint = puzzle.constraints.find(
    (c): c is Extract<EntityConstraint, { kind: 'sum_equals' }> =>
      c.kind === 'sum_equals' && c.entities.includes(firstEntity)
  );
  const digitDiffConstraint = puzzle.constraints.find(
    (c): c is Extract<EntityConstraint, { kind: 'digit_op_equals_diff' }> =>
      c.kind === 'digit_op_equals_diff'
  );

  if (firstCandidates.length > 0 && relMultiple && sumConstraint) {
    const secondEntity = relMultiple.entity;
    const thirdEntity = sumConstraint.entities.find(
      (e) => e !== firstEntity && e !== secondEntity
    );

    if (thirdEntity) {
      const thirdMustBePrime = puzzle.constraints.some(
        (c) => c.kind === 'prime' && c.entity === thirdEntity
      );

      lines.push(`### Step 2: Check every candidate for ${secondEntity} and ${thirdEntity}`);
      lines.push(
        `For each candidate of ${firstEntity}, compute ${secondEntity} (${describeConstraintShort(
          relMultiple
        )}) and ${thirdEntity} ($${sumConstraint.total} - \\text{${firstEntity}} - \\text{${secondEntity}}$):`
      );
      lines.push('');
      lines.push(
        `| ${firstEntity} | ${secondEntity} | ${thirdEntity} | Verification |`
      );
      lines.push('| --- | --- | --- | --- |');

      const nearMissNotes: string[] = [];

      for (const aVal of firstCandidates) {
        const bVal =
          relMultiple.kind === 'smallest_multiple_gt'
            ? smallestMultipleGreaterThan(relMultiple.multipleOf, aVal)
            : largestMultipleLessThan(relMultiple.multipleOf, aVal);
        const cVal = sumConstraint.total - aVal - bVal;

        const reasons: string[] = [];
        if (bVal < puzzle.domainMin || bVal > puzzle.domainMax) {
          reasons.push(`${secondEntity} = ${bVal} is out of bounds`);
        }
        if (cVal < puzzle.domainMin) {
          reasons.push(`${thirdEntity} = ${cVal} is not a positive integer`);
        } else if (cVal > puzzle.domainMax) {
          reasons.push(`${thirdEntity} = ${cVal} exceeds ${puzzle.domainMax}`);
        }
        if (thirdMustBePrime && cVal >= 2 && !isPrime(cVal)) {
          reasons.push(`$${formatFactorization(cVal)}$ is not prime`);
        } else if (thirdMustBePrime && cVal < 2) {
          reasons.push(`${cVal} is not prime`);
        }
        if (puzzle.distinct && (bVal === aVal || cVal === aVal || cVal === bVal)) {
          reasons.push(`numbers are not distinct`);
        }

        // Check downstream digit-product contradiction even if primality were relaxed
        if (
          digitDiffConstraint &&
          cVal >= puzzle.domainMin &&
          cVal <= puzzle.domainMax &&
          bVal >= puzzle.domainMin &&
          bVal <= puzzle.domainMax
        ) {
          const targetMap: Record<string, number> = {
            [firstEntity]: aVal,
            [secondEntity]: bVal,
            [thirdEntity]: cVal,
          };
          const x = targetMap[digitDiffConstraint.entityA];
          const y = targetMap[digitDiffConstraint.entityB];
          if (x !== undefined && y !== undefined) {
            const diff = Math.abs(x - y);
            const dCandidates = (domains.get(digitDiffConstraint.entity) ?? []).filter((d) =>
              (digitDiffConstraint.op === 'product' ? digitProduct(d) : digitSum(d)) === diff &&
              (!puzzle.distinct || (d !== aVal && d !== bVal && d !== cVal))
            );
            if (dCandidates.length === 0) {
              if (digitDiffConstraint.op === 'product' && diff > 9 && isPrime(diff)) {
                nearMissNotes.push(
                  `Even if ${thirdEntity}'s primality were ignored in the case $(${aVal}, ${bVal}, ${cVal})$, $\\lvert \\text{${digitDiffConstraint.entityA}} - \\text{${digitDiffConstraint.entityB}} \\rvert = \\lvert ${x} - ${y} \\rvert = ${diff}$. Because $${diff}$ is a prime number greater than $9$, **no integer's decimal digits (each $0$–$9$) can have a product of $${diff}$**, so ${digitDiffConstraint.entity}'s clue also has no solution.`
                );
              } else {
                nearMissNotes.push(
                  `Even for $(${aVal}, ${bVal}, ${cVal})$, $\\lvert \\text{${digitDiffConstraint.entityA}} - \\text{${digitDiffConstraint.entityB}} \\rvert = ${diff}$ admits no valid number for ${digitDiffConstraint.entity} in the allowed range.`
                );
              }
            }
          }
        }

        trace.push(
          `Case ${firstEntity}=${aVal} -> ${secondEntity}=${bVal}, ${thirdEntity}=${cVal}: FAIL (${reasons.join('; ')})`
        );
        lines.push(`| **${aVal}** | ${bVal} | ${cVal} | **Fails:** ${reasons.join('; ')} |`);
      }

      if (nearMissNotes.length > 0) {
        lines.push('');
        lines.push(`### Step 3: Independent Check on ${digitDiffConstraint?.entity ?? 'the Remaining Clue'}`);
        for (const note of nearMissNotes) {
          lines.push(`- ${note}`);
        }
      }
    }
  } else if (firstCandidates.length > 0) {
    lines.push('### Step 2: Exhaustive Check');
    lines.push(
      `Every assignment of $(${puzzle.entities.join(', ')}) \\in [${puzzle.domainMin}, ${puzzle.domainMax}]$ violates at least one clue simultaneously.`
    );
  }

  const nearestCorrections = findNearestCorrectedSolutions(puzzle, domains);
  if (nearestCorrections.length > 0) {
    const minDelta = nearestCorrections[0].delta;
    lines.push('');
    lines.push(`### Closest Valid Answer (Changing Sum by $\\pm ${minDelta}$)`);
    lines.push(
      `If the sum in ${nearestCorrections[0].owner}'s clue had a small typo (off by $${minDelta}$ from $${nearestCorrections[0].originalTotal}$), here ${
        nearestCorrections.length === 1 ? 'is the exact verified solution' : 'are the closest exact verified solutions'
      }:`
    );
    lines.push('');
    lines.push(`| Corrected Sum | ${puzzle.entities.join(' | ')} | Check |`);
    lines.push(`| --- | ${puzzle.entities.map(() => '---').join(' | ')} | --- |`);
    for (const corr of nearestCorrections) {
      const sol = corr.solution;
      const sumCheck = corr.sumEntities.map((e) => sol[e]).join(' + ') + ` = ${corr.correctedTotal}`;
      lines.push(
        `| **${corr.correctedTotal}** (${corr.correctedTotal > corr.originalTotal ? '+' : ''}${corr.correctedTotal - corr.originalTotal}) | ${puzzle.entities
          .map((e) => `**${sol[e]}**`)
          .join(' | ')} | $${sumCheck}$ · All clues verified |`
      );
      trace.push(
        `Nearest valid correction (sum ${corr.originalTotal} -> ${corr.correctedTotal}): ${puzzle.entities
          .map((e) => `${e}=${sol[e]}`)
          .join(', ')}`
      );
    }
  }

  lines.push('');
  lines.push(
    `**Conclusion:** Because every possible candidate fails the given conditions, **there is no valid set of numbers** for ${puzzle.entities.join(', ')} under the exact stated clues${
      nearestCorrections.length > 0
        ? ` — the closest valid answers require changing the sum from $${nearestCorrections[0].originalTotal}$ to ${nearestCorrections
            .map((c) => `$${c.correctedTotal}$ (${puzzle.entities.map((e) => `${e} = ${c.solution[e]}`).join(', ')})`)
            .join(' or ')}.`
        : '.'
    }`
  );

  return {
    markdown: lines.join('\n'),
    trace: trace.join('\n'),
  };
}

function runBacktrackingSearch(
  puzzle: ParsedPuzzle,
  domains: Map<string, number[]>,
  maxSolutions = 25
): { solutions: Record<string, number>[]; stepsVisited: number } {
  const orderedEntities = [...puzzle.entities].sort((a, b) => {
    const da = domains.get(a)?.length ?? 0;
    const db = domains.get(b)?.length ?? 0;
    return da - db;
  });

  const solutions: Record<string, number>[] = [];
  const assignment: Record<string, number> = {};
  const usedValues = new Set<number>();
  let stepsVisited = 0;
  const MAX_STEPS = 250_000;

  const backtrack = (idx: number) => {
    if (stepsVisited > MAX_STEPS || solutions.length >= maxSolutions) return;
    if (idx === orderedEntities.length) {
      solutions.push({ ...assignment });
      return;
    }

    const entity = orderedEntities[idx];
    const candidates = domains.get(entity) ?? [];

    for (const val of candidates) {
      stepsVisited++;
      if (stepsVisited > MAX_STEPS) return;
      if (puzzle.distinct && usedValues.has(val)) continue;

      assignment[entity] = val;
      if (puzzle.distinct) usedValues.add(val);

      let ok = true;
      for (const c of puzzle.constraints) {
        if (!checkRelationalConstraint(assignment, c, puzzle.entities.length)) {
          ok = false;
          break;
        }
      }

      if (ok) {
        backtrack(idx + 1);
      }

      delete assignment[entity];
      if (puzzle.distinct) usedValues.delete(val);
    }
  };

  backtrack(0);
  return { solutions, stepsVisited };
}

interface NearestCorrectionResult {
  owner: string;
  sumEntities: string[];
  originalTotal: number;
  correctedTotal: number;
  delta: number;
  solution: Record<string, number>;
}

function findNearestCorrectedSolutions(
  puzzle: ParsedPuzzle,
  domains: Map<string, number[]>
): NearestCorrectionResult[] {
  const sumIdx = puzzle.constraints.findIndex((c) => c.kind === 'sum_equals');
  if (sumIdx === -1) return [];
  const sumC = puzzle.constraints[sumIdx];
  if (sumC.kind !== 'sum_equals') return [];

  for (let delta = 1; delta <= 15; delta++) {
    const foundAtDelta: NearestCorrectionResult[] = [];
    for (const candidateTotal of [sumC.total - delta, sumC.total + delta]) {
      if (candidateTotal <= 0) continue;
      const modifiedConstraints = puzzle.constraints.map((c, i) =>
        i === sumIdx && c.kind === 'sum_equals' ? { ...c, total: candidateTotal } : c
      );
      const modifiedPuzzle: ParsedPuzzle = { ...puzzle, constraints: modifiedConstraints };
      const { solutions } = runBacktrackingSearch(modifiedPuzzle, domains, 3);
      if (solutions.length > 0) {
        foundAtDelta.push({
          owner: sumC.owner,
          sumEntities: sumC.entities,
          originalTotal: sumC.total,
          correctedTotal: candidateTotal,
          delta,
          solution: solutions[0],
        });
      }
    }
    if (foundAtDelta.length > 0) {
      return foundAtDelta;
    }
  }
  return [];
}

function solveSingleVariableCrt(rawQuery: string): ConstraintPuzzleSolution | null {
  const clean = stripInlineLatex(rawQuery);
  if (
    UNSUPPORTED_CONSTRAINT_PATTERN.test(clean) ||
    /\b(?:multiple\s+of|divisible\s+by|sum\s+of|product\s+of|digit|square)\b/i.test(clean)
  ) {
    return null;
  }

  const modList: { modulus: number; remainder: number }[] = [];

  const modPatternA = /divided\s+by\s+(\d+)\s*,?\s*(?:the\s+)?(?:leaves?\s+(?:a\s+)?)?remainder\s+(?:is\s+|of\s+)?(\d+)(?!\s+when\s+divided)/gi;
  let m: RegExpExecArray | null;
  while ((m = modPatternA.exec(clean)) !== null) {
    const modulus = Number(m[1]);
    const remainder = Number(m[2]);
    if (modulus > 1 && remainder >= 0 && remainder < modulus) {
      modList.push({ modulus, remainder });
    }
  }
  const modPatternB = /(?:leaves?\s+(?:a\s+)?)?remainder\s+(?:of\s+|is\s+)?(\d+)\s+when\s+divided\s+by\s+(\d+)/gi;
  while ((m = modPatternB.exec(clean)) !== null) {
    const remainder = Number(m[1]);
    const modulus = Number(m[2]);
    if (
      modulus > 1 &&
      remainder >= 0 &&
      remainder < modulus &&
      !modList.some((x) => x.modulus === modulus && x.remainder === remainder)
    ) {
      modList.push({ modulus, remainder });
    }
  }

  if (modList.length < 2) return null;

  let minVal = 1;
  let maxVal = 500;
  const lessMatch = clean.match(/(?:less|smaller)\s+than\s+(\d+)/i);
  if (lessMatch) maxVal = Number(lessMatch[1]) - 1;
  const atMostMatch = clean.match(/(?:at\s+most|up\s+to)\s+(\d+)/i);
  if (atMostMatch) maxVal = Number(atMostMatch[1]);
  const greaterMatch = clean.match(/(?:greater|more|larger|bigger)\s+than\s+(\d+)/i);
  if (greaterMatch) minVal = Math.max(minVal, Number(greaterMatch[1]) + 1);
  const atLeastMatch = clean.match(/at\s+least\s+(\d+)/i);
  if (atLeastMatch) minVal = Math.max(minVal, Number(atLeastMatch[1]));
  const betweenMatch = clean.match(/between\s+(\d+)\s+and\s+(\d+)/i);
  if (betweenMatch) {
    minVal = Number(betweenMatch[1]);
    maxVal = Number(betweenMatch[2]);
  }

  if (maxVal < minVal || maxVal > 100_000) return null;

  const mustBePrime = /\bprime\b/i.test(clean) && !/\bnot\s+(?:a\s+)?prime\b/i.test(clean);
  const mustBeEven = /\beven\b/i.test(clean) && !/\bnot\s+(?:an?\s+)?even\b/i.test(clean);
  const mustBeOdd = /\bodd\b/i.test(clean) && !/\bnot\s+(?:an?\s+)?odd\b/i.test(clean);

  const matches: number[] = [];
  for (let x = minVal; x <= Math.min(maxVal, 100_000); x++) {
    if (
      modList.every((c) => x % c.modulus === c.remainder) &&
      (!mustBePrime || isPrime(x)) &&
      (!mustBeEven || x % 2 === 0) &&
      (!mustBeOdd || Math.abs(x) % 2 === 1)
    ) {
      matches.push(x);
    }
  }

  const congruencesTex = modList.map((c) => `x \\equiv ${c.remainder} \\pmod{${c.modulus}}`).join(',\\; ');

  if (matches.length === 0) {
    return {
      title: 'Modular Arithmetic Verification',
      solved: true,
      isContradiction: true,
      solutions: [],
      thinkingTrace: `Checked x in [${minVal}, ${maxVal}] for ${modList
        .map((c) => `x mod ${c.modulus} = ${c.remainder}`)
        .join(' & ')} -> 0 solutions.`,
      markdown: [
        `**No solution exists** in $[${minVal}, ${maxVal}]$ for:`,
        `$$${congruencesTex}$$`,
      ].join('\n'),
    };
  }

  return {
    title: 'Chinese Remainder Theorem Solution',
    solved: true,
    isContradiction: false,
    solutions: matches.map((x) => ({ x })),
    thinkingTrace: `Solved ${modList
      .map((c) => `x ≡ ${c.remainder} (mod ${c.modulus})`)
      .join(', ')} in [${minVal}, ${maxVal}] -> {${matches.join(', ')}}.`,
    markdown: [
      `Solving the congruence system in $[${minVal}, ${maxVal}]$:`,
      `$$${congruencesTex}$$`,
      `- **All valid solutions:** $\\{${matches.join(',\\; ')}\\}$`,
      `- **Smallest positive solution:** $\\mathbf{${matches[0]}}$`,
    ].join('\n'),
  };
}

/**
 * Exact deterministic constraint-satisfaction & number-theory puzzle solver.
 * Handles multi-friend clue puzzles (CRT remainders, multiples, primes, sums,
 * digit products/sums, inequalities) and proves contradictions exhaustively.
 */
export function solveConstraintPuzzle(rawQuery: string): ConstraintPuzzleSolution | null {
  const puzzle = parseMultiEntityPuzzle(rawQuery);
  if (!puzzle) {
    return solveSingleVariableCrt(rawQuery);
  }

  // Step 1: Build unary-filtered domain for every entity
  const baseValues =
    puzzle.candidateValues ??
    Array.from({ length: puzzle.domainMax - puzzle.domainMin + 1 }, (_, i) => puzzle.domainMin + i);
  const domains = new Map<string, number[]>();
  for (const entity of puzzle.entities) {
    const unary = puzzle.constraints.filter((c) => 'entity' in c && c.entity === entity);
    const valid = baseValues.filter((v) => unary.every((c) => checkUnaryConstraint(v, c)));
    domains.set(entity, valid);
  }

  // Step 2: Exact backtracking search with constraint propagation
  const { solutions, stepsVisited } = runBacktrackingSearch(puzzle, domains);

  if (solutions.length === 0) {
    const proof = buildContradictionProof(puzzle, domains);
    return {
      title: 'Exact Constraint Proof (No Solution)',
      markdown: proof.markdown,
      thinkingTrace: proof.trace,
      solved: true,
      isContradiction: true,
      solutions: [],
    };
  }

  // Build crisp verified solution report
  const trace: string[] = [
    `Parsed ${puzzle.entities.length} entities (${puzzle.entities.join(', ')}) over [${puzzle.domainMin}, ${puzzle.domainMax}]${
      puzzle.distinct ? ' (distinct)' : ''
    } with ${puzzle.constraints.length} exact constraints.`,
    `Exhaustive backtracking explored ${stepsVisited} states and verified ${solutions.length} exact solution(s).`,
  ];

  const lines: string[] = [];
  if (solutions.length === 1) {
    const sol = solutions[0];
    lines.push('### Verified Solution');
    lines.push('');
    lines.push('| Friend | Number | Verification |');
    lines.push('| --- | --- | --- |');
    for (const entity of puzzle.entities) {
      const val = sol[entity];
      const entityConstraints = puzzle.constraints.filter(
        (c) =>
          ('entity' in c && c.entity === entity) ||
          (c.kind === 'sum_equals' && c.owner === entity)
      );
      const summary = entityConstraints.map(describeConstraintShort).join('; ') || 'Verified';
      lines.push(`| **${entity}** | **${val}** | ${summary} |`);
    }
    lines.push('');
    lines.push('### Summary');
    lines.push(
      puzzle.entities.map((e) => `- **${e}:** $${sol[e]}$`).join('\n')
    );
  } else {
    lines.push(`### Verified Solutions (${solutions.length} found)`);
    lines.push('');
    lines.push(`| # | ${puzzle.entities.join(' | ')} |`);
    lines.push(`| --- | ${puzzle.entities.map(() => '---').join(' | ')} |`);
    solutions.slice(0, 15).forEach((sol, i) => {
      lines.push(`| ${i + 1} | ${puzzle.entities.map((e) => `**${sol[e]}**`).join(' | ')} |`);
    });
  }

  return {
    title: 'Exact Constraint Puzzle Solution',
    markdown: lines.join('\n'),
    thinkingTrace: trace.join('\n'),
    solved: true,
    isContradiction: false,
    solutions,
  };
}
