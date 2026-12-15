const UA='ArtFeedPersonal/0.1 (personal learning app; node fetch)';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function q(lang,p){const u=`https://${lang}.wikipedia.org/w/api.php?`+new URLSearchParams({format:'json',formatversion:'2',...p});
 for(let i=0;i<6;i++){const t=await (await fetch(u,{headers:{'User-Agent':UA}})).text(); if(t.startsWith('{'))return JSON.parse(t); await sleep(8000);} }
const C=JSON.parse(require('fs').readFileSync(process.argv[2],'utf8'));
(async()=>{for(const [id,lang,title] of C){
 const j=await q(lang,{action:'query',titles:title,redirects:'1',prop:'pageimages|images',piprop:'name|thumbnail',pithumbsize:'1280',pilicense:'any',imlimit:'40'});
 const p=j.query.pages[0];
 console.log(`## ${id} ${lang}:${title} -> ${p.missing?'MISSING':(p.pageimage||'noimg')} ${p.thumbnail?p.thumbnail.width+'x'+p.thumbnail.height:''}`);
 if(!p.missing&&p.images)console.log('   '+p.images.map(i=>i.title).filter(t=>!/\.svg$/i.test(t)).slice(0,12).join(' | '));
 await sleep(1500);}})();
