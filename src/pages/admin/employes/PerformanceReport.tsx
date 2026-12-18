import React, { useEffect, useMemo, useState } from 'react';
import ExcelJS from 'exceljs';
import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowDown,
  faArrowUp,
  faArrowsRotate,
  faPause,
  faPlay,
  faFileExport,
  faSliders,
  faInbox,
  faReply,
  faStopwatch,
  faHourglassHalf,
  faBan,
  faGaugeHigh,
  faTable,
  faChartColumn,
  faCircleInfo,
} from '@fortawesome/free-solid-svg-icons';
import { Role, Utilisateur } from '../../../types';
import { PerfTask, PersonPerf, byPerson, formatDelay, monthly, splitPeriods, summarize, TASK_STATUS_LABELS } from '../../../services/performanceService';
import { GroupedBars, Meter, RateLine, SERIES, Sparkline } from './charts';
import { LiveTasks, relativeTime, LIVE_INTERVAL_MS } from './useLiveTasks';

interface Props {
  users: Utilisateur[];
  live: LiveTasks;
  roleLabel: (r: Role) => string;
  onOpenUser: (u: Utilisateur) => void;
  onOpenFilters: () => void;
  activeFilters: number;
  avatar: (u: Utilisateur, size?: 'sm' | 'md' | 'lg') => React.ReactNode;
}

type Period = 3 | 6 | 12;
type RankKey = 'nom' | 'assigned' | 'answered' | 'responseRate' | 'medianResponseHours' | 'late' | 'lastActivity';

/** Horloge partagée pour les libellés « il y a … ». */
export function useNow(ms = 15_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function LiveBadge({ live, now }: { live: LiveTasks; now: number }) {
  const stale = live.state === 'error' || (live.lastUpdate && now - live.lastUpdate.getTime() > LIVE_INTERVAL_MS * 3);
  return (
    <div className="pf-live">
      <span className={`pf-live-dot ${live.paused || stale ? 'is-off' : ''}`} aria-hidden="true" />
      <span className="pf-live-text">
        <strong>{live.paused ? 'En pause' : stale ? 'Connexion interrompue' : 'En direct'}</strong>
        <span> · {live.state === 'loading' && !live.lastUpdate ? 'chargement…' : `mis à jour ${relativeTime(live.lastUpdate, now)}`}</span>
      </span>
      <button type="button" className="ui-icon-btn" onClick={() => live.setPaused(!live.paused)} aria-label={live.paused ? 'Reprendre le suivi en direct' : 'Mettre le suivi en direct en pause'} title={live.paused ? 'Reprendre' : 'Pause'}>
        <FontAwesomeIcon icon={live.paused ? faPlay : faPause} aria-hidden="true" />
      </button>
      <button type="button" className="ui-icon-btn" onClick={live.refresh} aria-label="Actualiser maintenant" title="Actualiser">
        <FontAwesomeIcon icon={faArrowsRotate} aria-hidden="true" />
      </button>
    </div>
  );
}

function Delta({ current, previous, unit = '', invert = false, points = false }: { current: number | null; previous: number | null; unit?: string; invert?: boolean; points?: boolean }) {
  if (current == null || previous == null) return <span className="pf-delta is-flat">Pas de comparaison</span>;
  const diff = current - previous;
  if (Math.abs(diff) < 0.5) return <span className="pf-delta is-flat">Stable vs période précédente</span>;
  const good = invert ? diff < 0 : diff > 0;
  const shown = points ? `${Math.abs(Math.round(diff))} pt${Math.abs(Math.round(diff)) > 1 ? 's' : ''}` : `${Math.abs(Math.round(diff))}${unit}`;
  return (
    <span className={`pf-delta ${good ? 'is-good' : 'is-bad'}`}>
      <FontAwesomeIcon icon={diff > 0 ? faArrowUp : faArrowDown} aria-hidden="true" />
      {diff > 0 ? '+' : '−'}{shown}
      <span className="sr-only"> par rapport à la période précédente</span>
      <span aria-hidden="true" className="pf-delta-hint">vs période préc.</span>
    </span>
  );
}

function Kpi({ icon, label, value, hint, delta, spark, tone }: { icon: typeof faInbox; label: string; value: string; hint?: string; delta?: React.ReactNode; spark?: (number | null)[]; tone?: 'warn' | 'danger' }) {
  return (
    <div className={`pf-kpi ${tone ? `is-${tone}` : ''}`}>
      <div className="pf-kpi-head">
        <span className="pf-kpi-icon" aria-hidden="true"><FontAwesomeIcon icon={icon} /></span>
        <span className="pf-kpi-label">{label}</span>
      </div>
      <div className="pf-kpi-body">
        <strong className="pf-kpi-value">{value}</strong>
        {spark && <Sparkline values={spark} />}
      </div>
      <div className="pf-kpi-foot">{delta ?? <span className="pf-delta is-flat">{hint}</span>}</div>
    </div>
  );
}

const PerformanceReport: React.FC<Props> = ({ users, live, roleLabel, onOpenUser, onOpenFilters, activeFilters, avatar }) => {
  const now = useNow();
  const [period, setPeriod] = useState<Period>(6);
  const [showTable, setShowTable] = useState(false);
  const [rankKey, setRankKey] = useState<RankKey>('responseRate');
  const [rankDir, setRankDir] = useState<'asc' | 'desc'>('desc');

  const userById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const scoped = useMemo(() => live.tasks.filter((t) => userById.has(t.assigneA)), [live.tasks, userById]);
  const { current, previous } = useMemo(() => splitPeriods(scoped, period), [scoped, period]);
  const cur = summarize(current);
  const prev = summarize(previous);
  const series = useMemo(() => monthly(scoped, period), [scoped, period]);
  const openNow = scoped.filter((t) => !t.answered && !t.rejected);
  const lateNow = scoped.filter((t) => t.late).length;
  const perfPeriod = useMemo(() => byPerson(current), [current]);

  const ranking = useMemo(() => {
    const rows = users.map((u) => ({ u, p: perfPeriod.get(u.id) ?? summarize([], u.id) }));
    const val = (r: { u: Utilisateur; p: PersonPerf }) => {
      switch (rankKey) {
        case 'nom': return r.u.nom;
        case 'lastActivity': return r.p.lastActivity?.getTime() ?? -1;
        case 'medianResponseHours': return r.p.medianResponseHours ?? Number.POSITIVE_INFINITY;
        case 'responseRate': return r.p.responseRate ?? -1;
        default: return r.p[rankKey];
      }
    };
    return rows.sort((a, b) => {
      const va = val(a), vb = val(b);
      const c = typeof va === 'string' ? va.localeCompare(String(vb), 'fr') : (va as number) - (vb as number);
      return (rankDir === 'asc' ? c : -c) || a.u.nom.localeCompare(b.u.nom, 'fr');
    });
  }, [users, perfPeriod, rankKey, rankDir]);
  const [rankLimit, setRankLimit] = useState(10);

  const byDirection = useMemo(() => {
    const groups = new Map<string, PerfTask[]>();
    current.forEach((t) => {
      const d = userById.get(t.assigneA)?.direction || 'Sans direction';
      groups.set(d, [...(groups.get(d) || []), t]);
    });
    return [...groups].map(([d, list]) => ({ d, s: summarize(list) })).sort((a, b) => (b.s.responseRate ?? -1) - (a.s.responseRate ?? -1));
  }, [current, userById]);

  const working = useMemo(() => {
    const m = new Map<string, PerfTask[]>();
    openNow.forEach((t) => m.set(t.assigneA, [...(m.get(t.assigneA) || []), t]));
    return [...m].map(([id, list]) => ({ u: userById.get(id)!, list: list.sort((a, b) => (a.start?.getTime() ?? 0) - (b.start?.getTime() ?? 0)) }))
      .filter((x) => x.u)
      .sort((a, b) => b.list.filter((t) => t.late).length - a.list.filter((t) => t.late).length || b.list.length - a.list.length);
  }, [openNow, userById]);

  const activity = live.activity.filter((e) => userById.has(e.userId)).slice(0, 12);

  const sortBy = (k: RankKey) => {
    if (rankKey === k) setRankDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setRankKey(k); setRankDir(k === 'nom' || k === 'medianResponseHours' ? 'asc' : 'desc'); }
  };
  const th = (k: RankKey, label: string, cls = '') => (
    <th scope="col" className={cls} aria-sort={rankKey === k ? (rankDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="ui-th-sort" onClick={() => sortBy(k)}>
        {label}
        <span aria-hidden="true" className="ui-th-arrow">{rankKey === k ? (rankDir === 'asc' ? '↑' : '↓') : '↕'}</span>
      </button>
    </th>
  );

  const exportReport = async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Performance');
    ws.columns = [
      { header: 'Employé', key: 'nom', width: 28 },
      { header: 'Rôle', key: 'role', width: 20 },
      { header: 'Direction', key: 'direction', width: 30 },
      { header: 'Tâches reçues', key: 'assigned', width: 14 },
      { header: 'Réponses', key: 'answered', width: 12 },
      { header: 'Taux de réponse (%)', key: 'rate', width: 18 },
      { header: 'Délai médian', key: 'delay', width: 14 },
      { header: 'En retard', key: 'late', width: 11 },
      { header: 'Rejetées', key: 'rejected', width: 11 },
      { header: 'Dernière activité', key: 'last', width: 20 },
    ];
    ws.getRow(1).font = { bold: true };
    ranking.forEach(({ u, p }) => ws.addRow({
      nom: u.nom, role: roleLabel(u.role), direction: u.direction || '', assigned: p.assigned, answered: p.answered,
      rate: p.responseRate ?? '', delay: formatDelay(p.medianResponseHours), late: p.late, rejected: p.rejected,
      last: p.lastActivity ? p.lastActivity.toLocaleString('fr-FR') : '',
    }));
    const ws2 = wb.addWorksheet('Évolution mensuelle');
    ws2.columns = [
      { header: 'Mois', key: 'label', width: 12 },
      { header: 'Tâches reçues', key: 'assigned', width: 14 },
      { header: 'Réponses données', key: 'answered', width: 16 },
      { header: 'Taux de réponse (%)', key: 'rate', width: 18 },
      { header: 'Délai médian', key: 'delay', width: 14 },
    ];
    ws2.getRow(1).font = { bold: true };
    series.forEach((m) => ws2.addRow({ label: m.label, assigned: m.assigned, answered: m.answered, rate: m.responseRate ?? '', delay: formatDelay(m.medianResponseHours) }));
    const buffer = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `rapport-performance-${period}-mois.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (live.state === 'error' && live.tasks.length === 0) {
    return (
      <div className="ui-card ui-empty">
        <FontAwesomeIcon icon={faCircleInfo} aria-hidden="true" />
        <strong>Le suivi des tâches est indisponible</strong>
        <p>{live.error}</p>
        <button type="button" className="ui-btn ui-btn--secondary" onClick={live.refresh}>Réessayer</button>
      </div>
    );
  }

  return (
    <div className="pf-report">
      <div className="pf-toolbar">
        <div className="ui-segmented" role="radiogroup" aria-label="Période analysée">
          {([3, 6, 12] as Period[]).map((p) => (
            <button key={p} type="button" role="radio" aria-checked={period === p} onClick={() => setPeriod(p)}>{p} mois</button>
          ))}
        </div>
        <button type="button" className="ui-btn ui-btn--secondary" onClick={onOpenFilters}>
          <FontAwesomeIcon icon={faSliders} aria-hidden="true" /> Filtres
          {activeFilters > 0 && <span className="ui-count">{activeFilters}</span>}
        </button>
        <span className="pf-scope">{users.length} employé{users.length > 1 ? 's' : ''} · {current.length} tâche{current.length > 1 ? 's' : ''} sur la période</span>
        <div className="pf-toolbar-end">
          <LiveBadge live={live} now={now} />
          <button type="button" className="ui-btn ui-btn--secondary" onClick={exportReport} disabled={live.state !== 'ready'}>
            <FontAwesomeIcon icon={faFileExport} aria-hidden="true" /> Exporter
          </button>
        </div>
      </div>

      <section className="pf-kpis" aria-label="Chiffres clés">
        <Kpi icon={faInbox} label="Tâches reçues" value={String(cur.assigned)} spark={series.map((m) => m.assigned)}
          delta={<Delta current={cur.assigned} previous={previous.length ? prev.assigned : null} />} />
        <Kpi icon={faReply} label="Réponses données" value={String(cur.answered)} spark={series.map((m) => m.answered)}
          delta={<Delta current={cur.answered} previous={previous.length ? prev.answered : null} />} />
        <Kpi icon={faGaugeHigh} label="Taux de réponse" value={cur.responseRate == null ? '—' : `${cur.responseRate} %`} spark={series.map((m) => m.responseRate)}
          delta={<Delta current={cur.responseRate} previous={prev.responseRate} points />} />
        <Kpi icon={faStopwatch} label="Délai médian de réponse" value={formatDelay(cur.medianResponseHours)} spark={series.map((m) => m.medianResponseHours)}
          delta={<Delta current={cur.medianResponseHours} previous={prev.medianResponseHours} unit=" h" invert />} />
        <Kpi icon={faHourglassHalf} label="Sans réponse" value={String(openNow.length)} tone={lateNow ? 'warn' : undefined}
          hint={lateNow ? `dont ${lateNow} en retard` : 'Aucune en retard'} />
        <Kpi icon={faBan} label="Rejetées" value={String(cur.rejected)} tone={cur.rejected ? 'danger' : undefined} hint="Corrections demandées sur la période" />
      </section>

      <div className="pf-grid-2">
        <section className="ui-card" aria-labelledby="pf-evol">
          <header className="ui-card-head">
            <div>
              <h3 id="pf-evol">Évolution mensuelle</h3>
              <p>Tâches reçues par les employés et réponses qu’ils ont apportées.</p>
            </div>
            <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setShowTable((s) => !s)} aria-pressed={showTable}>
              <FontAwesomeIcon icon={showTable ? faChartColumn : faTable} aria-hidden="true" /> {showTable ? 'Graphique' : 'Données'}
            </button>
          </header>
          <ul className="pf-legend">
            <li><span className="pf-swatch" style={{ background: SERIES.received }} />Tâches reçues</li>
            <li><span className="pf-swatch" style={{ background: SERIES.answered }} />Réponses données</li>
          </ul>
          {showTable ? (
            <div className="ui-table-wrap">
              <table className="ui-table ui-table--compact">
                <thead><tr><th scope="col">Mois</th><th scope="col">Reçues</th><th scope="col">Réponses</th><th scope="col">Taux</th><th scope="col">Délai médian</th></tr></thead>
                <tbody>{series.map((m) => (
                  <tr key={m.key}><td>{m.label}</td><td>{m.assigned}</td><td>{m.answered}</td><td>{m.responseRate == null ? '—' : `${m.responseRate} %`}</td><td>{formatDelay(m.medianResponseHours)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          ) : (
            <GroupedBars data={series.map((m) => ({ label: m.label, a: m.assigned, b: m.answered }))} labels={['Tâches reçues', 'Réponses données']} />
          )}
        </section>

        <section className="ui-card" aria-labelledby="pf-rate">
          <header className="ui-card-head">
            <div>
              <h3 id="pf-rate">Taux de réponse</h3>
              <p>Part des tâches reçues dans le mois qui ont obtenu une réponse.</p>
            </div>
          </header>
          <RateLine data={series.map((m) => ({ label: m.label, value: m.responseRate }))} label="Taux de réponse" />
        </section>
      </div>

      <div className="pf-grid-2">
        <section className="ui-card" aria-labelledby="pf-now">
          <header className="ui-card-head">
            <div>
              <h3 id="pf-now">En cours de traitement</h3>
              <p>Employés ayant des tâches sans réponse, en temps réel.</p>
            </div>
            <span className="ui-pill">{working.length}</span>
          </header>
          {working.length === 0 ? (
            <p className="ui-empty-inline">Aucune tâche en attente de réponse.</p>
          ) : (
            <ul className="pf-people">
              {working.slice(0, 8).map(({ u, list }) => {
                const late = list.filter((t) => t.late).length;
                const oldest = list[0]?.start ?? null;
                return (
                  <li key={u.id}>
                    <button type="button" className="pf-person" onClick={() => onOpenUser(u)}>
                      {avatar(u, 'sm')}
                      <span className="pf-person-main">
                        <strong>{u.nom}</strong>
                        <span>{list.length} tâche{list.length > 1 ? 's' : ''} en attente · plus ancienne {relativeTime(oldest, now)}</span>
                      </span>
                      {late > 0 ? <span className="ui-badge ui-badge--warn">{late} en retard</span> : <span className="ui-badge">À jour</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="ui-card" aria-labelledby="pf-feed">
          <header className="ui-card-head">
            <div>
              <h3 id="pf-feed">Activité récente</h3>
              <p>Réponses et nouvelles tâches, actualisées toutes les {LIVE_INTERVAL_MS / 1000} s.</p>
            </div>
          </header>
          {activity.length === 0 ? (
            <p className="ui-empty-inline">Aucune activité pour le moment.</p>
          ) : (
            <ol className="pf-feed" aria-live="polite">
              {activity.map((e) => {
                const u = userById.get(e.userId)!;
                const verb = e.kind === 'assignee' ? 'a reçu la tâche' : e.kind === 'rejetee' ? 'a vu rejetée la tâche' : e.kind === 'terminee' ? 'a terminé la tâche' : 'a répondu à la tâche';
                return (
                  <li key={e.id} className={live.recentIds.has(e.task.id) ? 'is-new' : undefined}>
                    <span className={`pf-feed-dot is-${e.kind}`} aria-hidden="true" />
                    <div>
                      <p><button type="button" className="ui-link" onClick={() => onOpenUser(u)}>{u.nom}</button> {verb} <strong>« {e.task.etape} »</strong>{e.task.courrierRef ? ` · ${e.task.courrierRef}` : ''}</p>
                      <time dateTime={e.at.toISOString()}>{relativeTime(e.at, now)}</time>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>

      <section className="ui-card" aria-labelledby="pf-dir">
        <header className="ui-card-head">
          <div>
            <h3 id="pf-dir">Par direction</h3>
            <p>Taux de réponse et volume de tâches sur la période.</p>
          </div>
        </header>
        {byDirection.length === 0 ? (
          <p className="ui-empty-inline">Aucune tâche sur la période.</p>
        ) : (
          <ul className="pf-dirs">
            {byDirection.map(({ d, s }) => (
              <li key={d}>
                <span className="pf-dir-name" title={d}>{d}</span>
                <Meter value={s.responseRate} label={`Taux de réponse ${d}`} />
                <span className="pf-dir-meta">{s.answered}/{s.assigned} · {formatDelay(s.medianResponseHours)}{s.late ? ` · ${s.late} en retard` : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="ui-card ui-card--flush" aria-labelledby="pf-rank">
        <header className="ui-card-head ui-card-head--pad">
          <div>
            <h3 id="pf-rank">Classement des employés</h3>
            <p>Cliquez sur un en-tête pour trier ; sur un nom pour ouvrir la fiche.</p>
          </div>
        </header>
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                {th('nom', 'Employé')}
                {th('assigned', 'Reçues', 'is-num')}
                {th('answered', 'Réponses', 'is-num')}
                {th('responseRate', 'Taux de réponse')}
                {th('medianResponseHours', 'Délai médian', 'is-num')}
                {th('late', 'En retard', 'is-num')}
                {th('lastActivity', 'Dernière activité')}
              </tr>
            </thead>
            <tbody>
              {ranking.slice(0, rankLimit).map(({ u, p }) => (
                <tr key={u.id}>
                  <td>
                    <button type="button" className="ui-person-cell" onClick={() => onOpenUser(u)}>
                      {avatar(u, 'sm')}
                      <span><strong>{u.nom}</strong><span>{roleLabel(u.role)}{u.direction ? ` · ${u.direction}` : ''}</span></span>
                    </button>
                  </td>
                  <td className="is-num">{p.assigned}</td>
                  <td className="is-num">{p.answered}</td>
                  <td><Meter value={p.responseRate} label={`Taux de réponse de ${u.nom}`} /></td>
                  <td className="is-num">{formatDelay(p.medianResponseHours)}</td>
                  <td className="is-num">{p.late ? <span className="ui-badge ui-badge--warn">{p.late}</span> : '0'}</td>
                  <td className="ui-muted">{relativeTime(p.lastActivity, now)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {ranking.length > rankLimit && (
          <div className="ui-card-foot">
            <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setRankLimit((n) => n + 20)}>
              Afficher 20 de plus ({ranking.length - rankLimit} restants)
            </button>
          </div>
        )}
      </section>

      <p className="pf-method">
        <FontAwesomeIcon icon={faCircleInfo} aria-hidden="true" /> Calcul à partir des tâches du circuit des courriers assignées à chaque employé :
        une tâche est « répondue » dès que l’employé y apporte une réponse ou qu’elle est terminée ; le délai court du début de la tâche à la première réponse ;
        une tâche est « en retard » quand sa durée estimée est dépassée sans réponse. Statuts : {Object.values(TASK_STATUS_LABELS).join(', ')}.
      </p>
    </div>
  );
};

export default PerformanceReport;

/** Bloc « Performance » de la fiche employé. */
export function PersonPerformance({ userId, live, now }: { userId: string; live: LiveTasks; now: number }) {
  const [limit, setLimit] = useState(8);
  const tasks = useMemo(() => live.tasks.filter((t) => t.assigneA === userId).sort((a, b) => (b.start?.getTime() ?? 0) - (a.start?.getTime() ?? 0)), [live.tasks, userId]);
  const p = summarize(tasks, userId);
  const series = monthly(tasks, 6);
  if (live.state === 'loading' && !live.lastUpdate) return <p className="ui-hint" role="status">Chargement des tâches…</p>;
  if (live.state === 'error' && live.tasks.length === 0) return <p className="ui-hint">{live.error}</p>;
  if (tasks.length === 0) return <p className="ui-empty-inline">Aucune tâche assignée pour le moment.</p>;
  return (
    <div className="pf-person-perf">
      <div className="pf-person-kpis">
        <div><span>Taux de réponse</span><strong>{p.responseRate == null ? '—' : `${p.responseRate} %`}</strong><Meter value={p.responseRate} label="Taux de réponse" /></div>
        <div><span>Délai médian</span><strong>{formatDelay(p.medianResponseHours)}</strong><small>avant la première réponse</small></div>
        <div><span>Reçues</span><strong>{p.assigned}</strong><small>{p.answered} répondue{p.answered > 1 ? 's' : ''}</small></div>
        <div className={p.pending ? 'is-warn' : ''}><span>Sans réponse</span><strong>{p.pending}</strong><small>{p.late ? `${p.late} en retard` : 'aucune en retard'}</small></div>
      </div>
      <div className="pf-person-chart">
        <div className="pf-person-chart-head">
          <strong>6 derniers mois</strong>
          <ul className="pf-legend pf-legend--inline">
            <li><span className="pf-swatch" style={{ background: SERIES.received }} />Reçues</li>
            <li><span className="pf-swatch" style={{ background: SERIES.answered }} />Réponses</li>
          </ul>
        </div>
        <GroupedBars data={series.map((m) => ({ label: m.label, a: m.assigned, b: m.answered }))} labels={['Tâches reçues', 'Réponses données']} height={160} />
      </div>
      <h4 className="pf-subtitle">Tâches <span className="ui-muted">· dernière activité {relativeTime(p.lastActivity, now)}</span></h4>
      <ul className="pf-tasks">
        {tasks.slice(0, limit).map((t) => (
          <li key={t.id} className={`${t.late ? 'is-late' : ''} ${t.rejected ? 'is-rejected' : ''} ${live.recentIds.has(t.id) ? 'is-new' : ''}`}>
            <div className="pf-task-main">
              <strong>{t.etape}</strong>
              <span>{t.courrierRef ? `${t.courrierRef} · ` : ''}{t.courrierObjet || 'Courrier'}</span>
            </div>
            <div className="pf-task-side">
              <span className={`ui-badge ${t.rejected ? 'ui-badge--danger' : t.late ? 'ui-badge--warn' : t.answered ? 'ui-badge--ok' : ''}`}>
                {t.rejected ? 'Rejetée' : t.late ? 'En retard' : t.answered ? 'Répondue' : TASK_STATUS_LABELS[t.statut]}
              </span>
              <small>{t.answeredAt ? `répondu ${relativeTime(t.answeredAt, now)}` : `reçue ${relativeTime(t.start, now)}`}</small>
            </div>
            {t.courrierId && <Link className="pf-task-link" to={`/courriers/${encodeURIComponent(t.courrierId)}`} aria-label={`Ouvrir le courrier de la tâche ${t.etape}`}>Ouvrir</Link>}
          </li>
        ))}
      </ul>
      {tasks.length > limit && (
        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setLimit((n) => n + 10)}>Afficher plus ({tasks.length - limit})</button>
      )}
    </div>
  );
}
