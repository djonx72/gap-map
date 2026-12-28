import { describe, it, expect } from 'vitest';
import {
  INSIGHT_THRESHOLDS,
  FALLBACK_ROOT_GAP_PREFIX,
  NEEDS_ATTENTION_MIN_ANSWERS,
  normaliseTopicKey,
  isUsableAnalysis,
  levelFromAccuracy,
  computeStudentTopicCells,
  rankWeakColumns,
  buildRoster,
  computeNeedsAttention,
  buildOverview,
  buildTopicLabelMap,
  buildTopicList,
  computeStudentOverallStats,
  buildHeatmap,
  buildStudentDetail,
  computeCommonGaps,
  buildTopicDetail,
  prepareReportCandidates,
} from '../services/insightsCalculations.js';

describe('insightsCalculations', () => {
  describe('constants', () => {
    it('exposes the expected thresholds and fallback prefix', () => {
      expect(INSIGHT_THRESHOLDS).toEqual({ strong: 0.8, weak: 0.5 });
      expect(FALLBACK_ROOT_GAP_PREFIX).toBe('Unable to diagnose');
    });
  });

  describe('normaliseTopicKey', () => {
    it('trims, collapses internal whitespace, and lowercases', () => {
      expect(normaliseTopicKey('  Linear   Equations \t ')).toBe('linear equations');
      expect(normaliseTopicKey('Quadratic\n\nFunctions')).toBe('quadratic functions');
      expect(normaliseTopicKey('Fractions')).toBe('fractions');
    });

    it('returns empty string for non-strings or whitespace-only input', () => {
      expect(normaliseTopicKey('')).toBe('');
      expect(normaliseTopicKey('   ')).toBe('');
      expect(normaliseTopicKey(null)).toBe('');
      expect(normaliseTopicKey(undefined)).toBe('');
    });
  });

  describe('isUsableAnalysis', () => {
    it('returns false for missing or non-object analysis', () => {
      expect(isUsableAnalysis(null)).toBe(false);
      expect(isUsableAnalysis(undefined)).toBe(false);
    });

    it('returns false for AI-failure fallback (confidence 0 or fallback prefix)', () => {
      expect(
        isUsableAnalysis({
          is_correct: false,
          root_gap: 'Unable to diagnose — AI engine error',
          confidence_score: 0,
        })
      ).toBe(false);

      expect(
        isUsableAnalysis({
          is_correct: false,
          root_gap: 'Unable to diagnose — AI engine error',
          confidence_score: '0.00',
        })
      ).toBe(false);

      // Even if confidence_score were non-zero, fallback prefix disqualifies it
      expect(
        isUsableAnalysis({
          is_correct: false,
          root_gap: 'Unable to diagnose due to timeout',
          confidence_score: 0.5,
        })
      ).toBe(false);

      // Even if root_gap were different, confidence_score === 0 disqualifies it
      expect(
        isUsableAnalysis({
          is_correct: false,
          root_gap: 'Some gap',
          confidence_score: 0,
        })
      ).toBe(false);
    });

    it('returns true for blank-answer analysis (No answer submitted, confidence 1.00)', () => {
      expect(
        isUsableAnalysis({
          is_correct: false,
          root_gap: 'No answer submitted',
          confidence_score: 1.0,
        })
      ).toBe(true);
    });

    it('returns true for normal correct and incorrect analyses', () => {
      expect(
        isUsableAnalysis({
          is_correct: true,
          root_gap: null,
          confidence_score: 0.95,
        })
      ).toBe(true);

      expect(
        isUsableAnalysis({
          is_correct: false,
          root_gap: 'Sign error when transposing terms',
          confidence_score: 0.85,
        })
      ).toBe(true);
    });

    it('returns true for deterministic MCQ analyses (correct, invalid, wrong-AI-unavailable)', () => {
      expect(
        isUsableAnalysis({
          is_correct: true,
          root_gap: null,
          explanation: 'Correct — well done.',
          teacher_report: 'Answered correctly (graded automatically).',
          confidence_score: 1.0,
        })
      ).toBe(true);

      expect(
        isUsableAnalysis({
          is_correct: false,
          root_gap: null,
          explanation: "That answer wasn't one of the options.",
          teacher_report:
            'The submitted answer did not match any of the question options (graded automatically as incorrect).',
          confidence_score: 1.0,
        })
      ).toBe(true);

      expect(
        isUsableAnalysis({
          is_correct: false,
          root_gap: null,
          explanation:
            "That wasn't the right option this time. Take another look at this topic with your teacher.",
          teacher_report:
            'Graded automatically as incorrect. AI diagnosis was unavailable for this answer.',
          confidence_score: 1.0,
        })
      ).toBe(true);
    });
  });

  describe('levelFromAccuracy', () => {
    it('maps null/undefined/NaN to none', () => {
      expect(levelFromAccuracy(null)).toBe('none');
      expect(levelFromAccuracy(undefined)).toBe('none');
      expect(levelFromAccuracy(Number.NaN)).toBe('none');
    });

    it('maps boundary values to strong, weak, and critical', () => {
      expect(levelFromAccuracy(1)).toBe('strong');
      expect(levelFromAccuracy(0.8)).toBe('strong');
      expect(levelFromAccuracy(0.7999)).toBe('weak');
      expect(levelFromAccuracy(0.5)).toBe('weak');
      expect(levelFromAccuracy(0.4999)).toBe('critical');
      expect(levelFromAccuracy(0)).toBe('critical');
    });
  });

  describe('computeStudentTopicCells', () => {
    it('computes cells per student per normalised topic, ignoring non-usable analyses', () => {
      const dataset = {
        students: [
          { id: 's1', full_name: 'Student One' },
          { id: 's2', full_name: 'Student Two' },
        ],
        questions: [
          { id: 'q1', topic: 'Linear   Equations', topic_key: 'linear equations' },
          { id: 'q2', topic: 'linear equations', topic_key: 'linear equations' },
          { id: 'q3', topic: 'Fractions', topic_key: 'fractions' },
        ],
        answers: [
          // s1: 2 usable linear equations (1 correct, 1 blank/incorrect) -> 0.5 weak
          { student_id: 's1', question_id: 'q1', topic: 'Linear   Equations', topic_key: 'linear equations', analysed: true, is_correct: true },
          { student_id: 's1', question_id: 'q2', topic: 'linear equations', topic_key: 'linear equations', analysed: true, is_correct: false },
          // s1: fallback analysis on fractions -> ignored -> level 'none'
          { student_id: 's1', question_id: 'q3', topic: 'Fractions', topic_key: 'fractions', analysed: false, is_correct: null },
          // s2: 1 usable fractions (incorrect) -> 0 critical
          { student_id: 's2', question_id: 'q3', topic: 'Fractions', topic_key: 'fractions', analysed: true, is_correct: false },
        ],
      };

      const cells = computeStudentTopicCells(dataset);

      expect(cells).toEqual({
        s1: {
          'linear equations': { attempts: 2, correct: 1, pending: 0, accuracy: 0.5, level: 'weak' },
          fractions: { attempts: 0, correct: 0, pending: 1, accuracy: null, level: 'none' },
        },
        s2: {
          'linear equations': { attempts: 0, correct: 0, pending: 0, accuracy: null, level: 'none' },
          fractions: { attempts: 1, correct: 0, pending: 0, accuracy: 0, level: 'critical' },
        },
      });
    });
  });

  describe('buildOverview', () => {
    it('returns zeros and null accuracy for an empty class', () => {
      const overview = buildOverview({
        class: { id: 'c1', name: 'Empty Class', subject: 'Math' },
        students: [],
        questions: [],
        answers: [],
      });

      expect(overview).toEqual({
        class: { id: 'c1', name: 'Empty Class', subject: 'Math' },
        group_by: 'topic',
        unclassified_count: 0,
        student_count: 0,
        question_count: 0,
        students_with_submissions: 0,
        completed_students: 0,
        total_analysed_answers: 0,
        pending_analysis_count: 0,
        class_accuracy: null,
        students_needing_attention: 0,
        top_gaps: [],
        needs_attention: [],
      });
    });

    it('returns completed_students = 0 when class has students but zero questions', () => {
      const overview = buildOverview({
        class: { id: 'c2', name: 'No Questions', subject: 'Science' },
        students: [{ id: 's1', full_name: 'A' }],
        questions: [],
        answers: [],
      });

      expect(overview.student_count).toBe(1);
      expect(overview.question_count).toBe(0);
      expect(overview.completed_students).toBe(0);
      expect(overview.class_accuracy).toBeNull();
    });

    it('computes accurate counts with mixed correct, incorrect, blank, and fallback answers', () => {
      const dataset = {
        class: { id: 'c3', name: 'Algebra 101', subject: 'Mathematics' },
        students: [
          { id: 's1', full_name: 'Student A' },
          { id: 's2', full_name: 'Student B' },
          { id: 's3', full_name: 'Student C' },
        ],
        questions: [
          { id: 'q1', topic: 'Algebra', topic_key: 'algebra' },
          { id: 'q2', topic: 'Geometry', topic_key: 'geometry' },
        ],
        answers: [
          // s1 completed both questions, both usable & correct (100% strong in both topics)
          { student_id: 's1', question_id: 'q1', topic_key: 'algebra', analysed: true, is_correct: true },
          { student_id: 's1', question_id: 'q2', topic_key: 'geometry', analysed: true, is_correct: true },
          // s2 submitted both: q1 usable incorrect (0% critical in algebra), q2 fallback (pending)
          { student_id: 's2', question_id: 'q1', topic_key: 'algebra', analysed: true, is_correct: false },
          { student_id: 's2', question_id: 'q2', topic_key: 'geometry', analysed: false, is_correct: null },
          // s3 has no submissions
        ],
      };

      const overview = buildOverview(dataset);

      expect(overview).toEqual({
        class: { id: 'c3', name: 'Algebra 101', subject: 'Mathematics' },
        group_by: 'topic',
        unclassified_count: 0,
        student_count: 3,
        question_count: 2,
        students_with_submissions: 2,
        completed_students: 1, // only s1 has usable analyses for all 2 questions
        total_analysed_answers: 3, // s1(q1, q2) + s2(q1); fallback excluded
        pending_analysis_count: 1, // s2(q2) fallback
        class_accuracy: 2 / 3, // 2 correct / 3 usable analysed
        students_needing_attention: 0, // s2 has only 1 usable answer (< NEEDS_ATTENTION_MIN_ANSWERS=3) and no overdue quiz
        top_gaps: [],
        needs_attention: [],
      });
    });
  });

  describe('buildTopicList', () => {
    it('deduplicates normalised topics, keeps first-seen casing, counts questions, and sorts by label', () => {
      const topics = buildTopicList([
        { id: 'q1', topic: 'Linear   Equations', topic_key: 'linear equations' },
        { id: 'q2', topic: 'Fractions', topic_key: 'fractions' },
        { id: 'q3', topic: 'fractions', topic_key: 'fractions' },
        { id: 'q4', topic: 'linear equations', topic_key: 'linear equations' },
      ]);

      expect(topics).toEqual([
        { key: 'fractions', label: 'Fractions', question_count: 2 },
        { key: 'linear equations', label: 'Linear   Equations', question_count: 2 },
      ]);
    });
  });

  describe('computeStudentOverallStats', () => {
    it('returns 0 answered and null accuracy when no cells have attempts', () => {
      expect(
        computeStudentOverallStats({
          fractions: { attempts: 0, correct: 0, accuracy: null, level: 'none' },
        })
      ).toEqual({ answered_count: 0, overall_accuracy: null });
    });

    it('aggregates attempts and correct counts across topic cells', () => {
      expect(
        computeStudentOverallStats({
          fractions: { attempts: 2, correct: 1, accuracy: 0.5, level: 'weak' },
          algebra: { attempts: 2, correct: 2, accuracy: 1, level: 'strong' },
        })
      ).toEqual({ answered_count: 4, overall_accuracy: 0.75 });
    });
  });

  describe('buildHeatmap', () => {
    it('builds complete grid with merged topics, sorted students, all-none non-participants, and fallback excluded from cells', () => {
      const dataset = {
        class: { id: 'c1', name: 'Math 7', subject: 'Mathematics' },
        students: [
          { id: 's3', full_name: 'Zara' },
          { id: 's1', full_name: 'Alice' },
          { id: 's2', full_name: 'Ben' },
        ],
        questions: [
          { id: 'q1', topic: 'Fractions', topic_key: 'fractions' },
          { id: 'q2', topic: 'fractions', topic_key: 'fractions' },
          { id: 'q3', topic: 'Linear Equations', topic_key: 'linear equations' },
          { id: 'q4', topic: 'Geometry', topic_key: 'geometry' }, // zero submissions
        ],
        answers: [
          // Alice: 2/2 fractions (strong), 1/1 linear equations (strong)
          { student_id: 's1', question_id: 'q1', topic_key: 'fractions', analysed: true, is_correct: true },
          { student_id: 's1', question_id: 'q2', topic_key: 'fractions', analysed: true, is_correct: true },
          { student_id: 's1', question_id: 'q3', topic_key: 'linear equations', analysed: true, is_correct: true },
          // Ben: 1/2 fractions (weak), fallback on linear equations (pending only)
          { student_id: 's2', question_id: 'q1', topic_key: 'fractions', analysed: true, is_correct: true },
          { student_id: 's2', question_id: 'q2', topic_key: 'fractions', analysed: true, is_correct: false },
          { student_id: 's2', question_id: 'q3', topic_key: 'linear equations', analysed: false, is_correct: null },
          // Zara: zero submissions
        ],
      };

      const heatmap = buildHeatmap(dataset);

      expect(heatmap.topics).toEqual([
        { key: 'fractions', label: 'Fractions', question_count: 2 },
        { key: 'geometry', label: 'Geometry', question_count: 1 },
        { key: 'linear equations', label: 'Linear Equations', question_count: 1 },
      ]);
      expect(heatmap.thresholds).toEqual({ strong: 0.8, weak: 0.5 });
      expect(heatmap.pending_analysis_count).toBe(1);
      expect(heatmap.students.map((s) => s.full_name)).toEqual(['Alice', 'Ben', 'Zara']);

      expect(heatmap.students[0]).toEqual({
        id: 's1',
        full_name: 'Alice',
        answered_count: 3,
        overall_accuracy: 1,
        cells: {
          fractions: { attempts: 2, correct: 2, pending: 0, accuracy: 1, level: 'strong' },
          geometry: { attempts: 0, correct: 0, pending: 0, accuracy: null, level: 'none' },
          'linear equations': { attempts: 1, correct: 1, pending: 0, accuracy: 1, level: 'strong' },
        },
      });

      expect(heatmap.students[1]).toEqual({
        id: 's2',
        full_name: 'Ben',
        answered_count: 3,
        overall_accuracy: 0.5,
        cells: {
          fractions: { attempts: 2, correct: 1, pending: 0, accuracy: 0.5, level: 'weak' },
          geometry: { attempts: 0, correct: 0, pending: 0, accuracy: null, level: 'none' },
          'linear equations': { attempts: 0, correct: 0, pending: 1, accuracy: null, level: 'none' },
        },
      });

      expect(heatmap.students[2]).toEqual({
        id: 's3',
        full_name: 'Zara',
        answered_count: 0,
        overall_accuracy: null,
        cells: {
          fractions: { attempts: 0, correct: 0, pending: 0, accuracy: null, level: 'none' },
          geometry: { attempts: 0, correct: 0, pending: 0, accuracy: null, level: 'none' },
          'linear equations': { attempts: 0, correct: 0, pending: 0, accuracy: null, level: 'none' },
        },
      });
    });

    it('returns topics and empty students array when class has questions but zero students', () => {
      const heatmap = buildHeatmap({
        class: { id: 'c2', name: 'Empty', subject: 'Math' },
        students: [],
        questions: [{ id: 'q1', topic: 'Fractions', topic_key: 'fractions' }],
        answers: [],
      });

      expect(heatmap).toEqual({
        group_by: 'topic',
        unclassified_count: 0,
        topics: [{ key: 'fractions', label: 'Fractions', question_count: 1 }],
        students: [],
        thresholds: { strong: 0.8, weak: 0.5 },
        pending_analysis_count: 0,
      });
    });

    it('counts saved answers awaiting analysis in answered_count while computing overall_accuracy from usable answers only', () => {
      const heatmap = buildHeatmap({
        class: { id: 'c3', name: 'Math', subject: 'Math' },
        students: [{ id: 's1', full_name: 'Ben' }],
        questions: [
          { id: 'q1', topic: 'Fractions', topic_key: 'fractions' },
          { id: 'q2', topic: 'Fractions', topic_key: 'fractions' },
          { id: 'q3', topic: 'Algebra', topic_key: 'algebra' },
        ],
        answers: [
          { student_id: 's1', question_id: 'q1', topic_key: 'fractions', analysed: true, is_correct: true },
          { student_id: 's1', question_id: 'q2', topic_key: 'fractions', analysed: true, is_correct: false },
          { student_id: 's1', question_id: 'q3', topic_key: 'algebra', analysed: false, is_correct: null },
        ],
      });

      expect(heatmap.students[0].answered_count).toBe(3);
      expect(heatmap.students[0].overall_accuracy).toBe(0.5);
      expect(heatmap.pending_analysis_count).toBe(1);
    });
  });

  describe('buildStudentDetail', () => {
    it('returns null when studentId is not enrolled in the class', () => {
      const result = buildStudentDetail(
        {
          students: [{ id: 's1', full_name: 'Alice' }],
          questions: [],
          answers: [],
        },
        's-unknown'
      );
      expect(result).toBeNull();
    });

    it('returns per-topic breakdown, summary, and answers ordered by submitted_at ascending with fallback fields nulled', () => {
      const dataset = {
        students: [{ id: 's1', full_name: 'Ben Baker', extra_ignored: 'secret' }],
        questions: [
          { id: 'q1', topic: 'Fractions', topic_key: 'fractions' },
          { id: 'q2', topic: 'Linear Equations', topic_key: 'linear equations' },
          { id: 'q3', topic: 'Geometry', topic_key: 'geometry' },
        ],
        answers: [
          {
            submission_id: 'sub-2',
            question_id: 'q2',
            student_id: 's1',
            answer_content: 'x = 2',
            submitted_at: '2026-01-02T10:00:00Z',
            topic: 'Linear Equations',
            topic_key: 'linear equations',
            question_type: 'short',
            difficulty: 'medium',
            question_content: 'Solve 2x = 6',
            correct_answer: 'x = 3',
            options: ['unused'],
            analysed: false,
            is_correct: null,
            root_gap: null,
            explanation: null,
            teacher_report: null,
            confidence_score: null,
          },
          {
            submission_id: 'sub-1',
            question_id: 'q1',
            student_id: 's1',
            answer_content: 'A',
            submitted_at: '2026-01-01T10:00:00Z',
            topic: 'Fractions',
            topic_key: 'fractions',
            question_type: 'mcq',
            difficulty: 'easy',
            question_content: 'Simplify 2/4',
            correct_answer: 'A',
            options: ['1/2', '1/3', '2/3', '1/4'],
            analysed: true,
            is_correct: true,
            root_gap: null,
            explanation: 'Great job.',
            teacher_report: 'Mastered simplification.',
            confidence_score: 0.95,
          },
        ],
      };

      const detail = buildStudentDetail(dataset, 's1');

      expect(detail).toEqual({
        attempts: [],
        group_by: 'topic',
        unclassified_count: 0,
        student: { id: 's1', full_name: 'Ben Baker' },
        summary: {
          answered_count: 2,
          analysed_count: 1,
          correct_count: 1,
          accuracy: 1,
        },
        topics: [
          { key: 'fractions', label: 'Fractions', attempts: 1, correct: 1, pending: 0, accuracy: 1, level: 'strong' },
          { key: 'geometry', label: 'Geometry', attempts: 0, correct: 0, pending: 0, accuracy: null, level: 'none' },
          { key: 'linear equations', label: 'Linear Equations', attempts: 0, correct: 0, pending: 1, accuracy: null, level: 'none' },
        ],
        answers: [
          {
            question_id: 'q1',
            topic: 'Fractions',
            concept: null,
            type: 'mcq',
            difficulty: 'easy',
            question_text: 'Simplify 2/4',
            options: ['1/2', '1/3', '2/3', '1/4'],
            student_answer: 'A',
            correct_answer: 'A',
            analysed: true,
            is_correct: true,
            root_gap: null,
            explanation: 'Great job.',
            teacher_report: 'Mastered simplification.',
            confidence_score: 0.95,
            submitted_at: '2026-01-01T10:00:00Z',
            attempt_number: 1,
          },
          {
            question_id: 'q2',
            topic: 'Linear Equations',
            concept: null,
            type: 'short',
            difficulty: 'medium',
            question_text: 'Solve 2x = 6',
            options: null,
            student_answer: 'x = 2',
            correct_answer: 'x = 3',
            analysed: false,
            is_correct: null,
            root_gap: null,
            explanation: null,
            teacher_report: null,
            confidence_score: null,
            submitted_at: '2026-01-02T10:00:00Z',
            attempt_number: 1,
          },
        ],
      });
    });

    it('uses identical canonical topic labels across heatmap, student topics, student answers, and topic drill-down', () => {
      const dataset = {
        class: { id: 'c1', name: 'Math', subject: 'Math' },
        students: [{ id: 's1', full_name: 'Ben' }],
        questions: [
          { id: 'q1', topic: 'Fractions', topic_key: 'fractions', type: 'short', difficulty: 'easy', content: 'Q1', created_at: '2026-01-01T08:00:00Z' },
          { id: 'q2', topic: 'fractions', topic_key: 'fractions', type: 'short', difficulty: 'medium', content: 'Q2', created_at: '2026-01-02T08:00:00Z' },
        ],
        answers: [
          { submission_id: 'sub1', question_id: 'q1', student_id: 's1', topic: 'Fractions', topic_key: 'fractions', question_type: 'short', difficulty: 'easy', question_content: 'Q1', answer_content: '1/2', correct_answer: '1/2', analysed: true, is_correct: true, submitted_at: '2026-01-03T08:00:00Z' },
          { submission_id: 'sub2', question_id: 'q2', student_id: 's1', topic: 'fractions', topic_key: 'fractions', question_type: 'short', difficulty: 'medium', question_content: 'Q2', answer_content: '3/4', correct_answer: '3/4', analysed: true, is_correct: true, submitted_at: '2026-01-03T09:00:00Z' },
        ],
      };

      const heatmap = buildHeatmap(dataset);
      const studentDetail = buildStudentDetail(dataset, 's1');
      const topicDetail = buildTopicDetail(dataset, 'fractions');

      expect(heatmap.topics[0].label).toBe('Fractions');
      expect(studentDetail.topics[0].label).toBe('Fractions');
      expect(studentDetail.answers.every((a) => a.topic === 'Fractions')).toBe(true);
      expect(topicDetail.topic.label).toBe('Fractions');
    });
  });

  describe('buildTopicLabelMap', () => {
    it('picks the most frequent casing and breaks ties by earliest created_at', () => {
      const map = buildTopicLabelMap([
        { topic: 'fractions', created_at: '2026-01-01T00:00:00Z' },
        { topic: 'Fractions', created_at: '2026-01-02T00:00:00Z' },
        { topic: 'Fractions', created_at: '2026-01-03T00:00:00Z' },
        // Tie between "Algebra" (later) and "algebra" (earlier) -> earliest created_at wins
        { topic: 'Algebra', created_at: '2026-01-05T00:00:00Z' },
        { topic: 'algebra', created_at: '2026-01-01T00:00:00Z' },
      ]);

      expect(map).toEqual({
        fractions: 'Fractions',
        algebra: 'algebra',
      });
    });
  });

  describe('computeCommonGaps', () => {
    it('groups case-insensitively with trim, excludes blanks and fallbacks, and caps at 5', () => {
      const answers = [
        { analysed: true, is_correct: false, root_gap: 'Adding fractions' },
        { analysed: true, is_correct: false, root_gap: 'adding fractions ' },
        { analysed: true, is_correct: false, root_gap: 'Adding fractions' },
        { analysed: true, is_correct: false, root_gap: 'No answer submitted' },
        { analysed: true, is_correct: false, root_gap: 'Unable to diagnose — AI engine error' },
        { analysed: false, is_correct: false, root_gap: 'Should be ignored' },
        { analysed: true, is_correct: true, root_gap: 'Correct answer ignored' },
        { analysed: true, is_correct: false, root_gap: 'Gap 2' },
        { analysed: true, is_correct: false, root_gap: 'Gap 2' },
        { analysed: true, is_correct: false, root_gap: 'Gap 3' },
        { analysed: true, is_correct: false, root_gap: 'Gap 4' },
        { analysed: true, is_correct: false, root_gap: 'Gap 5' },
        { analysed: true, is_correct: false, root_gap: 'Gap 6' },
      ];

      const gaps = computeCommonGaps(answers, 5);
      expect(gaps).toHaveLength(5);
      expect(gaps[0]).toEqual({ root_gap: 'Adding fractions', count: 3 });
      expect(gaps[1]).toEqual({ root_gap: 'Gap 2', count: 2 });
    });

    it('safely ignores incorrect answers with null root_gap (e.g. invalid or AI-unavailable MCQs)', () => {
      const answers = [
        { analysed: true, is_correct: false, root_gap: null },
        { analysed: true, is_correct: false, root_gap: undefined },
        { analysed: true, is_correct: false, root_gap: 'Inverse operations' },
      ];

      expect(computeCommonGaps(answers, 5)).toEqual([
        { root_gap: 'Inverse operations', count: 1 },
      ]);
      expect(computeCommonGaps([{ analysed: true, is_correct: false, root_gap: null }], 5)).toEqual(
        []
      );
    });
  });

  describe('buildTopicDetail', () => {
    it('returns null for an unknown topic', () => {
      expect(
        buildTopicDetail({ students: [], questions: [{ id: 'q1', topic: 'Fractions' }], answers: [] }, 'Calculus')
      ).toBeNull();
    });

    it('computes summary, weakest-first students (no-data last), common_gaps, and per-question stats', () => {
      const dataset = {
        students: [
          { id: 's1', full_name: 'Alice' },
          { id: 's2', full_name: 'Ben' },
          { id: 's3', full_name: 'Clara' },
        ],
        questions: [
          { id: 'q1', topic: 'Fractions', topic_key: 'fractions', type: 'mcq', difficulty: 'easy', content: 'Q1', created_at: '2026-01-01T00:00:00Z' },
          { id: 'q2', topic: 'fractions', topic_key: 'fractions', type: 'short', difficulty: 'medium', content: 'Q2', created_at: '2026-01-02T00:00:00Z' },
        ],
        answers: [
          // Alice: 2/2 (strong)
          { student_id: 's1', question_id: 'q1', topic_key: 'fractions', analysed: true, is_correct: true, root_gap: null },
          { student_id: 's1', question_id: 'q2', topic_key: 'fractions', analysed: true, is_correct: true, root_gap: null },
          // Ben: 0/2 (critical) with two casing variants of same gap
          { student_id: 's2', question_id: 'q1', topic_key: 'fractions', analysed: true, is_correct: false, root_gap: 'Adding fractions' },
          { student_id: 's2', question_id: 'q2', topic_key: 'fractions', analysed: true, is_correct: false, root_gap: 'adding fractions ' },
          // Clara: no submissions
        ],
      };

      const byLabel = buildTopicDetail(dataset, 'Fractions');
      const byKey = buildTopicDetail(dataset, 'fractions');
      expect(byLabel).toEqual(byKey);

      expect(byLabel).toEqual({
        group_by: 'topic',
        topic: { key: 'fractions', label: 'Fractions', question_count: 2 },
        summary: {
          attempts: 4,
          correct: 2,
          accuracy: 0.5,
          students_attempted: 2,
          students_total: 3,
        },
        students: [
          { id: 's2', full_name: 'Ben', attempts: 2, correct: 0, pending: 0, accuracy: 0, level: 'critical' },
          { id: 's1', full_name: 'Alice', attempts: 2, correct: 2, pending: 0, accuracy: 1, level: 'strong' },
          { id: 's3', full_name: 'Clara', attempts: 0, correct: 0, pending: 0, accuracy: null, level: 'none' },
        ],
        common_gaps: [{ root_gap: 'Adding fractions', count: 2 }],
        questions: [
          { id: 'q1', question_text: 'Q1', type: 'mcq', difficulty: 'easy', attempts: 2, correct: 1, accuracy: 0.5 },
          { id: 'q2', question_text: 'Q2', type: 'short', difficulty: 'medium', attempts: 2, correct: 1, accuracy: 0.5 },
        ],
      });
    });

    it('orders questions by accuracy asc (no-data last, ties by created_at asc) and breaks student accuracy ties by full_name asc', () => {
      const dataset = {
        students: [
          { id: 's-z', full_name: 'Zara' },
          { id: 's-a', full_name: 'Aaron' },
          { id: 's-m', full_name: 'Maya' },
        ],
        questions: [
          { id: 'q-none-late', topic: 'Fractions', topic_key: 'fractions', type: 'short', difficulty: 'hard', content: 'No data late', created_at: '2026-01-05T00:00:00Z' },
          { id: 'q-strong', topic: 'Fractions', topic_key: 'fractions', type: 'short', difficulty: 'easy', content: 'Strong Q', created_at: '2026-01-01T00:00:00Z' },
          { id: 'q-tie-late', topic: 'Fractions', topic_key: 'fractions', type: 'short', difficulty: 'medium', content: 'Tie 50% late', created_at: '2026-01-04T00:00:00Z' },
          { id: 'q-tie-early', topic: 'Fractions', topic_key: 'fractions', type: 'short', difficulty: 'medium', content: 'Tie 50% early', created_at: '2026-01-02T00:00:00Z' },
          { id: 'q-none-early', topic: 'Fractions', topic_key: 'fractions', type: 'short', difficulty: 'hard', content: 'No data early', created_at: '2026-01-03T00:00:00Z' },
        ],
        answers: [
          // Aaron and Zara both have 1/2 (0.5) on Fractions -> Aaron must come before Zara
          { student_id: 's-z', question_id: 'q-strong', topic_key: 'fractions', analysed: true, is_correct: true },
          { student_id: 's-z', question_id: 'q-tie-late', topic_key: 'fractions', analysed: true, is_correct: false },
          { student_id: 's-a', question_id: 'q-strong', topic_key: 'fractions', analysed: true, is_correct: true },
          { student_id: 's-a', question_id: 'q-tie-early', topic_key: 'fractions', analysed: true, is_correct: false },
          // Maya has 2/2 (1.0) on the two tie questions so both tie questions are 1/2 = 0.5
          { student_id: 's-m', question_id: 'q-tie-late', topic_key: 'fractions', analysed: true, is_correct: true },
          { student_id: 's-m', question_id: 'q-tie-early', topic_key: 'fractions', analysed: true, is_correct: true },
        ],
      };

      const detail = buildTopicDetail(dataset, 'fractions');

      expect(detail.students.map((s) => `${s.full_name}:${s.accuracy}`)).toEqual([
        'Aaron:0.5',
        'Zara:0.5',
        'Maya:1',
      ]);

      expect(detail.questions.map((q) => q.id)).toEqual([
        'q-tie-early',  // 0.5, earlier created_at
        'q-tie-late',   // 0.5, later created_at
        'q-strong',     // 1.0
        'q-none-early', // null, earlier created_at
        'q-none-late',  // null, later created_at
      ]);
    });
  });

  describe('prepareReportCandidates', () => {
    it('returns insufficient_data when fewer than 5 usable analysed answers exist', () => {
      const plan = prepareReportCandidates({
        students: [{ id: 's1', full_name: 'A' }],
        questions: [{ id: 'q1', topic: 'Fractions', topic_key: 'fractions' }],
        answers: [
          { student_id: 's1', question_id: 'q1', topic_key: 'fractions', analysed: true, is_correct: false },
          { student_id: 's1', question_id: 'q1', topic_key: 'fractions', analysed: false, is_correct: null },
        ],
      });

      expect(plan).toEqual({
        canGenerate: false,
        reason: 'insufficient_data',
        based_on: { students: 1, analysed_answers: 1 },
        candidates: [],
      });
    });

    it('returns no_significant_gaps when >= 5 usable answers exist but no topic qualifies', () => {
      const plan = prepareReportCandidates({
        students: [{ id: 's1', full_name: 'A' }, { id: 's2', full_name: 'B' }],
        questions: [
          { id: 'q1', topic: 'Fractions', topic_key: 'fractions' },
          { id: 'q2', topic: 'Fractions', topic_key: 'fractions' },
          { id: 'q3', topic: 'Fractions', topic_key: 'fractions' },
        ],
        answers: [
          { student_id: 's1', question_id: 'q1', topic_key: 'fractions', analysed: true, is_correct: true },
          { student_id: 's1', question_id: 'q2', topic_key: 'fractions', analysed: true, is_correct: true },
          { student_id: 's1', question_id: 'q3', topic_key: 'fractions', analysed: true, is_correct: true },
          { student_id: 's2', question_id: 'q1', topic_key: 'fractions', analysed: true, is_correct: true },
          { student_id: 's2', question_id: 'q2', topic_key: 'fractions', analysed: true, is_correct: true },
        ],
      });

      expect(plan.canGenerate).toBe(false);
      expect(plan.reason).toBe('no_significant_gaps');
      expect(plan.based_on).toEqual({ students: 2, analysed_answers: 5 });
    });

    it('ranks top 3 qualifying topics by (1 - accuracy) * students_attempted', () => {
      const students = [
        { id: 's1', full_name: 'S1' },
        { id: 's2', full_name: 'S2' },
        { id: 's3', full_name: 'S3' },
      ];
      const questions = [
        { id: 'q1', topic: 'T1', topic_key: 't1' },
        { id: 'q2', topic: 'T2', topic_key: 't2' },
        { id: 'q3', topic: 'T3', topic_key: 't3' },
        { id: 'q4', topic: 'T4', topic_key: 't4' },
      ];
      // T1: 3 students, 0/3 (0%) -> priority = 1.0 * 3 = 3.0, students_affected = 3
      // T2: 3 students, 1/3 (33.3%) -> priority = 0.667 * 3 = 2.0, students_affected = 2
      // T3: 3 students, 2/3 (66.7%) -> priority = 0.333 * 3 = 1.0, students_affected = 1
      // T4: 3 students, 2/3 (66.7%) -> priority = 1.0 (loses alpha tie to T3 -> dropped)
      const answers = [
        { student_id: 's1', question_id: 'q1', topic_key: 't1', analysed: true, is_correct: false, root_gap: 'Gap A' },
        { student_id: 's2', question_id: 'q1', topic_key: 't1', analysed: true, is_correct: false, root_gap: 'gap a ' },
        { student_id: 's3', question_id: 'q1', topic_key: 't1', analysed: true, is_correct: false, root_gap: 'No answer submitted' },
        { student_id: 's1', question_id: 'q2', topic_key: 't2', analysed: true, is_correct: true },
        { student_id: 's2', question_id: 'q2', topic_key: 't2', analysed: true, is_correct: false, root_gap: 'Gap B' },
        { student_id: 's3', question_id: 'q2', topic_key: 't2', analysed: true, is_correct: false, root_gap: 'Gap B' },
        { student_id: 's1', question_id: 'q3', topic_key: 't3', analysed: true, is_correct: true },
        { student_id: 's2', question_id: 'q3', topic_key: 't3', analysed: true, is_correct: true },
        { student_id: 's3', question_id: 'q3', topic_key: 't3', analysed: true, is_correct: false, root_gap: 'Gap C' },
        { student_id: 's1', question_id: 'q4', topic_key: 't4', analysed: true, is_correct: true },
        { student_id: 's2', question_id: 'q4', topic_key: 't4', analysed: true, is_correct: true },
        { student_id: 's3', question_id: 'q4', topic_key: 't4', analysed: true, is_correct: false, root_gap: 'Gap D' },
      ];

      const plan = prepareReportCandidates({ students, questions, answers });
      expect(plan.canGenerate).toBe(true);
      expect(plan.candidates).toHaveLength(3);
      expect(plan.candidates.map((c) => c.topic)).toEqual(['T1', 'T2', 'T3']);
      expect(plan.candidates[0]).toMatchObject({
        rank: 1,
        topic: 'T1',
        evidence: { accuracy: 0, attempts: 3, students_affected: 3 },
        root_gaps: ['Gap A'],
      });
    });
  });
});
