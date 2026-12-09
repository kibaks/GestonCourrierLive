/** Onglets de la boîte des courriers (à la manière de Gmail) : des vues rapides au-dessus des filtres. */

export type InboxTab = 'tous' | 'non-lus' | 'urgents' | 'a-orienter' | 'en-cours' | 'termines';

export const INBOX_TABS: { id: InboxTab; label: string; hint: string }[] = [
  { id: 'tous', label: 'Tous', hint: 'Tous les courriers' },
  { id: 'non-lus', label: 'Non lus', hint: 'Courriers que vous n’avez pas encore ouverts' },
  { id: 'urgents', label: 'Urgents', hint: 'Priorité haute ou urgente' },
  { id: 'a-orienter', label: 'À orienter', hint: 'En attente d’orientation' },
  { id: 'en-cours', label: 'En cours', hint: 'Orientés ou en traitement' },
  { id: 'termines', label: 'Terminés', hint: 'Traités ou archivés' },
];

export function isInboxTab(value: string | null | undefined): value is InboxTab {
  return INBOX_TABS.some(tab => tab.id === value);
}

type Item = { statut: string; isRead?: boolean };

export function matchesInboxTab(item: Item, tab: InboxTab, urgent: boolean): boolean {
  switch (tab) {
    case 'non-lus': return item.isRead === false;
    case 'urgents': return urgent;
    case 'a-orienter': return item.statut === 'ENREGISTRE' || item.statut === 'EN_ATTENTE_DG';
    case 'en-cours': return ['ASSIGNE', 'ORIENTE_DG', 'ORIENTE_DIRECTEUR', 'EN_TRAITEMENT'].includes(item.statut);
    case 'termines': return item.statut === 'TRAITE' || item.statut === 'ARCHIVE';
    default: return true;
  }
}

export function countInboxTabs<T extends Item>(items: T[], isUrgent: (item: T) => boolean): Record<InboxTab, number> {
  const counts = Object.fromEntries(INBOX_TABS.map(tab => [tab.id, 0])) as Record<InboxTab, number>;
  for (const item of items) {
    const urgent = isUrgent(item);
    for (const tab of INBOX_TABS) if (matchesInboxTab(item, tab.id, urgent)) counts[tab.id] += 1;
  }
  return counts;
}
