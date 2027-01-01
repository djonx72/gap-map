import supabaseAdmin from '../lib/supabaseAdmin.js';

/**
 * In-process keyed promise queue so concurrent workers updating the same
 * (student_id, concept_id) row do not overwrite each other's read-modify-write.
 *
 * NOTE (future work): This lock only serialises updates within a single Node.js
 * process. If GapMap scales to multiple backend instances, replace the
 * read-modify-write below with an atomic PostgreSQL function / RPC
 * (e.g. INSERT ... ON CONFLICT (student_id, subject, topic) DO UPDATE).
 */
const profileUpdateChains = new Map();

function enqueueProfileUpdate(key, task) {
  const previous = profileUpdateChains.get(key) || Promise.resolve();
  const current = previous.then(task, task);

  const cleanup = () => {
    if (profileUpdateChains.get(key) === current) {
      profileUpdateChains.delete(key);
    }
  };
  current.then(cleanup, cleanup);
  profileUpdateChains.set(key, current);

  return current;
}

const executeProfileUpdate = async (studentId, subject, topic, isCorrect, conceptId = null) => {
  try {
    let resolvedConceptId = conceptId;
    if (!resolvedConceptId) {
      const { data: concept, error: conceptError } = await supabaseAdmin
        .from('concepts')
        .select('id')
        .eq('subject', subject)
        .eq('name', topic)
        .is('school_id', null)
        .maybeSingle();
      if (conceptError) throw conceptError;
      resolvedConceptId = concept?.id ?? null;
    }
    if (!resolvedConceptId) return null;

    const { data: existingProfile, error: fetchError } = await supabaseAdmin
      .from('student_profiles')
      .select('*')
      .eq('student_id', studentId)
      .eq('concept_id', resolvedConceptId)
      .maybeSingle();

    if (fetchError) {
      throw fetchError;
    }

    if (existingProfile) {
      const attemptCount = existingProfile.attempt_count;
      const weight = 1 / (attemptCount + 1);

      let newStrength = existingProfile.strength_score;
      let newGap = existingProfile.gap_score;

      if (isCorrect) {
        newStrength = Math.min(1.00, newStrength + weight);
        newGap = Math.max(0.00, newGap - weight);
      } else {
        newStrength = Math.max(0.00, newStrength - (weight * 0.5));
        newGap = Math.min(1.00, newGap + (weight * 0.5));
      }

      newStrength = Math.round(newStrength * 100) / 100;
      newGap = Math.round(newGap * 100) / 100;

      const { error: updateError } = await supabaseAdmin
        .from('student_profiles')
        .update({
          strength_score: newStrength,
          gap_score: newGap,
          attempt_count: attemptCount + 1,
          confidence: Math.min(1, (attemptCount + 1) / 3),
          last_attempt_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingProfile.id);

      if (updateError) {
        throw updateError;
      }
    } else {
      const { error: insertError } = await supabaseAdmin
        .from('student_profiles')
        .insert([{
          student_id: studentId,
          concept_id: resolvedConceptId,
          subject,
          topic,
          attempt_count: 1,
          confidence: 1 / 3,
          last_attempt_at: new Date().toISOString(),
          strength_score: isCorrect ? 0.70 : 0.10,
          gap_score: isCorrect ? 0.10 : 0.70,
        }]);

      if (insertError) {
        throw insertError;
      }
    }
  } catch (err) {
    console.error('[studentProfileService.updateStudentProfile] Error:', err);
    const error = new Error('Failed to update your progress.');
    error.statusCode = 500;
    error.publicMessage = 'Failed to update your progress. Please try again.';
    throw error;
  }
};

export const updateStudentProfile = (studentId, subject, topic, isCorrect, conceptId = null) => {
  const lockKey = `${studentId}:${conceptId || `${subject}:${topic}`}`;
  return enqueueProfileUpdate(lockKey, () =>
    executeProfileUpdate(studentId, subject, topic, isCorrect, conceptId)
  );
};
