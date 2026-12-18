const fs=require('fs'),vm=require('vm');
const m=JSON.parse(fs.readFileSync('manifest.json','utf8'));
const changed=new Set(fs.readFileSync(process.argv[2],'utf8').split(/\r?\n/).filter(Boolean));
const reqStub=(n)=>{if(/cheerio/.test(n))return function(){return{load:()=>({})}};return{};};
let ok=0,fail=0;
for(const s of m.scrapers){
  if(!changed.has(s.filename))continue;
  const code=fs.readFileSync(s.filename,'utf8');
  const sb={console:{log(){},error(){},warn(){}},module:{exports:{}},exports:{},Promise,setTimeout,clearTimeout,TextDecoder,TextEncoder,URL,URLSearchParams,AbortController,fetch:async()=>({ok:true,status:200,text:async()=>'',json:async()=>({})}),Buffer,crypto,require:reqStub,TMDB_API_KEY:'hostkey'};
  sb.globalThis=sb;sb.global=sb;sb.window=sb;
  try{vm.createContext(sb);vm.runInContext(code,sb,{filename:s.filename,timeout:8000});
    const ex=sb.module.exports||{};
    if(typeof ex.getStreams!=='function')throw new Error('no getStreams | keys='+Object.keys(ex).join(','));
    ok++;
  }catch(e){fail++;console.log('  FAIL',s.id,'::',(e.message||e).slice(0,90));}
}
console.log('yuklenen:',ok,'| hata:',fail);
