import { useEffect, useState } from 'react';
import { profileRequest } from '../services/profileService';
import { Surface, Feedback } from './ui/Workspace';

interface Health {
  checkedAt: string;
  services: Record<string, boolean>;
}

export default function OperationsPanel() {
  const [data, setData] = useState<Health | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    profileRequest<Health>('workspace/system', undefined, 'GET', controller.signal)
      .then(setData)
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [revision]);

  return (
    <Surface>
      <div className="workspace-section-heading">
        <div><h2>État de l’application</h2><p>Disponibilité de l’API, de la base et du stockage des pièces jointes.</p></div>
        <button className="workspace-button secondary" onClick={() => setRevision(value => value + 1)}>Actualiser</button>
      </div>
      {error ? <Feedback message={error} /> : !data ? (
        <p className="workspace-loading" role="status">Chargement de l’état…</p>
      ) : (
        <div className="p-6 space-y-6">
          <p className="text-xs text-slate-500">Dernier contrôle : {new Date(data.checkedAt).toLocaleString('fr-CD', { timeZone: 'Africa/Kinshasa' })}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {Object.entries(data.services).map(([name, healthy]) => (
              <div key={name} className="flex justify-between items-center gap-3 border border-slate-200 rounded-xl p-4">
                <span className="text-sm">{name}</span>
                <span className={`workspace-badge ${healthy ? 'success' : 'danger'}`}>{healthy ? 'Opérationnel' : 'À vérifier'}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Surface>
  );
}
