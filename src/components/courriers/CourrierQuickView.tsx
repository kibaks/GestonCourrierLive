import { selectCourrierDocument } from '../../utils/courrierDocument';
import React, { useEffect, useMemo, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCalendar, faClock, faDownload, faExpand, faExternalLinkAlt, faFile, faFileAlt, faFileExcel, faFileImage, faFilePdf, faFileWord, faPaperclip, faRotateRight, faEnvelopeOpen, faEnvelope, faArrowDown, faArrowUp } from '@fortawesome/free-solid-svg-icons';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { CategorieFichier, Courrier, Priorite, SensCourrier, TypeCourrier, WorkflowEtape } from '../../types';
import { categorieFichierService } from '../../services/categorieFichierService';
import { laravelApiService } from '../../services/laravelApiService';
import { fileExtension, formatBytes, formatDate, mimeForExtension, orderedFiles, previewKind, stripHtml, workflowStatusLabel, type UrgencyGauge } from '../../utils/courrierPreview';
import './courrier-quickview.css';

type Props = {
  courrier: Courrier;
  sens: SensCourrier;
  statusLabel: string;
  priorite?: Priorite;
  receptionDate?: unknown;
  /** Fichiers déjà connus pour ce courrier (undefined : pas encore chargés). */
  files?: CategorieFichier[];
  onFilesLoaded: (files: CategorieFichier[]) => void;
  onExpandFile: (file: CategorieFichier) => void;
  workflows: WorkflowEtape[];
  userName: (id: string) => string | undefined;
  children: React.ReactNode;
};

const PRIORITY: Partial<Record<Priorite, { label: string; tone: string }>> = {
  [Priorite.URGENTE]: { label: 'Urgent', tone: 'is-danger' },
  [Priorite.HAUTE]: { label: 'Priorité haute', tone: 'is-warning' },
  [Priorite.BASSE]: { label: 'Priorité basse', tone: 'is-muted' },
};

function fileIcon(extension: string): IconDefinition {
  if (extension === 'pdf') return faFilePdf;
  if (['doc', 'docx', 'odt', 'rtf'].includes(extension)) return faFileWord;
  if (['xls', 'xlsx', 'ods', 'csv'].includes(extension)) return faFileExcel;
  if (previewKind(extension) === 'image') return faFileImage;
  if (previewKind(extension) === 'text') return faFileAlt;
  return faFile;
}

/** Jauge d'urgence : un cran par niveau, rempli jusqu'au niveau du courrier, avec son libellé. */
export function UrgencyMeter({ gauge }: { gauge: UrgencyGauge }) {
  return (
    <div className={`cqv-urgency is-${gauge.tone}`} role="meter" aria-valuemin={1} aria-valuemax={gauge.max} aria-valuenow={gauge.level} aria-valuetext={`${gauge.label}, niveau ${gauge.level} sur ${gauge.max}`}>
      <span className="cqv-urgency-track" aria-hidden="true">
        {Array.from({ length: gauge.max }, (_, i) => <span key={i} className={i < gauge.level ? 'is-on' : ''} style={{ height: `${40 + (60 * (i + 1)) / gauge.max}%` }} />)}
      </span>
      <span className="cqv-urgency-text"><strong>{gauge.label}</strong><small>{gauge.level} / {gauge.max}</small></span>
    </div>
  );
}

type Loaded = { id: string; url: string; text?: string } | { id: string; error: string };

export default function CourrierQuickView({ courrier, sens, statusLabel, priorite, receptionDate, files, onFilesLoaded, onExpandFile, workflows, userName, children }: Props) {
  const known = files ?? (courrier.categorieFichiers?.length ? courrier.categorieFichiers : undefined);
  const [listState, setListState] = useState<'idle' | 'loading' | 'error'>(known ? 'idle' : 'loading');
  const [reloadKey, setReloadKey] = useState(0);
  const list = useMemo(() => orderedFiles(known), [known]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Par défaut : le document du courrier (jamais la fiche PDF générée ni l'accusé de réception), sinon le premier fichier.
  const selected = list.find(f => f.id === selectedId) ?? selectCourrierDocument(list) ?? list[0];
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [retry, setRetry] = useState(0);

  // Liste des fichiers : lecture seule (GET), sans resynchroniser le courrier.
  useEffect(() => {
    if (known && reloadKey === 0) return;
    let cancelled = false;
    setListState('loading');
    categorieFichierService.getCategoriesFichiersByCourrier(courrier.id)
      .then(items => { if (!cancelled) { onFilesLoaded(items); setListState('idle'); } })
      .catch(() => { if (!cancelled) setListState('error'); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courrier.id, reloadKey]);

  const extension = selected ? fileExtension(selected) : '';
  const kind = previewKind(extension);

  // Contenu du fichier sélectionné, retypé pour que le navigateur sache l'afficher.
  useEffect(() => {
    if (!selected) { setLoaded(null); return; }
    let cancelled = false;
    let objectUrl = '';
    setLoaded(null);
    (async () => {
      try {
        let blob: Blob | null = null;
        if (laravelApiService.isConfigured() && selected.id) blob = await laravelApiService.fetchFichierBlob(selected.id);
        else if (selected.chemin?.startsWith('blob:')) blob = await (await fetch(selected.chemin)).blob();
        if (!blob) throw new Error('Fichier introuvable sur le serveur.');
        const typed = kind === 'other' ? blob : new Blob([blob], { type: mimeForExtension(extension) });
        const text = kind === 'text' ? (await typed.slice(0, 200_000).text()) : undefined;
        objectUrl = URL.createObjectURL(typed);
        if (cancelled) { URL.revokeObjectURL(objectUrl); return; }
        setLoaded({ id: selected.id, url: objectUrl, text });
      } catch (error) {
        if (!cancelled) setLoaded({ id: selected.id, error: error instanceof Error && /\b(401|403)\b/.test(error.message) ? 'Vous n’avez pas accès à ce fichier.' : 'Le fichier n’a pas pu être chargé.' });
      }
    })();
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [selected?.id, selected?.chemin, kind, extension, retry]);

  const ready = loaded && loaded.id === selected?.id && 'url' in loaded ? loaded : null;
  const failed = loaded && loaded.id === selected?.id && 'error' in loaded ? loaded.error : null;
  const priorityChip = priorite ? PRIORITY[priorite] : undefined;
  const steps = workflows.filter(w => !w.estCondition || (w.actionSiVrai && w.actionSiFaux) || (!w.actionSiVrai && !w.actionSiFaux));
  const done = steps.filter(s => s.statut === 'TERMINE').length;
  const reception = formatDate(receptionDate);
  const registered = formatDate(courrier.dateEnregistrement || courrier.createdAt, true);

  return (
    <div className="cqv">
      <section className="cqv-overview" aria-label="Situation du courrier">
        <span className="cqv-chip is-status">{statusLabel}</span>
        {priorityChip && <span className={`cqv-chip ${priorityChip.tone}`}>{priorityChip.label}</span>}
        <span className="cqv-chip"><FontAwesomeIcon icon={sens === SensCourrier.SORTANT ? faArrowUp : faArrowDown} />{sens === SensCourrier.SORTANT ? 'Sortant' : 'Entrant'} · {courrier.type === TypeCourrier.INTERNE ? 'Interne' : 'Externe'}</span>
        {courrier.isRead !== undefined && <span className="cqv-chip is-muted"><FontAwesomeIcon icon={courrier.isRead ? faEnvelopeOpen : faEnvelope} />{courrier.isRead ? 'Lu' : 'Non lu'}</span>}
        <dl className="cqv-dates">
          {reception && <div><dt><FontAwesomeIcon icon={faCalendar} />{sens === SensCourrier.SORTANT ? 'Daté du' : 'Reçu le'}</dt><dd>{reception}</dd></div>}
          {registered && <div><dt><FontAwesomeIcon icon={faClock} />Enregistré le</dt><dd>{registered}</dd></div>}
        </dl>
      </section>

      <section className="cqv-section" aria-labelledby="cqv-document-title">
        <header className="cqv-section-head">
          <h3 id="cqv-document-title"><FontAwesomeIcon icon={faPaperclip} />Document</h3>
          {list.length > 0 && <span>{list.length} fichier{list.length > 1 ? 's' : ''}</span>}
        </header>

        {list.length > 1 && (
          <div className="cqv-files" role="tablist" aria-label="Fichiers du courrier">
            {list.map(file => {
              const ext = fileExtension(file);
              const active = file.id === selected?.id;
              return (
                <button key={file.id} type="button" role="tab" aria-selected={active} className={`cqv-file ${active ? 'is-active' : ''}`} onClick={() => setSelectedId(file.id)} title={file.nom}>
                  <FontAwesomeIcon icon={fileIcon(ext)} />
                  <span>{file.nom}</span>
                  {file.estAccuseReception && <em>Accusé</em>}
                </button>
              );
            })}
          </div>
        )}

        <div className={`cqv-viewer is-${selected ? kind : 'empty'}`}>
          {listState === 'loading' && !selected ? (
            <div className="cqv-state"><span className="cqv-spinner" aria-hidden="true" />Recherche des fichiers…</div>
          ) : listState === 'error' && !selected ? (
            <div className="cqv-state">La liste des fichiers n’a pas pu être chargée.<button type="button" onClick={() => setReloadKey(k => k + 1)}><FontAwesomeIcon icon={faRotateRight} />Réessayer</button></div>
          ) : !selected ? (
            <div className="cqv-state"><FontAwesomeIcon icon={faFile} className="cqv-state-icon" />Aucun fichier n’est joint à ce courrier.</div>
          ) : failed ? (
            <div className="cqv-state">{failed}<button type="button" onClick={() => setRetry(n => n + 1)}><FontAwesomeIcon icon={faRotateRight} />Réessayer</button></div>
          ) : !ready ? (
            <div className="cqv-state"><span className="cqv-spinner" aria-hidden="true" />Ouverture de « {selected.nom} »…</div>
          ) : kind === 'pdf' ? (
            <iframe title={`Aperçu de ${selected.nom}`} src={`${ready.url}#toolbar=1&navpanes=0&view=FitH`} />
          ) : kind === 'image' ? (
            <img src={ready.url} alt={selected.nom} />
          ) : kind === 'text' ? (
            <pre>{ready.text}</pre>
          ) : (
            <div className="cqv-state"><FontAwesomeIcon icon={fileIcon(extension)} className="cqv-state-icon" />L’aperçu n’est pas disponible pour les fichiers {extension ? `.${extension}` : 'de ce type'}.<a href={ready.url} download={selected.nom}><FontAwesomeIcon icon={faDownload} />Télécharger</a></div>
          )}
        </div>

        {selected && (
          <div className="cqv-file-bar">
            <span className="cqv-file-name" title={selected.nom}><FontAwesomeIcon icon={fileIcon(extension)} />{selected.nom}{formatBytes(selected.taille) && <small>{formatBytes(selected.taille)}</small>}</span>
            <span className="cqv-file-actions">
              <button type="button" onClick={() => onExpandFile(selected)}><FontAwesomeIcon icon={faExpand} />Agrandir</button>
              {ready && <a href={ready.url} target="_blank" rel="noopener noreferrer"><FontAwesomeIcon icon={faExternalLinkAlt} />Onglet</a>}
              {ready && <a href={ready.url} download={selected.nom}><FontAwesomeIcon icon={faDownload} />Télécharger</a>}
            </span>
          </div>
        )}
      </section>

      <section className="cqv-section" aria-labelledby="cqv-info-title">
        <header className="cqv-section-head"><h3 id="cqv-info-title">Informations</h3></header>
        {children}
      </section>

      {steps.length > 0 && (
        <section className="cqv-section" aria-labelledby="cqv-circuit-title">
          <header className="cqv-section-head">
            <h3 id="cqv-circuit-title">Circuit de traitement</h3>
            <span>{done}/{steps.length} étape{steps.length > 1 ? 's' : ''} terminée{done > 1 ? 's' : ''}</span>
          </header>
          <ol className="cqv-steps">
            {steps.map((step, index) => {
              const who = step.assigneA ? userName(step.assigneA) : undefined;
              const when = formatDate(step.dateFin || step.dateDebut || step.createdAt);
              return (
                <li key={step.id} className={`is-${step.statut.toLowerCase()}`}>
                  <span className="cqv-step-dot" aria-hidden="true">{step.statut === 'TERMINE' ? '✓' : step.statut === 'REJETE' ? '×' : index + 1}</span>
                  <div>
                    <strong>{step.estCondition ? `Condition : ${step.etape || step.declencheur?.condition || ''}` : step.etape}</strong>
                    <span>{[who, when].filter(Boolean).join(' · ')}</span>
                    {step.commentaire && <p>{stripHtml(step.commentaire)}</p>}
                  </div>
                  <em className="cqv-step-status">{workflowStatusLabel(step.statut)}</em>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </div>
  );
}
