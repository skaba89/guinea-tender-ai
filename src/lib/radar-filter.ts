export type RadarItem={title:string;sourceId:string;externalReference:string;priority:string;score:number};
export function filterRadar<T extends RadarItem>(items:readonly T[],query:string,priority:string,source:string){
 const norm=(s:string)=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
 const words=norm(query.trim()).split(/\s+/).filter(Boolean);
 return items.filter(o=>(priority==='all'||o.priority===priority)&&(source==='all'||o.sourceId===source)&&words.every(w=>norm([o.title,o.sourceId,o.externalReference].join(' ')).includes(w)));
}
