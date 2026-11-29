import assert from 'node:assert/strict';
import test from 'node:test';
import { snapToSentenceBoundaries } from '../services/boundarySnapper.js';
import { alignBeatsToWords } from '../services/audioLibrary.js';
import { computeStructureSignature, scoreStructureSimilarity } from '../services/scriptStudio.js';

test('snapToSentenceBoundaries avoids starting on conjunctions and ends with +0.3s pad', () => {
  const words = [
    { word: 'Hey', start: 1.0, end: 1.2 },
    { word: 'everyone.', start: 1.3, end: 1.8 },
    { word: 'And', start: 2.2, end: 2.4 },
    { word: 'Rockstar', start: 2.5, end: 3.0 },
    { word: 'hid', start: 3.1, end: 3.3 },
    { word: 'this', start: 3.4, end: 3.6 },
    { word: 'secret', start: 3.7, end: 4.1 },
    { word: 'mechanic.', start: 4.2, end: 4.8 }
  ];
  const res = snapToSentenceBoundaries(2.2, 4.8, words, 30, 1, 20);
  assert.notEqual(res.startWord.toLowerCase(), 'and');
  assert.ok(res.end >= 5.0 && res.end <= 5.2);
});

test('alignBeatsToWords applies 0.2s L-cut lead on subsequent beats', () => {
  const beats: any[] = [
    { id: '1', chapterIndex: 0, chapterTitle: 'Hook', text: 'First beat.', visual: { type: 'stat_card' }, emphasisWords: [], factIds: [] },
    { id: '2', chapterIndex: 1, chapterTitle: 'Ch1', text: 'Second beat.', visual: { type: 'timeline' }, emphasisWords: [], factIds: [] }
  ];
  const words = [
    { word: 'First', start: 0.0, end: 0.4 },
    { word: 'beat.', start: 0.5, end: 1.0 },
    { word: 'Second', start: 1.5, end: 2.0 },
    { word: 'beat.', start: 2.1, end: 2.6 }
  ];
  const aligned = alignBeatsToWords(beats, words);
  assert.equal(aligned[0].startSec, 0);
  assert.equal(aligned[1].startSec, 1.3);
});

test('structure similarity flags identical structures and differentiates varied ones', () => {
  const seedA: any = { theme: 'vice_neon', layoutSet: [], transitionSet: ['hard', 'whip'], hookType: 'paradox', chapterCountTarget: 6 };
  const seedB: any = { theme: 'noir_gold', layoutSet: [], transitionSet: ['slide', 'hard'], hookType: 'myth_bust', chapterCountTarget: 5 };
  const beatsA: any[] = [{ chapterIndex: 1, visual: { type: 'stat_card' } }, { chapterIndex: 2, visual: { type: 'timeline' } }];
  const beatsB: any[] = [{ chapterIndex: 1, visual: { type: 'comparison' } }];

  const sigA = computeStructureSignature(seedA, beatsA);
  const sigB = computeStructureSignature(seedB, beatsB);
  assert.equal(scoreStructureSimilarity(sigA, sigA), 1);
  assert.ok(scoreStructureSimilarity(sigA, sigB) < 0.5);
});
