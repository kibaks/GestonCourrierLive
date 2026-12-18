type DocumentEntry={id:string;nom:string;type:string;parentId?:string|null;extension?:string|null;chemin?:string|null;estAccuseReception?:boolean};
/** Automatic opening must never fall back to a receipt, even with legacy missing flags. */
export function selectCourrierDocument<T extends DocumentEntry>(entries:readonly T[]):T|undefined {
 const receiptFolders=new Set(entries.filter(item=>item.type==='dossier'&&item.nom.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes('accuse')).map(item=>item.id));
 let changed=true;
 while(changed){changed=false;for(const item of entries)if(item.type==='dossier'&&item.parentId&&receiptFolders.has(item.parentId)&&!receiptFolders.has(item.id)){receiptFolders.add(item.id);changed=true;}}
 // Ni accusé de réception, ni fiche PDF générée (« Fiche du courrier … ») : seul le document du courrier.
 const candidates=entries.filter(item=>item.type==='fichier'&&!item.estAccuseReception&&!/^AR_/i.test(item.nom)&&!/^Fiche du courrier /i.test(item.nom)&&!(item.parentId&&receiptFolders.has(item.parentId))
  && (/^(pdf|jpe?g|png)$/i.test(item.extension||'')||/\.(pdf|jpe?g|png)(?:[?#].*)?$/i.test(item.nom)||/\.(pdf|jpe?g|png)(?:[?#].*)?$/i.test(item.chemin||'')));
 return candidates.find(item=>!/^(annoté_|traité_|final_)/i.test(item.nom))||candidates[0];
}

// En consultation seulement, une fiche générée peut remplacer un original absent.
export function consultationDocument<T extends DocumentEntry>(entries:readonly T[]):T|undefined {
  return selectCourrierDocument(entries) ?? entries.find(item => item.type==='fichier' &&
    !item.estAccuseReception && /^Fiche du courrier /i.test(item.nom) &&
    (/\.pdf$/i.test(item.nom) || item.extension?.toLowerCase()==='pdf'));
}

export function courrierPreviewPath(courrierId: string, fileId?: string, page?: number): string {
  const path = `/courriers/${encodeURIComponent(courrierId)}/previsualisation`;
  const params = new URLSearchParams();
  if (fileId) params.set('fichier', fileId);
  if (page && Number.isSafeInteger(page) && page > 1) params.set('page', String(page));
  return params.size ? `${path}?${params}` : path;
}
