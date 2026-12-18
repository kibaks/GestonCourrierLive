// Ordre de lecture des sous-unités : directions, directions provinciales, puis divisions, services…
type Unit={type:string;label:string};
const TYPE_ORDER=['direction_generale','direction','division','service','sous-service','bureau','cellule'];
const unitRank=(n:Unit)=>{const t=TYPE_ORDER.indexOf(n.type);return (t<0?TYPE_ORDER.length:t)*2+(n.type==='direction'&&/provinciale/i.test(n.label)?1:0);};
/** Tri stable : à rang égal, l'ordre configuré est conservé. */
export const sortUnits=<T extends Unit>(items:T[]):T[]=>[...items].sort((a,b)=>unitRank(a)-unitRank(b));

const GROUP_TITLES:Record<string,string>={direction_generale:'Gouvernance',direction:'Directions',provinciale:'Directions provinciales',division:'Divisions',service:'Services','sous-service':'Sous-services',bureau:'Bureaux',cellule:'Cellules'};
/** Sous-unités regroupées par catégorie (dans l'ordre de lecture), pour des sections titrées. */
export function groupUnits<T extends Unit>(items:T[]):{key:string;title:string;items:T[]}[]{
 const groups=new Map<string,T[]>();
 for(const item of sortUnits(items)){const key=item.type==='direction'&&/provinciale/i.test(item.label)?'provinciale':item.type;groups.set(key,[...(groups.get(key)||[]),item]);}
 return [...groups.entries()].map(([key,list])=>({key,title:GROUP_TITLES[key]||key,items:list}));
}
