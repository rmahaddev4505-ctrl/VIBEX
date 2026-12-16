import type { KnowledgeDocument } from '../types.js';

export interface RagRetrievalMatch {
  documentId: string;
  documentTitle: string;
  category: string;
  chunkIndex: number;
  snippet: string;
  score: number;
}

const SHORT_DOMAIN_TERMS = new Set([
  'qft',
  'qpe',
  'vqe',
  'qec',
  'rsa',
  'aes',
  'ghz',
  'epr',
  '1d',
  '2d',
  '3d',
  't1',
  't2',
  'pi',
]);

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'what',
  'how',
  'why',
  'does',
  'are',
  'can',
  'you',
  'into',
  'onto',
  'over',
  'under',
  'about',
  'explain',
  'tell',
  'give',
  'using',
  'when',
  'where',
  'which',
  'whose',
  'whom',
  'who',
  'their',
  'there',
  'here',
  'they',
  'them',
  'have',
  'has',
  'had',
  'been',
  'was',
  'were',
  'not',
  'did',
  'but',
  'out',
  'any',
  'our',
  'she',
  'him',
  'her',
  'his',
  'its',
  'may',
  'will',
  'would',
  'could',
  'should',
  'very',
  'just',
  'then',
  'other',
  'another',
  'first',
  'second',
  'third',
  'last',
  'next',
  'same',
  'such',
  'both',
  'few',
  'many',
  'much',
  'own',
  'every',
  'again',
  'after',
  'before',
  'while',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'number',
  'numbers',
  'integer',
  'integers',
  'odd',
  'even',
  'list',
  'different',
  'greater',
  'less',
  'divided',
  'remainder',
  'sum',
  'product',
  'difference',
  'multiple',
  'smallest',
  'largest',
  'equals',
  'equal',
  'friend',
  'friends',
  'choose',
  'chose',
  'chosen',
  'pick',
  'picked',
  'following',
  'clues',
  'clue',
  'also',
  'only',
  'always',
  'never',
  'all',
  'some',
  'each',
  'between',
  'than',
  'most',
  'more',
  'positive',
  'digits',
  'distinct',
  'without',
  'say',
  'says',
  'said',
]);

export function tokenizeForSearch(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_+|-]/g, ' ')
    .split(/\s+/)
    .filter(
      (tok) =>
        (tok.length >= 3 || SHORT_DOMAIN_TERMS.has(tok)) &&
        !/^\d+$/.test(tok) &&
        !STOP_WORDS.has(tok)
    );
}

export function chunkDocumentText(text: string, chunkSize = 460, overlap = 80): string[] {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  const paragraphs = clean.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    if ((current + '\n\n' + para).length <= chunkSize) {
      current = current ? `${current}\n\n${para}` : para;
    } else {
      if (current) chunks.push(current);
      if (para.length <= chunkSize) {
        let tail = '';
        if (current) {
          const rawTail = current.slice(-overlap);
          const firstSpace = rawTail.indexOf(' ');
          tail = firstSpace >= 0 ? rawTail.slice(firstSpace + 1).trim() : rawTail.trim();
        }
        current = tail ? `${tail} ${para}`.trim() : para;
      } else {
        // Slice long paragraph on word boundaries so excerpts never begin mid-word
        let start = 0;
        while (start < para.length) {
          let end = Math.min(para.length, start + chunkSize);
          if (end < para.length) {
            const lastSpace = para.lastIndexOf(' ', end);
            if (lastSpace > start + Math.floor(chunkSize * 0.5)) {
              end = lastSpace;
            }
          }
          const slice = para.slice(start, end).trim();
          if (slice) chunks.push(slice);
          if (end >= para.length) break;
          let nextStart = Math.max(start + 1, end - overlap);
          const nextSpace = para.indexOf(' ', nextStart);
          if (nextSpace !== -1 && nextSpace < end) {
            nextStart = nextSpace + 1;
          }
          start = nextStart;
        }
        current = '';
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * Pure offline BM25 retrieval across encrypted-at-rest knowledge chunks.
 */
export function searchKnowledgeBase(
  query: string,
  documents: KnowledgeDocument[],
  topK = 3
): RagRetrievalMatch[] {
  const queryTerms = Array.from(new Set(tokenizeForSearch(query)));
  if (queryTerms.length === 0 || documents.length === 0) return [];

  interface IndexedChunk {
    doc: KnowledgeDocument;
    chunkIndex: number;
    text: string;
    tokens: string[];
    termFreq: Map<string, number>;
  }

  const indexed: IndexedChunk[] = [];
  const docFreq = new Map<string, number>();

  for (const doc of documents) {
    const chunks = doc.chunks.length > 0 ? doc.chunks : chunkDocumentText(doc.content);
    chunks.forEach((text: string, chunkIndex: number) => {
      const tokens = tokenizeForSearch(text);
      const tf = new Map<string, number>();
      for (const t of tokens) {
        tf.set(t, (tf.get(t) ?? 0) + 1);
      }
      for (const uniqueTerm of tf.keys()) {
        docFreq.set(uniqueTerm, (docFreq.get(uniqueTerm) ?? 0) + 1);
      }
      indexed.push({ doc, chunkIndex, text, tokens, termFreq: tf });
    });
  }

  const N = indexed.length;
  if (N === 0) return [];
  const avgLen = indexed.reduce((acc, c) => acc + c.tokens.length, 0) / N || 1;
  const k1 = 1.5;
  const b = 0.75;

  const scored: RagRetrievalMatch[] = [];
  for (const item of indexed) {
    let score = 0;
    let matchedTerms = 0;
    let titleMatches = 0;
    const titleTokens = new Set(tokenizeForSearch(item.doc.title));

    for (const term of queryTerms) {
      const df = docFreq.get(term) ?? 0;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      const freq = item.termFreq.get(term) ?? 0;
      if (freq > 0) {
        matchedTerms++;
        const denom = freq + k1 * (1 - b + b * (item.tokens.length / avgLen));
        score += idf * ((freq * (k1 + 1)) / denom);
      }
      if (titleTokens.has(term)) {
        titleMatches++;
        score += 0.9;
      }
    }

    const passesBuiltInGate =
      !item.doc.builtIn || (score >= 2.2 && (matchedTerms >= 2 || titleMatches >= 1));
    const minThreshold = item.doc.builtIn ? 2.2 : 0.45;
    if (score >= minThreshold && passesBuiltInGate && (matchedTerms > 0 || titleMatches > 0)) {
      scored.push({
        documentId: item.doc.id,
        documentTitle: item.doc.title,
        category: item.doc.category,
        chunkIndex: item.chunkIndex,
        snippet: item.text,
        score: Number(score.toFixed(4)),
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, topK);
}

export const BUILTIN_KNOWLEDGE_PACKS: KnowledgeDocument[] = [
  {
    id: 'pack-quantum-qec',
    title: 'Surface Codes, Stabilizers & Fault-Tolerant QEC',
    category: 'Quantum Error Correction',
    builtIn: true,
    createdAt: 1764200000000,
    updatedAt: 1764200000000,
    content: `Surface Code Error Correction encodes one logical qubit into an LxL lattice of physical data qubits with code distance d = L. Its fault-tolerance threshold under circuit-level depolarizing noise is approximately p_th ≈ 1% (0.5% to 1.1% depending on decoder).

Logical error rate scales exponentially with code distance below threshold: P_L ~ 0.1 * (p / p_th)^((d + 1) / 2). A distance-d rotated surface code requires d^2 data qubits and d^2 - 1 ancilla (measure) qubits, totaling 2d^2 - 1 physical qubits per logical qubit.

Stabilizer Formalism: X-type (star) and Z-type (plaquette) four-body Pauli operators commute with one another ([A_v, B_p] = 0). Single-qubit Pauli errors flip adjacent syndromes, which are decoded via Minimum-Weight Perfect Matching (MWPM) or Union-Find decoders.

Non-Clifford T gates cannot be executed transversally on 2D surface codes and require Magic State Distillation (e.g., 15-to-1 Bravyi-Kitaev protocol) consuming significant physical qubit overhead.`,
    chunks: [],
  },
  {
    id: 'pack-quantum-algos',
    title: 'QFT, Quantum Phase Estimation, VQE & Teleportation',
    category: 'Quantum Algorithms',
    builtIn: true,
    createdAt: 1764200000001,
    updatedAt: 1764200000001,
    content: `Quantum Fourier Transform (QFT) maps computational basis state |x> to (1/sqrt(2^n)) sum_{k=0}^{2^n-1} exp(2*pi*i*x*k / 2^n) |k>. While classical FFT requires O(n * 2^n) gates, QFT uses only O(n^2) Hadamard and controlled-phase R_k gates (or O(n log n) for approximate QFT).

Quantum Phase Estimation (QPE) estimates eigenphase theta of unitary U|u> = exp(2*pi*i*theta)|u> to m bits of precision using controlled-U^(2^j) powers followed by inverse QFT^dagger. QPE is the subroutine at the heart of Shor's factoring algorithm and HHL linear systems solver.

Quantum Teleportation transfers an unknown single-qubit state |psi> = alpha|0> + beta|1> using 1 shared Bell pair |Phi+> and 2 classical bits. Alice applies CNOT(psi->a), H(psi), measures both qubits, and sends classical bits (m1, m2) to Bob, who applies X^(m2) Z^(m1) to recover |psi> exactly without violating the No-Cloning Theorem.

Variational Quantum Eigensolver (VQE) is a hybrid NISQ algorithm minimizing energy expectation E(theta) = <psi(theta)|H|psi(theta)> via the variational principle E(theta) >= E_0 using parameterized ansatz circuits and classical optimizers (COBYLA, SPSA, BFGS).`,
    chunks: [],
  },
  {
    id: 'pack-post-quantum-crypto',
    title: 'Post-Quantum Cryptography: ML-KEM, ML-DSA & AES-256-GCM',
    category: 'Cryptography & Security',
    builtIn: true,
    createdAt: 1764200000002,
    updatedAt: 1764200000002,
    content: `Post-Quantum Cryptography (NIST FIPS 203, 204, 205) replaces Shor-vulnerable RSA and ECC with lattice-based and hash-based schemes. ML-KEM (CRYSTALS-Kyber, FIPS 203) relies on the Module Learning With Errors (MLWE) hardness problem for key encapsulation, while ML-DSA (CRYSTALS-Dilithium, FIPS 204) provides lattice digital signatures.

Symmetric Security Against Grover's Algorithm: Grover's search reduces brute-force key recovery of an n-bit symmetric cipher from O(2^n) to O(2^(n/2)). Therefore, AES-128 drops to ~64-bit quantum security, whereas AES-256-GCM retains 128-bit post-quantum security margin—making AES-256-GCM with 96-bit unique IVs and 128-bit authentication tags quantum-resistant for local vault storage.

Android Hardware Security Stack: Combining Room + SQLCipher (256-bit SQLite page encryption) with Android Keystore AES-256-GCM field-level encryption, PBKDF2/Argon2 key stretching, FLAG_SECURE screen guard, and SHA-256 model integrity verification provides defense-in-depth for air-gapped 8 GB RAM smartphones.`,
    chunks: [],
  },
  {
    id: 'pack-qalr-mastery',
    title: 'QALR Mastery: Quantitative Aptitude & Logical Reasoning',
    category: 'QALR Reasoning',
    builtIn: true,
    createdAt: 1764200000003,
    updatedAt: 1764200000003,
    content: `QALR (Quantitative Aptitude & Logical Reasoning) covers high-speed mathematical deduction, combinatorics, probability, syllogisms, number series, and multi-constraint logic puzzles.

Combinatorics & Probability: Permutations P(n, r) = n! / (n - r)! count ordered arrangements; Combinations C(n, r) = n! / (r!(n - r)!) count unordered selections. Bayes' Theorem updates conditional probability: P(A|B) = P(B|A) * P(A) / P(B).

Rates, Ratios & Growth: Combined work rate satisfies 1/T = 1/t_1 + 1/t_2. Relative speed for moving objects is v_1 + v_2 (opposite directions) or |v_1 - v_2| (same direction). Compound interest grows as A = P(1 + r/n)^(nt).

Logical Deduction & Syllogisms: Represent universal statements ("All A are B") as A subset B and particular statements ("Some A are B") as A intersect B != empty. Check contrapositives (If P -> Q, then not-Q -> not-P) and never assume converse (Q -> P) or inverse (not-P -> not-Q) without explicit proof.`,
    chunks: [],
  },
  {
    id: 'pack-vcar-mastery',
    title: 'VCAR Mastery: Verbal Comprehension & Analytical Reasoning',
    category: 'VCAR Reasoning',
    builtIn: true,
    createdAt: 1764200000004,
    updatedAt: 1764200000004,
    content: `VCAR (Verbal Comprehension & Analytical Reasoning) evaluates deep argument structure, hidden assumptions, logical strengthening/weakening, inference validation, and precision reading comprehension.

Critical Reasoning Framework: Break every argument into Premise(s) -> Unstated Assumption -> Conclusion. To weaken an argument, attack the link between premise and conclusion or introduce an alternative cause. To strengthen, eliminate alternative explanations or confirm the bridging assumption.

Necessary vs Sufficient Assumptions: A necessary assumption must be true for the conclusion to hold (apply the Negation Test: if negating the statement destroys the conclusion, it is necessary). A sufficient assumption guarantees the conclusion logically follows from the premises.

Inference Discipline: Valid inferences must be 100% logically entailed by the passage text without introducing outside assumptions, extreme quantifiers ("always", "never", "only"), or reversed causality.`,
    chunks: [],
  },
  {
    id: 'pack-quantum-physics',
    title: 'Quantum Mechanics, Schrödinger Equation & Relativistic Physics',
    category: 'Quantum Physics',
    builtIn: true,
    createdAt: 1764200000005,
    updatedAt: 1764200000005,
    content: `Time-Dependent Schrödinger Equation: i * hbar * d|psi(t)>/dt = H |psi(t)>, where H = -((hbar^2)/(2m)) * nabla^2 + V(r) is the Hamiltonian operator. For a 1D infinite square well of width L, quantized energy eigenvalues are E_n = (n^2 * pi^2 * hbar^2) / (2 * m * L^2) for n = 1, 2, 3, ...

Quantum Harmonic Oscillator: Energy levels are E_n = (n + 1/2) * hbar * omega, with non-zero zero-point energy E_0 = (1/2) * hbar * omega driven by the Heisenberg Uncertainty Principle: Delta_x * Delta_p >= hbar / 2.

Quantum Tunneling & De Broglie Wavelength: Matter waves obey lambda = h / p, and a particle of energy E < V_0 tunneling through a rectangular barrier of width a has transmission probability T ~ exp(-2 * kappa * a) where kappa = sqrt(2m(V_0 - E)) / hbar.

Special Relativity & Dirac Energy-Momentum Relation: E^2 = (p*c)^2 + (m_0*c^2)^2, with Lorentz factor gamma = 1 / sqrt(1 - v^2/c^2), time dilation Delta_t = gamma * Delta_t_0, and length contraction L = L_0 / gamma.`,
    chunks: [],
  },
].map((doc) => ({
  ...doc,
  chunks: chunkDocumentText(doc.content),
}));
