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
    numberingRequest<NumberingData>('options', undefined, 'GET', controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setData(result);
      if (value) onChange('');
    }).catch(e => { if (e.name !== 'AbortError') setError(e.message); });
    return () => controller.abort();
  }, [existing]);
  return <section className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 space-y-2">
    <h3 className="font-semibold text-slate-800">Références du courrier</h3>
    {existing ? <p className="text-sm text-slate-600">N° administratif : {existing.numeroOrganisationnel || 'non attribué (courrier historique)'}</p>
      : data?.settings.enabled ? <div>
        <p className="font-medium">Registre administratif · {data.entities.find(e => e.id === data.defaultEntityId)?.nom ?? 'Registre central'}</p>
        <p className="text-sm">Le registre dépend de votre profil. Le numéro définitif est attribué à l’enregistrement.</p>
      </div> : data && <p className="text-sm text-slate-500">N° administratif : en attente d’activation par l’administrateur.</p>}
    {error && error !== FEATURE_UNAVAILABLE && <p role="alert" className="text-sm text-red-700">Impossible de charger les règles : {error}</p>}
  </section>;
}
