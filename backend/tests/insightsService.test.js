import { describe, it, expect, vi } from 'vitest';
import {
  chunkArray,
  fetchAllPaginated,
  keepLatestSubmissions,
  selectAttempts,
} from '../services/insightsService.js';

describe('insightsService helpers', () => {
  describe('chunkArray', () => {
    it('splits arrays into batches of the requested size', () => {
      const ids = Array.from({ length: 250 }, (_, i) => `id-${i}`);
      const chunks = chunkArray(ids, 100);
      expect(chunks).toHaveLength(3);
      expect(chunks[0]).toHaveLength(100);
      expect(chunks[1]).toHaveLength(100);
      expect(chunks[2]).toHaveLength(50);
    });

    it('returns empty array for empty or non-array input', () => {
      expect(chunkArray([], 100)).toEqual([]);
      expect(chunkArray(null, 100)).toEqual([]);
    });
  });

  describe('fetchAllPaginated', () => {
    it('loops .range() across multiple pages for a 1500-row dataset', async () => {
      const totalRows = 1500;
      const allData = Array.from({ length: totalRows }, (_, i) => ({ id: i + 1 }));

      const buildQuery = vi.fn(async (_batch, from, to) => ({
        data: allData.slice(from, to + 1),
        error: null,
      }));

      const rows = await fetchAllPaginated(buildQuery, { pageSize: 1000 });

      expect(rows).toHaveLength(1500);
      expect(buildQuery).toHaveBeenCalledTimes(2);
      expect(buildQuery).toHaveBeenNthCalledWith(1, null, 0, 999);
      expect(buildQuery).toHaveBeenNthCalledWith(2, null, 1000, 1999);
    });

    it('fetches an extra terminating page when total rows is an exact multiple of pageSize', async () => {
      const allData = Array.from({ length: 2000 }, (_, i) => ({ id: i + 1 }));
      const buildQuery = vi.fn(async (_batch, from, to) => ({
        data: allData.slice(from, to + 1),
        error: null,
      }));

      const rows = await fetchAllPaginated(buildQuery, { pageSize: 1000 });

      expect(rows).toHaveLength(2000);
      expect(buildQuery).toHaveBeenCalledTimes(3);
      expect(buildQuery).toHaveBeenNthCalledWith(3, null, 2000, 2999);
    });

    it('paginates every batch when batches are supplied', async () => {
      const buildQuery = vi.fn(async (batch, from, to) => {
        const items = batch.map((id) => ({ id }));
        return { data: items.slice(from, to + 1), error: null };
      });

      const batches = chunkArray(['a', 'b', 'c', 'd', 'e'], 2);
      const rows = await fetchAllPaginated(buildQuery, { batches, pageSize: 2 });

      expect(rows.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
      // Batch 1 (len 2 == pageSize): 2 calls; Batch 2 (len 2 == pageSize): 2 calls; Batch 3 (len 1 < pageSize): 1 call
      expect(buildQuery).toHaveBeenCalledTimes(5);
    });

    it('throws a structured 500 error with publicMessage on DB error', async () => {
      const buildQuery = vi.fn(async () => ({
        data: null,
        error: { message: 'connection reset' },
      }));

      await expect(
        fetchAllPaginated(buildQuery, { context: 'test.query' })
      ).rejects.toMatchObject({
        statusCode: 500,
        publicMessage: 'Failed to load class insights. Please try again.',
      });
    });
  });

  describe('selectAttempts', () => {
    it('selects attempts and deduplicates the same student question across quizzes', () => {
      const rows = [
        {id:'a1',student_id:'s',quiz_id:'a',question_id:'q',attempt_number:1,submitted_at:'2026-01-01'},
        {id:'a2',student_id:'s',quiz_id:'a',question_id:'q',attempt_number:2,submitted_at:'2026-01-02'},
        {id:'b1',student_id:'s',quiz_id:'b',question_id:'q',attempt_number:1,submitted_at:'2026-01-03'},
      ];
      expect(keepLatestSubmissions(selectAttempts(rows, [], 'first')).map(x=>x.id)).toEqual(['b1']);
      expect(keepLatestSubmissions(selectAttempts(rows, [], 'latest')).map(x=>x.id)).toEqual(['b1']);
    });
    it('chooses highest correct count and latest on ties', () => {
      const rows=[{id:'one',student_id:'s',quiz_id:'a',question_id:'q1',attempt_number:1},{id:'two',student_id:'s',quiz_id:'a',question_id:'q1',attempt_number:2},{id:'two-b',student_id:'s',quiz_id:'a',question_id:'q2',attempt_number:2}];
      expect(selectAttempts(rows,[{submission_id:'one',is_correct:true},{submission_id:'two',is_correct:true}],'best').map(x=>x.id)).toEqual(['two','two-b']);
    });
  });

  describe('keepLatestSubmissions', () => {
    it('keeps only the latest submission per (student_id, question_id)', () => {
      const subs = [
        { id: 'sub-1', student_id: 's1', question_id: 'q1', submitted_at: '2026-01-01T10:00:00Z' },
        { id: 'sub-2', student_id: 's1', question_id: 'q1', submitted_at: '2026-01-02T10:00:00Z' },
        { id: 'sub-3', student_id: 's1', question_id: 'q1', submitted_at: '2026-01-01T12:00:00Z' },
        { id: 'sub-4', student_id: 's1', question_id: 'q2', submitted_at: '2026-01-01T10:00:00Z' },
        { id: 'sub-5', student_id: 's2', question_id: 'q1', submitted_at: '2026-01-01T09:00:00Z' },
      ];

      const latest = keepLatestSubmissions(subs);
      expect(latest.map((s) => s.id).sort()).toEqual(['sub-2', 'sub-4', 'sub-5']);
    });
  });
});
