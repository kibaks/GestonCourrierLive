import React, { useRef } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faInbox, faEnvelope, faTriangleExclamation, faShareFromSquare, faHourglassHalf, faCircleCheck } from '@fortawesome/free-solid-svg-icons';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { INBOX_TABS, type InboxTab } from '../../utils/courrierInboxTabs';
import './courrier-inbox-tabs.css';

const ICONS: Record<InboxTab, IconDefinition> = {
  tous: faInbox, 'non-lus': faEnvelope, urgents: faTriangleExclamation,
  'a-orienter': faShareFromSquare, 'en-cours': faHourglassHalf, termines: faCircleCheck,
};

type Props = { value: InboxTab; counts: Record<InboxTab, number>; onChange: (tab: InboxTab) => void; controls?: string; hide?: InboxTab[] };

/** Barre d'onglets façon Gmail ; flèches gauche/droite, Début et Fin pour naviguer au clavier. */
export default function CourrierInboxTabs({ value, counts, onChange, controls, hide = [] }: Props) {
  const tabs = INBOX_TABS.filter(tab => !hide.includes(tab.id));
  const current = tabs.some(tab => tab.id === value) ? value : 'tous';
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (event: React.KeyboardEvent, index: number) => {
    const last = tabs.length - 1;
    const next = event.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
      : event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
      : event.key === 'Home' ? 0 : event.key === 'End' ? last : -1;
    if (next < 0) return;
    event.preventDefault();
    onChange(tabs[next].id);
    refs.current[next]?.focus();
  };
  return (
    <div className="courrier-inbox-tabs" role="tablist" aria-label="Vues des courriers">
      {tabs.map((tab, index) => {
        const active = tab.id === current;
        const count = counts[tab.id] ?? 0;
        return (
          <button
            key={tab.id}
            ref={node => { refs.current[index] = node; }}
            type="button"
            role="tab"
            id={`courrier-tab-${tab.id}`}
            aria-selected={active}
            aria-controls={controls}
            tabIndex={active ? 0 : -1}
            title={tab.hint}
            className={`courrier-inbox-tab is-${tab.id} ${active ? 'is-active' : ''} ${count > 0 ? 'has-items' : ''}`}
            onClick={() => onChange(tab.id)}
            onKeyDown={event => move(event, index)}
          >
            <FontAwesomeIcon icon={ICONS[tab.id]} />
            <span className="courrier-inbox-tab-label">{tab.label}</span>
            <span className="courrier-inbox-tab-count" aria-label={`${count} courrier${count > 1 ? 's' : ''}`}>{count}</span>
          </button>
        );
      })}
    </div>
  );
}
