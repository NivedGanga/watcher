import { beforeEach, describe, expect, it, vi } from 'vitest';
import { serve } from '@hono/node-server';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { app, db, deps, resetDb, seedUser, seedMachine, seedDevice, authHeaders, uuid, tick, postEvents, makeEvent } from './helpers.js';
import * as repo from '../src/repo.js';

const col = (name: string) => db.db.collection<{ _id: string } & Record<string, any>>(name);
const post = (path: string, body: unknown, token: string) => app.request(path, {
  method: 'POST', headers: { ...authHeaders(token), 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
const get = (path: string, token: string) => app.request(path, { headers: authHeaders(token) });
const input = (overrides: Partial<repo.QuestionInput> = {}): repo.QuestionInput => ({
  id: uuid(), agent: 'agent', run_id: 'run', host: 'host', prompt: 'Which database?',
  options: [{ id: '1', label: 'SQLite' }, { id: '2', label: 'PostgreSQL' }],
  allow_text: true, timeout_s: 1800, ...overrides,
});

beforeEach(resetDb);

async function setup(notify = false) {
  const user = await seedUser({ email: 'owner@test.com', notifyOnPhone: notify,
    phoneAlertsSince: notify ? new Date() : null });
  const machine = await seedMachine(user.userId);
  return { user, machine };
}

describe('mobile question lifecycle', () => {
  it('creates a question and event atomically, retries by ID, and keeps repeated prompts distinct', async () => {
    const { user, machine } = await setup();
    const q = input();
    const first = await post('/api/questions', q, machine.key);
    expect(first.status).toBe(201);
    expect(first.headers.get('Cache-Control')).toBe('no-store');
    const created = await first.json() as any;
    const duplicate = await post('/api/questions', { ...q, options: q.options.map((o) => ({ label: o.label, id: o.id })) }, machine.key);
    expect(duplicate.status).toBe(200);
    expect((await duplicate.json() as any).expires_at).toBe(created.expires_at);
    expect((await post('/api/questions', { ...q, prompt: 'Changed' }, machine.key)).status).toBe(409);
    expect((await post('/api/questions', input(), machine.key)).status).toBe(201);
    expect(await col('questions').countDocuments({ userId: user.userId })).toBe(2);
    expect(await col('events').countDocuments({ userId: user.userId, type: 'question' })).toBe(2);
    expect((await repo.getEvent(db, user.userId, q.id))?.summary).toBe(q.prompt);
  });

  it('rolls back the question and event if routing job creation fails', async () => {
    const { machine } = await setup(true);
    await seedDevice((await repo.getMachine(db, machine.machineId))!.userId);
    const spy = vi.spyOn(deps.jobs, 'enqueue').mockRejectedValueOnce(new Error('test enqueue failure'));
    try {
      expect((await post('/api/questions', input(), machine.key)).status).toBe(500);
      expect(await col('questions').countDocuments({})).toBe(0);
      expect(await col('events').countDocuments({})).toBe(0);
      expect(await col('deliveries').countDocuments({})).toBe(0);
    } finally { spy.mockRestore(); }
  });

  it('allows one answer, idempotent retries, and an idempotent retrieval acknowledgement', async () => {
    const { user, machine } = await setup();
    const q = input();
    await post('/api/questions', q, machine.key);
    const path = `/api/me/questions/${q.id}/answer`;
    const results = await Promise.all([
      post(path, { option_id: '1' }, user.token), post(path, { option_id: '2' }, user.token),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const saved = await (results.find((r) => r.status === 200)!).json() as any;
    expect(saved.answer.label).toBe(saved.answer.option_id === '1' ? 'SQLite' : 'PostgreSQL');
    expect((await post(path, { option_id: saved.answer.option_id }, user.token)).status).toBe(200);
    expect((await post(path, { text: 'different' }, user.token)).status).toBe(409);
    const retrieved = await get(`/api/questions/${q.id}`, machine.key);
    expect((await retrieved.json() as any).received_at).toBeNull();
    const ack = await post(`/api/questions/${q.id}/received`, {}, machine.key);
    const firstTime = (await ack.json() as any).received_at;
    expect(firstTime).toBeTruthy();
    expect((await (await post(`/api/questions/${q.id}/received`, {}, machine.key)).json() as any).received_at).toBe(firstTime);
    expect((await (await get('/api/me/questions', user.token)).json() as any).questions).toEqual([]);
  });

  it('validates options, text permission, exclusive answer fields, and text length', async () => {
    const { user, machine } = await setup();
    const q = input({ allow_text: false });
    await post('/api/questions', q, machine.key);
    const path = `/api/me/questions/${q.id}/answer`;
    for (const answer of [{ option_id: 'missing' }, { text: 'custom' }, { option_id: '1', text: 'both' }, {}, { text: ' ' }]) {
      expect((await post(path, answer, user.token)).status).toBe(400);
    }
    const textQuestion = input({ options: [] });
    await post('/api/questions', textQuestion, machine.key);
    const textPath = `/api/me/questions/${textQuestion.id}/answer`;
    expect((await post(textPath, { text: 'a'.repeat(4001) }, user.token)).status).toBe(400);
    const text = '😀'.repeat(4000);
    expect((await post(textPath, { text }, user.token)).status).toBe(200);
    expect((await (await get(`/api/questions/${textQuestion.id}`, machine.key)).json() as any).answer).toEqual({ text });
  });

  it('enforces expiry on reads and submission, but preserves timely answers after expiry', async () => {
    const { user, machine } = await setup();
    const q = input();
    await post('/api/questions', q, machine.key);
    await col('questions').updateOne({ id: q.id }, { $set: { expiresAt: new Date(0) } });
    expect((await post(`/api/me/questions/${q.id}/answer`, { option_id: '1' }, user.token)).status).toBe(409);
    expect((await (await get(`/api/questions/${q.id}`, machine.key)).json() as any).status).toBe('expired');
    const timely = input();
    await post('/api/questions', timely, machine.key);
    await post(`/api/me/questions/${timely.id}/answer`, { text: 'Saved in time' }, user.token);
    await col('questions').updateOne({ id: timely.id }, { $set: { expiresAt: new Date(0) } });
    expect((await (await get(`/api/questions/${timely.id}`, machine.key)).json() as any).status).toBe('answered');
  });

  it('atomically checks the deadline even if the preceding read saw a pending question', async () => {
    const { user, machine } = await setup();
    const q = input();
    await post('/api/questions', q, machine.key);
    const deadline = new Date();
    await col('questions').updateOne({ id: q.id }, { $set: { expiresAt: deadline } });
    expect(await repo.answerQuestion(db, user.userId, q.id, { text: 'late' }, deadline)).toBeUndefined();
  });

  it('supports cancellation and rejects answers or acknowledgements in closed states', async () => {
    const { user, machine } = await setup();
    const q = input();
    await post('/api/questions', q, machine.key);
    expect((await post(`/api/questions/${q.id}/received`, {}, machine.key)).status).toBe(409);
    for (let i = 0; i < 2; i++) expect((await post(`/api/questions/${q.id}/cancel`, {}, machine.key)).status).toBe(200);
    expect((await post(`/api/me/questions/${q.id}/answer`, { option_id: '1' }, user.token)).status).toBe(409);
    expect((await (await get(`/api/questions/${q.id}`, machine.key)).json() as any).status).toBe('cancelled');
  });

  it('isolates accounts and machines and requires verified foreground user authentication', async () => {
    const { user, machine } = await setup();
    const other = await seedUser({ email: 'other@test.com' });
    const unverified = await seedUser({ email: 'unverified@test.com', verified: false });
    const sibling = await seedMachine(user.userId);
    const outsider = await seedMachine(other.userId);
    const q = input();
    await post('/api/questions', q, machine.key);
    for (const token of [sibling.key, outsider.key]) {
      expect((await get(`/api/questions/${q.id}`, token)).status).toBe(404);
      expect((await post(`/api/questions/${q.id}/cancel`, {}, token)).status).toBe(404);
      expect((await post(`/api/questions/${q.id}/received`, {}, token)).status).toBe(404);
    }
    expect((await get(`/api/me/questions/${q.id}`, other.token)).status).toBe(404);
    expect((await post(`/api/me/questions/${q.id}/answer`, { text: 'stolen' }, other.token)).status).toBe(404);
    expect((await get('/api/me/questions', unverified.token)).status).toBe(403);
    expect((await post(`/api/me/questions/${q.id}/answer`, { text: 'x' }, machine.key)).status).toBe(401);
    expect((await get(`/api/questions/${q.id}`, user.token)).status).toBe(401);
    expect((await (await get('/api/me/questions', other.token)).json() as any).questions).toEqual([]);
  });

  it('rejects malformed questions and legacy event ID collisions', async () => {
    const { machine } = await setup();
    for (const q of [input({ options: [], allow_text: false }), input({ prompt: ' ' }),
      input({ prompt: 'a'.repeat(4001) }), input({ timeout_s: 86401 }),
      input({ options: [{ id: '1', label: 'a' }, { id: '1', label: 'b' }] }),
      input({ options: [{ id: 'x', label: 'a'.repeat(201) }] })]) {
      expect((await post('/api/questions', q, machine.key)).status).toBe(400);
    }
    const q = input();
    await postEvents(machine.key, [makeEvent({ id: q.id, type: 'question' })]);
    expect((await post('/api/questions', q, machine.key)).status).toBe(409);
  });

  it('suppresses pending deliveries and reminders after answer, expiry, or cancellation', async () => {
    for (const status of ['answered', 'expired', 'cancelled'] as const) {
      const { user, machine } = await setup(true);
      await seedDevice(user.userId);
      const q = input();
      await post('/api/questions', q, machine.key);
      if (status === 'answered') await post(`/api/me/questions/${q.id}/answer`, { text: 'done' }, user.token);
      else if (status === 'cancelled') await post(`/api/questions/${q.id}/cancel`, {}, machine.key);
      else await col('questions').updateOne({ id: q.id }, { $set: { expiresAt: new Date(0) } });
      await repo.enqueueJob(db, 'question_reminder', {
        user_id: user.userId, event_id: q.id, run_id: q.run_id, question_ts: new Date().toISOString(),
      }, new Date());
      await tick(new Date(Date.now() + 610_000));
      expect(deps.push.sent).toHaveLength(0);
      expect(deps.email.sent).toHaveLength(0);
      await resetDb();
    }
  });

  it('does not mistake terminal output for a structured answer', async () => {
    const { user, machine } = await setup(true);
    await seedDevice(user.userId);
    const q = input();
    await post('/api/questions', q, machine.key);
    await repo.insertSignal(db, { userId: user.userId, id: uuid(), machineId: machine.machineId,
      kind: 'output_seen', runId: q.run_id, at: new Date(), idleSeconds: null });
    await repo.enqueueJob(db, 'question_reminder', { user_id: user.userId, event_id: q.id,
      run_id: q.run_id, question_ts: new Date().toISOString() }, new Date());
    await tick();
    expect(deps.email.sent).toHaveLength(1);
    expect(deps.email.sent[0]!.text).toContain('Reminder');
    expect((await (await get(`/api/questions/${q.id}`, machine.key)).json() as any).status).toBe('pending');
  });

  it('deletes questions during retention and account deletion', async () => {
    const { user, machine } = await setup();
    const old = input();
    await post('/api/questions', old, machine.key);
    await col('questions').updateOne({ id: old.id }, { $set: { createdAt: new Date(0) } });
    await repo.deleteOldEvents(db, new Date(Date.now() - 30 * 86400_000));
    expect(await col('questions').countDocuments({})).toBe(0);
    await post('/api/questions', input(), machine.key);
    await repo.deleteAccount(db, user.userId);
    expect(await col('questions').countDocuments({})).toBe(0);
  });

  it('resumes a real fake-agent process from a mobile answer through the real CLI and API', async () => {
    const { user, machine } = await setup();
    const dir = await mkdtemp(join(tmpdir(), 'snitch-answer-test-'));
    const configDir = join(dir, 'config');
    await mkdir(configDir);
    await writeFile(join(configDir, 'config.toml'), `[general]\nmachine_id = "${machine.machineId}"\n`);
    await writeFile(join(configDir, 'machine.key'), machine.key, { mode: 0o600 });
    const server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' });
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No test address');
    const child = spawn('python3', ['-c', `
import json, subprocess, sys
result = subprocess.run([sys.executable, '-m', 'snitch', 'ask', '--wait', 'Which database?', '--option', 'SQLite', '--option', 'PostgreSQL'], capture_output=True, text=True)
assert result.returncode == 0, result.stderr
answer = json.loads(result.stdout)
assert answer['status'] == 'answered' and answer['answer']['option_id'] == '1'
print('agent continued with ' + answer['answer']['label'])
`], { env: { ...process.env, PYTHONPATH: resolve('../cli/src'), SNITCH_DEV: '1',
      SNITCH_CONFIG_DIR: configDir, SNITCH_DATA_DIR: join(dir, 'data'),
      SNITCH_BACKEND_URL: `http://127.0.0.1:${address.port}` } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (data) => { stdout += String(data); });
    child.stderr.on('data', (data) => { stderr += String(data); });
    const closed = once(child, 'close');
    try {
      await vi.waitFor(async () => expect(await col('questions').countDocuments({})).toBe(1), { timeout: 5000 });
      const pending = await repo.listPendingQuestions(db, user.userId, new Date());
      expect((await post(`/api/me/questions/${pending[0]!.id}/answer`, { option_id: '1' }, user.token)).status).toBe(200);
      expect((await closed)[0], stderr).toBe(0);
      expect(stdout).toContain('agent continued with SQLite');
      expect((await repo.getQuestion(db, user.userId, pending[0]!.id, new Date()))?.receivedAt).toBeTruthy();
    } finally {
      child.kill();
      await new Promise<void>((done) => server.close(() => done()));
      await rm(dir, { recursive: true, force: true });
    }
  });
});
