import React,{useEffect,useState} from 'react';
import {getBaseUrl,getAuthToken} from '../../services/laravelApiService';
type Route={phase:string;proposal?:string;decision?:string;complement?:string;response?:string;directionName:string;minutes:number;choices?:{id:string;name:string;agents:{id:string;name:string}[]}[]};
export const phases:Record<string,string>={EXAMEN:'Examen préalable',DECISION:'Instruction du Directeur général',TRANSMISSION:'Transmission au secrétariat',COMPLEMENT:'Complément demandé'};
export function Cabinet({route,active,busy,act}:{route:Route;active:boolean;busy:boolean;act:(verb:string,fields:Record<string,unknown>)=>Promise<void>}){
 const [note,set]=useState(''),[direction,choose]=useState(''),[agent,select]=useState(''),[minutes,time]=useState('480');
 const phase=route.phase,decision=phase==='DECISION',send=phase==='TRANSMISSION';
 const submit=(verb:string)=>act(verb,{message:note.trim(),directionId:direction,recipientId:agent||null,minutes:Number(minutes)});
 const unit=route.choices?.find(v=>v.id===direction);
 return <div className="my-3 rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-slate-900">
 <strong>{phases[phase]}</strong>
 {route.complement&&<p>Complément demandé · {route.complement}</p>}
 {route.response&&<p>Retour du secrétariat · {route.response}</p>}
 {route.proposal&&<p>Proposition du cabinet · {route.proposal}</p>}
 {route.decision&&<p>Instruction du DG · {route.decision} · {route.directionName} · {route.minutes} min ouvrables</p>}
 {active&&<fieldset disabled={busy} className="mt-3 grid gap-3">
 {decision&&<><label>Direction destinataire<select className="block w-full rounded border bg-white p-2" value={direction} onChange={e=>{choose(e.target.value);select('')}}>
 <option value="">Choisir une direction</option>{route.choices?.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
 <label>Agent désigné<select className="block w-full rounded border bg-white p-2" value={agent} onChange={e=>select(e.target.value)}><option value="">Laisser le choix au secrétariat</option>{unit?.agents.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
 <label>Délai en minutes ouvrables <input type="number" min={1} max={525600} className="rounded border p-2" value={minutes} onChange={e=>time(e.target.value)}/></label></>}
 {!send&&<label>{decision?'Instruction définitive':phase==='EXAMEN'?'Proposition d’orientation ou motif du retour':'Complément apporté'}<textarea className="mt-1 block w-full rounded border bg-white p-2" rows={3} maxLength={4000} value={note} onChange={e=>set(e.target.value)}/></label>}
 <div className="workflow-step-actions">
 {phase==='EXAMEN'&&<><button type="button" disabled={!note.trim()} onClick={()=>submit('propose')}>Soumettre au DG</button><button type="button" disabled={!note.trim()} onClick={()=>submit('return')}>Retour au secrétariat DG</button></>}
 {phase==='COMPLEMENT'&&<button type="button" disabled={!note.trim()} onClick={()=>submit('resubmit')}>Renvoyer au Coordonnateur</button>}
 {decision&&<button type="button" disabled={!unit||!note.trim()||Number(minutes)<1} onClick={()=>submit('decide')}>Valider l’instruction et remettre au cabinet</button>}
 {send&&<button type="button" onClick={()=>submit('forward')}>Transmettre au secrétariat destinataire</button>}
 </div></fieldset>}
 </div>
}
type Receipt={id:string;title:string;reference:string;ready:boolean};
export function Receipts({id,revision}:{id:string;revision:string}){
 const [items,set]=useState<Receipt[]>([]),[error,report]=useState(''),[tick,reload]=useState(0);
 const url=getBaseUrl()+'/api/courriers/'+encodeURIComponent(id)+'/recus';
 const init=()=>({headers:{Authorization:'Bearer '+getAuthToken()}});
 useEffect(()=>{const controller=new AbortController();set([]);report('');
 fetch(url,{...init(),signal:controller.signal}).then(async res=>{if(!res.ok)throw Error();const json=await res.json();if(!controller.signal.aborted)set(json.data||[])}).catch(()=>{if(!controller.signal.aborted)report('Lecture des accusés indisponible.')});return()=>controller.abort()},[url,revision,tick]);
 async function open(item:Receipt){
  try{const r=await fetch(url+'/'+item.id,init());if(!r.ok||!r.headers.get('content-type')?.includes('application/pdf'))throw Error();
  const a=document.createElement('a');a.href=URL.createObjectURL(await r.blob());a.download=item.reference+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);if(!item.ready)reload(v=>v+1)
  }catch{report('PDF indisponible. Réessayez sans recréer le courrier.')}
 }
 if(!items.length&&!error)return null;
 return <div className="m-4 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900"><strong>Accusés et confirmations</strong>
 {items.map(r=><div key={r.id} className="mt-2 flex flex-wrap items-center justify-between gap-2"><span>{r.title} · {r.reference}</span><button type="button" onClick={()=>open(r)}>{r.ready?'Télécharger le PDF':'Générer et télécharger'}</button></div>)}
 {error&&<p role="alert">{error} <button onClick={()=>reload(v=>v+1)}>Réessayer</button></p>}</div>
}
