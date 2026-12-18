import test from 'node:test';
import assert from 'node:assert/strict';
import { countInboxTabs, isInboxTab, matchesInboxTab } from '../src/utils/courrierInboxTabs.ts';

const items = [
  { id: 1, statut: 'ENREGISTRE', isRead: false, urgent: true },
  { id: 2, statut: 'EN_ATTENTE_DG', isRead: true, urgent: false },
  { id: 3, statut: 'ORIENTE_DIRECTEUR', isRead: true, urgent: true },
  { id: 4, statut: 'EN_TRAITEMENT', isRead: undefined, urgent: false },
  { id: 5, statut: 'ARCHIVE', isRead: false, urgent: false },
];

test('chaque onglet garde les bons courriers', () => {
  const ids = (tab: Parameters<typeof matchesInboxTab>[1]) => items.filter(i => matchesInboxTab(i, tab, i.urgent)).map(i => i.id);
  assert.deepEqual(ids('tous'), [1, 2, 3, 4, 5]);
  assert.deepEqual(ids('non-lus'), [1, 5]);
  assert.deepEqual(ids('urgents'), [1, 3]);
  assert.deepEqual(ids('a-orienter'), [1, 2]);
  assert.deepEqual(ids('en-cours'), [3, 4]);
  assert.deepEqual(ids('termines'), [5]);
});

test('compteurs et validation de l’onglet lu dans l’adresse', () => {
  assert.deepEqual(countInboxTabs(items, i => i.urgent), { tous: 5, 'non-lus': 2, urgents: 2, 'a-orienter': 2, 'en-cours': 2, termines: 1 });
  assert.equal(isInboxTab('urgents'), true);
  assert.equal(isInboxTab('spam'), false);
  assert.equal(isInboxTab(null), false);
});
