import test from 'node:test';
import assert from 'node:assert/strict';
import { courrierContextAction, needsOrientationOptions } from '../src/utils/courrierContextAction.ts';
import { consultationDocument, selectCourrierDocument } from '../src/utils/courrierDocument.ts';

const targets = { targets: [{ id: 'dg' }] };

test('courrier enregistré : Orienter si l’utilisateur peut orienter, sinon aucun bouton', () => {
  const a = courrierContextAction('c1', { statut: 'ENREGISTRE', orientation: targets, hasDocument: true, role: 'SECRETAIRE' });
  assert.deepEqual([a?.kind, a?.label, a?.href], ['orienter', 'Orienter', '/courriers/c1?vue=orienter']);
  assert.equal(needsOrientationOptions('ENREGISTRE'), true);
  assert.equal(courrierContextAction('c1', { statut: 'ENREGISTRE', orientation: { targets: [] }, hasDocument: true, role: 'DIRECTEUR_GENERAL' }), null);
  assert.equal(courrierContextAction('c1', { statut: 'ENREGISTRE', orientation: null, hasDocument: true, role: 'AGENT' }), null);
});

test('courrier orienté : Visualiser / Annoter pour DG, directeurs, chefs de division et de service — jamais Orienter', () => {
  for (const statut of ['ASSIGNE', 'ORIENTE_DG', 'ORIENTE_DIRECTEUR']) {
    assert.equal(needsOrientationOptions(statut), false);
    for (const role of ['DIRECTEUR_GENERAL', 'DIRECTEUR', 'CHEF_DIVISION', 'CHEF_SERVICE', 'CHEF_BUREAU']) assert.equal(courrierContextAction('c1', { statut, orientation: targets, hasDocument: true, role })?.label, 'Visualiser / Annoter');
    for (const role of ['SECRETAIRE', 'AGENT', 'SUPER_ADMIN', null]) assert.equal(courrierContextAction('c1', { statut, orientation: targets, hasDocument: true, role }), null);
  }
  assert.equal(courrierContextAction('c1', { statut: 'ASSIGNE', hasDocument: false, role: 'DIRECTEUR' }), null);
  assert.equal(courrierContextAction('c1', { statut: 'ASSIGNE', hasDocument: true, fileId: 'annexe 2', role: 'DIRECTEUR' })?.href, '/courriers/c1/previsualisation?fichier=annexe+2');
});

test('la fiche PDF générée n’est jamais prise pour le document du courrier', () => {
  const files = [
    { id: 'f', nom: 'Fiche du courrier 021-ARMP-DG-12-2026.pdf', type: 'fichier', extension: 'pdf' },
    { id: 'd', nom: 'Lettre du ministère.pdf', type: 'fichier', extension: 'pdf' },
  ];
  assert.equal(selectCourrierDocument(files)?.id, 'd');
  assert.equal(selectCourrierDocument([files[0]]), undefined);
});

test('aucun bouton d’annotation hors orientation, même pour le DG',()=>{
  for(const statut of [undefined,null,'ENREGISTRE','EN_ATTENTE_DG','EN_TRAITEMENT','TRAITE','INCONNU'])
    assert.equal(courrierContextAction('c1',{statut,role:'DIRECTEUR_GENERAL',hasDocument:true}),null);
});
test('Consulter ouvre l’original, à défaut la fiche PDF, sinon le détail de l’archive',()=>{
  const fiche={id:'fiche',nom:'Fiche du courrier 123.pdf',type:'fichier'};
  const original={id:'original',nom:'Lettre.pdf',type:'fichier'};
  assert.equal(consultationDocument([fiche,original]),original);
  assert.equal(consultationDocument([fiche]),fiche);
  assert.equal(consultationDocument([{...fiche,estAccuseReception:true}]),undefined);
  for(const role of ['DIRECTEUR_GENERAL','DIRECTEUR','AGENT','SECRETAIRE']){
    const action=courrierContextAction('c1',{statut:'ARCHIVE',role,hasDocument:true,fileId:fiche.id});
    assert.equal(action?.label,'Consulter');
    assert.equal(action?.href,'/courriers/c1/previsualisation?fichier=fiche');
    assert.equal(courrierContextAction('c1',{statut:'ARCHIVE',role,hasDocument:false})?.href,'/courriers/c1');
  }
});
