const UA='ArtFeedPersonal/0.1 (personal learning app; node fetch)';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const qs=JSON.parse(require('fs').readFileSync(process.argv[2],'utf8'));
 for(const [host,q] of qs){
  for(let i=0;i<8;i++){
   const u=`https://${host}/w/api.php?`+new URLSearchParams({action:'query',format:'json',list:'search',srsearch:q,srnamespace:'6',srlimit:'6'});
   const t=await (await fetch(u,{headers:{'User-Agent':UA}})).text();
   if(t.startsWith('{')){const j=JSON.parse(t);console.log('##',host,q,'\n  '+j.query.search.map(s=>s.title).join('\n  '));break;}
   await sleep(15000);
  }
  await sleep(6000);
 }})();
