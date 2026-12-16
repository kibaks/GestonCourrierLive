import React, { useEffect, useMemo, useState } from 'react';
import { getAuthToken, getBaseUrl } from '../../services/laravelApiService';
import { defaultProcedure, elapsedLabel, hoursLabel, lifecycleStages, matchProcedure, parseDirectory, parseProcedures, phaseActor, procedurePlan, stageActor, stageIndex, type LifecycleActors, type ProcedureConfig, type ProcedureDirectory, type Urgency } from '../../utils/courrierLifecycle';
import { formatDate } from '../../utils/courrierPreview';
import './courrier-lifecycle.css';

type Props = {
  courrier: { statut: string; type: string; sens?: string | null; direction?: string | null; dateEnregistrement?: Date | string; createdAt?: Date | string; updatedAt?: Date | string };
  urgency: Urgency;
  canConfigure: boolean;
  actors?: LifecycleActors;
};

const URGENCY_LABEL: Record<Urgency, string> = { BASSE: 'urgence basse', NORMALE: 'urgence normale', HAUTE: 'urgence haute', URGENTE: 'urgent' };

/** Cycle de vie du courrier : où il en est, la procédure paramétrée qui le gouverne et son échéance. */
export default function CourrierLifecycle({ courrier, urgency, canConfigure, actors = {} }: Props) {
  const [procedures, setProcedures] = useState<ProcedureConfig[] | null>(null);
  const [directory, setDirectory] = useState<ProcedureDirectory>(parseDirectory(null));

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${getBaseUrl()}/api/parametres/procedures`, { signal: controller.signal, headers: { Accept: 'application/json', Authorization: `Bearer ${getAuthToken() || ''}` } })
      .then(async response => {
        if (!response.ok) { setProcedures([]); return; } // procédures non accessibles : le modèle par défaut s'applique
        const json = await response.json().catch(() => null);
        setProcedures(parseProcedures(json?.data));
        setDirectory(parseDirectory(json?.data));
      })
      .catch(error => { if (error?.name !== 'AbortError') setProcedures([]); });
    return () => controller.abort();
  }, []);

  const sens = courrier.sens === 'SORTANT' ? 'SORTANT' : 'ENTRANT';
  const stages = lifecycleStages(courrier.statut);
  const currentIndex = stageIndex(courrier.statut);
  const current = stages[currentIndex];
  const finished = currentIndex >= 3;
  const startRaw = courrier.dateEnregistrement || courrier.createdAt;
  const start = startRaw ? new Date(startRaw) : null;
  const startOk = !!start && !Number.isNaN(start.getTime());
  const configured = useMemo(() => procedures ? matchProcedure(procedures, { type: courrier.type, sens, direction: courrier.direction }) : null, [procedures, courrier.type, sens, courrier.direction]);
  // Sans procédure paramétrée applicable, le modèle par défaut ARMP s'applique : le courrier a toujours un parcours et une échéance.
  const procedure = configured ?? (procedures ? defaultProcedure() : null);
  const usesTemplate = !!procedure && !configured;
  const plan = procedure && startOk ? procedurePlan(procedure, urgency, start!, courrier.statut) : null;
  const now = Date.now();

  let deadline: { text: string; tone: string } | null = null;
  if (finished) deadline = { text: currentIndex === 4 ? 'Cycle terminé' : 'Terminé', tone: 'is-done' };
  else if (plan?.late) deadline = { text: `En retard de ${elapsedLabel(plan.dueAt.getTime(), now)}`, tone: 'is-late' };
  else if (plan) {
    const overdue = plan.phases.find(phase => phase.state === 'current' && phase.deadline.getTime() < now);
    deadline = overdue
      ? { text: `${overdue.label} : en retard de ${elapsedLabel(overdue.deadline.getTime(), now)}`, tone: 'is-late' }
      : { text: `Échéance ${formatDate(plan.dueAt, true)}`, tone: 'is-ontime' };
  }

  return (
    <section className="clc" aria-labelledby="clc-title">
      <header className="clc-head">
        <div>
          <span className="clc-eyebrow">Cycle de vie du courrier</span>
          <h2 id="clc-title">{current.label}<small>{current.hint}</small></h2>
        </div>
        <div className="clc-meta">
          {startOk && <span>{finished ? 'Enregistré le' : 'Ouvert depuis'} <strong>{finished ? formatDate(start) : elapsedLabel(start!.getTime(), now)}</strong></span>}
          {deadline && <span className={`clc-deadline ${deadline.tone}`}>{deadline.text}</span>}
        </div>
      </header>

      <ol className="clc-stages" aria-label="Étapes du cycle de vie">
        {stages.map((stage, index) => (
          <li key={stage.code} className={`is-${stage.state}`} aria-current={stage.state === 'current' ? 'step' : undefined}>
            <span className="clc-dot" aria-hidden="true">{stage.state === 'done' ? '✓' : index + 1}</span>
            <span className="clc-stage-text">
              <strong>{stage.label}</strong>
              {(() => { const who = stageActor(stage.code, actors); return who ? <span className="clc-actor" title={who}>{stage.state === 'upcoming' ? `Prévu : ${who}` : who}</span> : null; })()}
              <small>{index === 0 && startOk ? formatDate(start) : stage.state === 'current' ? 'Étape actuelle' : stage.state === 'done' ? 'Franchie' : 'À venir'}</small>
            </span>
            <span className="sr-only">{stage.state === 'done' ? ' (franchie)' : stage.state === 'current' ? ' (étape actuelle)' : ' (à venir)'}</span>
          </li>
        ))}
      </ol>

      {plan && procedure ? (
        <div className="clc-procedure">
          <div className="clc-procedure-head">
            <p><span>Procédure appliquée</span><strong>{procedure.nom}</strong>{usesTemplate && <em className="clc-template">modèle standard{canConfigure ? <> · <a href="/parametres?onglet=procedures">paramétrer</a></> : null}</em>}</p>
            <p className="clc-procedure-total">Délai prévu <strong>{hoursLabel(plan.totalHours)}</strong> · {URGENCY_LABEL[urgency]} · fin prévue le {formatDate(plan.dueAt, true)}</p>
          </div>
          <ol className="clc-phases">
            {plan.phases.map(phase => {
              const overdue = phase.state !== 'done' && phase.deadline.getTime() < now;
              return (
                <li key={phase.code} className={`is-${phase.state} ${overdue ? 'is-overdue' : ''}`}>
                  <span className="clc-phase-dot" aria-hidden="true" />
                  <span className="clc-phase-label">{phase.label}{(() => { const who = phaseActor(phase.code, procedure, directory, actors); return who ? <span className="clc-phase-actor">{who}</span> : null; })()}</span>
                  <span className="clc-phase-hours">{hoursLabel(phase.hours)}</span>
                  <span className="clc-phase-deadline">{phase.state === 'done' ? 'Terminée' : `${overdue ? 'Dépassée · ' : 'Avant le '}${formatDate(phase.deadline, true)}`}</span>
                </li>
              );
            })}
          </ol>
          <p className="clc-note">Phases déduites du statut du courrier ; le détail des tâches figure dans le circuit de traitement.</p>
        </div>
      ) : procedures && !procedure ? (
        <div className="clc-procedure is-empty">
          <p>Aucune procédure paramétrée ne s’applique à ce courrier ({courrier.type === 'INTERNE' ? 'interne' : 'externe'}, {sens === 'SORTANT' ? 'sortant' : 'entrant'}{courrier.direction ? `, ${courrier.direction}` : ''}) : son échéance n’est pas calculée.</p>
          {canConfigure && <a href="/parametres?onglet=procedures">Paramétrer les procédures</a>}
        </div>
      ) : null}
    </section>
  );
}
