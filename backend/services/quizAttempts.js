// Submission rows from one student and quiz, grouped by attempt.
export function groupAttempts(rows = []) {
  const groups = new Map();
  for (const row of rows) {
    const number = row.attempt_number ?? 1;
    if (!groups.has(number)) groups.set(number, []);
    groups.get(number).push(row);
  }
  return groups;
}

export function attemptState(rows, total, quiz) {
  const groups = groupAttempts(rows);
  const latest = Math.max(0, ...groups.keys());
  const complete = latest > 0 && total > 0 &&
    new Set(groups.get(latest).map(row => row.question_id)).size >= total;
  const max = quiz.max_attempts ?? 1;
  return {
    groups,
    latest,
    complete,
    allowedNext: latest === 0 ? 1 : complete ? latest + 1 : latest,
    meta: {
      attempt_number: latest || 1,
      attempts_used: groups.size,
      max_attempts: max,
      can_retake: quiz.status === 'published' && complete && latest < max,
    },
  };
}

export function mayRevealAnswers(quiz, state, attemptNumber) {
  if (!state.groups.has(attemptNumber)) return false;
  if (quiz.show_correct_after === 'submitted') {
    return state.complete && state.latest >= (quiz.max_attempts ?? 1);
  }
  return (quiz.show_correct_after ?? 'closed') === 'closed' && quiz.status === 'closed';
}
