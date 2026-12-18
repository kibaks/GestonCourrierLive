import test from 'node:test';
import assert from 'node:assert/strict';

test('ordre des sous-unités : directions, directions provinciales, divisions', async () => {
  const { sortUnits } = await import('../src/components/organigramme/unitOrder.ts');
  const n = (type: string, label: string) => ({ id: label, type, label, level: 1 });
  const sorted = sortUnits([n('division', 'Division Informatique'), n('direction', 'Direction provinciale de Kinshasa'), n('direction', 'Direction de la Régulation'), n('service', 'Service X')] as never);
  assert.deepEqual(sorted.map((u: { label: string }) => u.label), ['Direction de la Régulation', 'Direction provinciale de Kinshasa', 'Division Informatique', 'Service X']);
});

test('sous-unités regroupées par catégorie, dans l’ordre de lecture', async () => {
  const { groupUnits } = await import('../src/components/organigramme/unitOrder.ts');
  const n = (type: string, label: string) => ({ type, label });
  const groups = groupUnits([n('division', 'Division A'), n('direction', 'Direction provinciale de Kinshasa'), n('direction', 'Direction B'), n('division', 'Division C')]);
  assert.deepEqual(groups.map(g => [g.title, g.items.length]), [['Directions', 1], ['Directions provinciales', 1], ['Divisions', 2]]);
});
