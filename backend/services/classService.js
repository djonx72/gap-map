import { randomInt } from 'node:crypto';
import supabaseAdmin from '../lib/supabaseAdmin.js';
import {
  activeClassesQuery,
  getActiveClassByCode,
  getActiveClassById,
} from './activeRecords.js';

const CLASS_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const generateRandomCode = () => {
  let result = '';
  for (let i = 0; i < 6; i++) {
    // Use cryptographically secure random integers instead of Math.random().
    // Class codes act as access tokens — predictable codes are exploitable.
    result += CLASS_CODE_CHARS.charAt(randomInt(CLASS_CODE_CHARS.length));
  }
  return result;
};

export const generateUniqueClassCode = async () => {
  for (let attempts = 0; attempts < 10; attempts++) {
    const code = generateRandomCode();
    // Check if code exists
    const { data, error } = await supabaseAdmin
      .from('classes')
      .select('id')
      .eq('class_code', code)
      .limit(1);

    if (error) {
      console.error('[classService.generateUniqueClassCode] DB error:', error);
      const err = new Error('Could not generate a unique class code. Please try again.');
      err.statusCode = 500;
      err.publicMessage = 'Could not generate a unique class code. Please try again.';
      throw err;
    }

    if (!data || data.length === 0) {
      return code; // Unique code found
    }
  }

  const err = new Error('Could not generate a unique class code after 10 attempts.');
  err.statusCode = 500;
  err.publicMessage = 'Could not generate a unique class code. Please try again.';
  throw err;
};

export const createClass = async (teacherId, name, subject, schoolId) => {
  if (!name || !subject || !teacherId || !schoolId) {
    const err = new Error('Validation failed');
    err.statusCode = 400;
    err.publicMessage = 'Missing required fields.';
    throw err;
  }

  const trimmedName = name.trim();
  const trimmedSubject = subject.trim();

  for (let attempts = 0; attempts < 3; attempts++) {
    const class_code = await generateUniqueClassCode();

    const { data, error } = await supabaseAdmin
      .from('classes')
      .insert([
        { name: trimmedName, subject: trimmedSubject, teacher_id: teacherId, class_code, school_id: schoolId }
      ])
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        console.warn(`[classService.createClass] Unique violation for class_code ${class_code}. Retrying... (${attempts + 1}/3)`);
        continue;
      }
      console.error('[classService.createClass] DB insert error:', error);
      const err = new Error('Failed to create class.');
      err.statusCode = 500;
      err.publicMessage = 'Failed to create class. Please try again.';
      throw err;
    }

    return data;
  }

  const err = new Error('Failed to create class after 3 attempts due to collisions.');
  err.statusCode = 500;
  err.publicMessage = 'Failed to create class. Please try again.';
  throw err;
};

export const getTeacherClasses = async (teacherId) => {
  const { data, error } = await activeClassesQuery(
    'id, name, subject, teacher_id, class_code, school_id, created_at'
  )
    .eq('teacher_id', teacherId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('[classService.getTeacherClasses] DB select error:', error);
    const err = new Error('Failed to fetch classes.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to fetch classes. Please try again.';
    throw err;
  }

  return data || [];
};

export const getClassById = async (classId, userId) => {
  // 1. Fetch the active class first (soft-deleted classes return the same 404 as unknown)
  const { data: classData, error: classError } = await getActiveClassById(
    classId,
    'id, name, subject, teacher_id, class_code, school_id, created_at'
  );

  if (classError || !classData) {
    if (classError && classError.code !== 'PGRST116') {
      console.error('[classService.getClassById] DB select error:', classError);
      const err = new Error('Failed to load class.');
      err.statusCode = 500;
      err.publicMessage = 'Failed to load class. Please try again.';
      throw err;
    }
    const err = new Error('Class not found.');
    err.statusCode = 404;
    err.publicMessage = 'Class not found.';
    throw err;
  }

  // 2. If the user is the teacher who created it, grant full access
  if (classData.teacher_id === userId) {
    return classData;
  }

  // 3. Otherwise, check if the user is an enrolled student
  const { data: enrollmentData, error: enrollmentError } = await supabaseAdmin
    .from('class_enrollments')
    .select('id')
    .eq('class_id', classId)
    .eq('student_id', userId)
    .single();

  // If they aren't enrolled (or error), return a 404 (to avoid leaking class existence)
  if (enrollmentError || !enrollmentData) {
    const err = new Error('Class not found.');
    err.statusCode = 404;
    err.publicMessage = 'Class not found.';
    throw err;
  }

  // 4. Fetch teacher name for the student view
  const { data: teacherProfile } = await supabaseAdmin
    .from('profiles')
    .select('full_name')
    .eq('id', classData.teacher_id)
    .single();

  // 5. Return the class data to the student: strip class_code, attach teacher_name
  const { class_code, ...studentSafeClassData } = classData;
  return {
    ...studentSafeClassData,
    teacher_name: teacherProfile?.full_name ?? 'Unknown Teacher',
  };
};

export const findClassByCode = async (code) => {
  const normalizedCode = code.toUpperCase().trim();

  const { data, error } = await getActiveClassByCode(
    normalizedCode,
    'id, name, subject, teacher_id, class_code, school_id, created_at'
  );

  if (error) {
    const err = new Error(`DB query failed in findClassByCode: ${error.message}`);
    err.statusCode = 500;
    err.publicMessage = 'Unable to verify the class code right now. Please try again.';
    throw err;
  }

  return data;
};

export const enrollStudent = async ({ classId, studentId }) => {
  const { data, error } = await supabaseAdmin
    .from('class_enrollments')
    .insert([
      {
        class_id: classId,
        student_id: studentId
      }
    ])
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      const err = new Error('Unique constraint violation in enrollStudent');
      err.statusCode = 409;
      err.publicMessage = 'You are already enrolled in this class.';
      throw err;
    }
    const err = new Error(`DB insert failed in enrollStudent: ${error.message}`);
    err.statusCode = 500;
    err.publicMessage = 'We could not enrol you in that class. Please try again.';
    throw err;
  }

  return data;
};

export const getSchoolClasses = async (schoolId, studentId) => {
  // Step A: Query active classes for the given school, selecting specific fields (NO class_code)
  const { data: classesData, error: classesError } = await activeClassesQuery(
    'id, name, subject, teacher_id, created_at'
  )
    .eq('school_id', schoolId)
    .order('created_at', { ascending: false });

  if (classesError) {
    console.error('[classService.getSchoolClasses] DB error (classes):', classesError);
    const err = new Error('Failed to load classes. Please try again.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to load classes. Please try again.';
    throw err;
  }

  // Step F: Return early if zero classes
  if (!classesData || classesData.length === 0) {
    return [];
  }

  // Step B: Query profiles for the distinct set of teacher_ids
  const teacherIds = [...new Set(classesData.map(c => c.teacher_id))];
  const { data: teachersData, error: teachersError } = await supabaseAdmin
    .from('profiles')
    .select('id, full_name')
    .in('id', teacherIds);

  if (teachersError) {
    console.error('[classService.getSchoolClasses] DB error (profiles):', teachersError);
    const err = new Error('Failed to load classes. Please try again.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to load classes. Please try again.';
    throw err;
  }

  const teacherMap = {};
  teachersData.forEach(t => {
    teacherMap[t.id] = t.full_name;
  });

  // Step C: Query class_enrollments for the student's enrollments in these classes
  const classIds = classesData.map(c => c.id);
  const { data: enrollmentsData, error: enrollmentsError } = await supabaseAdmin
    .from('class_enrollments')
    .select('class_id')
    .eq('student_id', studentId)
    .in('class_id', classIds);

  if (enrollmentsError) {
    console.error('[classService.getSchoolClasses] DB error (enrollments):', enrollmentsError);
    const err = new Error('Failed to load classes. Please try again.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to load classes. Please try again.';
    throw err;
  }

  const enrolledClassIds = new Set(enrollmentsData.map(e => e.class_id));

  // Step D: Merge all into final array
  return classesData.map(c => ({
    id: c.id,
    name: c.name,
    subject: c.subject,
    teacher_name: teacherMap[c.teacher_id] || 'Unknown Teacher',
    is_enrolled: enrolledClassIds.has(c.id)
  }));
};

export const verifyStudentEnrollment = async (classId, studentId) => {
  const [classRes, enrollRes] = await Promise.all([
    getActiveClassById(classId, 'id'),
    supabaseAdmin
      .from('class_enrollments')
      .select('id')
      .eq('class_id', classId)
      .eq('student_id', studentId)
      .maybeSingle(),
  ]);

  if (classRes.error) {
    const err = new Error(`DB query failed in verifyStudentEnrollment: ${classRes.error.message}`);
    err.statusCode = 500;
    err.publicMessage = 'Unable to verify enrollment right now. Please try again.';
    throw err;
  }

  if (!classRes.data) {
    const err = new Error('Class not found.');
    err.statusCode = 404;
    err.publicMessage = 'Class not found.';
    throw err;
  }

  if (enrollRes.error) {
    const err = new Error(`DB query failed in verifyStudentEnrollment: ${enrollRes.error.message}`);
    err.statusCode = 500;
    err.publicMessage = 'Unable to verify enrollment right now. Please try again.';
    throw err;
  }

  if (!enrollRes.data) {
    const err = new Error('Not enrolled');
    err.statusCode = 403;
    err.publicMessage = 'You are not enrolled in this class.';
    throw err;
  }

  return true;
};

/**
 * Updates an active class's name and/or subject (owning teacher only).
 * Rejects subject changes with 409 once any submission exists for the class.
 */
export const updateClass = async (classId, teacherId, patch) => {
  const { data: existing, error: fetchErr } = await getActiveClassById(
    classId,
    'id, name, subject, teacher_id, class_code, school_id, created_at'
  );

  if (fetchErr) {
    console.error('[classService.updateClass] DB fetch error:', fetchErr);
    const err = new Error('Failed to load class.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to update class. Please try again.';
    throw err;
  }

  if (!existing || existing.teacher_id !== teacherId) {
    const err = new Error('You do not have access to this class.');
    err.statusCode = 403;
    err.publicMessage = 'You do not have access to this class.';
    throw err;
  }

  if (patch.subject !== undefined && patch.subject !== existing.subject) {
    const { data: classQuestions, error: qErr } = await supabaseAdmin
      .from('questions')
      .select('id')
      .eq('class_id', classId);

    if (qErr) {
      console.error('[classService.updateClass] questions lookup error:', qErr);
      const err = new Error('Failed to verify class submissions.');
      err.statusCode = 500;
      err.publicMessage = 'Failed to update class. Please try again.';
      throw err;
    }

    const qIds = (classQuestions || []).map((q) => q.id);
    if (qIds.length > 0) {
      const { data: existingSubs, error: subErr } = await supabaseAdmin
        .from('submissions')
        .select('id')
        .in('question_id', qIds)
        .limit(1);

      if (subErr) {
        console.error('[classService.updateClass] submissions lookup error:', subErr);
        const err = new Error('Failed to verify class submissions.');
        err.statusCode = 500;
        err.publicMessage = 'Failed to update class. Please try again.';
        throw err;
      }

      if (existingSubs && existingSubs.length > 0) {
        const err = new Error('Subject cannot change after submissions exist.');
        err.statusCode = 409;
        err.publicMessage = "The subject can't change once students have submitted answers.";
        throw err;
      }
    }
  }

  const updates = {};
  if (patch.name !== undefined) updates.name = patch.name;
  if (patch.subject !== undefined) updates.subject = patch.subject;

  const { data: updated, error: updateErr } = await supabaseAdmin
    .from('classes')
    .update(updates)
    .eq('id', classId)
    .is('deleted_at', null)
    .select('id, name, subject, teacher_id, class_code, school_id, created_at')
    .single();

  if (updateErr) {
    console.error('[classService.updateClass] DB update error:', updateErr);
    const err = new Error('Failed to update class.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to update class. Please try again.';
    throw err;
  }

  return updated;
};

/**
 * Soft-deletes an active class (sets `deleted_at = now()`).
 * History remains in the DB; the class_code stays reserved and cannot be joined.
 */
export const softDeleteClass = async (classId, teacherId) => {
  const { data: existing, error: fetchErr } = await getActiveClassById(classId, 'id, teacher_id');

  if (fetchErr) {
    console.error('[classService.softDeleteClass] DB fetch error:', fetchErr);
    const err = new Error('Failed to delete class.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to delete class. Please try again.';
    throw err;
  }

  if (!existing || existing.teacher_id !== teacherId) {
    const err = new Error('You do not have access to this class.');
    err.statusCode = 403;
    err.publicMessage = 'You do not have access to this class.';
    throw err;
  }

  const { error: deleteErr } = await supabaseAdmin
    .from('classes')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', classId)
    .is('deleted_at', null);

  if (deleteErr) {
    console.error('[classService.softDeleteClass] DB update error:', deleteErr);
    const err = new Error('Failed to delete class.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to delete class. Please try again.';
    throw err;
  }
};

/**
 * Removes a student from a class by hard-deleting ONLY their `class_enrollments` row.
 *
 * HISTORY BEHAVIOUR:
 * - Submissions and `ai_analyses` rows are preserved untouched.
 * - Because class analytics (`insightsService.loadClassDataset`) load only currently
 *   enrolled students, the removed student automatically disappears from all class views
 *   and loses access immediately (take, submit, status, results return 403/404).
 * - If the student rejoins using the class code, their preserved submission/analysis
 *   history automatically reappears in class views.
 */
export const removeStudentFromClass = async (classId, studentId, teacherId) => {
  const { data: existing, error: fetchErr } = await getActiveClassById(classId, 'id, teacher_id');

  if (fetchErr) {
    console.error('[classService.removeStudentFromClass] DB fetch error:', fetchErr);
    const err = new Error('Failed to remove student.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to remove student. Please try again.';
    throw err;
  }

  if (!existing || existing.teacher_id !== teacherId) {
    const err = new Error('You do not have access to this class.');
    err.statusCode = 403;
    err.publicMessage = 'You do not have access to this class.';
    throw err;
  }

  const { data: deleted, error: deleteErr } = await supabaseAdmin
    .from('class_enrollments')
    .delete()
    .eq('class_id', classId)
    .eq('student_id', studentId)
    .select('id');

  if (deleteErr) {
    console.error('[classService.removeStudentFromClass] DB delete error:', deleteErr);
    const err = new Error('Failed to remove student.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to remove student. Please try again.';
    throw err;
  }

  if (!deleted || deleted.length === 0) {
    const err = new Error('Student not enrolled in this class.');
    err.statusCode = 404;
    err.publicMessage = 'Student not found in this class.';
    throw err;
  }
};
