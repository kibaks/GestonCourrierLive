import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { categorieFichierService } from '../../services/categorieFichierService';
import { laravelApiService } from '../../services/laravelApiService';
import type { CategorieFichier } from '../../types';
import { selectCourrierDocument } from '../../utils/courrierDocument';

type Preview = { url: string; kind: 'pdf' | 'image' | 'download' };

function DocumentPreview({ file, courrierId, canOpenAnnotator }: {
  file: CategorieFichier;
  courrierId: string;
  canOpenAnnotator: boolean;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    laravelApiService.fetchFichierBlob(file.id).then(blob => {
      if (!active) return;
      const kind = blob.type === 'application/pdf' ? 'pdf'
        : /^image\/(jpeg|png)$/i.test(blob.type) ? 'image' : 'download';
      objectUrl = URL.createObjectURL(blob);
      setPreview({ url: objectUrl, kind });
    }).catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file.id]);

  if (failed) return <p role="alert" className="text-sm text-red-700">Impossible de charger ce fichier.</p>;
  if (!preview) return <p role="status" className="text-sm text-surface-500">Chargement du fichier…</p>;

  return <div className="space-y-3">
    {preview.kind === 'pdf' && (
      <iframe className="h-80 w-full rounded-lg border border-surface-200" title={file.nom} src={preview.url} />
    )}
    {preview.kind === 'image' && (
      <img className="mx-auto max-h-80 max-w-full rounded-lg object-contain" alt={file.nom} src={preview.url} />
    )}
    <div className="flex flex-wrap gap-2">
      {preview.kind !== 'download' && canOpenAnnotator && (
        <Link
          className="inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          to={`/courriers/${encodeURIComponent(courrierId)}?vue=annotations&fichier=${encodeURIComponent(file.id)}`}
        >Visualiser/Annoter</Link>
      )}
      <a className="inline-flex items-center rounded-lg border border-surface-200 px-4 py-2 text-sm" href={preview.url} download={file.nom}>
        Télécharger
      </a>
    </div>
  </div>;
}

export default function CourrierDrawerDocuments({ courrierId }: { courrierId: string }) {
  const selectorId = useId();
  const [entries, setEntries] = useState<CategorieFichier[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [selectedId, setSelectedId] = useState('');

  useEffect(() => {
    let active = true;
    categorieFichierService.getCategoriesFichiersByCourrier(courrierId).then(items => {
      if (active) setEntries(items);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [courrierId]);

  const documents = entries ?? [];
  const files = documents.filter(item => item.type === 'fichier');
  const selected = files.find(file => file.id === selectedId) ?? selectCourrierDocument(documents) ?? files[0];
  const canOpenAnnotator = Boolean(selected && selectCourrierDocument(documents.filter(item => item.type !== 'fichier' || item.id === selected.id)));

  return <section className="space-y-3 border-t pt-4" aria-label="Pièces jointes du courrier">
    <h3 className="text-sm font-medium text-gray-600">Fichiers et catégories</h3>
    {failed && <p role="alert" className="text-sm text-red-700">Impossible de charger les pièces jointes.</p>}
    {!failed && !entries && <p role="status" className="text-sm text-surface-500">Chargement des pièces jointes…</p>}
    {entries && !selected && <p className="text-sm text-surface-500">Aucun document</p>}
    {selected && <>
      <label htmlFor={selectorId} className="block text-sm text-surface-700">Pièce jointe</label>
      <select id={selectorId} className="w-full rounded-lg border border-surface-200 bg-white px-3 py-2 text-sm" value={selected.id} onChange={event => setSelectedId(event.target.value)}>
        {files.map(file => <option key={file.id} value={file.id}>{file.nom}</option>)}
      </select>
      <DocumentPreview key={selected.id} courrierId={courrierId} file={selected} canOpenAnnotator={canOpenAnnotator} />
    </>}
  </section>;
}
