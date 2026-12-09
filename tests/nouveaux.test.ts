import test from 'node:test';
import assert from 'node:assert/strict';
import { countNouveauxParMenu } from '../src/utils/nouveaux.ts';

test('nouveaux courriers répartis par menu et sous-menu', () => {
  const items = [
    { createdAt: 2, sens: 'ENTRANT', type: 'INTERNE' },
    { createdAt: 3, sens: 'ENTRANT', type: 'EXTERNE' },
    { createdAt: 4, sens: 'SORTANT', type: 'EXTERNE' },
    { createdAt: 5, sens: null, type: 'INTERNE' },
    { createdAt: 0, sens: 'SORTANT', type: 'INTERNE' },
  ];
  const isNew = (t: number | null | undefined | string | Date) => Number(t) > 1;
  assert.deepEqual(countNouveauxParMenu(items, isNew), {
    total: 4,
    ENTRANT: { total: 3, INTERNE: 2, EXTERNE: 1 },
    SORTANT: { total: 1, INTERNE: 0, EXTERNE: 1 },
  });
});
