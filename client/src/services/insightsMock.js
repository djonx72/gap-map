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

// ── Question bank metadata per topic (used by student & topic detail mocks) ──
const TOPIC_QUESTIONS = {
  'linear-equations': [
    {
      id: 'q-le-1',
      topic: 'Linear Equations',
      type: 'math',
      difficulty: 'medium',
      question_text: 'Solve for x: 3x - 7 = 14. Show your working clearly.',
      options: null,
      correct_answer: 'x = 7 (Add 7 to both sides to get 3x = 21, then divide by 3)',
      wrong_answer: '3x = 14 - 7, 3x = 7, x = 2.33',
      root_gap: 'Fails to invert operation sign when transposing a constant term across the equals sign',
      explanation: 'When you move -7 to the other side of the equals sign, you add 7 to both sides, giving 3x = 21, so x = 7.',
      teacher_report: 'Subtracted 7 instead of adding 7 when isolating 3x. Check whether they understand the balance method rather than a mechanical "move across" rule.',
    },
    {
      id: 'q-le-2',
      topic: 'Linear Equations',
      type: 'mcq',
      difficulty: 'medium',
      question_text: 'Which value of y satisfies the equation 2(y + 3) = 18?',
      options: ['y = 6', 'y = 7.5', 'y = 9', 'y = 12'],
      correct_answer: 'y = 6',
      wrong_answer: 'y = 7.5',
      root_gap: 'Expands brackets by multiplying only the first term inside the parentheses',
      explanation: 'Multiply both terms inside the bracket by 2: 2y + 6 = 18, then subtract 6 to get 2y = 12, so y = 6.',
      teacher_report: 'Selected y = 7.5, which comes from writing 2y + 3 = 18. Reinforce distributing the factor across every term in the bracket.',
    },
    {
      id: 'q-le-3',
      topic: 'Linear Equations',
      type: 'math',
      difficulty: 'hard',
      question_text: 'Solve for m: 5m + 4 = 2m + 19.',
      options: null,
      correct_answer: 'm = 5 (Subtract 2m and 4 from both sides to get 3m = 15, so m = 5)',
      wrong_answer: '5m + 2m = 19 + 4, 7m = 23, m = 3.28',
      root_gap: 'Adds like terms from opposite sides of the equation instead of subtracting',
      explanation: 'To collect the m terms on one side, subtract 2m from both sides to get 3m + 4 = 19, then subtract 4 to get 3m = 15, so m = 5.',
      teacher_report: 'Combined 5m and 2m as 7m instead of subtracting 2m. Pair this student with a worked example showing variables on both sides.',
    },
  ],
  fractions: [
    {
      id: 'q-fr-1',
      topic: 'Fractions',
      type: 'math',
      difficulty: 'medium',
      question_text: 'Calculate 2/3 + 1/4 and write your answer in its simplest form.',
      options: null,
      correct_answer: '11/12 (Convert to 8/12 + 3/12 = 11/12)',
      wrong_answer: '3/7',
      root_gap: 'Adds numerators and denominators directly when combining unlike fractions',
      explanation: 'Before adding fractions with different denominators, find a common denominator (12): 2/3 = 8/12 and 1/4 = 3/12, so 8/12 + 3/12 = 11/12.',
      teacher_report: 'Added top-to-top and bottom-to-bottom (3/7). A quick visual check with fraction bars helps make clear why denominators cannot be added.',
    },
    {
      id: 'q-fr-2',
      topic: 'Fractions',
      type: 'mcq',
      difficulty: 'easy',
      question_text: 'Which fraction is equivalent to 3/5?',
      options: ['6/10', '5/7', '9/10', '3/10'],
      correct_answer: '6/10',
      wrong_answer: '5/7',
      root_gap: 'Adds the same number to numerator and denominator instead of multiplying',
      explanation: 'Equivalent fractions are formed by multiplying both numerator and denominator by the same number: (3 × 2)/(5 × 2) = 6/10.',
      teacher_report: 'Chose 5/7 by adding 2 to both parts. Emphasise multiplicative scaling when generating equivalent fractions.',
    },
    {
      id: 'q-fr-3',
      topic: 'Fractions',
      type: 'math',
      difficulty: 'hard',
      question_text: 'A tailor cuts 3/4 m of cloth from a piece that is 2 1/2 m long. How much cloth remains?',
      options: null,
      correct_answer: '1 3/4 m (or 7/4 m)',
      wrong_answer: '2 1/4 m',
      root_gap: 'Subtracts the smaller fraction from the larger without regrouping from the whole number',
      explanation: 'Convert 2 1/2 to 5/2 = 10/4, then subtract 3/4 to get 7/4, which is 1 3/4 m.',
      teacher_report: 'Subtracted 1/2 from 3/4 backwards and kept the whole number 2 intact. Practice converting mixed numbers to improper fractions first.',
    },
  ],
  photosynthesis: [
    {
      id: 'q-ph-1',
      topic: 'Photosynthesis',
      type: 'mcq',
      difficulty: 'easy',
      question_text: 'Which gas is taken in by green plants during photosynthesis?',
      options: ['Carbon dioxide', 'Oxygen', 'Nitrogen', 'Hydrogen'],
      correct_answer: 'Carbon dioxide',
      wrong_answer: 'Oxygen',
      root_gap: 'Confuses the gas absorbed during photosynthesis with the gas released',
      explanation: 'Plants absorb carbon dioxide from the air through stomata and release oxygen as a product of photosynthesis.',
      teacher_report: 'Swapped carbon dioxide and oxygen—a common confusion with human respiration. Contrast the two processes side by side.',
    },
    {
      id: 'q-ph-2',
      topic: 'Photosynthesis',
      type: 'short',
      difficulty: 'medium',
      question_text: 'State the role of chlorophyll in photosynthesis.',
      options: null,
      correct_answer: 'Chlorophyll absorbs sunlight energy needed to drive photosynthesis.',
      wrong_answer: 'It absorbs water from the soil for the leaf.',
      root_gap: 'Attributes water transport to chlorophyll rather than light energy absorption',
      explanation: 'Chlorophyll is the green pigment in leaves that traps light energy from the sun; roots and xylem transport water.',
      teacher_report: 'Confused chlorophyll with root/xylem function. Clarify what each part of the plant contributes to the equation.',
    },
    {
      id: 'q-ph-3',
      topic: 'Photosynthesis',
      type: 'mcq',
      difficulty: 'medium',
      question_text: 'Where in a plant cell does photosynthesis mainly take place?',
      options: ['Chloroplast', 'Nucleus', 'Vacuole', 'Cell wall'],
      correct_answer: 'Chloroplast',
      wrong_answer: 'Vacuole',
      root_gap: 'Confuses plant cell organelles and their functions',
      explanation: 'Photosynthesis takes place inside chloroplasts, which contain the green pigment chlorophyll.',
      teacher_report: 'Selected vacuole instead of chloroplast. A brief diagram-labelling warm-up can anchor organelle roles.',
    },
  ],
  'parts-of-speech': [
    {
      id: 'q-ps-1',
      topic: 'Parts of Speech',
      type: 'mcq',
      difficulty: 'easy',
      question_text: 'In the sentence "Ama walked quickly to the library", what part of speech is the word "quickly"?',
      options: ['Adverb', 'Adjective', 'Verb', 'Preposition'],
      correct_answer: 'Adverb',
      wrong_answer: 'Adjective',
      root_gap: 'Confuses adverbs modifying verbs with adjectives modifying nouns',
      explanation: '"Quickly" describes how Ama walked (a verb), which makes it an adverb.',
      teacher_report: 'Labelled "quickly" as an adjective. Remind students to ask whether the word describes a noun or an action.',
    },
    {
      id: 'q-ps-2',
      topic: 'Parts of Speech',
      type: 'short',
      difficulty: 'medium',
      question_text: 'Identify the conjunction in the sentence: "We stayed indoors because it was raining heavily."',
      options: null,
      correct_answer: 'because',
      wrong_answer: 'heavily',
      root_gap: 'Struggles to identify subordinating conjunctions linking clauses',
      explanation: '"Because" is a conjunction that joins the two clauses and explains the reason.',
      teacher_report: 'Picked the adverb "heavily". Highlight words that connect two complete ideas together.',
    },
    {
      id: 'q-ps-3',
      topic: 'Parts of Speech',
      type: 'mcq',
      difficulty: 'easy',
      question_text: 'Which word in "The tall mango tree shaded the courtyard" is an adjective?',
      options: ['tall', 'shaded', 'courtyard', 'tree'],
      correct_answer: 'tall',
      wrong_answer: 'shaded',
      root_gap: 'Confuses action verbs with describing words',
      explanation: '"Tall" describes the noun "tree", so it is an adjective.',
      teacher_report: 'Chose the verb "shaded". Review how adjectives answer "what kind?" about a noun.',
    },
  ],
  ratios: [
    {
      id: 'q-ra-1',
      topic: 'Ratios',
      type: 'math',
      difficulty: 'medium',
      question_text: 'Share GH₵ 60 between Kofi and Ama in the ratio 2:3. How much does Ama receive?',
      options: null,
      correct_answer: 'GH₵ 36 (Total parts = 5; one part = GH₵ 12; Ama gets 3 × 12 = GH₵ 36)',
      wrong_answer: 'GH₵ 20',
      root_gap: 'Divides the total by one term of the ratio instead of the sum of ratio parts',
      explanation: 'Add the ratio parts first (2 + 3 = 5). Each part is 60 ÷ 5 = GH₵ 12, so Ama receives 3 × 12 = GH₵ 36.',
      teacher_report: 'Divided 60 by 3 to get 20 rather than dividing by the total 5 parts. Use a bar model split into 5 equal boxes.',
    },
    {
      id: 'q-ra-2',
      topic: 'Ratios',
      type: 'mcq',
      difficulty: 'easy',
      question_text: 'Write the ratio 12:18 in its simplest form.',
      options: ['2:3', '3:4', '4:6', '6:9'],
      correct_answer: '2:3',
      wrong_answer: '6:9',
      root_gap: 'Stops simplifying a ratio after dividing by 2 instead of the highest common factor',
      explanation: 'Divide both 12 and 18 by their highest common factor, 6, to get 2:3.',
      teacher_report: 'Simplified only once to 6:9. Prompt students to check whether the resulting numbers still share a common factor.',
    },
    {
      id: 'q-ra-3',
      topic: 'Ratios',
      type: 'math',
      difficulty: 'medium',
      question_text: 'In a class, the ratio of boys to girls is 3:4. If there are 12 boys, how many girls are there?',
      options: null,
      correct_answer: '16 girls (Each part = 12 ÷ 3 = 4; girls = 4 × 4 = 16)',
      wrong_answer: '13 girls',
      root_gap: 'Uses additive reasoning instead of multiplicative scaling in equivalent ratios',
      explanation: 'Since 3 parts = 12 boys, 1 part = 4 students. Therefore 4 parts = 4 × 4 = 16 girls.',
      teacher_report: 'Added 1 to 12 because 4 is 1 more than 3. Contrast additive vs. multiplicative relationships explicitly.',
    },
  ],
}

const TOPIC_COMMON_GAPS = {
  'linear-equations': [
    { root_gap: 'Fails to invert operation sign when transposing a constant term across the equals sign', count: 7 },
    { root_gap: 'Expands brackets by multiplying only the first term inside the parentheses', count: 5 },
    { root_gap: 'Adds like terms from opposite sides of the equation instead of subtracting', count: 4 },
  ],
  fractions: [
    { root_gap: 'Adds numerators and denominators directly when combining unlike fractions', count: 5 },
    { root_gap: 'Subtracts the smaller fraction from the larger without regrouping from the whole number', count: 4 },
    { root_gap: 'Adds the same number to numerator and denominator instead of multiplying', count: 2 },
  ],
  photosynthesis: [
    { root_gap: 'Confuses the gas absorbed during photosynthesis with the gas released', count: 3 },
    { root_gap: 'Attributes water transport to chlorophyll rather than light energy absorption', count: 2 },
  ],
  'parts-of-speech': [
    { root_gap: 'Confuses adverbs modifying verbs with adjectives modifying nouns', count: 2 },
    { root_gap: 'Struggles to identify subordinating conjunctions linking clauses', count: 1 },
  ],
  ratios: [
    { root_gap: 'Divides the total by one term of the ratio instead of the sum of ratio parts', count: 3 },
    { root_gap: 'Stops simplifying a ratio after dividing by 2 instead of the highest common factor', count: 2 },
    { root_gap: 'Uses additive reasoning instead of multiplicative scaling in equivalent ratios', count: 2 },
  ],
}

/**
 * Placeholder for GET /api/classes/:classId/insights/students/:studentId
 * Latency: 400–900ms
 */
export async function fetchStudentInsights(_classId, studentId) {
  await delay(450, 840)

  const student = MOCK_STUDENTS.find(s => s.id === studentId)
  if (!student) {
    const err = new Error('Student not found in this class.')
    err.status = 404
    throw err
  }

  const topics = TOPICS.map(topic => {
    const cell = student.cells[topic.key] ?? { attempts: 0, correct: 0, accuracy: null, level: 'none' }
    return {
      key: topic.key,
      label: topic.label,
      attempts: cell.attempts,
      correct: cell.correct,
      accuracy: cell.accuracy,
      level: cell.level,
    }
  })

  const answers = []
  let timestampOffset = 0

  for (const topic of TOPICS) {
    const cell = student.cells[topic.key]
    if (!cell || cell.attempts === 0) continue

    const bank = TOPIC_QUESTIONS[topic.key] ?? []
    for (let i = 0; i < Math.min(cell.attempts, bank.length); i++) {
      const q = bank[i]
      const isCorrect = i < cell.correct
      timestampOffset += 1

      answers.push({
        question_id: q.id,
        topic: q.topic,
        type: q.type,
        difficulty: q.difficulty,
        question_text: q.question_text,
        options: q.options,
        student_answer: isCorrect ? q.correct_answer : q.wrong_answer,
        correct_answer: q.correct_answer,
        analysed: true,
        is_correct: isCorrect,
        root_gap: isCorrect ? null : q.root_gap,
        explanation: isCorrect
          ? 'Your reasoning and final answer are correct.'
          : q.explanation,
        teacher_report: isCorrect
          ? 'Demonstrated solid procedural fluency on this question with no misconceptions detected.'
          : q.teacher_report,
        confidence_score: isCorrect ? 0.94 : 0.88,
        submitted_at: new Date(Date.now() - timestampOffset * 3600 * 1000).toISOString(),
      })
    }
  }

  // Add one realistic unanalysed answer for students who have submitted work
  if (answers.length > 0) {
    answers.unshift({
      question_id: 'q-pending-1',
      topic: 'Linear Equations',
      type: 'math',
      difficulty: 'hard',
      question_text: 'A number is doubled and then 5 is subtracted. The result is 19. Form an equation and find the number.',
      options: null,
      student_answer: '2x - 5 = 19, 2x = 24, x = 12',
      correct_answer: 'x = 12 (2x - 5 = 19 → 2x = 24 → x = 12)',
      analysed: false,
      is_correct: null,
      root_gap: null,
      explanation: null,
      teacher_report: null,
      confidence_score: null,
      submitted_at: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
    })
  }

  const analysedAnswers = answers.filter(a => a.analysed)
  const correctCount = analysedAnswers.filter(a => a.is_correct).length

  return {
    student: {
      id: student.id,
      full_name: student.full_name,
    },
    summary: {
      answered_count: answers.length,
      analysed_count: analysedAnswers.length,
      correct_count: correctCount,
      accuracy:
        analysedAnswers.length > 0
          ? Number((correctCount / analysedAnswers.length).toFixed(2))
          : null,
    },
    topics,
    answers,
  }
}

/**
 * Placeholder for GET /api/classes/:classId/insights/topic?key=...
 * Latency: 400–900ms
 */
export async function fetchTopicInsights(_classId, topicKey) {
  await delay(460, 860)

  const topic = TOPICS.find(t => t.key === topicKey)
  if (!topic) {
    const err = new Error('Topic not found in this class.')
    err.status = 404
    throw err
  }

  let totalAttempts = 0
  let totalCorrect = 0
  let studentsAttempted = 0

  const students = MOCK_STUDENTS.map(student => {
    const cell = student.cells[topic.key] ?? { attempts: 0, correct: 0, accuracy: null, level: 'none' }
    if (cell.attempts > 0) {
      totalAttempts += cell.attempts
      totalCorrect += cell.correct
      studentsAttempted += 1
    }
    return {
      id: student.id,
      full_name: student.full_name,
      attempts: cell.attempts,
      correct: cell.correct,
      accuracy: cell.accuracy,
      level: cell.level,
    }
  })

  // Sort weakest first; students with no attempts at the bottom
  students.sort((a, b) => {
    const aHas = a.attempts > 0
    const bHas = b.attempts > 0
    if (aHas !== bHas) return aHas ? -1 : 1
    if (!aHas && !bHas) return a.full_name.localeCompare(b.full_name)
    const accDiff = (a.accuracy ?? 1) - (b.accuracy ?? 1)
    if (accDiff !== 0) return accDiff
    return a.full_name.localeCompare(b.full_name)
  })

  const questionBank = TOPIC_QUESTIONS[topic.key] ?? []
  const questions = questionBank.map((q, idx) => {
    // Derive realistic per-question attempt & correct counts from student cells
    let qAttempts = 0
    let qCorrect = 0
    for (const s of MOCK_STUDENTS) {
      const cell = s.cells[topic.key]
      if (cell && cell.attempts > idx) {
        qAttempts += 1
        if (idx < cell.correct) qCorrect += 1
      }
    }
    return {
      id: q.id,
      question_text: q.question_text,
      type: q.type,
      difficulty: q.difficulty,
      attempts: qAttempts,
      correct: qCorrect,
      accuracy: qAttempts > 0 ? Number((qCorrect / qAttempts).toFixed(2)) : null,
    }
  })

  return {
    topic: {
      key: topic.key,
      label: topic.label,
      question_count: topic.question_count,
    },
    summary: {
      attempts: totalAttempts,
      correct: totalCorrect,
      accuracy: totalAttempts > 0 ? Number((totalCorrect / totalAttempts).toFixed(2)) : null,
      students_attempted: studentsAttempted,
      students_total: MOCK_STUDENTS.length,
    },
    students,
    common_gaps: (TOPIC_COMMON_GAPS[topic.key] ?? []).slice(0, 5),
    questions,
  }
}
