import { randomUUID } from 'node:crypto';

/**
 * Table schemas mirroring supabase/migrations/0001_initial_schema.sql,
 * 0003_ai_analyses_unique_constraint.sql, 0004_phase1_completion_fields.sql,
 * 0005_quizzes.sql, 0006_analysis_jobs.sql, 0009_concepts.sql, and 0010_class_summaries.sql.
 */
const TABLE_SCHEMAS = {
  schools: {
    columns: ['id', 'school_name', 'school_code', 'is_active', 'created_at'],
    unique: [['id'], ['school_code']],
    defaults: (now) => ({ is_active: true, created_at: now() }),
  },
  profiles: {
    columns: ['id', 'full_name', 'role', 'school_name', 'school_id', 'created_at'],
    unique: [['id']],
    defaults: (now) => ({ school_name: null, school_id: null, created_at: now() }),
  },
  classes: {
    columns: ['id', 'name', 'subject', 'teacher_id', 'class_code', 'school_id', 'class_level', 'created_at', 'deleted_at'],
    unique: [['id'], ['class_code']],
    defaults: (now) => ({ school_id: null, class_level: null, created_at: now(), deleted_at: null }),
  },
  class_enrollments: {
    columns: ['id', 'class_id', 'student_id', 'joined_at'],
    unique: [['id'], ['class_id', 'student_id']],
    defaults: (now) => ({ joined_at: now() }),
  },
  questions: {
    columns: [
      'id',
      'class_id',
      'teacher_id',
      'topic',
      'type',
      'difficulty',
      'content',
      'correct_answer',
      'options',
      'explanation',
      'concept_id',
      'ai_generated',
      'generation_meta',
      'created_at',
      'deleted_at',
    ],
    unique: [['id']],
    defaults: (now) => ({
      options: null,
      explanation: null,
      concept_id: null,
      ai_generated: false,
      generation_meta: null,
      created_at: now(),
      deleted_at: null,
    }),
  },
  quizzes: {
    columns: ['id', 'class_id', 'title', 'status', 'due_at', 'created_at', 'deleted_at', 'max_attempts', 'show_correct_after', 'followups_enabled'],
    unique: [['id']],
    defaults: (now) => ({ status: 'draft', due_at: null, created_at: now(), deleted_at: null, max_attempts: 1, show_correct_after: 'closed', followups_enabled: true }),
  },
  quiz_questions: {
    columns: ['quiz_id', 'question_id', 'position', 'created_at'],
    unique: [['quiz_id', 'question_id']],
    defaults: (now) => ({ created_at: now() }),
  },
  submissions: {
    columns: ['id', 'quiz_id', 'question_id', 'student_id', 'answer_content', 'submitted_at', 'attempt_number'],
    unique: [['id'], ['student_id', 'quiz_id', 'attempt_number', 'question_id']],
    defaults: (now) => ({ submitted_at: now(), attempt_number: 1 }),
  },
  ai_analyses: {
    columns: [
      'id',
      'submission_id',
      'is_correct',
      'root_gap',
      'explanation',
      'next_step',
      'teacher_report',
      'confidence_score',
      'concept_id',
      'concept_flagged',
      'suggested_concept',
      'created_at',
    ],
    unique: [['id'], ['submission_id']],
    defaults: (now) => ({
      root_gap: null,
      explanation: null,
      next_step: null,
      teacher_report: null,
      confidence_score: null,
      concept_id: null,
      concept_flagged: false,
      suggested_concept: null,
      created_at: now(),
    }),
  },
  concept_suggestion_reviews: {
    columns: [
      'id', 'class_id', 'school_id', 'subject', 'class_level', 'suggestion_key',
      'suggestion_label', 'status', 'concept_id', 'reviewed_by', 'created_at', 'updated_at',
    ],
    unique: [['id'], ['class_id', 'suggestion_key']],
    defaults: (now) => ({
      class_level: null,
      concept_id: null,
      created_at: now(),
      updated_at: now(),
    }),
  },
  student_profiles: {
    columns: [
      'id',
      'student_id',
      'subject',
      'topic',
      'concept_id',
      'strength_score',
      'gap_score',
      'attempt_count',
      'confidence',
      'last_attempt_at',
      'updated_at',
    ],
    unique: [['id'], ['student_id', 'subject', 'topic'], ['student_id', 'concept_id']],
    defaults: (now) => ({
      concept_id: null,
      strength_score: 0,
      gap_score: 0,
      attempt_count: 0,
      confidence: 0,
      last_attempt_at: null,
      updated_at: now(),
    }),
  },
  concept_progress: {
    columns: [
      'id',
      'student_id',
      'concept_id',
      'score',
      'attempts',
      'source',
      'source_event_id',
      'recorded_at',
      'quiz_id',
      'attempt_number',
    ],
    unique: [['id'], ['source', 'source_event_id']],
    defaults: (now) => ({
      recorded_at: now(),
      quiz_id: null,
      attempt_number: null,
    }),
  },
  analysis_jobs: {
    columns: [
      'id',
      'submission_id',
      'status',
      'attempts',
      'provider_failures',
      'last_error',
      'locked_at',
      'run_after',
      'created_at',
      'updated_at',
    ],
    unique: [['id'], ['submission_id']],
    defaults: (now) => ({
      status: 'pending',
      attempts: 0,
      provider_failures: 0,
      last_error: null,
      locked_at: null,
      run_after: new Date(Date.now()).toISOString(),
      created_at: now(),
      updated_at: new Date(Date.now()).toISOString(),
    }),
  },
  concepts: {
    columns: [
      'id',
      'subject',
      'name',
      'description',
      'parent_id',
      'grade_band',
      'class_levels',
      'school_id',
      'created_at',
    ],
    unique: [['id'], ['subject', 'name']],
    defaults: (now) => ({
      description: null,
      parent_id: null,
      grade_band: null,
      class_levels: null,
      school_id: null,
      created_at: now(),
    }),
  },
  concept_prerequisites: {
    columns: ['concept_id', 'prerequisite_id'],
    unique: [['concept_id', 'prerequisite_id']],
    defaults: () => ({}),
  },
  subject_aliases: {
    columns: ['alias', 'concept_subject'],
    unique: [['alias']],
    defaults: () => ({}),
  },
  concept_items: {
    columns: [
      'id',
      'concept_id',
      'type',
      'difficulty',
      'content',
      'options',
      'correct_answer',
      'accepted_answers',
      'explanation',
      'hint',
      'status',
      'verified',
      'verification',
      'source',
      'model',
      'prompt_version',
      'times_served',
      'times_correct',
      'created_at',
    ],
    unique: [['id']],
    defaults: (now) => ({
      options: null,
      explanation: null,
      hint: null,
      status: 'active',
      verified: false,
      verification: null,
      source: 'ai',
      model: null,
      prompt_version: null,
      times_served: 0,
      times_correct: 0,
      created_at: now(),
    }),
  },
  concept_item_reports: {
    columns: ['id', 'item_id', 'student_id', 'reason', 'created_at'],
    unique: [['id'], ['item_id', 'student_id']],
    defaults: (now) => ({ reason: null, created_at: now() }),
  },
  diagnostic_sessions: {
    columns: [
      'id',
      'student_id',
      'quiz_id',
      'attempt_number',
      'origin_concept_id',
      'status',
      'state',
      'conclusion',
      'resolved_concept_id',
      'question_count',
      'created_at',
      'finished_at',
    ],
    unique: [['id'], ['student_id', 'quiz_id', 'attempt_number', 'origin_concept_id']],
    defaults: (now) => ({
      attempt_number: 1,
      status: 'active',
      conclusion: null,
      resolved_concept_id: null,
      question_count: 0,
      created_at: now(),
      finished_at: null,
    }),
  },
  practice_sessions: {
    columns: ['id', 'student_id', 'concept_id', 'status', 'item_ids', 'current_index', 'profile_before', 'profile_after', 'started_at', 'finished_at'],
    unique: [['id']],
    defaults: (now) => ({ status: 'active', current_index: 0, profile_before: null, profile_after: null, started_at: now(), finished_at: null }),
  },
  practice_answers: {
    columns: ['id', 'session_id', 'step_order', 'item_id', 'answer', 'verdict', 'hint_used', 'answered_at'],
    unique: [['id'], ['session_id', 'step_order']],
    defaults: (now) => ({ answer: null, verdict: 'ungraded', hint_used: false, answered_at: null }),
  },
  diagnostic_steps: {
    columns: [
      'id',
      'session_id',
      'step_order',
      'concept_id',
      'item_id',
      'question',
      'student_answer',
      'verdict',
      'answered_at',
    ],
    unique: [['id'], ['session_id', 'step_order']],
    defaults: () => ({
      item_id: null,
      student_answer: null,
      verdict: null,
      answered_at: null,
    }),
  },
  class_summaries: {
    columns: [
      'id',
      'class_id',
      'quiz_id',
      'group_by',
      'attempt_mode',
      'content',
      'status',
      'source_analysed_count',
      'model',
      'generated_by',
      'generated_at',
    ],
    unique: [['id']],
    defaults: (now) => ({
      quiz_id: null,
      attempt_mode: 'latest',
      model: null,
      generated_by: null,
      generated_at: now(),
    }),
  },
};

const SUPPORTED_METHODS = new Set([
  'select',
  'insert',
  'upsert',
  'update',
  'delete',
  'eq',
  'is',
  'in',
  'lt',
  'lte',
  'gte',
  'order',
  'range',
  'limit',
  'single',
  'maybeSingle',
  'then',
  'catch',
  'finally',
]);

const PASSTHROUGH_PROPS = new Set([
  'constructor',
  'toJSON',
  'valueOf',
  'toString',
  'inspect',
  '$$typeof',
]);

const CLASS_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function cloneValue(val) {
  if (val === null || val === undefined || typeof val !== 'object') {
    return val;
  }
  return structuredClone(val);
}

function compareValues(a, b, ascending) {
  if (a === b) return 0;
  if (a === null || a === undefined) return ascending ? 1 : -1;
  if (b === null || b === undefined) return ascending ? -1 : 1;
  if (a < b) return ascending ? -1 : 1;
  if (a > b) return ascending ? 1 : -1;
  return 0;
}

function parseSelectColumns(table, selectSpec) {
  const schema = TABLE_SCHEMAS[table];
  if (!selectSpec || selectSpec.trim() === '*') {
    return [...schema.columns];
  }

  const cols = selectSpec
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);

  if (cols.length === 0) {
    return [...schema.columns];
  }

  for (const col of cols) {
    if (!schema.columns.includes(col)) {
      throw new Error(`Column "${col}" does not exist on table "${table}"`);
    }
  }

  return cols;
}

function assertColumnExists(table, column) {
  const schema = TABLE_SCHEMAS[table];
  if (!schema.columns.includes(column)) {
    throw new Error(`Column "${column}" does not exist on table "${table}"`);
  }
}

function projectRow(row, columns) {
  const out = {};
  for (const col of columns) {
    out[col] = cloneValue(row[col]);
  }
  return out;
}

function makeUniqueError(table, cols) {
  return {
    code: '23505',
    message: `duplicate key value violates unique constraint on "${table}" (${cols.join(', ')})`,
  };
}

function makePgrst116Error(count) {
  return {
    code: 'PGRST116',
    message:
      count === 0
        ? 'JSON object requested, multiple (or no) rows returned (0 rows)'
        : `JSON object requested, multiple (or no) rows returned (${count} rows)`,
  };
}

export function createFakeDb() {
  let tables = {};
  let tick = 0;
  let codeCounter = 1;

  function nextTimestamp() {
    tick += 1;
    return new Date(Date.UTC(2026, 0, 1, 0, 0, 0, tick * 10)).toISOString();
  }

  function nextClassCode() {
    let n = codeCounter++;
    let code = '';
    for (let i = 0; i < 6; i += 1) {
      code = CLASS_CODE_CHARS[n % CLASS_CODE_CHARS.length] + code;
      n = Math.floor(n / CLASS_CODE_CHARS.length);
    }
    return code;
  }

  let queryCount = 0;
  let queryLog = [];

  function resetCallCount() {
    queryCount = 0;
    queryLog = [];
  }

  function getCallCount() {
    return queryCount;
  }

  function getCallLog() {
    return [...queryLog];
  }

  function reset() {
    tables = {};
    for (const name of Object.keys(TABLE_SCHEMAS)) {
      tables[name] = [];
    }
    tick = 0;
    codeCounter = 1;
    resetCallCount();
  }

  reset();

  function checkUniqueViolation(table, candidateRows, ignoreRowsOrIds = new Set()) {
    const schema = TABLE_SCHEMAS[table];
    const existing = tables[table].filter(
      (r) => !ignoreRowsOrIds.has(r) && !(r.id !== undefined && ignoreRowsOrIds.has(r.id))
    );
    const combined = [...existing];

    for (const candidate of candidateRows) {
      for (const uniqueCols of schema.unique) {
        const hasNull = uniqueCols.some(
          (col) => candidate[col] === null || candidate[col] === undefined
        );
        if (hasNull) continue;

        const duplicate = combined.some((row) =>
          uniqueCols.every((col) => row[col] === candidate[col])
        );
        if (duplicate) {
          return makeUniqueError(table, uniqueCols);
        }
      }
      combined.push(candidate);
    }

    return null;
  }

  function buildRow(table, input) {
    const schema = TABLE_SCHEMAS[table];
    for (const key of Object.keys(input)) {
      assertColumnExists(table, key);
    }

    const defaults = schema.defaults(nextTimestamp);
    const row = {};
    for (const col of schema.columns) {
      if (col === 'id') {
        row.id = input.id ?? randomUUID();
      } else if (Object.prototype.hasOwnProperty.call(input, col)) {
        row[col] = cloneValue(input[col]);
      } else if (Object.prototype.hasOwnProperty.call(defaults, col)) {
        row[col] = cloneValue(defaults[col]);
      } else {
        row[col] = null;
      }
    }
    return row;
  }

  function createQueryBuilder(table) {
    if (!TABLE_SCHEMAS[table]) {
      throw new Error(`Table "${table}" does not exist in fakeDb`);
    }

    const state = {
      operation: 'select',
      selectColumns: null,
      returnInsertedOrUpdated: false,
      insertPayload: null,
      upsertOptions: null,
      updatePayload: null,
      filters: [],
      orders: [],
      rangeSpec: null,
      limitCount: null,
      cardinality: 'many', // 'many' | 'single' | 'maybeSingle'
    };

    function execute() {
      queryCount += 1;
      queryLog.push({ table, operation: state.operation });

      if (state.operation === 'insert') {
        const items = Array.isArray(state.insertPayload)
          ? state.insertPayload
          : [state.insertPayload];
        const newRows = items.map((item) => buildRow(table, item));
        const uniqueErr = checkUniqueViolation(table, newRows);
        if (uniqueErr) {
          return { data: null, error: uniqueErr };
        }

        tables[table].push(...newRows);

        if (!state.returnInsertedOrUpdated) {
          return { data: null, error: null };
        }

        const projected = newRows.map((r) => projectRow(r, state.selectColumns));
        return applyCardinality(projected);
      }

      if (state.operation === 'upsert') {
        const items = Array.isArray(state.insertPayload)
          ? state.insertPayload
          : [state.insertPayload];
        const conflictCols = (state.upsertOptions?.onConflict || 'id')
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean);
        for (const col of conflictCols) {
          assertColumnExists(table, col);
        }
        const ignoreDuplicates = Boolean(state.upsertOptions?.ignoreDuplicates);
        const affectedRows = [];

        for (const item of items) {
          const candidate = buildRow(table, item);
          const hasNullConflictKey = conflictCols.some(
            (col) => candidate[col] === null || candidate[col] === undefined
          );
          const existingIndex = hasNullConflictKey
            ? -1
            : tables[table].findIndex((row) =>
                conflictCols.every((col) => row[col] === candidate[col])
              );

          if (existingIndex !== -1) {
            if (ignoreDuplicates) {
              continue;
            }
            const existingRow = tables[table][existingIndex];
            const merged = { ...existingRow, ...cloneValue(item), id: existingRow.id };
            const uniqueErr = checkUniqueViolation(table, [merged], new Set([existingRow.id]));
            if (uniqueErr) {
              return { data: null, error: uniqueErr };
            }
            tables[table][existingIndex] = merged;
            affectedRows.push(merged);
          } else {
            const uniqueErr = checkUniqueViolation(table, [candidate]);
            if (uniqueErr) {
              return { data: null, error: uniqueErr };
            }
            tables[table].push(candidate);
            affectedRows.push(candidate);
          }
        }

        if (!state.returnInsertedOrUpdated) {
          return { data: null, error: null };
        }

        const projected = affectedRows.map((r) => projectRow(r, state.selectColumns));
        return applyCardinality(projected);
      }

      if (state.operation === 'update') {
        for (const key of Object.keys(state.updatePayload)) {
          assertColumnExists(table, key);
        }

        const matching = tables[table].filter((row) =>
          state.filters.every((fn) => fn(row))
        );

        const updatedCandidates = matching.map((row) => ({
          ...row,
          ...cloneValue(state.updatePayload),
        }));
        const ignoreRows = new Set(matching);
        const uniqueErr = checkUniqueViolation(table, updatedCandidates, ignoreRows);
        if (uniqueErr) {
          return { data: null, error: uniqueErr };
        }

        const updatedByRef = new Map(matching.map((orig, i) => [orig, updatedCandidates[i]]));
        tables[table] = tables[table].map((row) => updatedByRef.get(row) ?? row);

        if (!state.returnInsertedOrUpdated) {
          return { data: null, error: null };
        }

        const projected = updatedCandidates.map((r) =>
          projectRow(r, state.selectColumns)
        );
        return applyCardinality(projected);
      }

      if (state.operation === 'delete') {
        const matching = [];
        const remaining = [];
        for (const row of tables[table]) {
          if (state.filters.every((fn) => fn(row))) {
            matching.push(row);
          } else {
            remaining.push(row);
          }
        }
        tables[table] = remaining;

        if (!state.returnInsertedOrUpdated) {
          return { data: null, error: null };
        }

        const projected = matching.map((r) => projectRow(r, state.selectColumns));
        return applyCardinality(projected);
      }

      // SELECT
      let rows = tables[table].filter((row) =>
        state.filters.every((fn) => fn(row))
      );

      if (state.orders.length > 0) {
        rows = [...rows].sort((a, b) => {
          for (const { column, ascending } of state.orders) {
            const cmp = compareValues(a[column], b[column], ascending);
            if (cmp !== 0) return cmp;
          }
          return 0;
        });
      }

      if (state.rangeSpec !== null) {
        rows = rows.slice(state.rangeSpec.from, state.rangeSpec.to + 1);
      }

      if (state.limitCount !== null) {
        rows = rows.slice(0, state.limitCount);
      }

      const cols = state.selectColumns ?? [...TABLE_SCHEMAS[table].columns];
      const projected = rows.map((r) => projectRow(r, cols));
      return applyCardinality(projected);
    }

    function applyCardinality(rows) {
      if (state.cardinality === 'single') {
        if (rows.length !== 1) {
          return { data: null, error: makePgrst116Error(rows.length) };
        }
        return { data: rows[0], error: null };
      }

      if (state.cardinality === 'maybeSingle') {
        if (rows.length === 0) {
          return { data: null, error: null };
        }
        if (rows.length > 1) {
          return { data: null, error: makePgrst116Error(rows.length) };
        }
        return { data: rows[0], error: null };
      }

      return { data: rows, error: null };
    }

    const builder = {
      select(columns) {
        state.selectColumns = parseSelectColumns(table, columns);
        if (
          state.operation === 'insert' ||
          state.operation === 'upsert' ||
          state.operation === 'update' ||
          state.operation === 'delete'
        ) {
          state.returnInsertedOrUpdated = true;
        }
        return proxy;
      },

      insert(rows) {
        state.operation = 'insert';
        state.insertPayload = rows;
        return proxy;
      },

      upsert(rows, options = {}) {
        state.operation = 'upsert';
        state.insertPayload = rows;
        state.upsertOptions = options;
        return proxy;
      },

      update(patch) {
        state.operation = 'update';
        state.updatePayload = patch;
        return proxy;
      },

      delete() {
        state.operation = 'delete';
        return proxy;
      },

      eq(column, value) {
        assertColumnExists(table, column);
        state.filters.push((row) => row[column] === value);
        return proxy;
      },

      is(column, value) {
        assertColumnExists(table, column);
        if (value !== null && typeof value !== 'boolean') {
          throw new Error(`.is("${column}", value) only supports null, true, or false`);
        }
        if (value === null) {
          state.filters.push((row) => row[column] === null || row[column] === undefined);
        } else {
          state.filters.push((row) => row[column] === value);
        }
        return proxy;
      },

      in(column, values) {
        assertColumnExists(table, column);
        if (!Array.isArray(values)) {
          throw new Error(`.in("${column}", values) requires an array`);
        }
        const set = new Set(values);
        state.filters.push((row) => set.has(row[column]));
        return proxy;
      },

      lt(column, value) {
        assertColumnExists(table, column);
        state.filters.push(
          (row) => row[column] !== null && row[column] !== undefined && row[column] < value
        );
        return proxy;
      },

      lte(column, value) {
        assertColumnExists(table, column);
        state.filters.push(
          (row) => row[column] !== null && row[column] !== undefined && row[column] <= value
        );
        return proxy;
      },

      gte(column, value) {
        assertColumnExists(table, column);
        state.filters.push(
          (row) => row[column] !== null && row[column] !== undefined && row[column] >= value
        );
        return proxy;
      },

      order(column, options = {}) {
        assertColumnExists(table, column);
        const ascending = options?.ascending !== false;
        state.orders.push({ column, ascending });
        return proxy;
      },

      range(from, to) {
        state.rangeSpec = { from, to };
        return proxy;
      },

      limit(count) {
        state.limitCount = count;
        return proxy;
      },

      single() {
        state.cardinality = 'single';
        return Promise.resolve().then(() => execute());
      },

      maybeSingle() {
        state.cardinality = 'maybeSingle';
        return Promise.resolve().then(() => execute());
      },

      then(resolve, reject) {
        return Promise.resolve().then(() => execute()).then(resolve, reject);
      },

      catch(reject) {
        return Promise.resolve().then(() => execute()).catch(reject);
      },

      finally(cb) {
        return Promise.resolve().then(() => execute()).finally(cb);
      },
    };

    const proxy = new Proxy(builder, {
      get(target, prop, receiver) {
        if (typeof prop === 'symbol' || PASSTHROUGH_PROPS.has(prop)) {
          return Reflect.get(target, prop, receiver);
        }
        if (SUPPORTED_METHODS.has(prop)) {
          return Reflect.get(target, prop, receiver);
        }
        return () => {
          throw new Error(`Unsupported operator: .${String(prop)}() on table "${table}"`);
        };
      },
    });

    return proxy;
  }

  const client = {
    from(table) {
      return createQueryBuilder(table);
    },
    auth: {
      async getUser(token) {
        if (typeof token !== 'string' || !token.startsWith('token:')) {
          return {
            data: { user: null },
            error: { message: 'Invalid or expired token', status: 401 },
          };
        }
        const userId = token.slice('token:'.length).trim();
        if (!userId) {
          return {
            data: { user: null },
            error: { message: 'Invalid or expired token', status: 401 },
          };
        }
        return {
          data: {
            user: {
              id: userId,
              email: `${userId}@gapmap.test`,
            },
          },
          error: null,
        };
      },
    },
  };

  // ── Seed helpers ────────────────────────────────────────────────────────────

  function insertDirect(table, input) {
    const row = buildRow(table, input);
    const err = checkUniqueViolation(table, [row]);
    if (err) {
      throw new Error(`Seed insert failed on "${table}": ${err.message}`);
    }
    tables[table].push(row);
    return cloneValue(row);
  }

  function makeSchool(overrides = {}) {
    const suffix = randomUUID().slice(0, 6).toUpperCase();
    return insertDirect('schools', {
      school_name: overrides.school_name ?? `Test School ${suffix}`,
      school_code: overrides.school_code ?? `SCH-${suffix}`,
      is_active: overrides.is_active ?? true,
      ...overrides,
    });
  }

  function makeTeacher(overrides = {}) {
    const school = overrides.school_id ? null : makeSchool();
    const school_id = overrides.school_id ?? school.id;
    const school_name =
      overrides.school_name ??
      school?.school_name ??
      tables.schools.find((s) => s.id === school_id)?.school_name ??
      'Test School';

    return insertDirect('profiles', {
      full_name: overrides.full_name ?? 'Ms. Ama Mensah',
      role: 'teacher',
      school_id,
      school_name,
      ...overrides,
    });
  }

  function makeStudent(overrides = {}) {
    const school = overrides.school_id ? null : makeSchool();
    const school_id = overrides.school_id ?? school.id;
    const school_name =
      overrides.school_name ??
      school?.school_name ??
      tables.schools.find((s) => s.id === school_id)?.school_name ??
      'Test School';

    return insertDirect('profiles', {
      full_name: overrides.full_name ?? 'Kofi Boateng',
      role: 'student',
      school_id,
      school_name,
      ...overrides,
    });
  }

  function makeClass(overrides = {}) {
    let teacherId = overrides.teacher_id;
    let schoolId = overrides.school_id;

    if (!teacherId) {
      const teacher = makeTeacher(schoolId ? { school_id: schoolId } : {});
      teacherId = teacher.id;
      schoolId = schoolId ?? teacher.school_id;
    } else if (!schoolId) {
      const teacher = tables.profiles.find((p) => p.id === teacherId);
      schoolId = teacher?.school_id ?? null;
    }

    return insertDirect('classes', {
      name: overrides.name ?? 'JHS 2A Mathematics',
      subject: overrides.subject ?? 'Mathematics',
      teacher_id: teacherId,
      school_id: schoolId,
      class_code: overrides.class_code ?? nextClassCode(),
      ...overrides,
    });
  }

  function enrollStudent(classIdOrObj, studentId) {
    const payload =
      typeof classIdOrObj === 'object' && classIdOrObj !== null
        ? { class_id: classIdOrObj.class_id ?? classIdOrObj.classId, student_id: classIdOrObj.student_id ?? classIdOrObj.studentId }
        : { class_id: classIdOrObj, student_id: studentId };

    return insertDirect('class_enrollments', payload);
  }

  function makeQuestion(overrides = {}) {
    const type = overrides.type ?? 'short';
    const options =
      overrides.options !== undefined
        ? overrides.options
        : type === 'mcq'
          ? ['2', '4', '6', '8']
          : null;
    const correct_answer =
      overrides.correct_answer ?? (type === 'mcq' ? options[1] : '4');

    return insertDirect('questions', {
      class_id: overrides.class_id,
      teacher_id: overrides.teacher_id,
      topic: overrides.topic ?? 'Fractions',
      type,
      difficulty: overrides.difficulty ?? 'easy',
      content: overrides.content ?? 'What is 2 + 2?',
      correct_answer,
      options,
      explanation: overrides.explanation ?? null,
      ...overrides,
    });
  }

  function makeQuiz(overrides = {}) {
    const { question_ids, ...quizFields } = overrides;
    const quiz = insertDirect('quizzes', {
      class_id: quizFields.class_id,
      title: quizFields.title ?? 'Quiz 1',
      status: quizFields.status ?? 'draft',
      due_at: quizFields.due_at ?? null,
      ...quizFields,
    });

    if (Array.isArray(question_ids)) {
      question_ids.forEach((questionId, index) => {
        insertDirect('quiz_questions', {
          quiz_id: quiz.id,
          question_id: questionId,
          position: index + 1,
        });
      });
    }

    return quiz;
  }

  function addQuizQuestion(quizIdOrObj, questionId, position) {
    const payload =
      typeof quizIdOrObj === 'object' && quizIdOrObj !== null
        ? {
            quiz_id: quizIdOrObj.quiz_id ?? quizIdOrObj.quizId,
            question_id: quizIdOrObj.question_id ?? quizIdOrObj.questionId,
            position: quizIdOrObj.position,
          }
        : { quiz_id: quizIdOrObj, question_id: questionId, position };

    let resolvedPosition = payload.position;
    if (resolvedPosition === undefined || resolvedPosition === null) {
      const existing = tables.quiz_questions.filter((r) => r.quiz_id === payload.quiz_id);
      resolvedPosition = existing.reduce((max, r) => (r.position > max ? r.position : max), 0) + 1;
    }

    return insertDirect('quiz_questions', {
      quiz_id: payload.quiz_id,
      question_id: payload.question_id,
      position: resolvedPosition,
    });
  }

  function makeSubmissionWithAnalysis({
    quiz_id,
    question_id,
    student_id,
    answer_content,
    submitted_at,
    attempt_number = 1,
    mode = 'correct', // 'correct' | 'incorrect' | 'blank' | 'fallback' | 'pending'
    analysis = {},
  }) {
    const resolvedAnswer =
      answer_content !== undefined
        ? answer_content
        : mode === 'blank'
          ? ''
          : mode === 'correct'
            ? '4'
            : '5';

    let resolvedQuizId = quiz_id;
    if (!resolvedQuizId) {
      const existingLink = tables.quiz_questions.find((qq) => qq.question_id === question_id);
      if (existingLink) {
        resolvedQuizId = existingLink.quiz_id;
      } else {
        const questionRow = tables.questions.find((q) => q.id === question_id);
        const classQuiz = questionRow
          ? tables.quizzes.find((qz) => qz.class_id === questionRow.class_id)
          : null;
        if (classQuiz) {
          resolvedQuizId = classQuiz.id;
        } else if (questionRow) {
          const createdQuiz = makeQuiz({
            class_id: questionRow.class_id,
            title: 'Quiz 1',
            status: 'published',
          });
          resolvedQuizId = createdQuiz.id;
        } else {
          resolvedQuizId = randomUUID();
        }
      }
    }

    const submission = insertDirect('submissions', {
      quiz_id: resolvedQuizId,
      question_id,
      student_id,
      answer_content: resolvedAnswer,
      attempt_number,
      ...(submitted_at ? { submitted_at } : {}),
    });

    if (mode === 'pending') {
      return { submission, analysis: null };
    }

    const presets = {
      correct: {
        is_correct: true,
        root_gap: null,
        explanation: 'Great work! Your answer is correct.',
        next_step: 'Try a medium-difficulty question next.',
        teacher_report: 'INTERNAL TEACHER NOTE: Student mastered this concept.',
        confidence_score: 0.95,
      },
      incorrect: {
        is_correct: false,
        root_gap: 'Misapplied fraction addition rule',
        explanation: 'Remember to find a common denominator before adding.',
        next_step: 'Practise finding least common multiples.',
        teacher_report: 'INTERNAL TEACHER NOTE: Added numerators and denominators directly.',
        confidence_score: 0.9,
      },
      blank: {
        is_correct: false,
        root_gap: 'No answer submitted',
        explanation: 'It looks like you did not submit an answer.',
        next_step: 'Try writing down what you know about this topic.',
        teacher_report: 'INTERNAL TEACHER NOTE: Student submitted a blank answer.',
        confidence_score: 1.0,
      },
      fallback: {
        is_correct: false,
        root_gap: 'Unable to diagnose — AI engine error',
        explanation: 'We could not analyse your answer right now.',
        next_step: null,
        teacher_report: 'AI engine failed to analyse this submission.',
        confidence_score: 0.0,
      },
    };

    const preset = presets[mode] ?? presets.correct;
    const analysisRow = insertDirect('ai_analyses', {
      submission_id: submission.id,
      ...preset,
      ...analysis,
    });

    return { submission, analysis: analysisRow };
  }

  function getTable(table) {
    if (!TABLE_SCHEMAS[table]) {
      throw new Error(`Table "${table}" does not exist in fakeDb`);
    }
    return tables[table].map((row) => cloneValue(row));
  }

  function makeAnalysisJob(overrides = {}) {
    return insertDirect('analysis_jobs', overrides);
  }

  function makeConcept(overrides = {}) {
    return insertDirect('concepts', {
      subject: overrides.subject ?? 'Mathematics',
      name: overrides.name ?? `Concept ${randomUUID().slice(0, 6)}`,
      description: overrides.description ?? null,
      parent_id: overrides.parent_id ?? null,
      grade_band: overrides.grade_band ?? 'JHS 1–2',
      ...overrides,
    });
  }

  function addConceptPrerequisite(conceptIdOrObj, prerequisiteId) {
    const payload =
      typeof conceptIdOrObj === 'object' && conceptIdOrObj !== null
        ? {
            concept_id: conceptIdOrObj.concept_id ?? conceptIdOrObj.conceptId,
            prerequisite_id: conceptIdOrObj.prerequisite_id ?? conceptIdOrObj.prerequisiteId,
          }
        : { concept_id: conceptIdOrObj, prerequisite_id: prerequisiteId };
    return insertDirect('concept_prerequisites', payload);
  }

  function makeSubjectAlias(alias, conceptSubject) {
    return insertDirect('subject_aliases', {
      alias,
      concept_subject: conceptSubject,
    });
  }

  return {
    client,
    reset,
    getCallCount,
    resetCallCount,
    getCallLog,
    getTable,
    makeSchool,
    makeTeacher,
    makeStudent,
    makeClass,
    enrollStudent,
    makeQuestion,
    makeQuiz,
    addQuizQuestion,
    makeSubmissionWithAnalysis,
    makeAnalysisJob,
    makeConcept,
    addConceptPrerequisite,
    makeSubjectAlias,
  };
}
