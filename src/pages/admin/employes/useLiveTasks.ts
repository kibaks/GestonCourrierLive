import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchTasks, PerfTask } from '../../../services/performanceService';

export const LIVE_INTERVAL_MS = 20_000;

export interface ActivityEvent {
  id: string;
  at: Date;
  userId: string;
  kind: 'reponse' | 'terminee' | 'rejetee' | 'assignee';
  task: PerfTask;
}

export interface LiveTasks {
  tasks: PerfTask[];
  state: 'idle' | 'loading' | 'ready' | 'error';
  error: string;
  lastUpdate: Date | null;
  /** Tâches modifiées depuis l'ouverture de la page (mises en évidence). */
  recentIds: Set<string>;
  activity: ActivityEvent[];
  paused: boolean;
  setPaused: (p: boolean) => void;
  refresh: () => void;
}

const sig = (t: PerfTask) => `${t.statut}|${t.responsesCount}|${t.answeredAt?.getTime() ?? ''}`;

/** Événements datés dérivés des tâches (réponses, clôtures, nouvelles assignations), du plus récent au plus ancien. */
function deriveActivity(tasks: PerfTask[]): ActivityEvent[] {
  const events: ActivityEvent[] = [];
  for (const t of tasks) {
    if (t.start) events.push({ id: `${t.id}-a`, at: t.start, userId: t.assigneA, kind: 'assignee', task: t });
    if (t.answeredAt) {
      const kind = t.statut === 'REJETE' ? 'rejetee' : t.statut === 'TERMINE' && t.responsesCount === 0 ? 'terminee' : 'reponse';
      events.push({ id: `${t.id}-r`, at: t.answeredAt, userId: t.assigneA, kind, task: t });
    }
  }
  return events.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 40);
}

/**
 * Suivi en direct des tâches assignées : interrogation régulière de l'API tant que l'onglet est visible,
 * rafraîchissement immédiat au retour sur l'onglet, pause possible.
 */
export function useLiveTasks(enabled: boolean): LiveTasks {
  const [tasks, setTasks] = useState<PerfTask[]>([]);
  const [state, setState] = useState<LiveTasks['state']>('idle');
  const [error, setError] = useState('');
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [recentIds, setRecentIds] = useState<Set<string>>(new Set());
  const [paused, setPaused] = useState(false);
  const known = useRef<Map<string, string> | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (!enabled || inFlight.current) return;
    const controller = new AbortController();
    inFlight.current = controller;
    setState((s) => (s === 'ready' ? s : 'loading'));
    try {
      const list = await fetchTasks(controller.signal);
      const prev = known.current;
      if (prev) {
        const changed = list.filter((t) => prev.get(t.id) !== sig(t)).map((t) => t.id);
        if (changed.length) setRecentIds((r) => new Set([...r, ...changed]));
      }
      known.current = new Map(list.map((t) => [t.id, sig(t)]));
      setTasks(list);
      setError('');
      setState('ready');
      setLastUpdate(new Date());
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        setError((e as Error).message || 'Tâches indisponibles.');
        setState((s) => (s === 'ready' ? s : 'error'));
      }
    } finally {
      inFlight.current = null;
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    load();
    return () => inFlight.current?.abort();
  }, [enabled, load]);

  useEffect(() => {
    if (!enabled || paused) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => { if (!timer) timer = setInterval(load, LIVE_INTERVAL_MS); };
    const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
    const onVisibility = () => {
      if (document.hidden) stop();
      else { load(); start(); }
    };
    if (!document.hidden) start();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', load);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', load);
    };
  }, [enabled, paused, load]);

  return {
    tasks,
    state,
    error,
    lastUpdate,
    recentIds,
    activity: deriveActivity(tasks),
    paused,
    setPaused,
    refresh: load,
  };
}

/** « à l'instant », « il y a 3 min »… (rafraîchi par le composant appelant). */
export function relativeTime(d: Date | null, now = Date.now()): string {
  if (!d) return '—';
  const s = Math.round((now - d.getTime()) / 1000);
  if (s < 10) return 'à l’instant';
  if (s < 60) return `il y a ${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  const j = Math.round(h / 24);
  return j < 30 ? `il y a ${j} j` : d.toLocaleDateString('fr-FR');
}
