/**
 * swagger.js — OpenAPI / Swagger configuration.
 *
 * swagger-jsdoc scans all route files (plus app.js for the health check) for
 * `@swagger` JSDoc comments and assembles them into a single OpenAPI 3.0 spec.
 *
 * The spec is served as (development only):
 *   GET /api-docs        → interactive Swagger UI
 *   GET /api-docs.json   → raw JSON spec
 *
 * In production, applySwagger() exits immediately without mounting anything —
 * this is the second, independent layer of the two-layer production guard
 * (the first being the environment check in app.js).
 *
 * HOW TO ADD A NEW ROUTE:
 * 1. Register the route on its router in `backend/routes/<name>.js`.
 * 2. Add the `{ method, path }` entry to that router's exported `ROUTE_MANIFEST`.
 * 3. Add a `@swagger` JSDoc block above the route handler using the router's tag,
 *    shared `$ref` schemas from `config/swagger.js`, BearerAuth security (unless
 *    public), role requirement, rate-limiter note, and real response/error codes.
 * 4. Run `npm test` — `tests/swaggerCoverage.test.js` cross-checks every router's
 *    stack, `ROUTE_MANIFEST`, and the generated OpenAPI spec so undocumented
 *    routes fail CI immediately.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '..');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'GapMap API',
      version: '1.0.0',
      description:
        'AI-powered learning gap detection platform. ' +
        'All protected endpoints require a Supabase Bearer token in the Authorization header. ' +
        'All endpoints are covered by the global `generalLimiter` (1500 req / 15 min / IP) plus any route-specific limiter noted in each endpoint description.',
      contact: {
        name: 'De Jon X',
        url: 'https://github.com/djonx72/gap-map',
      },
    },
    servers: [
      {
        url:
          process.env.NODE_ENV === 'production'
            ? process.env.BACKEND_URL || '/'
            : `http://localhost:${process.env.PORT || 5000}`,
        description:
          process.env.NODE_ENV === 'production'
            ? 'Production server'
            : 'Local development server',
      },
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description:
            'Supabase access_token obtained from supabase.auth.signUp() or signInWithPassword().',
        },
        AdminApiKey: {
          type: 'apiKey',
          in: 'header',
          name: 'x-admin-key',
          description:
            'Operator secret matching ADMIN_API_KEY for internal /admin/* endpoints.',
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          required: ['error'],
          properties: {
            error: { type: 'string', example: 'Missing required fields' },
          },
        },
        SuccessMessage: {
          type: 'object',
          required: ['message'],
          properties: {
            message: { type: 'string', example: 'Profile created successfully' },
          },
        },
        Class: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            name: { type: 'string', example: 'JHS 2A Mathematics' },
            subject: { type: 'string', example: 'Mathematics' },
            class_level: {
              type: 'string',
              nullable: true,
              enum: ['primary_1', 'primary_2', 'primary_3', 'primary_4', 'primary_5', 'primary_6', 'jhs_1', 'jhs_2', 'jhs_3'],
            },
            teacher_id: { type: 'string', format: 'uuid' },
            class_code: {
              type: 'string',
              description: '6-character join code (omitted in student views).',
              example: 'ABC234',
            },
            school_id: { type: 'string', format: 'uuid', nullable: true },
            teacher_name: {
              type: 'string',
              description: 'Included on student class detail and school browse responses.',
            },
            is_enrolled: {
              type: 'boolean',
              description: 'Included on GET /classes/school browse responses.',
            },
            created_at: { type: 'string', format: 'date-time' },
          },
        },
        Quiz: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            class_id: { type: 'string', format: 'uuid' },
            title: { type: 'string', example: 'Week 3 Fractions Check' },
            status: { type: 'string', enum: ['draft', 'published', 'closed'] },
            due_at: { type: 'string', format: 'date-time', nullable: true },
            max_attempts: { type: 'integer', minimum: 1, maximum: 10, default: 1 },
            show_correct_after: { type: 'string', enum: ['never', 'submitted', 'closed'], default: 'closed' },
            question_count: { type: 'integer', minimum: 0 },
            created_at: { type: 'string', format: 'date-time' },
          },
        },
        Question: {
          type: 'object',
          description: 'Teacher-only question representation (includes correct_answer and explanation).',
          properties: {
            id: { type: 'string', format: 'uuid' },
            class_id: { type: 'string', format: 'uuid' },
            teacher_id: { type: 'string', format: 'uuid' },
            topic: { type: 'string', example: 'Fractions' },
            type: { type: 'string', enum: ['mcq', 'short', 'long', 'math'] },
            difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
            content: { type: 'string', example: 'Calculate 1/2 + 1/3.' },
            correct_answer: { type: 'string', example: '5/6' },
            options: {
              type: 'array',
              nullable: true,
              items: { type: 'string' },
              description: 'Exactly 4 options for mcq; null otherwise.',
            },
            explanation: { type: 'string', nullable: true },
            concept_id: { type: 'string', format: 'uuid', nullable: true },
            concept_name: { type: 'string', nullable: true },
            position: {
              type: 'integer',
              description: 'Present when returned inside GET /quizzes/{id}.',
            },
            created_at: { type: 'string', format: 'date-time' },
          },
        },
        QuizQuestionForTaking: {
          type: 'object',
          description:
            'Student-safe pre-submission question. Never includes correct_answer, explanation, concept_id, or teacher_report.',
          properties: {
            id: { type: 'string', format: 'uuid' },
            topic: { type: 'string', example: 'Fractions' },
            type: { type: 'string', enum: ['mcq', 'short', 'long', 'math'] },
            difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
            content: { type: 'string', example: 'Calculate 1/2 + 1/3.' },
            options: {
              type: 'array',
              nullable: true,
              items: { type: 'string' },
            },
          },
        },
        Concept: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            subject: { type: 'string' },
            name: { type: 'string', example: 'Equivalent fractions' },
            description: { type: 'string', nullable: true },
            parent_id: { type: 'string', format: 'uuid', nullable: true },
            grade_band: { type: 'string', nullable: true, example: 'JHS 1' },
            class_levels: { type: 'array', nullable: true, items: { type: 'string' } },
            school_id: { type: 'string', format: 'uuid', nullable: true },
          },
        },
        SubmissionAccepted: {
          type: 'object',
          properties: {
            quiz_id: { type: 'string', format: 'uuid' },
            total: { type: 'integer' },
            pending: { type: 'integer' },
          },
        },
        SubmissionStatus: {
          type: 'object',
          description:
            'Student quiz completion status (counts active questions only). Never exposes correct_answer, question explanation, or teacher_report.',
          properties: {
            attempt_number: { type: 'integer' },
            attempts_used: { type: 'integer' },
            max_attempts: { type: 'integer' },
            can_retake: { type: 'boolean' },
            total: { type: 'integer' },
            submitted: { type: 'integer' },
            done: { type: 'integer' },
            failed: { type: 'integer' },
            pending: { type: 'integer' },
            completed: { type: 'boolean' },
            delayed: { type: 'boolean' },
          },
        },
        SubmissionResultItem: {
          type: 'object',
          description:
            'Quiz result item. Answer and question explanation are included when the quiz release setting permits.',
          properties: {
            question_id: { type: 'string', format: 'uuid' },
            question_text: { type: 'string' },
            question_type: { type: 'string', enum: ['mcq', 'short', 'long', 'math'] },
            topic: { type: 'string' },
            student_answer: { type: 'string' },
            correct_answer: { type: 'string' },
            question_explanation: { type: 'string', nullable: true },
            status: { type: 'string', enum: ['pending', 'done', 'failed'] },
            analysis_available: { type: 'boolean' },
            is_correct: { type: 'boolean', nullable: true },
            root_gap: { type: 'string', nullable: true },
            concept_name: { type: 'string', nullable: true },
            explanation: {
              type: 'string',
              nullable: true,
              description: 'Student-facing AI feedback explanation.',
            },
            next_step: { type: 'string', nullable: true },
            confidence_score: { type: 'number', nullable: true },
          },
        },
        Overview: {
          type: 'object',
          properties: {
            class: {
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' },
                name: { type: 'string' },
                subject: { type: 'string' },
              },
            },
            group_by: { type: 'string', enum: ['topic', 'concept'] },
            unclassified_count: { type: 'integer' },
            student_count: { type: 'integer' },
            question_count: { type: 'integer' },
            students_with_submissions: { type: 'integer' },
            completed_students: { type: 'integer' },
            total_analysed_answers: { type: 'integer' },
            pending_analysis_count: { type: 'integer' },
            class_accuracy: { type: 'number', nullable: true },
            students_needing_attention: { type: 'integer' },
            top_gaps: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  key: { type: 'string' },
                  label: { type: 'string' },
                  accuracy: { type: 'number' },
                  attempts: { type: 'integer' },
                  students_struggling: { type: 'integer' },
                },
              },
            },
            needs_attention: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  full_name: { type: 'string' },
                  reasons: {
                    type: 'array',
                    items: { type: 'string', enum: ['low_average', 'overdue_quiz'] },
                  },
                  average_accuracy: { type: 'number', nullable: true },
                  overdue_quizzes: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        quiz_id: { type: 'string', format: 'uuid' },
                        title: { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        Heatmap: {
          type: 'object',
          properties: {
            group_by: { type: 'string', enum: ['topic', 'concept'] },
            unclassified_count: { type: 'integer' },
            topics: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  key: { type: 'string' },
                  label: { type: 'string' },
                  question_count: { type: 'integer' },
                },
              },
            },
            students: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  full_name: { type: 'string' },
                  answered_count: { type: 'integer' },
                  overall_accuracy: { type: 'number', nullable: true },
                  cells: {
                    type: 'object',
                    additionalProperties: {
                      type: 'object',
                      properties: {
                        attempts: { type: 'integer' },
                        correct: { type: 'integer' },
                        pending: { type: 'integer' },
                        accuracy: { type: 'number', nullable: true },
                        level: { type: 'string', enum: ['strong', 'weak', 'critical', 'none'] },
                      },
                    },
                  },
                },
              },
            },
            thresholds: {
              type: 'object',
              properties: {
                strong: { type: 'number' },
                weak: { type: 'number' },
              },
            },
            pending_analysis_count: { type: 'integer' },
          },
        },
        StudentDetail: {
          type: 'object',
          properties: {
            group_by: { type: 'string', enum: ['topic', 'concept'] },
            unclassified_count: { type: 'integer' },
            student: {
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' },
                full_name: { type: 'string' },
              },
            },
            summary: {
              type: 'object',
              properties: {
                answered_count: { type: 'integer' },
                analysed_count: { type: 'integer' },
                correct_count: { type: 'integer' },
                accuracy: { type: 'number', nullable: true },
              },
            },
            topics: { type: 'array', items: { type: 'object' } },
            answers: { type: 'array', items: { type: 'object' } },
          },
        },
        TopicDetail: {
          type: 'object',
          properties: {
            group_by: { type: 'string', enum: ['topic', 'concept'] },
            topic: {
              type: 'object',
              properties: {
                key: { type: 'string' },
                label: { type: 'string' },
                question_count: { type: 'integer' },
              },
            },
            summary: {
              type: 'object',
              properties: {
                attempts: { type: 'integer' },
                correct: { type: 'integer' },
                accuracy: { type: 'number', nullable: true },
                students_attempted: { type: 'integer' },
                students_total: { type: 'integer' },
              },
            },
            students: { type: 'array', items: { type: 'object' } },
            common_gaps: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  root_gap: { type: 'string' },
                  count: { type: 'integer' },
                },
              },
            },
            questions: { type: 'array', items: { type: 'object' } },
            builds_on: {
              type: 'array',
              description: 'Present in concept mode: prerequisite concept names.',
              items: { type: 'string' },
            },
          },
        },
        Report: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid', nullable: true },
            generated_at: { type: 'string', format: 'date-time' },
            group_by: { type: 'string', enum: ['topic', 'concept'] },
            status: { type: 'string', enum: ['ready', 'fallback'], nullable: true },
            based_on: {
              type: 'object',
              properties: {
                students: { type: 'integer' },
                analysed_answers: { type: 'integer' },
              },
            },
            ai_generated: { type: 'boolean' },
            reason: {
              type: 'string',
              enum: ['insufficient_data', 'no_significant_gaps'],
              nullable: true,
            },
            headline: { type: 'string', nullable: true },
            gaps: { type: 'array', items: { type: 'object' } },
            teaching_actions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  action: { type: 'string' },
                  why: { type: 'string' },
                  estimated_minutes: { type: 'integer', minimum: 5, maximum: 60 },
                },
              },
            },
            students_to_check_in_with: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  student_id: { type: 'string', format: 'uuid' },
                  full_name: { type: 'string', nullable: true },
                },
              },
            },
            warmup_question: { type: 'string', nullable: true },
            stale: { type: 'boolean' },
            new_analysed_since: { type: 'integer' },
          },
        },
        Roster: {
          type: 'object',
          properties: {
            students: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  full_name: { type: 'string' },
                  joined_at: { type: 'string', format: 'date-time', nullable: true },
                  quizzes: { type: 'array', items: { type: 'object' } },
                },
              },
            },
            quizzes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  quiz_id: { type: 'string', format: 'uuid' },
                  title: { type: 'string' },
                  status: { type: 'string', enum: ['published', 'closed'] },
                  due_at: { type: 'string', format: 'date-time', nullable: true },
                  question_count: { type: 'integer' },
                },
              },
            },
          },
        },
      },
    },
  },
  apis: [
    path.join(backendRoot, 'routes', '*.js').replace(/\\/g, '/'),
    path.join(backendRoot, 'app.js').replace(/\\/g, '/'),
  ],
};

export const swaggerSpec = swaggerJsdoc(options);

/**
 * applySwagger — mounts the Swagger UI and raw JSON spec onto an Express app.
 *
 * Defense-in-depth: this function independently blocks itself in production,
 * regardless of whether the caller (app.js) has already gated the call.
 *
 * @param {import('express').Application} app
 */
export function applySwagger(app) {
  if (process.env.NODE_ENV === 'production') {
    console.warn(
      '[Security] Swagger blocked in production — ' +
      'API documentation is not served in this environment.'
    );
    return;
  }

  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
    customSiteTitle: 'GapMap API Docs',
    swaggerOptions: {
      persistAuthorization: false,
    },
  }));

  app.get('/api-docs.json', (_req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(swaggerSpec);
  });
}
