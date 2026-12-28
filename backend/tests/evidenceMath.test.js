import { describe, it, expect } from 'vitest';
import { buildSessions, conceptState, measurementSeries } from '../services/evidence/evidenceMath.js';

const quiz = (session_id, at, correct, concept_id = 'c1', source = 'quiz', assisted = false) =>
  ({ student_id: 's1', concept_id, source, session_id, at, correct, assisted });

describe('evidenceMath', () => {
  it('scores an improving student with recency decay and exposes session measurements', () => {
    const sessions = buildSessions(['old', 'mid', 'new'].flatMap((id, index) => Array.from({ length: 3 }, (_, j) =>
      quiz(id, `2025-01-0${index + 1}T00:00:0${j}Z`, index > 0))));
    const state = conceptState(sessions);
    expect(state.score).toBeCloseTo((0 * 0.64 + 1 * 0.8 + 1) / 2.44);
    expect(state.level).toBe('developing');
    const points = measurementSeries(sessions, 'c1').map((x) => x.score);
    expect(points[0]).toBe(0);
    expect(points[1]).toBeCloseTo(1 / 1.8);
    expect(points[2]).toBeCloseTo(1.8 / 2.44);
  });

  it('does not call one lucky answer a gap and respects confidence threshold', () => {
    const state = conceptState(buildSessions([quiz('one', '2025-01-01T00:00:00Z', false)]));
    expect(state.confidence).toBeCloseTo(1 / 9);
    expect(state.level).toBe('not_enough_data');
  });

  it('keeps quiz retakes as separate evidence sessions', () => {
    const sessions = buildSessions([
      quiz('quiz-1:1', '2025-01-01T00:00:00Z', false),
      quiz('quiz-1:2', '2025-01-02T00:00:00Z', true),
    ]);
    expect(sessions).toHaveLength(2);
    expect(sessions.map((s) => s.session_id)).toEqual(['quiz-1:1', 'quiz-1:2']);
  });

  it('weights mixed sources and applies partial hint credit', () => {
    const sessions = buildSessions([
      ...Array.from({ length: 3 }, (_, i) => quiz('q', `2025-01-01T00:00:0${i}Z`, true)),
      ...Array.from({ length: 3 }, (_, i) => quiz('d', `2025-01-02T00:00:0${i}Z`, true, 'c1', 'diagnostic')),
      ...Array.from({ length: 3 }, (_, i) => quiz('p', `2025-01-03T00:00:0${i}Z`, true, 'c1', 'practice', true)),
    ]);
    expect(sessions[2].credited_correct).toBe(1.5);
    expect(conceptState(sessions).evidence_weight).toBeCloseTo(1 + 1.5 + 0.4);
    expect(conceptState(sessions).score).toBeCloseTo((0.64 + 1.2 + 0.2) / 2.24);
  });

  it('filters asOf and breaks timestamp ties deterministically', () => {
    const sessions = buildSessions([
      quiz('b', '2025-01-02T00:00:00Z', true), quiz('a', '2025-01-02T00:00:00Z', false),
      quiz('later', '2025-01-03T00:00:00Z', true),
    ]);
    expect(sessions.map((s) => s.session_id)).toEqual(['a', 'b', 'later']);
    expect(conceptState(sessions, { asOf: '2025-01-02T23:59:59Z' }).sessions_count).toBe(2);
  });

  it('handles 2,500 rows without quadratic session construction', () => {
    const rows = Array.from({ length: 2500 }, (_, i) => quiz(`s${i}`, new Date(1735689600000 + i * 1000).toISOString(), i % 2 === 0));
    const start = performance.now();
    const sessions = buildSessions(rows);
    const state = conceptState(sessions);
    expect(sessions).toHaveLength(2500);
    expect(state.answers).toBe(2500);
    expect(performance.now() - start).toBeLessThan(1500);
  });
});
