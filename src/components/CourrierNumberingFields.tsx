import { FEATURE_UNAVAILABLE } from '../utils/apiError';
import React, { useEffect, useState } from 'react';
import { numberingRequest, NumberingData } from '../services/numberingService';

export default function CourrierNumberingFields({ value, onChange, existing }: {
  value: string; onChange: (id: string) => void;
  existing?: { numero: string; numeroOrganisationnel?: string | null };
}) {
  const [data, setData] = useState<NumberingData | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (existing) return;
    const controller = new AbortController();
    numberingRequest<NumberingData>('options', undefined, 'GET', controller.signal).then(result => { setData(result); if (value) onChange(''); }).catch(e => { if (e.name !== 'AbortError') setError(e.message); });
    return () => controller.abort();
  }, [existing]);
  return <section className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 space-y-2">
    <h3 className="font-semibold text-slate-800">Références du courrier</h3>
    {existing ? <p className="text-sm text-slate-600">N° administratif : {existing.numeroOrganisationnel || 'non attribué (courrier historique)'}</p>
      : data?.settings.enabled ? (() => {
        // Registre déterminé par le compte connecté (son entité) : aucun choix, le serveur l'applique.
        const entity = data.entities.find(e => e.id === data.defaultEntityId);
        return <div className="text-sm">
          <span className="block font-medium text-slate-700">Registre administratif</span>
          <span className="mt-1 inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-slate-800">
            {entity ? `${entity.nom}${entity.code ? ` — ${entity.code}` : ''}` : 'Registre central'}
          </span>
          <span className="mt-1 block text-xs text-slate-500">Déterminé automatiquement par votre compte. Le numéro sera attribué à l’enregistrement selon les règles de ce registre.</span>
        </div>;
      })() : data && <p className="text-sm text-slate-500">N° administratif : en attente d’activation par l’administrateur.</p>}
    {error && error !== FEATURE_UNAVAILABLE && <p role="alert" className="text-sm text-red-700">Impossible de charger les règles : {error}</p>}
  </section>;
}
