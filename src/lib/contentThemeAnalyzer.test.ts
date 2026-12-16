import test from 'node:test';
import assert from 'node:assert/strict';
import { selectRecommendationScoringPool } from './contentThemeAnalyzer.ts';

type Candidate = {
  id: string;
  starRating: 0 | 1 | 2 | 3 | null;
  hasProfileContradiction: boolean;
};

test('never returns 0-star titles, even if every candidate is rejected', () => {
  const candidates: Candidate[] = [
    { id: 'rejected-a', starRating: 0, hasProfileContradiction: false },
    { id: 'rejected-b', starRating: 0, hasProfileContradiction: true },
  ];
  assert.deepEqual(selectRecommendationScoringPool(candidates), []);
});

test('prefers contradiction-free candidates when at least two exist', () => {
  const candidates: Candidate[] = [
    { id: 'good-a', starRating: 3, hasProfileContradiction: false },
    { id: 'good-b', starRating: 2, hasProfileContradiction: false },
    { id: 'mismatch', starRating: null, hasProfileContradiction: true },
    { id: 'rejected', starRating: 0, hasProfileContradiction: false },
  ];
  assert.deepEqual(
    selectRecommendationScoringPool(candidates).map((item) => item.id),
    ['good-a', 'good-b']
  );
});

test('uses non-rejected fallback candidates if fewer than two compatible titles exist', () => {
  const candidates: Candidate[] = [
    { id: 'good-a', starRating: 3, hasProfileContradiction: false },
    { id: 'mismatch', starRating: null, hasProfileContradiction: true },
    { id: 'rejected', starRating: 0, hasProfileContradiction: false },
  ];
  assert.deepEqual(
    selectRecommendationScoringPool(candidates).map((item) => item.id),
    ['good-a', 'mismatch']
  );
});

test('returns an empty pool rather than falling back to 0-star candidates', () => {
  const candidates: Candidate[] = [
    { id: 'mismatch-rejected', starRating: 0, hasProfileContradiction: true },
  ];
  assert.equal(selectRecommendationScoringPool(candidates).length, 0);
});
