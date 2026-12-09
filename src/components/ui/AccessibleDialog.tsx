import React, { useEffect, useId, useRef } from 'react';
import ReactDOM from 'react-dom';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface AccessibleDialogProps {
  /** Appelé par Échap, le bouton de fermeture ou un clic sur le fond. */
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  /** Contenu ajouté sous le titre dans l'en-tête (ex. indicateur d'étapes). */
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** « drawer » : panneau latéral (par défaut) ; « dialog » : fenêtre centrée (confirmations). */
  variant?: 'drawer' | 'dialog';
  /** Empêche la fermeture (ex. pendant un traitement en cours). */
  closeDisabled?: boolean;
  /** Ferme la fenêtre au clic sur le fond (par défaut : oui). */
  closeOnBackdrop?: boolean;
}

/**
 * Panneau latéral (drawer) ou fenêtre modale accessible : role="dialog", aria-modal, titre relié, Échap,
 * focus placé à l'ouverture, piégé dans la fenêtre et rendu à la fermeture.
 * Rendue dans <body> pour couvrir toute la page (même z-index que les fenêtres existantes).
 */
const AccessibleDialog: React.FC<AccessibleDialogProps> = ({
  onClose,
  title,
  description,
  icon,
  headerExtra,
  footer,
  children,
  size = 'md',
  variant = 'drawer',
  closeDisabled = false,
  closeOnBackdrop = true,
}) => {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const closeDisabledRef = useRef(closeDisabled);
  onCloseRef.current = onClose;
  closeDisabledRef.current = closeDisabled;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>('[data-autofocus]') ?? panel?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? panel)?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (!closeDisabledRef.current) {
          event.stopPropagation();
          onCloseRef.current();
        }
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusables = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const firstEl = focusables[0];
      const lastEl = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === firstEl) {
        event.preventDefault();
        lastEl.focus();
      } else if (!event.shiftKey && document.activeElement === lastEl) {
        event.preventDefault();
        firstEl.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused && document.contains(previouslyFocused)) previouslyFocused.focus();
    };
  }, []);

  return ReactDOM.createPortal(
    <div
      className={`staff-dialog-backdrop staff-dialog-backdrop--${variant}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && closeOnBackdrop && !closeDisabled) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={`staff-dialog staff-dialog--${variant} staff-dialog--${size}`}
      >
        <header className="staff-dialog-header">
          <div className="staff-dialog-heading">
            {icon && <span className="staff-dialog-icon" aria-hidden="true">{icon}</span>}
            <div className="min-w-0">
              <h2 id={titleId} className="staff-dialog-title">{title}</h2>
              {description && <p id={descriptionId} className="staff-dialog-description">{description}</p>}
            </div>
            <button
              type="button"
              className="staff-icon-button"
              onClick={onClose}
              disabled={closeDisabled}
              aria-label="Fermer la fenêtre"
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
          {headerExtra}
        </header>
        <div className="staff-dialog-body">{children}</div>
        {footer && <footer className="staff-dialog-footer">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
};

export default AccessibleDialog;
