import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createServer} from 'node:http';
import {createHandler} from '../../supabase/functions/football-rankings/handler.mjs';
export const ROOT=resolve(fileURLToPath(new URL('../..',import.meta.url)));
export async function database(){
 const modulePath=process.env.RANKINGS_PGLITE_PATH||resolve(ROOT,'../../LAqP-externo/Dependencias-de-pruebas/laqp-rankings/node_modules/@electric-sql/pglite/dist/index.js');
 const {PGlite}=await import(pathToFileURL(modulePath).href);
 const db=new PGlite();
 await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
 await db.exec(await readFile(resolve(ROOT,'supabase/rankings.sql'),'utf8'));
 await db.exec(await readFile(resolve(ROOT,'supabase/rankings-catalog.sql'),'utf8'));
 await db.exec(await readFile(resolve(ROOT,'supabase/rankings-games.sql'),'utf8'));
 return db;
}
export function rpcFor(db){
 // SQL identifiers are fixed; values always use query parameters.
 const calls={laqp_rankings_results:['',[]],laqp_rankings_gate:['$1::text',['p_bucket']],laqp_rankings_status:['$1::text',['p_hash']],laqp_rankings_vote:['$1::text,$2::smallint,$3::text[]',['p_hash','p_mode','p_choices']]};
 return async(name,args)=>{const call=calls[name];if(!call)throw Error('Unknown RPC');return (await db.query(`select public.${name}(${call[0]}) as result`,call[1].map(k=>args[k]))).rows[0].result;};
}
export async function localServer(db){
 await db.exec('set role service_role');const rpc=rpcFor(db);let base,handler;
 const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.css':'text/css','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
 const server=createServer(async(req,res)=>{
  try{
   const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
   if(pathname==='/__rankings'){
    const body=[];for await(const chunk of req){body.push(chunk);if(body.reduce((n,b)=>n+b.length,0)>9000){res.writeHead(413).end();return;}}
    const headers=new Headers();for(const [key,value] of Object.entries(req.headers))if(typeof value==='string')headers.set(key,value);
    const request=new Request(base+req.url,{method:req.method,headers,...(req.method==='POST'?{body:Buffer.concat(body)}:{})});
    const response=await handler(request);res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
   }
   if(pathname==='/js/football-rankings/config.js'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end("export default {enabled:true,localTest:true,endpoint:'/__rankings',publishableKey:''};");return;}
   const target=resolve(ROOT,'.'+(pathname==='/'?'/games/football-games-ranking/':pathname));
   if(!target.startsWith(ROOT+sep)||pathname.split('/').some(part=>part.startsWith('.'))||/^\/(supabase|Herramientas|Desarrollo)\//.test(pathname)){res.writeHead(403).end();return;}
   const file=(await stat(target)).isDirectory()?resolve(target,'index.html'):target;
   res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(await readFile(file));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 handler=createHandler({rpc,origins:[base],localTest:true,rateSecret:'isolated-tests-only-not-a-production-secret'});
 return {base,close:()=>new Promise(r=>server.close(r)),rpc};
}
