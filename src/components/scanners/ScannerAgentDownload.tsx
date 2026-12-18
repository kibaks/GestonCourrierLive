import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faDownload } from '@fortawesome/free-solid-svg-icons';

/** Un paquet par système : chacun ne contient que son installateur. */
const SCANNER_AGENT_PACKAGES = {
  windows: '/downloads/agent-numerisation-armp-windows.zip',
  mac: '/downloads/agent-numerisation-armp-mac.zip',
} as const;

type Platform = 'windows' | 'mac' | 'other';

export function detectPlatform(userAgent: string): Platform {
  if (/Windows/i.test(userAgent)) return 'windows';
  if (/Macintosh|Mac OS X/i.test(userAgent)) return 'mac';
  return 'other';
}

const STEPS: Record<Exclude<Platform, 'other'>, { label: string; steps: React.ReactNode[] }> = {
  windows: {
    label: 'Windows',
    steps: [
      <>Décompressez le fichier téléchargé (clic droit › Extraire tout).</>,
      <>Double-cliquez sur <strong>Installer (Windows).cmd</strong>. Si Windows affiche « Windows a protégé votre ordinateur » : <em>Informations complémentaires</em> › <em>Exécuter quand même</em>.</>,
      <>Si le pare-feu le demande, autorisez Node.js sur les <strong>réseaux privés</strong>.</>,
    ],
  },
  mac: {
    label: 'Mac',
    steps: [
      <>Double-cliquez sur le fichier téléchargé pour le décompresser (dossier <strong>Téléchargements</strong>).</>,
      <>Ouvrez le <strong>Terminal</strong> (Applications › Utilitaires), tapez <code className="px-1 bg-gray-100 rounded">bash</code> suivi d’un espace, glissez <strong>Installer (Mac).command</strong> dans la fenêtre, puis appuyez sur Entrée. Cette méthode fonctionne sur toutes les versions de macOS.</>,
      <>Autre possibilité, double-cliquer sur <strong>Installer (Mac).command</strong>. Si macOS le bloque : sur macOS 15 ou plus récent, ouvrez <em>Réglages Système › Confidentialité et sécurité</em> et cliquez sur <em>Ouvrir quand même</em> ; sur les versions plus anciennes, faites clic droit › <em>Ouvrir</em> › <em>Ouvrir</em>.</>,
      <>Si macOS demande d’autoriser « node » sur le <strong>réseau local</strong>, acceptez.</>,
    ],
  },
};

/** Téléchargement de l'agent de numérisation à installer sur le poste qui numérise. */
export default function ScannerAgentDownload({ compact = false }: { compact?: boolean }) {
  const platform = typeof navigator === 'undefined' ? 'other' : detectPlatform(navigator.userAgent);
  const shown = platform === 'other' ? (['windows', 'mac'] as const) : ([platform] as const);

  return (
    <div className={compact ? 'mt-3' : 'mt-4 p-4 bg-white border border-gray-200 rounded-xl'}>
      {!compact && (
        <>
          <h3 className="text-sm font-semibold text-gray-900">Agent de numérisation pour ce poste</h3>
          <p className="text-xs text-gray-600 mt-1">
            À installer une fois sur chaque ordinateur qui numérise (Windows ou Mac). Il détecte automatiquement les scanners du réseau
            et démarre tout seul à chaque ouverture de session.
          </p>
        </>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {/* Bouton du système de ce poste uniquement ; les deux si le système n'est pas reconnu. */}
        {shown.map(key => (
          <a
            key={key}
            href={SCANNER_AGENT_PACKAGES[key]}
            download={`agent-numerisation-armp-${key}.zip`}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
          >
            <FontAwesomeIcon icon={faDownload} aria-hidden="true" />
            Télécharger pour {STEPS[key].label}
          </a>
        ))}
        <span className="text-xs text-gray-500">Fichier .zip léger</span>
      </div>
      {shown.map(key => (
        <div key={key} className="mt-3">
          {shown.length > 1 && <p className="text-xs font-semibold text-gray-800">{STEPS[key].label}</p>}
          <ol className="mt-1 list-decimal pl-5 space-y-1 text-xs text-gray-700">
            {STEPS[key].steps.map((step, i) => <li key={i}>{step}</li>)}
            <li>Revenez ici et cliquez sur <strong>Rafraîchir</strong> : les scanners du réseau apparaissent.</li>
          </ol>
        </div>
      ))}
    </div>
  );
}
