import test from 'node:test';
import assert from 'node:assert/strict';
import { elapsedLabel, hoursLabel, lifecycleStages, matchProcedure, parseProcedures, procedurePlan, type ProcedureConfig } from '../src/utils/courrierLifecycle.ts';

test('étapes du cycle selon le statut', () => {
  assert.deepEqual(lifecycleStages('ORIENTE_DG').map(s => s.state), ['done', 'current', 'upcoming', 'upcoming', 'upcoming']);
  assert.deepEqual(lifecycleStages('EN_ATTENTE_DG').map(s => s.state), ['current', 'upcoming', 'upcoming', 'upcoming', 'upcoming']);
  assert.deepEqual(lifecycleStages('ARCHIVE').map(s => s.state), ['done', 'done', 'done', 'done', 'done']);
});

const base = { id: 'p', actif: true, ordre: 2, type: 'TOUS', sens: 'ENTRANT', direction: null, phases: [] } as ProcedureConfig;

test('procédure applicable : active, par ordre, conditions respectées', () => {
  const list: ProcedureConfig[] = [
    { ...base, id: 'inactive', nom: 'Inactive', actif: false, ordre: 0 },
    { ...base, id: 'dg', nom: 'DG', ordre: 1, direction: 'Direction Générale' },
    { ...base, id: 'all', nom: 'Toutes' },
    { ...base, id: 'out', nom: 'Sortants', sens: 'SORTANT', ordre: 0 },
  ];
  assert.equal(matchProcedure(list, { type: 'INTERNE', sens: 'ENTRANT', direction: 'direction générale' })?.id, 'dg');
  assert.equal(matchProcedure(list, { type: 'EXTERNE', sens: 'ENTRANT', direction: 'DAF' })?.id, 'all');
  assert.equal(matchProcedure(list, { type: 'EXTERNE', sens: 'SORTANT' })?.id, 'out');
  assert.equal(matchProcedure([], { type: 'EXTERNE', sens: 'SORTANT' }), null);
});

test('réponse du serveur, ancien ou nouveau format', () => {
  assert.deepEqual(parseProcedures([]), []);
  assert.deepEqual(parseProcedures(null), []);
  assert.equal(parseProcedures({ version: '1', procedures: [{ ...base, nom: 'A', phases: [] }] }).length, 1);
  assert.equal(parseProcedures([{ nom: 'sans phases' }]).length, 0);
});

test('parcours prévu : délais selon l’urgence, échéances cumulées, retard', () => {
  const proc: ProcedureConfig = { ...base, nom: 'Courrier entrant', phases: [
    { code: 'SECRETARIAT', label: '', hours: 4, hoursByUrgency: { URGENTE: 1 } },
    { code: 'ORIENTATION', label: null, hours: 24, hoursByUrgency: { URGENTE: 6 } },
    { code: 'INSTRUCTION', label: 'Instruction DAF', hours: 48 },
    { code: 'CLOTURE', hours: 8 },
  ] };
  const start = new Date('2026-12-01T08:00:00Z');
  const plan = procedurePlan(proc, 'URGENTE', start, 'ASSIGNE', new Date('2026-12-02T08:00:00Z'));
  assert.deepEqual(plan.phases.map(p => [p.label, p.hours, p.state]), [
    ['Contrôle du secrétariat', 1, 'done'], ['Orientation du DG', 6, 'done'], ['Instruction DAF', 48, 'current'], ['Clôture et classement', 8, 'upcoming'],
  ]);
  assert.equal(plan.totalHours, 63);
  assert.equal(plan.phases[1].deadline.toISOString(), '2026-12-01T15:00:00.000Z');
  assert.equal(plan.late, false);
  assert.equal(procedurePlan(proc, 'URGENTE', start, 'ASSIGNE', new Date('2026-12-10T00:00:00Z')).late, true);
  assert.equal(procedurePlan(proc, 'URGENTE', start, 'TRAITE', new Date('2026-12-10T00:00:00Z')).late, false);
  assert.equal(procedurePlan(proc, 'NORMALE', start, 'ARCHIVE').phases.every(p => p.state === 'done'), true);
});

test('libellés de durée', () => {
  assert.equal(hoursLabel(0.5), '30 min');
  assert.equal(hoursLabel(6), '6 h');
  assert.equal(hoursLabel(72), '3 j');
  assert.equal(elapsedLabel(0, 20 * 60000), '20 min');
  assert.equal(elapsedLabel(0, 5 * 3600000), '5 h');
  assert.equal(elapsedLabel(0, 3 * 86400000), '3 j');
});

import { parseDirectory, phaseActor, stageActor, unitName } from '../src/utils/courrierLifecycle.ts';

test('acteurs des étapes et des phases', () => {
  assert.equal(unitName('Direction Générale > DAF > Service paie'), 'Service paie');
  assert.equal(unitName(''), undefined);
  const actors = { secretariat: 'Awa', dg: 'Jean', unit: 'DAF', agent: 'Paul', orientedBy: 'Jean' };
  assert.equal(stageActor('ENREGISTRE', actors), 'Awa');
  assert.equal(stageActor('ASSIGNE', actors), 'DAF · par Jean');
  assert.equal(stageActor('EN_TRAITEMENT', { unit: 'DAF' }), 'DAF');
  assert.equal(stageActor('TRAITE', {}), undefined);
  const directory = parseDirectory({ entities: [{ id: 'e1', nom: 'Direction juridique' }], agents: [{ id: 'a1', name: 'Marie' }] });
  assert.equal(phaseActor('INSTRUCTION', { targetEntityId: 'e1' }, directory, actors), 'Direction juridique');
  assert.equal(phaseActor('INSTRUCTION', { targetEntityId: 'e1', targetFromCourrier: true }, directory, actors), 'DAF');
  assert.equal(phaseActor('EXECUTION', { agentId: 'a1' }, directory, actors), 'Marie');
  assert.equal(phaseActor('EXECUTION', {}, parseDirectory(null), { unit: 'DAF' }), 'DAF');
  assert.equal(phaseActor('ORIENTATION', {}, directory, {}), 'Directeur général');
  assert.equal(phaseActor('SECRETARIAT', {}, directory, actors), 'Secrétariat · Awa');
});

import { defaultProcedure, isCatchAll, normalizeProcedureSettings } from '../src/utils/courrierLifecycle.ts';

test('procédure par défaut : couvre tout, cède la place aux procédures précises', () => {
  const fallback = defaultProcedure();
  assert.equal(isCatchAll(fallback), true);
  assert.equal(fallback.phases.length, 6);
  assert.equal(fallback.phases[0].hoursByUrgency?.URGENTE, 1);
  const specific = { ...fallback, id: 'dg', nom: 'DG', ordre: 1, sens: 'ENTRANT', direction: 'Direction Générale' };
  assert.equal(matchProcedure([fallback, specific], { type: 'EXTERNE', sens: 'ENTRANT', direction: 'Direction Générale' })?.id, 'dg');
  assert.equal(matchProcedure([fallback, specific], { type: 'INTERNE', sens: 'SORTANT' })?.id, fallback.id);
});

test('réglages des procédures : liste simple ou objet complet', () => {
  assert.deepEqual(normalizeProcedureSettings([]), { version: null, procedures: [], entities: [], agents: [] });
  assert.equal(normalizeProcedureSettings({ version: 'v1', procedures: [{}], entities: [{}] }).entities.length, 1);
  assert.deepEqual(normalizeProcedureSettings(null).procedures, []);
});
