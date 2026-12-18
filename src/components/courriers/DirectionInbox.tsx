import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {getAuthToken,getBaseUrl} from '../../services/laravelApiService';
import CourrierWorkflowPanel from './CourrierWorkflowPanel';
type Entry={id:string;courrierId:string;numero:string;etape:string;action:string};
export default function DirectionInbox(){
 const [items,setItems]=useState<Entry[]>([]),[selected,select]=useState(''),[error,report]=useState(false);
 const [version,reload]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  let loading=false;
  const refresh=async()=>{
   if(loading||document.hidden||!getAuthToken())return;
   loading=true;
   try{
    const response=await fetch(getBaseUrl()+'/api/workflow-inbox',{headers:{Authorization:'Bearer '+getAuthToken()},signal:controller.signal});
    if(!response.ok)throw Error();
    const json=await response.json();
    if(!controller.signal.aborted){setItems(json.data);report(false);}
   }catch{if(!controller.signal.aborted)report(true)}finally{loading=false}
  };
  void refresh();const timer=setInterval(refresh,30000);
  return ()=>{controller.abort();clearInterval(timer)};
 },[version]);
 if(!items.length&&!selected&&!error)return null;
 return <section aria-label="Courriers à suivre" className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-sm">
  <div className="flex flex-wrap items-center justify-between gap-3">
   <h2 className="font-bold text-lg">Courriers à suivre <span className="text-indigo-700">{items.length}</span></h2>
   <button className="text-sm font-medium text-indigo-700" onClick={()=>reload(v=>v+1)}>Actualiser</button>
  </div>
  {error&&<p role="alert">Impossible d’actualiser le circuit. Réessayez dans quelques instants.</p>}
  <ul className="mt-2 max-h-72 divide-y overflow-auto">{items.map(item=><li key={item.id}>
   <button type="button" aria-expanded={selected===item.courrierId} onClick={()=>select(selected===item.courrierId?'':item.courrierId)} className="flex w-full flex-wrap items-center gap-3 py-3 text-left hover:bg-slate-50">
    <strong className="text-sm">{item.numero}</strong><span className="flex-1 text-sm">{item.etape}</span>
    <span className="rounded-full bg-indigo-50 px-3 py-1 text-sm font-semibold text-indigo-800">{item.action}</span>
   </button>
  </li>)}</ul>
  {selected&&<div className="mt-3 border-t pt-3">
   <div className="mb-3 flex justify-between"><Link className="text-indigo-700 underline" to={'/courriers/'+encodeURIComponent(selected)+'/previsualisation?suivi=1'}>Visualiser le courrier</Link>
    <button onClick={()=>select('')}>Fermer le suivi</button></div>
   <CourrierWorkflowPanel key={selected} courrierId={selected} onChanged={()=>reload(v=>v+1)}/>
  </div>}
 </section>;
}
