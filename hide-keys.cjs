const fs=require('fs'),path=require('path');
const EXPR='(typeof globalThis!=="undefined"&&globalThis.TMDB_API_KEY)||""';
const KEYS={
 (typeof globalThis!=="undefined"&&globalThis.TMDB_API_KEY)||"":'tmdb',
 (typeof globalThis!=="undefined"&&globalThis.TMDB_API_KEY)||"":'tmdb',
 (typeof globalThis!=="undefined"&&globalThis.TMDB_API_KEY)||"":'tmdb',
 (typeof globalThis!=="undefined"&&globalThis.TMDB_API_KEY)||"":'tmdb',
 (typeof globalThis!=="undefined"&&globalThis.TMDB_API_KEY)||"":'tmdb',
};
const files=[];
(function w(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){
  const p=path.join(d,e.name).replace(/\\/g,'/');
  if(p.includes('/.git'))continue;
  if(e.isDirectory())w(p);
  else if(/\.(js|cjs|mjs)$/.test(e.name))files.push(p);
}})('.');
let changed=0,total=0;
for(const f of files){
  let s=fs.readFileSync(f,'utf8');
  const before=s;
  for(const k of Object.keys(KEYS)){
    if(!s.includes(k))continue;
    const n=(s.match(new RegExp(k,'g'))||[]).length;
    // Replace the literal (with either quote style) with host-provided expression
    s=s.split("'"+k+"'").join(EXPR);
    s=s.split('"'+k+'"').join(EXPR);
    if(s.includes(k)){ console.log('KALDI:',f,k); }
    else total+=n;
  }
  if(s!==before){fs.writeFileSync(f,s);changed++;}
}
console.log('degisen dosya:',changed,'| gizlenen anahtar gecisi:',total);
