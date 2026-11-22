import { Hono } from 'hono';
import type { Vars } from '../middleware/auth.js';
import { machineAuth, firebaseAuth, requireVerified, getDb, getDeps, getPrincipal } from '../middleware/auth.js';
import { apiError, validationFailed, notFound, rateLimited } from '../lib/errors.js';
import { validateQuestion, firstError, validateBody, isNonEmptyString } from '../lib/validate.js';
import { route } from '../routing/route.js';
import { applyRoutePlan } from '../worker/plan.js';
import { log } from '../lib/logger.js';
import * as repo from '../repo.js';

export const questionRoutes = new Hono<{ Variables: Vars }>();

questionRoutes.use('/api/questions/*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  await next();
});
questionRoutes.use('/api/me/questions/*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  await next();
});

function wire(q: repo.QuestionRow) {
  const { id: _id, timeout_s: _timeout, ...input } = q.input;
  return {
    ...input, question_id: q.id, status: q.status, answer: q.answer,
    created_at: q.createdAt.toISOString(), expires_at: q.expiresAt.toISOString(),
    answered_at: q.answeredAt?.toISOString() ?? null,
    received_at: q.receivedAt?.toISOString() ?? null,
  };
}

// Bound bodies before JSON parsing. Question/answer text must never enter logs.
async function readBody(c: import('hono').Context<{ Variables: Vars }>): Promise<unknown> {
  const text = await c.req.text();
  if (Buffer.byteLength(text, 'utf8') > 64 * 1024) return null;
  try { return JSON.parse(text); } catch { return null; }
}

const sameInput = (a: repo.QuestionInput, b: repo.QuestionInput) =>
  a.id === b.id && a.agent === b.agent && a.run_id === b.run_id && a.host === b.host &&
  a.prompt === b.prompt && a.allow_text === b.allow_text && a.timeout_s === b.timeout_s &&
  a.options.length === b.options.length && a.options.every((o, i) =>
    o.id === b.options[i]?.id && o.label === b.options[i]?.label);

questionRoutes.post('/api/questions', machineAuth, async (c) => {
  c.header('Cache-Control', 'no-store');
  const p = getPrincipal(c);
  if (p.kind !== 'machine') return notFound(c);
  const body = await readBody(c);
  if (!validateQuestion(body)) return validationFailed(c, firstError(validateQuestion));
  const input = body as repo.QuestionInput;
  if (!input.prompt.trim() || input.options.some((o) => !o.label.trim()) ||
      new Set(input.options.map((o) => o.id)).size !== input.options.length ||
      (!input.options.length && !input.allow_text)) return validationFailed(c);
  const db = getDb(c);
  const now = new Date();
  const retry = await repo.hitRateLimit(db, `questions:${p.machineId}`, 60, 60, now);
  if (retry !== null) return rateLimited(c, retry);
  const result = await db.transaction(async (tx) => {
    await repo.lockUser(tx, p.userId);
    const existing = await repo.getQuestion(tx, p.userId, input.id, now);
    if (existing) return { q: existing, created: false,
      conflict: existing.machineId !== p.machineId || !sameInput(existing.input, input) };
    if (await repo.eventExists(tx, p.userId, input.id)) return { conflict: true };
    const q: repo.QuestionRow = {
      id: input.id, userId: p.userId, machineId: p.machineId, input,
      status: 'pending', createdAt: now, expiresAt: new Date(now.getTime() + input.timeout_s * 1000),
      answer: null, answeredAt: null, receivedAt: null,
    };
    const summary = Array.from(input.prompt.replace(/[\r\n]+/g, ' ')).slice(0, 200).join('');
    const state = await repo.loadRouteState(tx, p.userId, input.agent, now);
    const plan = route({
      id: input.id, type: 'question', agent: input.agent, runId: input.run_id,
      host: input.host, summary, emailAllowed: true, eventTimestamp: now.getTime(),
    }, state);
    await repo.insertQuestion(tx, q);
    await repo.insertEvent(tx, {
      userId: p.userId, id: input.id, machineId: p.machineId, agent: input.agent,
      runId: input.run_id, host: input.host, type: 'question', blocking: true,
      summary, exitCode: null, durationS: null, emailAllowed: true,
      eventTimestamp: now, routing: plan.routing,
    });
    if (plan.group) await repo.applyGroupUpdate(tx, p.userId, input.agent, plan.group);
    await applyRoutePlan(tx, getDeps(c), p.userId, { id: input.id, agent: input.agent }, plan);
    return { q, created: true, conflict: false };
  });
  if (result.conflict || !result.q) return apiError(c, 409, 'question_conflict', 'Question ID already used');
  return c.json(wire(result.q), result.created ? 201 : 200);
});

questionRoutes.get('/api/questions/:id', machineAuth, async (c) => {
  const p = getPrincipal(c);
  if (p.kind !== 'machine') return notFound(c);
  const q = await repo.getQuestion(getDb(c), p.userId, c.req.param('id'), new Date(), p.machineId);
  return q ? c.json(wire(q)) : notFound(c);
});

questionRoutes.post('/api/questions/:id/cancel', machineAuth, async (c) => {
  const p = getPrincipal(c);
  if (p.kind !== 'machine') return notFound(c);
  if (!validateBody(await readBody(c), {}).ok) return validationFailed(c);
  const q = await repo.cancelQuestion(getDb(c), p.userId, c.req.param('id'), p.machineId, new Date());
  if (!q) return notFound(c);
  if (q.status === 'answered') return apiError(c, 409, 'question_closed', 'Question already answered');
  return c.json(wire(q));
});

questionRoutes.post('/api/questions/:id/received', machineAuth, async (c) => {
  const p = getPrincipal(c);
  if (p.kind !== 'machine') return notFound(c);
  if (!validateBody(await readBody(c), {}).ok) return validationFailed(c);
  const db = getDb(c);
  const now = new Date();
  const updated = await repo.receiveQuestion(db, p.userId, c.req.param('id'), p.machineId, now);
  const q = updated ?? await repo.getQuestion(db, p.userId, c.req.param('id'), now, p.machineId);
  if (!q) return notFound(c);
  if (q.status !== 'answered') return apiError(c, 409, 'question_closed', 'Question has no answer');
  if (updated) log.info('question retrieved', {
    questionId: q.id, latencyMs: now.getTime() - q.answeredAt!.getTime(),
  });
  return c.json(wire(q));
});

questionRoutes.get('/api/me/questions', firebaseAuth, requireVerified, async (c) => {
  c.header('Cache-Control', 'no-store');
  const p = getPrincipal(c);
  if (p.kind !== 'user') return notFound(c);
  const questions = await repo.listPendingQuestions(getDb(c), p.userId, new Date());
  return c.json({ questions: questions.map(wire) });
});

questionRoutes.get('/api/me/questions/:id', firebaseAuth, requireVerified, async (c) => {
  const p = getPrincipal(c);
  if (p.kind !== 'user') return notFound(c);
  const q = await repo.getQuestion(getDb(c), p.userId, c.req.param('id'), new Date());
  return q ? c.json(wire(q)) : notFound(c);
});

questionRoutes.post('/api/me/questions/:id/answer', firebaseAuth, requireVerified, async (c) => {
  const p = getPrincipal(c);
  if (p.kind !== 'user') return notFound(c);
  const db = getDb(c);
  const q = await repo.getQuestion(db, p.userId, c.req.param('id'), new Date());
  if (!q) return notFound(c);
  const body = await readBody(c);
  const option = validateBody<{ option_id: string }>(body, { option_id: isNonEmptyString(64) });
  const text = validateBody<{ text: string }>(body, {
    text: (v) => typeof v === 'string' && !!v.trim() && Array.from(v).length <= 4000,
  });
  let answer: repo.QuestionAnswer;
  if (option.ok) {
    const selected = q.input.options.find((o) => o.id === option.value.option_id);
    if (!selected) return validationFailed(c, 'Unknown option');
    answer = { option_id: selected.id, label: selected.label };
  } else if (text.ok && q.input.allow_text) {
    answer = { text: text.value.text };
  } else return validationFailed(c, 'Choose an option or provide allowed text');
  const now = new Date();
  const updated = await repo.answerQuestion(db, p.userId, q.id, answer, now);
  const current = updated ?? await repo.getQuestion(db, p.userId, q.id, now);
  if (current?.status !== 'answered' || JSON.stringify(current.answer) !== JSON.stringify(answer)) {
    return apiError(c, 409, 'question_closed', 'Question is closed or already has a different answer');
  }
  return c.json(wire(current));
});
