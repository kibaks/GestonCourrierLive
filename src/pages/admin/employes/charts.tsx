import React, { useId, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowDown, faArrowUp } from '@fortawesome/free-solid-svg-icons';
import { perfBreakdown, PersonPerf } from '../../../services/performanceService';

/** Palette validée (contraste ≥ 3:1, séparation daltonisme OK) — l'identité est aussi portée par la légende. */
export const SERIES = { received: '#2563eb', answered: '#0d9488' };

interface Tip { x: number; y: number; title: string; rows: { label: string; value: string; color?: string }[] }

function Tooltip({ tip }: { tip: Tip | null }) {
  if (!tip) return null;
  return (
    <div className="pf-tooltip" style={{ left: tip.x, top: tip.y }} role="status">
      <div className="pf-tooltip-title">{tip.title}</div>
      {tip.rows.map((r) => (
        <div key={r.label} className="pf-tooltip-row">
          {r.color && <span className="pf-swatch" style={{ background: r.color }} aria-hidden="true" />}
          <strong>{r.value}</strong>
          <span>{r.label}</span>
        </div>
      ))}
    </div>
  );
}

const niceMax = (v: number) => {
  if (v <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(v));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => v / s <= 4) ?? 10 * pow;
  return Math.ceil(v / step) * step;
};

export interface GroupedDatum { label: string; a: number; b: number }

/** Barres groupées : tâches reçues / réponses données, par mois. */
export function GroupedBars({ data, labels, height = 220 }: { data: GroupedDatum[]; labels: [string, string]; height?: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const W = 640, H = height, padL = 34, padR = 8, padT = 12, padB = 26;
  const max = niceMax(Math.max(1, ...data.map((d) => Math.max(d.a, d.b))));
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const group = plotW / Math.max(1, data.length);
  const barW = Math.min(18, (group - 14) / 2);
  const y = (v: number) => padT + plotH - (v / max) * plotH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(max * t));
  const show = (i: number, el: Element) => {
    const box = wrap.current?.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (!box) return;
    setTip({
      x: r.left - box.left + r.width / 2 + (wrap.current?.scrollLeft ?? 0),
      y: r.top - box.top,
      title: data[i].label,
      rows: [
        { label: labels[0], value: String(data[i].a), color: SERIES.received },
        { label: labels[1], value: String(data[i].b), color: SERIES.answered },
      ],
    });
  };
  return (
    <div className="pf-chart" ref={wrap} onMouseLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${labels[0]} et ${labels[1]} par mois`} preserveAspectRatio="none">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} className="pf-grid" />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" className="pf-axis">{t}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = padL + group * i + group / 2;
          const bar = (v: number, x: number, color: string) => {
            const h = Math.max(v > 0 ? 2 : 0, padT + plotH - y(v));
            const top = padT + plotH - h;
            const r = Math.min(4, h, barW / 2);
            return (
              <path
                d={`M${x},${padT + plotH} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${padT + plotH} Z`}
                fill={color}
              />
            );
          };
          return (
            <g
              key={d.label}
              tabIndex={0}
              className="pf-hit"
              aria-label={`${d.label} : ${d.a} ${labels[0].toLowerCase()}, ${d.b} ${labels[1].toLowerCase()}`}
              onMouseEnter={(e) => show(i, e.currentTarget)}
              onFocus={(e) => show(i, e.currentTarget)}
              onBlur={() => setTip(null)}
            >
              <rect x={cx - group / 2} y={padT} width={group} height={plotH} fill="transparent" />
              {bar(d.a, cx - barW - 1, SERIES.received)}
              {bar(d.b, cx + 1, SERIES.answered)}
              <text x={cx} y={H - 8} textAnchor="middle" className="pf-axis">{d.label}</text>
            </g>
          );
        })}
        <line x1={padL} x2={W - padR} y1={padT + plotH} y2={padT + plotH} className="pf-baseline" />
      </svg>
      <Tooltip tip={tip} />
    </div>
  );
}

/** Courbe d'un pourcentage (0–100) avec repère vertical et infobulle. */
export function RateLine({ data, label, height = 180 }: { data: { label: string; value: number | null }[]; label: string; height?: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const gid = useId().replace(/:/g, '');
  const [active, setActive] = useState<number | null>(null);
  const W = 640, H = height, padL = 34, padR = 12, padT = 12, padB = 26;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const step = data.length > 1 ? plotW / (data.length - 1) : 0;
  const x = (i: number) => padL + (data.length > 1 ? step * i : plotW / 2);
  const y = (v: number) => padT + plotH - (v / 100) * plotH;
  const pts = data.map((d, i) => (d.value == null ? null : [x(i), y(d.value)] as const));
  let path = '';
  pts.forEach((p, i) => { if (p) path += `${path && pts[i - 1] ? 'L' : 'M'}${p[0]},${p[1]} `; });
  const area = pts.filter(Boolean).length > 1
    ? `${path} L${(pts.filter(Boolean).at(-1) as readonly number[])[0]},${padT + plotH} L${(pts.find(Boolean) as readonly number[])[0]},${padT + plotH} Z`
    : '';
  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round((px - padL) / (step || 1));
    setActive(Math.max(0, Math.min(data.length - 1, i)));
  };
  // Coordonnées dans le contenu du conteneur (le SVG peut être plus large et défiler sur mobile).
  const box = wrap.current?.querySelector('svg')?.getBoundingClientRect();
  const tip: Tip | null = active != null && box ? {
    x: (x(active) / W) * box.width,
    y: data[active].value == null ? padT : (y(data[active].value as number) / H) * box.height,
    title: data[active].label,
    rows: [{ label, value: data[active].value == null ? 'Aucune tâche' : `${data[active].value} %`, color: SERIES.received }],
  } : null;
  return (
    <div className="pf-chart" ref={wrap}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${label} par mois`}
        preserveAspectRatio="none"
        onMouseMove={onMove}
        onMouseLeave={() => setActive(null)}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') setActive((a) => Math.min(data.length - 1, (a ?? -1) + 1));
          if (e.key === 'ArrowLeft') setActive((a) => Math.max(0, (a ?? data.length) - 1));
        }}
        onBlur={() => setActive(null)}
      >
        <defs>
          <linearGradient id={`g${gid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={SERIES.received} stopOpacity="0.16" />
            <stop offset="100%" stopColor={SERIES.received} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 25, 50, 75, 100].map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} className="pf-grid" />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" className="pf-axis">{t}%</text>
          </g>
        ))}
        {area && <path d={area} fill={`url(#g${gid})`} />}
        <path d={path} fill="none" stroke={SERIES.received} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {active != null && <line x1={x(active)} x2={x(active)} y1={padT} y2={padT + plotH} className="pf-crosshair" />}
        {pts.map((p, i) => p && (
          <circle key={i} cx={p[0]} cy={p[1]} r={active === i ? 5 : 3.5} fill="#fff" stroke={SERIES.received} strokeWidth={2} vectorEffect="non-scaling-stroke" />
        ))}
        {data.map((d, i) => (
          <text key={d.label} x={x(i)} y={H - 8} textAnchor="middle" className="pf-axis">{d.label}</text>
        ))}
      </svg>
      <Tooltip tip={tip} />
    </div>
  );
}

/** Mini-barre horizontale (taux), texte toujours visible. */
export function Meter({ value, label }: { value: number | null; label: string }) {
  return (
    <div className="pf-meter" role="img" aria-label={`${label} : ${value == null ? 'aucune donnée' : `${value} %`}`}>
      <div className="pf-meter-track"><div className="pf-meter-fill" style={{ width: `${value ?? 0}%` }} /></div>
      <span>{value == null ? '—' : `${value} %`}</span>
    </div>
  );
}

/**
 * Barre de performance résumée d'un employé : niveau (Bon / Moyen / À suivre), taux de réponse,
 * et découpage des tâches (répondues, en attente, en retard, rejetées). Le niveau est écrit en
 * toutes lettres : la couleur n'est jamais le seul indice.
 */
export function PerfBar({ perf, name, compact = false }: { perf: PersonPerf | undefined; name: string; compact?: boolean }) {
  const b = perfBreakdown(perf);
  if (!perf || b.level === 'aucun') {
    return (
      <div className="emp-perfbar is-aucun" role="img" aria-label={`Performance de ${name} : aucune tâche assignée`}>
        <div className="emp-perfbar-head"><span>Performance</span><strong>Aucune tâche</strong></div>
        <div className="emp-perfbar-track" />
      </div>
    );
  }
  const pending = perf.pending - Math.min(perf.late, perf.pending);
  const parts = [
    `${perf.answered} répondue${perf.answered > 1 ? 's' : ''}`,
    pending > 0 ? `${pending} en attente` : '',
    perf.late > 0 ? `${perf.late} en retard` : '',
    perf.rejected > 0 ? `${perf.rejected} rejetée${perf.rejected > 1 ? 's' : ''}` : '',
  ].filter(Boolean);
  const label = `Performance de ${name} : ${b.label}, ${perf.responseRate} % de réponses sur ${perf.assigned} tâche${perf.assigned > 1 ? 's' : ''} (${parts.join(', ')}).`;
  return (
    <div className={`emp-perfbar is-${b.level} ${compact ? 'is-compact' : ''}`} role="img" aria-label={label} title={label}>
      <div className="emp-perfbar-head">
        <span>Performance</span>
        <strong><i className="emp-perfbar-dot" aria-hidden="true" />{b.label} · {perf.responseRate} %</strong>
      </div>
      <div className="emp-perfbar-track">
        {b.segments.answered > 0 && <span className="seg-answered" style={{ width: `${b.segments.answered}%` }} />}
        {b.segments.pending > 0 && <span className="seg-pending" style={{ width: `${b.segments.pending}%` }} />}
        {b.segments.late > 0 && <span className="seg-late" style={{ width: `${b.segments.late}%` }} />}
        {b.segments.rejected > 0 && <span className="seg-rejected" style={{ width: `${b.segments.rejected}%` }} />}
      </div>
      {!compact && <div className="emp-perfbar-foot">{parts.join(' · ')}</div>}
    </div>
  );
}

/** Barre d'évolution : taux de la période en cours, repère de la période précédente et écart en points. */
export function TrendMeter({ current, previous, delta, months, name }: { current: number | null; previous: number | null; delta: number | null; months: number; name: string }) {
  const tone = delta == null || Math.abs(delta) < 1 ? 'is-flat' : delta > 0 ? 'is-good' : 'is-bad';
  const trendText = delta == null
    ? (current == null ? 'aucune tâche sur la période' : 'pas de période précédente')
    : Math.abs(delta) < 1 ? 'stable' : `${delta > 0 ? '+' : '−'}${Math.abs(Math.round(delta))} pts`;
  const label = `Évolution du taux de réponse de ${name} sur ${months} mois : ${current == null ? 'aucune donnée' : `${current} %`}`
    + (previous != null ? `, contre ${previous} % la période précédente` : '') + ` (${trendText}).`;
  return (
    <div className={`emp-trend ${tone}`} role="img" aria-label={label}>
      <div className="emp-trend-head">
        <span>Évolution · {months} mois</span>
        <strong>
          {delta != null && Math.abs(delta) >= 1 && <FontAwesomeIcon icon={delta > 0 ? faArrowUp : faArrowDown} aria-hidden="true" />}
          {trendText}
        </strong>
      </div>
      <div className="emp-trend-track">
        <div className="emp-trend-fill" style={{ width: `${current ?? 0}%` }} />
        {previous != null && <div className="emp-trend-prev" style={{ left: `${previous}%` }} title={`Période précédente : ${previous} %`} />}
      </div>
      <div className="emp-trend-foot">
        <span>{current == null ? '—' : `${current} %`} de réponses</span>
        {previous != null && <span>avant : {previous} %</span>}
      </div>
    </div>
  );
}

/** Petite courbe de tendance pour les tuiles de chiffres clés. */
export function Sparkline({ values, color = SERIES.received }: { values: (number | null)[]; color?: string }) {
  const v = values.map((n) => n ?? 0);
  const max = Math.max(1, ...v);
  const W = 96, H = 28;
  const d = v.map((n, i) => `${i ? 'L' : 'M'}${(i / Math.max(1, v.length - 1)) * W},${H - 2 - (n / max) * (H - 4)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" className="pf-spark">
      <path d={d} fill="none" stroke={color} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
