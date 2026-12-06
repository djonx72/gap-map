/**
 * insightsMock.js — placeholder data operations for the Class Insights experience.
 *
 * Returns mock data in the exact shapes expected from the future backend API
 * with realistic latency (400–900ms for overview/heatmap; 2–4s for report generation)
 * so real API wiring is a drop-in replacement later.
 */

const THRESHOLDS = {
  strong: 0.8,
  weak: 0.5,
}

const TOPICS = [
  { key: 'fractions', label: 'Fractions', question_count: 3 },
  { key: 'linear-equations', label: 'Linear Equations', question_count: 3 },
  { key: 'photosynthesis', label: 'Photosynthesis', question_count: 3 },
  { key: 'parts-of-speech', label: 'Parts of Speech', question_count: 3 },
  { key: 'ratios', label: 'Ratios', question_count: 3 },
]

function makeCell(attempts, correct) {
  if (!attempts) {
    return { attempts: 0, correct: 0, accuracy: null, level: 'none' }
  }
  const accuracy = Number((correct / attempts).toFixed(2))
  let level = 'critical'
  if (accuracy >= THRESHOLDS.strong) level = 'strong'
  else if (accuracy >= THRESHOLDS.weak) level = 'weak'
  return { attempts, correct, accuracy, level }
}

function makeStudent(id, fullName, scoresByTopic) {
  const cells = {}
  let totalAttempts = 0
  let totalCorrect = 0

  for (const topic of TOPICS) {
    const pair = scoresByTopic[topic.key]
    const cell = pair ? makeCell(pair[0], pair[1]) : makeCell(0, 0)
    cells[topic.key] = cell
    totalAttempts += cell.attempts
    totalCorrect += cell.correct
  }

  return {
    id,
    full_name: fullName,
    answered_count: totalAttempts,
    overall_accuracy: totalAttempts > 0 ? Number((totalCorrect / totalAttempts).toFixed(2)) : null,
    cells,
  }
}

// 12 realistic Ghanaian JHS students:
// - 7 completed all 15 questions
// - 2 partially completed
// - 3 have no submissions yet
// - Critical cells clustered heavily on Linear Equations, with secondary gaps in Fractions
const MOCK_STUDENTS = [
  makeStudent('stu-01', 'Abena Owusu', {
    fractions: [3, 2],
    'linear-equations': [3, 1],
    photosynthesis: [3, 3],
    'parts-of-speech': [3, 3],
    ratios: [3, 2],
  }),
  makeStudent('stu-02', 'Kwame Mensah', {
    fractions: [3, 1],
    'linear-equations': [3, 0],
    photosynthesis: [3, 2],
    'parts-of-speech': [3, 2],
    ratios: [3, 1],
  }),
  makeStudent('stu-03', 'Ama Boateng', {
    fractions: [3, 3],
    'linear-equations': [3, 2],
    photosynthesis: [3, 3],
    'parts-of-speech': [3, 3],
    ratios: [3, 3],
  }),
  makeStudent('stu-04', 'Kofi Adjei', {
    fractions: [3, 1],
    'linear-equations': [3, 1],
    photosynthesis: [3, 2],
    'parts-of-speech': [3, 3],
    ratios: [3, 2],
  }),
  makeStudent('stu-05', 'Efua Asante', {
    fractions: [3, 3],
    'linear-equations': [3, 3],
    photosynthesis: [3, 3],
    'parts-of-speech': [3, 2],
    ratios: [3, 3],
  }),
  makeStudent('stu-06', 'Yaw Osei', {
    fractions: [3, 1],
    'linear-equations': [3, 1],
    photosynthesis: [3, 1],
    'parts-of-speech': [3, 2],
    ratios: [3, 2],
  }),
  makeStudent('stu-07', 'Akosua Appiah', {
    fractions: [3, 2],
    'linear-equations': [3, 1],
    photosynthesis: [3, 3],
    'parts-of-speech': [3, 3],
    ratios: [3, 3],
  }),
  makeStudent('stu-08', 'Nana Kwadwo Darko', {
    fractions: [2, 1],
    'linear-equations': [2, 0],
    photosynthesis: [2, 1],
    'parts-of-speech': [2, 2],
  }),
  makeStudent('stu-09', 'Adjoa Frimpong', {
    fractions: [3, 2],
    'linear-equations': [2, 1],
    photosynthesis: [2, 2],
    'parts-of-speech': [2, 2],
  }),
  makeStudent('stu-10', 'Kojo Antwi', {}),
  makeStudent('stu-11', 'Esi Tetteh', {}),
  makeStudent('stu-12', 'Kwabena Amoah', {}),
]

const TOTAL_QUESTIONS = TOPICS.reduce((sum, t) => sum + t.question_count, 0)
const PENDING_ANALYSIS_COUNT = 4

function computeOverview(classId) {
  let studentsWithSubmissions = 0
  let completedStudents = 0
  let totalAnalysed = 0
  let totalCorrect = 0
  let studentsNeedingAttention = 0

  for (const student of MOCK_STUDENTS) {
    if (student.answered_count > 0) {
      studentsWithSubmissions += 1
      if (student.answered_count >= TOTAL_QUESTIONS) {
        completedStudents += 1
      }
      totalAnalysed += student.answered_count
      const studentCorrect = Object.values(student.cells).reduce((acc, c) => acc + c.correct, 0)
      totalCorrect += studentCorrect

      const criticalCount = Object.values(student.cells).filter(c => c.level === 'critical').length
      if (criticalCount >= 2 || (student.overall_accuracy !== null && student.overall_accuracy < THRESHOLDS.weak)) {
        studentsNeedingAttention += 1
      }
    }
  }

  return {
    class: {
      id: classId || 'jhs-2-gold',
      name: 'JHS 2 Gold',
      subject: 'Core Subjects',
    },
    student_count: MOCK_STUDENTS.length,
    question_count: TOTAL_QUESTIONS,
    students_with_submissions: studentsWithSubmissions,
    completed_students: completedStudents,
    total_analysed_answers: totalAnalysed,
    pending_analysis_count: PENDING_ANALYSIS_COUNT,
    class_accuracy: totalAnalysed > 0 ? Number((totalCorrect / totalAnalysed).toFixed(2)) : null,
    students_needing_attention: studentsNeedingAttention,
  }
}

function delay(minMs, maxMs) {
  const ms = Math.floor(minMs + Math.random() * (maxMs - minMs))
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * Placeholder for GET /api/classes/:classId/insights/overview
 * Latency: 400–900ms
 */
export async function fetchClassOverview(classId) {
  await delay(450, 820)
  return computeOverview(classId)
}

/**
 * Placeholder for GET /api/classes/:classId/insights/heatmap
 * Latency: 400–900ms
 */
export async function fetchClassHeatmap(_classId) {
  await delay(500, 880)
  return {
    topics: TOPICS,
    students: MOCK_STUDENTS,
    thresholds: THRESHOLDS,
    pending_analysis_count: PENDING_ANALYSIS_COUNT,
  }
}

/**
 * Placeholder for POST /api/classes/:classId/insights/report
 * Latency: 2–4s
 */
export async function generateClassReport(classId) {
  await delay(2200, 3400)
  const overview = computeOverview(classId)

  return {
    generated_at: new Date().toISOString(),
    based_on: {
      students: overview.students_with_submissions,
      analysed_answers: overview.total_analysed_answers,
    },
    ai_generated: true,
    reason: null,
    gaps: [
      {
        rank: 1,
        topic: 'Linear Equations',
        evidence: {
          accuracy: 0.38,
          attempts: 26,
          students_affected: 7,
        },
        summary:
          'Most students are losing track of signs when moving terms across the equals sign, especially when an equation has a negative coefficient or brackets on one side.',
        suggested_action:
          'Spend 15 minutes at the start of the next lesson walking through two-step equations on the board using the balance method, then have students solve three guided examples in pairs before independent practice.',
      },
      {
        rank: 2,
        topic: 'Fractions',
        evidence: {
          accuracy: 0.62,
          attempts: 26,
          students_affected: 4,
        },
        summary:
          'Several students add denominators directly when combining unlike fractions instead of finding a common denominator first, though they handle equivalent fractions accurately.',
        suggested_action:
          'Review lowest common multiples with quick mental drills, then work through two addition and subtraction problems with unlike denominators using fraction strips.',
      },
      {
        rank: 3,
        topic: 'Photosynthesis',
        evidence: {
          accuracy: 0.76,
          attempts: 25,
          students_affected: 3,
        },
        summary:
          'A small group confuses the inputs and products of photosynthesis—frequently swapping carbon dioxide and oxygen when writing the word equation.',
        suggested_action:
          'Revisit the word equation as a quick class recap and ask students to label what enters the leaf and what is released during daylight.',
      },
    ],
  }
}
