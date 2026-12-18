import test from 'node:test';
import assert from 'node:assert/strict';
import { reminderPayload, reminderError } from '../src/utils/reminderDispatch.ts';

const base = { assignationId: 'a1', courrierId: 'c1', assigneA: 'u1', reference: '016/ARMP/DG/11/2026' };

test('relance en retard : urgente, liée à l’assignation', () => {
  const p = reminderPayload({ ...base, objet: '<p>Demande&nbsp;d’avis</p>', dueAt: new Date('2026-12-01T10:00:00Z'), overdue: true });
  assert.equal(p.type, 'rappel');
  assert.equal(p.priority, 'urgent');
  assert.equal(p.relatedType, 'assignation');
  assert.equal(p.relatedId, 'a1');
  assert.equal(p.actionUrl, '/courriers/c1');
  assert.match(p.title, /^Relance urgente — 016/);
  assert.match(p.message, /016\/ARMP\/DG\/11\/2026 — Demande d’avis/);
  assert.match(p.message, /Échéance dépassée depuis le/);
});

test('rappel à venir sans objet ni date', () => {
  const p = reminderPayload({ ...base, objet: 'Sans objet', overdue: false });
  assert.equal(p.priority, 'high');
  assert.equal(p.title, 'Rappel — 016/ARMP/DG/11/2026');
  assert.equal(p.message.split('\n')[0], '016/ARMP/DG/11/2026');
});

test('erreurs serveur traduites', () => {
  assert.equal(reminderError(new Error('API create notification: 403 - {"message":"Notification non autorisée."}')), 'Notification non autorisée.');
  assert.match(reminderError(new Error('API create notification: 422 - oops')), /destinataire inactif/);
  assert.match(reminderError(new Error('Failed to fetch')), /Réessayez/);
});
