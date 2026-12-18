import React, { useEffect, useState } from 'react';
import type { Annotation } from '../types';

const pad = (n:number) => String(n).padStart(2,'0');
const maximum = 525600;

export function DurationPicker({value,onChange,dark=false}:{
  value:number; onChange:(minutes:number)=>void; dark?:boolean;
}) {
  const hours=Math.floor(value/60), minutes=value%60;
  const change=(amount:number)=>onChange(Math.max(1,Math.min(maximum,amount)));
  const field=(unit:string,n:number,step:number)=>(
    <div className="flex flex-col items-center">
      <button type="button" aria-label={'Ajouter une '+unit} disabled={value+step>maximum}
        onClick={()=>change(value+step)} className="w-full rounded hover:bg-indigo-400/20 disabled:opacity-30">▲</button>
      {step===60 ?
        <input type="number" aria-label="Heures ouvrables" min={0} max={8760} value={hours}
          className="w-16 rounded bg-transparent text-center font-mono text-lg font-bold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          onFocus={e=>e.target.select()} onChange={e=>change(Math.floor(Number(e.target.value))*60+minutes)}/> :
        <select aria-label="Minutes" value={n} disabled={hours===8760}
          className="w-14 rounded bg-transparent text-center font-mono text-lg font-bold"
          onChange={e=>change(hours*60+Number(e.target.value))}>
          {Array.from({length:60},(_,i)=><option className="bg-white text-slate-900" key={i} value={i} disabled={!hours&&!i}>{pad(i)}</option>)}
        </select>}
      <button type="button" aria-label={'Retirer une '+unit} disabled={value<=step}
        onClick={()=>change(value-step)} className="w-full rounded hover:bg-indigo-400/20 disabled:opacity-30">▼</button>
    </div>
  );
  return <div role="group" aria-label="Délai ouvrable" className={'flex items-center gap-2 rounded-xl border px-2 py-1 text-xs '+(dark?'border-slate-600 bg-slate-800 text-white':'mb-2 border-indigo-100 bg-indigo-50 text-indigo-950')}>
    <div>
      <strong className="block">Délai ouvrable</strong>
      <div className="mt-1 grid grid-cols-2 gap-1">
        {[30,60,240,480].map(m=><button type="button" key={m} aria-pressed={value===m}
          className={'rounded px-1 py-0.5 text-[11px] '+(value===m?'bg-indigo-600 text-white':'bg-indigo-400/15 hover:bg-indigo-400/30')}
          onClick={()=>change(m)}>{m<60?'30 min':m/60+' h'}</button>)}
      </div>
    </div>
    <div className="flex items-center gap-0.5">
      {field('heure',hours,60)}<span>h</span>{field('minute',minutes,1)}<span>min</span>
    </div>
  </div>;
}

export type AnnotationClock = {
  received:number;
  working:{now:number;until:number|null};
  steps:{id:string;statut:string;timing?:{remainingSeconds:number|null;allowedHours:number|null;deadline:string|null}}[];
};

export function remainingTime(clock:AnnotationClock,seconds:number,now:number) {
  const elapsed=Math.max(0,now-clock.received);
  const windowMs=Math.max(0,(clock.working.until??0)-clock.working.now);
  return {left:seconds-Math.floor(Math.min(elapsed,windowMs)/1000),paused:elapsed>=windowMs};
}

function digital(seconds:number){
  const n=Math.abs(seconds);
  return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(pad).join(':');
}

export function AnnotationTimer({note,clock}:{note:Annotation;clock?:AnnotationClock}) {
  const step=clock?.steps.find(s=>s.id===note.workflowEtapeId);
  const timing=step?.timing;
  const resolved=note.statut==='RESOLU';
  const finished=step?.statut==='TERMINE'||step?.statut==='ANNULE';
  const [now,setNow]=useState(Date.now);
  const live=!!clock && timing?.remainingSeconds!=null && !resolved && !finished;
  useEffect(()=>{
    setNow(Date.now());
    if(!live || !clock?.working.until)return;
    const interval=window.setInterval(()=>setNow(Date.now()),1000);
    return ()=>window.clearInterval(interval);
  },[live,clock]);
  const time=live && clock && timing?.remainingSeconds!=null ? remainingTime(clock,timing.remainingSeconds,now) : null;
  const total=Math.round((timing?.allowedHours??0)*3600);
  const percent=time&&total>0?Math.max(0,Math.min(100,time.left/total*100)):0;
  const late=!!time && time.left<0;
  const phase=step?.statut==='EN_VALIDATION'?'Validation':step?.statut==='A_CORRIGER'?'Correction':'Traitement';
  const color=late?'#be123c':time?.paused?'#64748b':percent<=20?'#b45309':'#4338ca';
  return <span className="my-2 block space-y-1.5 text-xs">
    <span className="flex flex-wrap items-center justify-between gap-1">
      <strong className={resolved?'text-emerald-700':'text-indigo-700'}>{resolved?'✓ Résolu':'Ouvert'}</strong>
      {time ? <span style={{color}}>{late?'En retard':phase}{time.paused?' · En pause':''}</span>
        : !resolved && step && <span>{finished?(step.statut==='TERMINE'?'Tâche terminée':'Tâche annulée'):'Décompte inactif'}</span>}
    </span>
    {time && total>0 && <>
      <span className="flex items-center justify-between font-semibold" style={{color}}>
        <span>{late?'Dépassement':'Temps restant'}</span>
        <span className="font-mono text-sm tabular-nums">{late?'+':''}{digital(time.left)}</span>
      </span>
      <span role="progressbar" aria-label="Temps ouvrable restant" aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={Math.round(percent)} aria-valuetext={late?'Délai dépassé':digital(time.left)}
        className="block h-2 overflow-hidden rounded-full bg-slate-200">
        <span className="block h-full rounded-full transition-all motion-reduce:transition-none" style={{width:percent+'%',backgroundColor:color}}/>
      </span>
      {timing?.deadline && <span className="block text-[11px] text-slate-600">Échéance · {new Date(timing.deadline).toLocaleString('fr-FR',{timeZone:'Africa/Kinshasa',dateStyle:'short',timeStyle:'short'})} · Kinshasa</span>}
    </>}
  </span>;
}
