import React, { useEffect, useState } from 'react';
import {
  getLocalRotations,
  saveLocalRotations,
  sharedRotation,
  type QuarterTurn,
} from '../../services/scannerSharedSettingsService';

const LABELS: Record<QuarterTurn, string> = {
  0: 'Aucune',
  90: '¼ de tour (90°)',
  180: '½ tour (180°)',
  270: '¾ de tour (270°)',
};

/**
 * Rotation du document dans la fenêtre de numérisation, pour le scanneur choisi et la source
 * en cours (vitre ou bac). Mémorisée sur ce poste et appliquée au fichier juste après chaque scan
 * (ex. Canon dont le bac renvoie les pages couchées).
 */
export default function ScanRotationSelect({ scannerId, source }: { scannerId?: string | null; source: 'vitre' | 'bac' }) {
  const [value, setValue] = useState<QuarterTurn>(0);

  useEffect(() => {
    setValue(scannerId ? sharedRotation(scannerId, source) : 0);
  }, [scannerId, source]);

  const change = (next: QuarterTurn) => {
    setValue(next);
    if (!scannerId) return;
    const all = getLocalRotations();
    const current = all[scannerId] ?? { vitre: 0, bac: 0 };
    saveLocalRotations({ ...all, [scannerId]: { ...current, [source]: next } });
  };

  return (
    <label className="block text-sm">
      <span className="font-medium text-slate-700">
        Rotation du document ({source === 'bac' ? 'bac' : 'vitre'})
      </span>
      <select
        value={value}
        disabled={!scannerId}
        onChange={e => change(Number(e.target.value) as QuarterTurn)}
        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 disabled:opacity-60"
      >
        {([0, 90, 180, 270] as QuarterTurn[]).map(turn => (
          <option key={turn} value={turn}>{LABELS[turn]}</option>
        ))}
      </select>
      <span className="mt-1 block text-xs text-slate-500">
        Sens des aiguilles d’une montre. Appliquée à chaque scan de ce scanneur sur ce poste.
      </span>
    </label>
  );
}
