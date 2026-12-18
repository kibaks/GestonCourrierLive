import React, { useId, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTriangleExclamation, faSpinner } from '@fortawesome/free-solid-svg-icons';
import AccessibleDialog from '../../../components/ui/AccessibleDialog';

export interface ConfirmOptions {
  title: string;
  message: React.ReactNode;
  confirmLabel: string;
  /** Mot à saisir pour activer le bouton (actions de masse). */
  requireText?: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => Promise<void> | void;
}

/** Confirmation centrée, accessible, avec saisie de contrôle facultative et suivi de l'exécution. */
const ConfirmDialog: React.FC<{ options: ConfirmOptions; onClose: () => void }> = ({ options, onClose }) => {
  const uid = useId();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ok = !options.requireText || typed.trim().toUpperCase() === options.requireText.toUpperCase();
  const tone = options.tone ?? 'danger';
  const run = async () => {
    setBusy(true);
    setError('');
    try {
      await options.onConfirm();
      onClose();
    } catch (e) {
      setError((e as Error)?.message || 'L’action a échoué.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <AccessibleDialog
      variant="dialog"
      size="sm"
      onClose={onClose}
      closeDisabled={busy}
      closeOnBackdrop={!busy}
      icon={tone === 'danger' ? <FontAwesomeIcon icon={faTriangleExclamation} /> : undefined}
      title={options.title}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn--secondary" onClick={onClose} disabled={busy} data-autofocus={options.requireText ? undefined : true}>Annuler</button>
          <button type="button" className={`ui-btn ${tone === 'danger' ? 'ui-btn--danger' : 'ui-btn--primary'}`} onClick={run} disabled={!ok || busy}>
            {busy && <FontAwesomeIcon icon={faSpinner} spin aria-hidden="true" />} {options.confirmLabel}
          </button>
        </>
      }
    >
      <div className="ui-confirm">
        <div className="ui-confirm-message">{options.message}</div>
        {options.requireText && (
          <div className="ui-field">
            <label htmlFor={`${uid}-c`} className="ui-label">Pour confirmer, saisissez <strong>{options.requireText}</strong></label>
            <input id={`${uid}-c`} className="ui-input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" data-autofocus disabled={busy} />
          </div>
        )}
        {error && <p className="ui-alert ui-alert--danger" role="alert">{error}</p>}
      </div>
    </AccessibleDialog>
  );
};

export default ConfirmDialog;
