import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTask, summarize, monthly, byPerson, splitPeriods, formatDelay, trendByPerson, perfBreakdown } from '../src/utils/performanceCalc.ts';

const NOW = new Date('2026-12-09T12:00:00Z').getTime();
const raw = (o: Record<string, unknown>) => ({ id: Math.random().toString(36).slice(2), courrier_id: 'c1', etape: 'Avis', ...o });

test('a task counts as answered when its assignee responded, even before it is closed', () => {
  const t = parseTask(raw({ assigne_a: 'u1', statut: 'EN_COURS', date_debut: '2026-12-01T08:00:00Z', responses: [{ auteur_id: 'u1', created_at: '2026-12-01T20:00:00Z' }] }), NOW)!;
  assert.equal(t.answered, true);
  assert.equal(t.answeredAt?.toISOString(), '2026-12-01T20:00:00.000Z');
  assert.equal(summarize([t]).medianResponseHours, 12);
});

test('a response written by someone else does not count for the assignee', () => {
  const t = parseTask(raw({ assigneA: 'u1', statut: 'EN_ATTENTE', createdAt: '2026-12-01T08:00:00Z', responses: [{ auteurId: 'dg', createdAt: '2026-12-02T08:00:00Z' }] }), NOW)!;
  assert.equal(t.answered, false);
  assert.equal(t.answeredAt, null);
});

test('an unanswered task past its estimated duration is late; a rejected one is not pending', () => {
  const late = parseTask(raw({ assigne_a: 'u1', statut: 'EN_ATTENTE', date_debut: '2026-12-01T08:00:00Z', duree_estimee: 24 }), NOW)!;
  const fresh = parseTask(raw({ assigne_a: 'u1', statut: 'EN_ATTENTE', date_debut: '2026-12-09T08:00:00Z', duree_estimee: 24 }), NOW)!;
  const rejected = parseTask(raw({ assigne_a: 'u1', statut: 'REJETE', date_debut: '2026-12-01T08:00:00Z', date_fin: '2026-12-02T08:00:00Z' }), NOW)!;
  assert.equal(late.late, true);
  assert.equal(fresh.late, false);
  const s = summarize([late, fresh, rejected]);
  assert.deepEqual({ assigned: s.assigned, answered: s.answered, pending: s.pending, late: s.late, rejected: s.rejected }, { assigned: 3, answered: 0, pending: 2, late: 1, rejected: 1 });
  assert.equal(s.responseRate, 0);
});

test('condition steps and unassigned steps are ignored', () => {
  assert.equal(parseTask(raw({ assigne_a: 'u1', estCondition: true }), NOW), null);
  assert.equal(parseTask(raw({ statut: 'EN_ATTENTE' }), NOW), null);
});

test('monthly series buckets received tasks by start and answers by response month', () => {
  const now = new Date('2026-12-09T12:00:00Z');
  const tasks = [
    parseTask(raw({ assigne_a: 'u1', statut: 'TERMINE', date_debut: '2026-11-28T08:00:00Z', date_fin: '2026-12-02T08:00:00Z' }), NOW)!,
    parseTask(raw({ assigne_a: 'u2', statut: 'EN_ATTENTE', date_debut: '2026-12-03T08:00:00Z' }), NOW)!,
  ];
  const m = monthly(tasks, 2, now);
  assert.deepEqual(m.map((p) => [p.key, p.assigned, p.answered, p.responseRate]), [['2026-11', 1, 0, 100], ['2026-12', 1, 1, 0]]);
  assert.deepEqual([...byPerson(tasks).keys()].sort(), ['u1', 'u2']);
  const { current, previous } = splitPeriods(tasks, 1, now);
  assert.equal(current.length, 1);
  assert.equal(previous.length, 1);
});

test('delays are shown in hours, then days', () => {
  assert.equal(formatDelay(null), '—');
  assert.equal(formatDelay(0.2), '< 1 h');
  assert.equal(formatDelay(30), '30 h');
  assert.equal(formatDelay(72), '3 j');
});

test('trend compares each person over the current window with the previous one', () => {
  const now = new Date('2026-12-09T12:00:00Z');
  const mk = (start: string, answered: boolean) => parseTask(raw({ assigne_a: 'u1', statut: answered ? 'TERMINE' : 'EN_ATTENTE', date_debut: start }), NOW)!;
  const tasks = [mk('2026-07-10T08:00:00Z', true), mk('2026-08-10T08:00:00Z', false), mk('2026-11-10T08:00:00Z', true), mk('2026-12-02T08:00:00Z', true)];
  const t = trendByPerson(tasks, 3, now).get('u1')!;
  assert.deepEqual(t, { current: 100, previous: 50, delta: 50, currentCount: 2 });
});

test('null responses (or null entries in responses) do not break parsing', () => {
  const t = parseTask(raw({ assigne_a: 'u1', statut: 'EN_COURS', responses: [null, { auteurId: 'u1', createdAt: '2026-12-01T10:00:00Z' }] }), NOW)!;
  assert.equal(t.responsesCount, 1);
  assert.equal(t.answered, true);
  const none = parseTask(raw({ assigne_a: 'u1', statut: 'EN_ATTENTE', responses: null }), NOW)!;
  assert.equal(none.responsesCount, 0);
});

test('performance level summarises the response rate and splits the bar by task state', () => {
  assert.equal(perfBreakdown(undefined).level, 'aucun');
  const b = perfBreakdown({ assigned: 10, answered: 6, pending: 4, late: 1, rejected: 0, responseRate: 60 });
  assert.equal(b.level, 'moyen');
  assert.equal(b.label, 'Moyen');
  assert.deepEqual(b.segments, { answered: 60, pending: 30, late: 10, rejected: 0 });
  assert.equal(perfBreakdown({ assigned: 5, answered: 4, pending: 1, late: 0, rejected: 0, responseRate: 80 }).level, 'bon');
  assert.equal(perfBreakdown({ assigned: 4, answered: 1, pending: 2, late: 2, rejected: 1, responseRate: 25 }).label, 'À suivre');
});
