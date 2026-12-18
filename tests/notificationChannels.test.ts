import test from 'node:test';
import assert from 'node:assert/strict';
import { channelStatus, columnState, deliveryEvent, eventPrefs, setChannelForAll, setEventChannel, summarizeDeliveries } from '../src/utils/notificationChannels.ts';

test('préférences par événement', () => {
  const prefs = { default: { app: true, email: true, sms: false, whatsapp: false } };
  assert.deepEqual(eventPrefs(prefs, 'echeance'), { app: true, email: true, sms: false, whatsapp: false });
  const next = setEventChannel(prefs, 'echeance', 'whatsapp', true);
  assert.equal(next.echeance.whatsapp, true);
  assert.equal(next.workflow.whatsapp, false);
  assert.equal(columnState(next, 'whatsapp'), 'some');
  assert.equal(columnState(next, 'email'), 'all');
  assert.equal(setEventChannel(prefs, 'rappel', 'app', false).rappel.app, true);
  const all = setChannelForAll(next, 'whatsapp', false);
  assert.equal(columnState(all, 'whatsapp'), 'none');
  assert.equal(all.default.whatsapp, false);
});

test('journal des envois', () => {
  assert.equal(deliveryEvent('Courrier orienté — 007/ARMP/DG/12/2026'), 'Courrier orienté');
  assert.equal(deliveryEvent('Étape prête à traiter'), 'Étape prête');
  assert.equal(deliveryEvent('Échéance de traitement atteinte'), 'Échéance');
  assert.equal(deliveryEvent('Accusé de réception disponible'), 'Accusé de réception');
  assert.equal(deliveryEvent(undefined), 'Autre');
  const s = summarizeDeliveries([
    { id: '1', channel: 'email', status: 'sent', created_at: '' },
    { id: '2', channel: 'email', status: 'skipped', created_at: '' },
    { id: '3', channel: 'whatsapp', status: 'failed', created_at: '' },
  ]);
  assert.deepEqual(s.email, { total: 2, sent: 1, skipped: 1, failed: 0 });
  assert.equal(s.whatsapp.failed, 1);
});

test('état des canaux de l’organisation', () => {
  assert.equal(channelStatus('email', { mail: { enabled: true, hasSecret: true, fromAddress: 'a@b.cd' } }).tone, 'ok');
  assert.equal(channelStatus('email', { mail: { enabled: true, provider: 'gmail', hasSecret: true, fromAddress: 'a@b.cd' } }).label, 'Incomplet');
  assert.equal(channelStatus('whatsapp', { whatsapp: { enabled: false } }).label, 'Désactivé');
  assert.equal(channelStatus('whatsapp', { whatsapp: { enabled: true, provider: 'meta', hasSecret: true, phoneNumberId: '1', templateName: 't' } }).tone, 'ok');
  assert.equal(channelStatus('sms', { sms: { enabled: true, mode: 'test' } }).label, 'Mode test');
});
