import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_KNOWLEDGE_PACKS,
  chunkDocumentText,
  searchKnowledgeBase,
} from './localRagEngine';
import type { KnowledgeDocument } from '../types';

test('chunkDocumentText splits multi-paragraph notes cleanly', () => {
  const text = 'Paragraph one about surface codes.\n\nParagraph two about ML-KEM lattices.';
  const chunks = chunkDocumentText(text, 45, 10);
  assert.ok(chunks.length >= 2);
});

test('BM25 searchKnowledgeBase ranks relevant built-in and custom documents first', () => {
  const customDoc: KnowledgeDocument = {
    id: 'custom-1',
    title: 'Mahaddev Secret Lab Note',
    category: 'Custom',
    content: 'The custom superconducting fluxonium qubit achieved T1 coherence of 940 microseconds.',
    chunks: [
      'The custom superconducting fluxonium qubit achieved T1 coherence of 940 microseconds.',
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    builtIn: false,
  };

  const results = searchKnowledgeBase(
    'fluxonium qubit T1 coherence microseconds',
    [customDoc, ...BUILTIN_KNOWLEDGE_PACKS],
    3
  );
  assert.ok(results.length >= 1);
  assert.equal(results[0].documentTitle, 'Mahaddev Secret Lab Note');
  assert.match(results[0].snippet, /940 microseconds/);

  const qecResults = searchKnowledgeBase(
    'surface code error threshold logical qubit',
    BUILTIN_KNOWLEDGE_PACKS,
    2
  );
  assert.ok(qecResults.length >= 1);
  assert.match(qecResults[0].documentTitle, /Error Correction|Surface Code/i);

  const unrelatedPuzzleHits = searchKnowledgeBase(
    `Three friends—Aman, Bina, and Chetan—each choose a different number from the list: 4, 7, 10.
1. Aman: "My number is an odd number."
2. Bina: "My number is greater than Aman's number."
3. Chetan: "My number is not 4."
Which number did each friend choose?`,
    BUILTIN_KNOWLEDGE_PACKS,
    3
  );
  assert.equal(unrelatedPuzzleHits.length, 0);
});

