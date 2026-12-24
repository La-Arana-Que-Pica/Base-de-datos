const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const deps = path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
const { chromium } = require(path.join(deps,'playwright'));
const sharp = require(path.join(deps,'sharp'));
const root = path.resolve(__dirname,'../..');
let browser;
test.before(async()=>{browser=await chromium.launch(process.env.LAQP_CHROMIUM?{executablePath:process.env.LAQP_CHROMIUM}:{channel:'msedge',headless:true});});
test.after(async()=>browser?.close());

test('conversión real en navegador: geometría, transparencia, EXIF y formatos',async()=>{
  const page=await browser.newPage();
  try {
    await page.route('**/*',route=>{
      if(route.request().url().includes('/js/avatar.mjs'))return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(root,'js/avatar.mjs'))});
      return route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'});
    });
    await page.goto('https://laqp.website/test');
    for(const [w,h,format] of [[6000,4000,'jpeg'],[80,50,'png'],[900,900,'webp'],[400,1200,'png'],[1200,400,'jpeg']]){
      const input=await sharp({create:{width:w,height:h,channels:4,background:{r:20,g:180,b:60,alpha:0.5}}}).toFormat(format).toBuffer();
      const result=await page.evaluate(async({bytes,format})=>{
        const {optimizeAvatar}=await import('/js/avatar.mjs');
        const blob=await optimizeAvatar(new File([Uint8Array.from(bytes)],'input.'+format,{type:'image/'+format}));
        return {type:blob.type,bytes:Array.from(new Uint8Array(await blob.arrayBuffer()))};
      },{bytes:[...input],format});
      assert.equal(result.type,'image/webp');
      const data=Buffer.from(result.bytes);const info=await sharp(data).metadata();
      assert.equal(info.width,Math.min(400,w,h));assert.equal(info.height,info.width);
      if(format==='png'){assert.equal(info.hasAlpha,true);const raw=await sharp(data).raw().toBuffer();assert.ok(raw[3]>110 && raw[3]<145);}
    }
    // Orientation 6 rotates clockwise. Raw left red/right blue becomes top red/bottom blue.
    const pixels=Buffer.alloc(120*80*3);
    for(let y=0;y<80;y++)for(let x=0;x<120;x++){const p=(y*120+x)*3;pixels[p]=x<60?255:0;pixels[p+2]=x<60?0:255;}
    const oriented=await sharp(pixels,{raw:{width:120,height:80,channels:3}}).jpeg().withMetadata({orientation:6}).toBuffer();
    const result=await page.evaluate(async bytes=>{
      const {optimizeAvatar}=await import('/js/avatar.mjs');
      return Array.from(new Uint8Array(await (await optimizeAvatar(new File([Uint8Array.from(bytes)],'exif.jpg',{type:'image/jpeg'}))).arrayBuffer()));
    },[...oriented]);
    const {data,info}=await sharp(Buffer.from(result)).raw().toBuffer({resolveWithObject:true});
    const top=(10*info.width+40)*info.channels,bottom=(70*info.width+40)*info.channels;
    assert.ok(data[top]>200 && data[top+2]<50);assert.ok(data[bottom]<50 && data[bottom+2]>200);
    assert.equal(await page.evaluate(async()=>{
      try{await (await import('/js/avatar.mjs')).optimizeAvatar(new File(['broken'],'bad.jpg',{type:'image/jpeg'}));return false;}catch{return true;}
    }),true);
  } finally {await page.close();}
});

test('menú, cuenta, comentarios, perfil público y Draft mantienen la misma URL',async()=>{
  const page=await browser.newPage();
  try {
    await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><header id="header"></header><div data-laqp-account-page></div>'}));
    await page.goto('https://laqp.website/test');
    const source=fs.readFileSync(path.join(root,'js/auth.js'),'utf8');
    const end=source.indexOf("  if (document.readyState === 'loading')");
    await page.addScriptTag({content:source.slice(0,end)+`
      window.__avatarTest={set(profile){state.profile=profile;state.session={user:{id:profile.id}};state.ready=true;},renderHeader,renderAccountPage,avatarDisplayUrl};
    })();`});
    const url='https://npyvbqzgcdoujfxefsdr.supabase.co/storage/v1/object/public/avatars/11111111-1111-4111-8111-111111111111/fixed.webp';
    const values=await page.evaluate(url=>{
      const t=window.__avatarTest;t.set({id:'11111111-1111-4111-8111-111111111111',username:'fixture',avatar_url:url});
      const urls=[];for(let i=0;i<20;i++){t.renderHeader();urls.push(document.querySelector('#header img').getAttribute('src'));}
      return urls;
    },url);
    assert.equal(values.length,20);assert.ok(values.every(x=>x===url));
    // Comentarios, perfiles y campana comparten la misma función.
    await page.addScriptTag({content:fs.readFileSync(path.join(root,'js/community.js'),'utf8')});
    const shared=await page.evaluate(url=>['',url,'/assets/avatars/avatar-3.svg','https://otro.test/x.webp'].map(value=>window.LAQPCommunity.avatarUrl(value)),url);
    assert.deepEqual(shared,['/assets/avatars/avatar-1.webp',url,'/assets/avatars/avatar-3.webp','/assets/avatars/avatar-1.webp']);
    const identity=await import(require('node:url').pathToFileURL(path.join(root,'draft/js/ecosystem/identity.js')));
    assert.equal(identity.profileAvatar({avatar_url:url}),url);
  }finally{await page.close();}
});

test('formulario real: seleccionar, subir, reemplazar por predeterminado y quitar foto',async()=>{
  const page=await browser.newPage();
  try {
    const picture=await sharp({create:{width:400,height:400,channels:4,background:'#34aaff'}}).webp().toBuffer();
    await page.route('**/*',r=>{
      const req=r.request();
      if(req.url().includes('/js/avatar.mjs'))return r.fulfill({contentType:'application/javascript',body:fs.readFileSync(path.join(root,'js/avatar.mjs'))});
      if(req.resourceType()==='image')return r.fulfill({contentType:'image/webp',body:picture});
      return r.fulfill({contentType:'text/html',body:'<!doctype html><header id="header"></header><div data-laqp-account-page></div>'});
    });
    await page.goto('https://laqp.website/test');
    await page.evaluate(()=>{
      const base='https://npyvbqzgcdoujfxefsdr.supabase.co',id='11111111-1111-4111-8111-111111111111';
      const prefix=base+'/storage/v1/object/public/avatars/';
      const profile={id,username:'fixture',avatar_url:prefix+id+'/old.webp'};
      const objects=new Set([id+'/old.webp']);
      window.__backend={profile,objects,uploads:[]};
      const settings={shared_sections:[],show_comments:true,friend_requests:'everyone',muted_notifications:[],username_changed_at:null};
      window.LAQP_SUPABASE={supabaseUrl:base,rpc:async name=>({data:name==='list_people'?[]:true}),auth:{getUserIdentities:async()=>({data:{identities:[]}})},
        from:table=>{
          let patch,expected=profile.avatar_url;
          const q={select(){return q},update(v){patch=v;return q},eq(k,v){if(k==='avatar_url')expected=v;return q},is(k,v){expected=v;return q},
            async single(){if(table==='account_settings')return {data:settings};if(patch){if(expected!==profile.avatar_url)return {error:new Error('conflict')};Object.assign(profile,patch);}return {data:{...profile}};},
            async maybeSingle(){return {data:table==='account_settings'?settings:null};}};return q;
        },functions:{async invoke(name,{body:blob}){
          const file=id+'/'+crypto.randomUUID()+'.webp',before=profile.avatar_url;
          objects.add(file);window.__backend.uploads.push({name,bytes:[...new Uint8Array(await blob.arrayBuffer())],type:blob.type});
          profile.avatar_url=prefix+file;if(before.startsWith(prefix))objects.delete(before.slice(prefix.length));
          return {data:{avatar_url:profile.avatar_url,cleanup_pending:false},error:null};
        }},storage:{from:()=>({
          async remove(names){for(const n of names){if(prefix+n===profile.avatar_url)throw Error('referenced');objects.delete(n);}return {data:names.map(name=>({name}))};}})}};
    });
    const source=fs.readFileSync(path.join(root,'js/auth.js'),'utf8');
    await page.addScriptTag({content:source.slice(0,source.indexOf("  if (document.readyState === 'loading')"))+`
      state.profile={...window.__backend.profile};state.session={user:{id:state.profile.id}};state.ready=true;renderHeader();renderAccountPage();
    })();`});
    await page.evaluate(()=>{location.hash='edit';});
    for(const name of ['community','public-profile','account-page'])await page.addScriptTag({content:fs.readFileSync(path.join(root,`js/${name}.js`),'utf8')});
    const right=await sharp({create:{width:800,height:900,channels:3,background:'#0000ff'}}).png().toBuffer();
    const input=await sharp({create:{width:1600,height:900,channels:3,background:'#ff0000'}})
      .composite([{input:right,left:800,top:0}]).png().toBuffer();
    async function upload(){
      await page.locator('[data-avatar-file-input]').setInputFiles({name:'wide.png',mimeType:'image/png',buffer:input});
      await page.locator('[data-crop-zoom]').fill('2');
      const horizontal=page.locator('[data-crop-x]');
      await horizontal.fill('0');
      const leftPixel=await page.locator('[data-avatar-crop-preview]').evaluate(canvas=>canvas.getContext('2d').getImageData(200,200,1,1).data[0]);
      assert.equal(leftPixel,255);
      await horizontal.fill('1');
      const preview=await page.locator('[data-avatar-crop-preview]').evaluate(async canvas=>{
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.82));
        return [...new Uint8Array(await blob.arrayBuffer())];
      });
      await page.locator('[data-avatar-upload-btn]').click();
      await page.waitForFunction(()=>window.__backend.profile.avatar_url.endsWith('.webp')&&!window.__backend.profile.avatar_url.endsWith('/old.webp'));
      await page.waitForFunction(()=>document.querySelector('[data-avatar-custom-message]')?.textContent==='Foto de perfil actualizada.');
      const uploaded=await page.evaluate(()=>window.__backend.uploads.at(-1).bytes);
      assert.deepEqual(uploaded,preview);
      const {data,info}=await sharp(Buffer.from(uploaded)).raw().toBuffer({resolveWithObject:true});
      assert.equal(info.width,400);
      assert.equal(info.height,400);
      assert.ok(data[0]<15 && data[2]>240);

    }
    await upload();
    let state=await page.evaluate(()=>({uploads:window.__backend.uploads,objects:[...window.__backend.objects],url:window.__backend.profile.avatar_url,heading:document.querySelector('#header img').src}));
    assert.equal(state.objects.length,1);assert.equal(state.url,state.heading);assert.equal(state.uploads[0].type,'image/webp');assert.equal(state.uploads[0].name,'avatar');
    await page.locator('[data-avatar-choice="/assets/avatars/avatar-2.svg"]').click();
    await page.locator('.laqp-profile-editor [type="submit"]').click();
    await page.waitForFunction(()=>document.querySelector('[data-profile-message]')?.textContent==='Perfil actualizado.');
    assert.equal(await page.evaluate(()=>window.__backend.objects.size),0);
    assert.equal(await page.locator('[data-custom-avatar-preview]').getAttribute('src'),'/assets/avatars/avatar-2.webp');
    await upload();
    page.once('dialog',d=>d.accept());await page.locator('[data-avatar-remove-btn]').click();
    await page.waitForFunction(()=>window.__backend.profile.avatar_url==='/assets/avatars/avatar-1.svg');
    assert.equal(await page.evaluate(()=>window.__backend.objects.size),0);
  }finally{await page.close();}
});
