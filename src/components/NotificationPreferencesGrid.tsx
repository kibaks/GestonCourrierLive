import React, { useEffect, useRef } from 'react';
import { CHANNELS, NOTIFICATION_EVENTS, columnState, eventPrefs, setChannelForAll, setEventChannel, type ChannelKey, type Preferences } from '../utils/notificationChannels';
import './notification-preferences.css';

type Props = {
  value: Preferences | undefined;
  onChange: (next: Preferences) => void;
  disabled?: boolean;
  /** Canal utilisable par la personne : sinon la colonne affiche pourquoi. */
  availability: Partial<Record<ChannelKey, string | null>>;
};

function ColumnToggle({ channel, label, prefs, onChange, disabled }: { channel: ChannelKey; label: string; prefs: Preferences | undefined; onChange: Props['onChange']; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const state = columnState(prefs, channel);
  useEffect(() => { if (ref.current) ref.current.indeterminate = state === 'some'; }, [state]);
  return (
    <label className="npg-col-toggle">
      <input ref={ref} type="checkbox" checked={state === 'all'} disabled={disabled || channel === 'app'} onChange={e => onChange(setChannelForAll(prefs, channel, e.target.checked))} />
      <span>{label}</span>
    </label>
  );
}

/** Grille événement × canal : chaque acteur choisit comment il est prévenu. */
export default function NotificationPreferencesGrid({ value, onChange, disabled, availability }: Props) {
  return (
    <div className="npg">
      <table>
        <caption className="sr-only">Canaux de notification par événement</caption>
        <thead>
          <tr>
            <th scope="col">Événement</th>
            {CHANNELS.map(channel => (
              <th scope="col" key={channel.key}>
                <ColumnToggle channel={channel.key} label={channel.label} prefs={value} onChange={onChange} disabled={disabled} />
                {availability[channel.key] && <small className="npg-warn">{availability[channel.key]}</small>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {NOTIFICATION_EVENTS.map(event => {
            const prefs = eventPrefs(value, event.type);
            return (
              <tr key={event.type}>
                <th scope="row"><strong>{event.label}</strong><small>{event.hint}</small></th>
                {CHANNELS.map(channel => (
                  <td key={channel.key} data-label={channel.label}>
                    <input
                      type="checkbox"
                      aria-label={`${event.label} · ${channel.label}`}
                      checked={prefs[channel.key]}
                      disabled={disabled || channel.key === 'app'}
                      onChange={e => onChange(setEventChannel(value, event.type, channel.key, e.target.checked))}
                    />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="npg-note">L’application reçoit toujours toutes les notifications. Cochez une colonne pour l’appliquer à tous les événements.</p>
    </div>
  );
}
