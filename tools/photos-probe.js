const fs=require('fs');const UA='ArtFeedPersonal/0.1 (personal learning app; node fetch)';
const q=`SELECT ?i ?title ?n ?img ?ty WHERE {
  ?a schema:isPartOf <https://ru.wikipedia.org/>; schema:about ?i; schema:name ?title.
  ?i wdt:P31 ?ty. ?ty wdt:P279* wd:Q125191.
  ?i wikibase:sitelinks ?n.
  OPTIONAL { ?i wdt:P18 ?img }
}`;
(async()=>{const r=await fetch('https://query.wikidata.org/sparql',{method:'POST',headers:{'User-Agent':UA,'Accept':'application/sparql-results+json','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({query:q})});
const t=await r.text();if(!t.startsWith('{')){console.log(r.status,t.slice(0,300));return}
const b=JSON.parse(t).results.bindings;const m=new Map();for(const x of b){const id=x.i.value.split('/').pop();if(!m.has(id))m.set(id,{id,t:x.title.value,n:+x.n.value,img:!!x.img})}
const a=[...m.values()].sort((x,y)=>y.n-x.n);fs.writeFileSync(__dirname+'/photo-probe.json',JSON.stringify(a,null,0));
console.log(a.length,'with img',a.filter(x=>x.img).length);console.log(a.slice(0,80).map(x=>x.n+(x.img?'':'*')+' '+x.t).join('\n'))})();
