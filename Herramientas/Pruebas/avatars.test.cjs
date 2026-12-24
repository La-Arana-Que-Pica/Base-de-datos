const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const base = 'https://npyvbqzgcdoujfxefsdr.supabase.co';
const owner = '11111111-1111-4111-8111-111111111111';
const prefix = base + '/storage/v1/object/public/avatars/';
const old = prefix + owner + '/old.webp';
const tools = import(pathToFileURL(path.resolve(__dirname,'../../js/avatar.mjs')));

// La subida la hace la función de servidor (avatar-funcion.test.cjs): acá se prueba lo que hace el navegador.
function fixture(failure) {
  const state = { profile: {id:owner,avatar_url:old}, objects:new Set([old]), events:[], failure };
  const next = prefix + owner + '/33333333-3333-4333-8333-333333333333.webp';
  const client = {supabaseUrl:base,
    rpc:async()=>({data:state.failure==='guard-missing'?false:true}),
    functions:{async invoke(name,{body}){
      assert.equal(name,'avatar');assert.ok(body instanceof Blob);state.events.push('invoke');
      const reject=message=>({data:null,error:Object.assign(new Error('Edge Function returned a non-2xx status code'),{context:new Response(JSON.stringify({message}))})});
      if(state.failure==='limited')return reject('rate_limited');
      if(state.failure==='offline')return {data:null,error:new Error('Failed to send a request to the Edge Function')};
      if(state.failure!=='other-tab')state.profile.avatar_url=next;
      return {data:{avatar_url:next,cleanup_pending:state.failure==='pending'},error:null};
    }},
    from:()=>{
      let patch, expected;
      const q = {select(){return q},update(v){patch=v;return q},eq(k,v){if(k==='avatar_url')expected=v;return q},is(k,v){expected=v;return q},
        async single(){
          if(patch){
            if(expected!==state.profile.avatar_url)return {error:new Error('conflict')};
            Object.assign(state.profile,patch);state.events.push('commit');
          }
          return {data:{...state.profile}};
        }};return q;
    },
    storage:{from:()=>({
      upload(){throw new Error('el navegador no sube archivos');},
      async remove(paths){
        if(state.failure==='delete')return {error:new Error('delete failed')};
        const data=[];
        for(const p of paths){
          assert.notEqual(prefix+p,state.profile.avatar_url,'never delete a referenced avatar');
          state.objects.delete(prefix+p);state.events.push('delete');data.push({name:p});
        }
        return {data};
      }})}
  };
  return {client,state,next};
}

test('la foto se cambia sólo mediante la función de servidor',async()=>{
  const {client,state,next}=fixture();const result=await (await tools).uploadAvatar(client,owner,new Blob(['webp']));
  assert.equal(result.profile.avatar_url,next);assert.equal(result.cleanupPending,false);assert.deepEqual(state.events,['invoke']);
  const pending=fixture('pending');assert.equal((await (await tools).uploadAvatar(pending.client,owner,new Blob(['x']))).cleanupPending,true);
});
for(const [fail,message] of [['limited',/rate limit/],['offline',/fetch|request/i],['other-tab',/otra ventana/]])test('error del servidor o de conexión: '+fail,async()=>{
  const {client,state}=fixture(fail);await assert.rejects((await tools).uploadAvatar(client,owner,new Blob(['x'])),message);
  assert.equal(state.profile.avatar_url,old);
});
test('volver a un avatar predeterminado borra la foto después de guardar',async()=>{
  const {client,state}=fixture();await (await tools).updateProfileAvatar(client,owner,old,{avatar_url:'/assets/avatars/avatar-1.svg'});
  assert.equal(state.objects.size,0);assert.deepEqual(state.events,['commit','delete']);
});
test('formulario obsoleto no pisa el cambio de otra pestaña',async()=>{
  const {client,state}=fixture();state.profile.avatar_url='/assets/avatars/avatar-2.svg';
  await assert.rejects((await tools).updateProfileAvatar(client,owner,old,{avatar_url:'/assets/avatars/avatar-1.svg'}));
  assert.equal(state.profile.avatar_url,'/assets/avatars/avatar-2.svg');assert.equal(state.objects.size,1);
});
for(const fail of ['delete','guard-missing'])test('limpieza pendiente segura: '+fail,async()=>{
  const {client,state}=fixture(fail);const result=await (await tools).updateProfileAvatar(client,owner,old,{avatar_url:'/assets/avatars/avatar-1.svg'});
  assert.equal(result.cleanupPending,true);assert.equal(state.objects.size,1);
});
test('avatares externos, predeterminados y ajenos nunca se borran',async()=>{
  const {client,state}=fixture();const t=await tools;
  for(const url of ['https://lh3.googleusercontent.com/photo','/assets/avatars/avatar-1.svg',prefix+'22222222-2222-4222-8222-222222222222/photo.webp'])
    await t.cleanupAvatar(client,owner,url);
  assert.deepEqual(state.events,[]);
  await t.updateProfileAvatar(client,owner,old,{avatar_url:'https://lh3.googleusercontent.com/fixture'});
  assert.equal(state.objects.size,0); // Production keeps its existing Google OAuth restriction.
});
