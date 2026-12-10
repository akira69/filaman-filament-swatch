import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {before,after,test} from 'node:test';
import puppeteer from 'puppeteer';
const releaseNotes=JSON.parse(await readFile(new URL('../src/filaman/release-notes.json',import.meta.url),'utf8'));
const releaseDate=new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(releaseNotes.date));
const origin='https://swatch.test',base='/plugins/filament-swatch/';
const fixture=JSON.parse(await readFile(new URL('./fixtures/filaman/contracts.json',import.meta.url),'utf8'));
const themes=await readFile(new URL('./fixtures/filaman/themes.css',import.meta.url),'utf8');
let browser;before(async()=>{browser=await puppeteer.launch({headless:true,ignoreDefaultArgs:['--hide-scrollbars'],args:process.env.CI?['--no-sandbox']:[]});});after(async()=>await browser?.close());
async function open(options={}){
 const context=await browser.createBrowserContext();const page=await context.newPage();await page.setViewport(options.mobileHost?{width:390,height:844}:{width:1400,height:900});
 const requests=[],errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.evaluateOnNewDocument(()=>{localStorage.setItem('spoolman-url','/old-server');localStorage.setItem('locale','de');});
 await page.setRequestInterception(true);
 page.on('request',async request=>{
  const u=new URL(request.url());requests.push(u.href);const respond=(value,status=200)=>request.respond({status,contentType:'application/json',body:JSON.stringify(value)});
  if(u.origin!==origin){if(process.env.CAPTURE_SWATCH && /(?:iconify\.design|googleapis\.com|gstatic\.com)$/.test(u.hostname))return request.continue();return respond([]);}
  if(options.failNativeFilters && u.pathname===base+'filaman-native/color-search.js')return respond({},404);
  if(options.nativeEditor && u.pathname==='/filaments/colors/')return request.respond({contentType:'text/html',body:`<button id="btn-new">New</button><dialog id="modal-container"><form id="modal-form" data-dirty="false"><input id="color-name"><button type="button">Cancel</button></form></dialog><script>document.querySelector('#btn-new').onclick=()=>document.querySelector('dialog').showModal();document.querySelector('button[type=button]').onclick=()=>document.querySelector('dialog').close();</script>`});
  if(u.pathname==='/shell')return request.respond({contentType:'text/html',body:`<html lang="en" data-theme="brand"><head><style>${themes}</style></head><body style="margin:0">${options.mobileHost?'<button id="sidebar-toggle" style="position:fixed;left:7px;top:13px;width:40px;height:40px;z-index:50">Menu</button>':''}<iframe style="width:100%;height:100vh;border:0" src="${base}app/swatch?filaman_hosted=1&filaman_hosted_config=${base}hosted-config&mode=catalog"></iframe></body></html>`});
  if(u.pathname===base+'hosted-config')return respond(options.badConfig?{}:{contract_version:2,mode:'hosted',app_key:'filaman',api_base_path:'/api/v1',app_base_path:base.slice(0,-1)},options.configStatus||200);
  if(u.pathname==='/plugin-fonts.css')return request.respond({contentType:'text/css',body:''});
  if(['/color-harmonies.js','/color-harmonies.css'].includes(u.pathname)){
   if(!options.sharedHarmony)return respond({},404);
   return request.respond({contentType:u.pathname.endsWith('.js')?'application/javascript':'text/css',
    body:await readFile(process.env.SHARED_HARMONY_DIR+u.pathname,'utf8')});
  }
  if(u.pathname==='/login')return request.respond({contentType:'text/html',body:'<h1>Sign in</h1>'});
  if(u.pathname==='/api/v1/me')return respond({id:options.userId??1,language:options.language||'en'},options.expireSettings?401:options.failSettings?503:200);
  if(u.pathname==='/api/v1/app-settings/public-info'){
   if(options.currencyGate)await options.currencyGate;
   return respond({currency:options.currency||'EUR'},options.currencyFailed?503:200);
  }
  if(u.pathname.startsWith('/api/v1/')){
   if(options.catalogColors && u.pathname==='/api/v1/colors/discovery/snapshot'){
    return respond({items:options.catalogColors.map(([name, hex_code],i)=>({id:i+1,name,hex_code,usage_count:0}))});
   }
   if(options.catalogSnapshot && u.pathname==='/api/v1/colors/discovery/snapshot'){
    const etag = `"catalog-${options.catalogSnapshot}"`;
    if (options.denyCatalog) return respond({},403);
    if (request.headers()['if-none-match'] === etag) return request.respond({status:304,headers:{etag}});
    const items=Object.values(fixture['/api/v1/colors']).flatMap(page=>page.items);
    return request.respond({contentType:'application/json',headers:{etag},body:JSON.stringify({items:options.catalogSnapshot === 1 ? items : items.slice(1)})});
   }
   if(options.switchDuringCatalog && u.pathname==='/api/v1/colors') {
    options.switchDuringCatalog=false;
    options.userId=2;
   }
   if(options.inventoryGate && u.pathname==='/api/v1/filaments')await options.inventoryGate;
   if(options.denyCatalog && u.pathname==='/api/v1/colors')return respond({},403);
   if(options.denyInventory && u.pathname==='/api/v1/filaments'){
    if(options.failProfileAfterDenial)options.failSettings=true;
    return respond({},403);
   }
   if(u.pathname.includes('/manufacturers/'))return request.respond({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="red"/></svg>'});
   if(options.largeCatalog && u.pathname==='/api/v1/colors'){
    const page=Number(u.searchParams.get('page')||1),size=Number(u.searchParams.get('page_size')||200),total=1392;
    return respond({items:Array.from({length:Math.max(0,Math.min(size,total-(page-1)*size))},(_,i)=>({id:10000+(page-1)*size+i,name:`Catalog ${(page-1)*size+i}`,hex_code:'#00AE42',usage_count:0})),page,page_size:size,total});
   }
   const value=fixture[u.pathname];if(value){const page=structuredClone(Array.isArray(value)?value:value[u.searchParams.get('page')||'1']);if(u.pathname==='/api/v1/filaments'&&(options.detailMetrics||options.gradient))for(const item of page.items)if(item.id===17){
    if(options.detailMetrics)Object.assign(item,{raw_material_weight_g:1000,price:8,density_g_cm3:1.06,diameter_mm:1.75});
    if(options.gradient)Object.assign(item,{multi_color_style:'gradient',colors:['#FF0000AA','#BB00B8AA','#006A3FAA','#0000FFAA'].map((hex_code,index)=>({position:index+1,color_id:index+1,color:{hex_code}}))});
   }
   if(options.splitSpools && u.pathname==='/api/v1/spools')return respond({items:[{id:100,filament_id:17,status_id:2,location_id:1},{id:101,filament_id:17,status_id:1,location_id:null}],page:1,page_size:200,total:2});
   if(options.countSorting && u.pathname==='/api/v1/spools')return respond({items:[...Array.from({length:2},(_,i)=>({id:100+i,filament_id:17,status_id:1,location_id:null})),...Array.from({length:10},(_,i)=>({id:200+i,filament_id:18,status_id:1,location_id:null}))],page:1,page_size:200,total:12});
   if(options.spoolGroups && u.pathname==='/api/v1/spools'){
    const spool=(id,weight,percent,status_id=1,location_id=null)=>({id,filament_id:17,status_id,location_id,
     metrics:{remaining_percent:percent,effective_remaining_weight_g:weight}});
    const items=[spool(17,1000,100,1,1),spool(20,707,70.7),spool(18,1000,100),
     spool(19,1000,100),spool(21,750,100),spool(22,1000,100,2),spool(23,null,null)];
    return respond({items,page:1,page_size:200,total:items.length});
   }return respond(page);}
   return respond({},404);
  }
  if(u.pathname==='/reel-flange.webp'&&process.env.SHARED_REEL_FILE)return request.respond({contentType:'image/webp',body:await readFile(join(dirname(process.env.SHARED_REEL_FILE),'reel-flange.webp'))});
  if(u.pathname==='/real-spool-reel.js'&&process.env.SHARED_REEL_FILE)return request.respond({contentType:'application/javascript',body:await readFile(process.env.SHARED_REEL_FILE,'utf8')});
  if(u.pathname==='/spool-reel.js'&&process.env.SHARED_REEL_FILE)return request.respond({contentType:'application/javascript',body:"import{renderSpoolReel as real}from'/real-spool-reel.js';export function renderSpoolReel(...args){window.__reelCalls??=[];window.__reelCalls.push(args);return real(...args)}"});
  if(u.pathname==='/spool-reel.js')return request.respond({contentType:'application/javascript',body:'export function renderSpoolReel(f,c,s,o){window.__reelCalls??=[];window.__reelCalls.push([f,c,s,o]);return `<svg id="reel" viewBox="0 0 100 100"><rect width="100" height="100" fill="red"/></svg>`}'});
  const path=u.pathname.slice(base.length);let body;try{body=await readFile(new URL((process.env.SWATCH_DIST || '../dist/')+path,import.meta.url));}catch{body=await readFile(new URL((process.env.SWATCH_DIST || '../dist/')+'index.html',import.meta.url));}
  await request.respond({contentType:({js:'application/javascript',css:'text/css',svg:'image/svg+xml'})[path.split('.').pop()]||'text/html',body});
 });
 await page.goto(options.parent?`${origin}/shell`:`${origin}${base}${options.path || 'app/swatch'}?filaman_hosted=1&filaman_hosted_config=${encodeURIComponent(base+'hosted-config')}${options.query||''}`,{waitUntil:options.waitUntil||'networkidle0'});
 return {page,requests,errors,close:()=>context.close()};
}
async function click(page,label){await page.waitForFunction(label=>[...document.querySelectorAll('button')].some(e=>e.textContent.trim()===label),{timeout:5000},label);assert.ok(await page.evaluate(label=>{const e=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===label);e?.click();return !!e;},label),`missing button ${label}`);}
async function typeSearch(scope,text,replace=false){
 await scope.waitForSelector('[data-color-search]:not(:disabled)');
 await scope.click('[data-color-search]');await scope.waitForSelector('#color-search-input',{visible:true});
 if(replace)await scope.$eval('#color-search-input',(input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));},text);
 else await scope.type('#color-search-input',text);
 await scope.click('.swatch-color-sidebar header button');await scope.waitForSelector('.swatch-color-sidebar',{hidden:true});
}
test('About and What’s New link the FilaMan fork and credit the original project',async()=>{
 const {page,close}=await open();try{
  await page.emulateTimezone('America/Chicago');
  await page.click('button[aria-label="About FilaMan Swatch"]');
  await page.waitForSelector('[data-slot="dialog-content"]');
  const links=await page.$$eval('[data-slot="dialog-content"] a',nodes=>nodes.map(a=>[a.textContent.trim(),a.href]));
  assert.deepEqual(links,[
   ['akira69/filaman-filament-swatch','https://github.com/akira69/filaman-filament-swatch'],
   ['Disane87/spoolman-filament-swatch','https://github.com/Disane87/spoolman-filament-swatch'],
   ['MIT','https://github.com/Disane87/spoolman-filament-swatch/blob/935d3496df98faaec18e38aa4eba18c43d246c2f/LICENSE'],
   ['Report an issue','https://github.com/akira69/filaman-filament-swatch/issues'],
  ]);
  assert.match(await page.$eval('[data-slot="dialog-content"]',e=>e.textContent),/Original design by Disane87/);
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-slot="dialog-content"]',{hidden:true});
  await page.click('button[aria-label="What\'s New"]');
  await page.waitForSelector('[data-slot="dialog-content"]');
  const whatsNew=await page.$eval('[data-slot="dialog-content"]',e=>e.textContent);
  const published=whatsNew.includes(`Released ${releaseDate}`);
  if(!published)assert.ok(whatsNew.includes(`Preview build · ${releaseDate}`));
  const project='https://github.com/akira69/filaman-filament-swatch';
  assert.equal(await page.$eval('[data-slot="dialog-content"] a',a=>a.href),published?`${project}/releases/tag/filaman-v${releaseNotes.version}`:project);
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-slot="dialog-content"]',{hidden:true});
  await page.setViewport({width:320,height:680});
  await page.click('button[aria-label="Menu"]');
  await click(page,'About FilaMan Swatch');
  assert.ok(await page.$eval('[data-slot="dialog-content"]',e=>e.scrollWidth<=e.clientWidth));
 }finally{await close();}
});
test('native inventory, search, header filters, catalog and navigation',async()=>{
 const {page,requests,errors,close}=await open();try{
 await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===3);
 if(process.env.CAPTURE_SWATCH)await page.screenshot({path:process.env.CAPTURE_SWATCH+'/inventory.png',fullPage:true});
 await typeSearch(page,'Blue');await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===1);
 await page.reload({waitUntil:'networkidle0'});assert.equal((new URL(page.url()).searchParams.get('q')??''),'Blue');
 await typeSearch(page,'',true);
 await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===3);
 await page.waitForSelector('.col-material .fm-header-filter-trigger');await page.click('.col-material .fm-header-filter-trigger');await page.waitForSelector('[data-value="PETG"]');await page.click('[data-value="PETG"]');await page.click('.fm-header-filter-panel.open .fm-btn-primary');
 await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===1);
 await page.click('[data-clear-filters]');await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===3);
 await click(page,'Color Library');await page.waitForFunction(()=>document.body.innerText.includes('Transparent'));
 if(process.env.CAPTURE_SWATCH)await page.screenshot({path:process.env.CAPTURE_SWATCH+'/catalog.png',fullPage:true});
 assert.equal(await page.$('.card-sub'),null);assert.equal(new URL(page.url()).searchParams.get('mode'),'catalog');
 await page.reload({waitUntil:'networkidle0'});assert.equal(await page.$$eval('.card-name',x=>x.length),3);
 assert.ok(requests.every(u=>!u.includes('/spoolman/')&&!u.includes('/old-server/')&&!u.includes('statistics.disane')));
 assert.deepEqual(errors,[]);
 }finally{await close();}
});
for(const language of ['en','de','fr'])test(`${language}: profile wins over launch preference; presentation has no selector`,async()=>{
 const {page,errors,close}=await open({language});try{
 assert.equal(await page.$eval('html',e=>e.lang),language);assert.equal(await page.$$('nav [role=combobox]').then(x=>x.length),0);
 assert.equal(await page.$('button[aria-label="Spoolman URL"]'),null);
 await page.setViewport({width:390,height:844});assert.ok(await page.$eval('body',e=>e.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
 }finally{await close();}
});
test('inventory forbidden still permits catalog discovery',async()=>{
 const {page,close}=await open({denyInventory:true});try{assert.match(await page.$eval('#discovery-panel',e=>e.innerText),/permission to view inventory/);await click(page,'Browse color library');await page.waitForFunction(()=>document.body.innerText.includes('Transparent'));}finally{await close();}
});
test('native logo and linked spool use shared reel without losing alpha zero',async()=>{
 const {page,errors,close}=await open();try{
 const card='[id="board-card-filament:17"]';
 for (const width of [1400, 390]) {
  await page.setViewport({width, height: 900});
  const [logo, vendor, material] = await page.$$eval(`${card} :is(.vendor-logo,.vendor-identity > span)`,
   nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
  assert.equal(material.bottom, vendor.bottom);
  assert.ok(material.left >= vendor.right);
  assert.ok(Math.abs((logo.top + logo.height / 2) - (vendor.top + vendor.height / 2)) < 1);
  if (process.env.CAPTURE_SWATCH) await (await page.$(card)).screenshot({path: `${process.env.CAPTURE_SWATCH}/manufacturer-material-${width}.png`});
 }
 await page.setViewport({width: 1400, height: 900});
 await page.$eval('[id="board-card-filament:17"]',e=>e.click());await page.waitForSelector('.detail-panel',{timeout:3000}).catch(e=>{throw new Error(`${e.message}: ${errors.join('; ')}`)});
 assert.equal(await page.$eval('.detail-panel img',e=>new URL(e.src).pathname),'/api/v1/manufacturers/1/logo');
 assert.equal(await page.$eval('.spool-id',e=>e.getAttribute('href')),'/spools/17');assert.equal(await page.$eval('.spool-id',e=>e.target),'_top');
 await page.waitForFunction(()=>window.__reelCalls?.length>0);const calls=await page.evaluate(()=>window.__reelCalls);assert.deepEqual(calls[0],[0,['#FF000000','#FF000088'],'striped',{view:'quarter'}]);
 if(process.env.CAPTURE_SWATCH)await page.screenshot({path:process.env.CAPTURE_SWATCH+'/detail.png',fullPage:true});
 const layout=await page.evaluate(()=>{const item=document.querySelector('.spool-item').getBoundingClientRect(),reel=document.querySelector('.corner-reel')?.getBoundingClientRect(),logo=document.querySelector('.detail-header img').getBoundingClientRect();return {item:{right:item.right,bottom:item.bottom,height:item.height},reel:reel&&{right:reel.right,bottom:reel.bottom,width:reel.width},logoWidth:logo.width};});
 assert.ok(layout.reel,'native corner reel');assert.ok(Math.abs(layout.item.right-layout.reel.right-1)<1);assert.ok(Math.abs(layout.item.bottom-layout.reel.bottom-1)<1);assert.ok(layout.reel.width>=110);assert.ok(layout.item.height<=120);assert.ok(layout.logoWidth>=90);
 assert.match(await page.$eval('.detail-panel',e=>e.innerText),/0 g/);assert.deepEqual(errors,[]);
 }finally{await close();}
});
test('equal-weight full spools share a card and keep their individual links',async()=>{
 const {page,close}=await open({spoolGroups:true});try{
  await page.$eval('[id="board-card-filament:17"] .card-name',e=>e.click());
  await page.waitForSelector('.spool-item');
  const cards=await page.$$eval('.spool-item',nodes=>nodes.map(node=>({
   links:[...node.querySelectorAll('a')].map(link=>link.getAttribute('href')),
   text:node.innerText,
  })));
  assert.deepEqual(cards.map(card=>card.links),[[17,18,19],[20],[21],[22],[23]].map(ids=>ids.map(id=>`/spools/${id}`)));
  assert.match(cards[0].text,/1,000 g remaining each/);
  assert.match(cards[0].text,/Shelf/);
  assert.match(cards[1].text,/707 g remaining/);
  assert.match(cards[3].text,/Archived/);
  assert.match(cards[4].text,/Unknown remaining amount/);
  await page.waitForFunction(()=>document.querySelectorAll('.spool-item:first-child .corner-reel').length===1);
 }finally{await close();}
});
test('invalid config fails closed without inventory requests',async()=>{
 const {page,requests,close}=await open({badConfig:true});try{assert.ok(await page.$('[role=alert]'));assert.equal(requests.some(u=>u.includes('/api/v1/filaments')),false);}finally{await close();}
});

test('router history restores destination filters and catalog survives reload',async()=>{
 const {page,close}=await open();try{
 await click(page,'Color Library');await typeSearch(page,'Transparent');
 await click(page,'Inventory');await typeSearch(page,'Blue');
 await page.goBack();await page.waitForFunction(()=>new URL(location.href).searchParams.get('q')==='Transparent');
 await page.goBack();await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===3);assert.equal((new URL(page.url()).searchParams.get('q')??''),'');
 await click(page,'Color Library');await page.reload({waitUntil:'networkidle0'});assert.equal(new URL(page.url()).searchParams.get('mode'),'catalog');assert.ok(await page.evaluate(()=>document.body.innerText.includes('Transparent')));
 }finally{await close();}
});
test('revoked inventory clears open details and cached projections',async()=>{
 const options={};const {page,close}=await open(options);try{
 await page.$eval('[id="board-card-filament:17"]',e=>e.click());await page.waitForSelector('.detail-panel');options.denyInventory=true;
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.waitForFunction(()=>document.body.innerText.includes('permission to view inventory'));await page.waitForFunction(()=>!document.querySelector('.detail-panel'));
 }finally{await close();}
});
test('catalog details expose assignment usage and native management, with no inventory-only filters',async()=>{
 const {page,close}=await open({query:'&mode=catalog'});try{
 await page.$eval('[id="board-card-color:17"]',e=>e.click());await page.waitForSelector('.detail-panel');assert.match(await page.$eval('.detail-panel',e=>e.innerText),/0.*assignment/i);assert.equal(await page.$eval('.detail-panel a',e=>e.getAttribute('href')),'/filaments/colors');
 }finally{await close();}
});

test('parent language/theme and bfcache return keep discovery and synchronize currency',async()=>{
 const options={parent:true};const {page,close}=await open(options);try{
 const frame=page.frames().find(f=>f.url().includes('/plugins/'));assert.ok(frame);await frame.waitForSelector('.card-name');
 await typeSearch(frame,'Transparent');const before=frame.url();
 await page.evaluate(()=>{document.documentElement.dataset.theme='light';document.documentElement.lang='fr';});
 await frame.waitForFunction(()=>document.documentElement.lang==='fr'&&document.documentElement.dataset.theme==='light');assert.equal(frame.url(),before);assert.equal((new URL(frame.url()).searchParams.get('q')??''),'Transparent');
 await frame.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));await page.evaluate(()=>document.documentElement.dataset.theme='dark');await frame.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
 await page.reload({waitUntil:'networkidle0'});const restored=page.frames().find(f=>f.url().includes('/plugins/'));await restored.waitForSelector('.card-name');assert.equal((new URL(restored.url()).searchParams.get('q')??''),'Transparent');
 }finally{await close();}
});
test('semantic dialog backgrounds are valid in each host theme',async()=>{
 for(const theme of ['brand','light','dark']){const {page,close}=await open();try{
 await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);await page.click('button[aria-label="What\'s New"]');await page.waitForSelector('[data-slot="dialog-content"]');
 const color=await page.$eval('[data-slot="dialog-content"]',e=>getComputedStyle(e).backgroundColor);assert.notEqual(color,'rgba(0, 0, 0, 0)');assert.notEqual(color,'transparent');
 }finally{await close();}}
});
test('expired native bootstrap returns to top-level FilaMan login',async()=>{
 const {page,close}=await open({expireSettings:true});try{await page.waitForFunction(()=>location.pathname==='/login');assert.match(new URL(page.url()).searchParams.get('next'),/app\/swatch/);}finally{await close();}
});
test('obsolete project URLs return to discovery and preserve launch parameters',async()=>{
 const {page,errors,close}=await open({path:'app/projects/demo-project',query:'&mode=catalog&q=Transparent'});try{
 await page.waitForFunction(()=>location.pathname.endsWith('/app/swatch'),{timeout:5000});
 assert.doesNotMatch(await page.$eval('nav',e=>e.innerText),/Projects/);
 assert.equal(new URL(page.url()).searchParams.get('mode'),'catalog');
 assert.equal((new URL(page.url()).searchParams.get('q')??''),'Transparent');
 assert.equal(await page.$eval('.card-name',e=>e.textContent.trim()),'Transparent');
 assert.deepEqual(errors,[]);
 }finally{await close();}
});
test('French host startup failures use French retry text before profile loading',async()=>{
 const {page,close}=await open({badConfig:true,query:'&spoolman_locale=fr'});try{
 assert.match(await page.$eval('[role=alert]',e=>e.textContent),/Impossible/);assert.ok(await page.evaluate(()=>[...document.querySelectorAll('button')].some(e=>e.textContent==='Réessayer')));
 }finally{await close();}
});

test('native surfaces follow all three FilaMan themes without tinting filament colors',async()=>{
 const {page,close}=await open({parent:true});try{
 const frame=page.frames().find(f=>f.url().includes('/plugins/'));await frame.waitForSelector('.card-name');
 await frame.$eval('[id="board-card-color:17"]',e=>e.click());await frame.waitForSelector('.detail-panel');
 const swatch=await frame.$eval('.color-swatch-large',e=>getComputedStyle(e).backgroundImage);
 for(const theme of ['brand','light','dark']){
  await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);
  await frame.waitForFunction(theme=>document.documentElement.dataset.theme===theme,{},theme);
  const expected=await page.$eval('html',e=>{const s=getComputedStyle(e);return {background:s.backgroundColor,text:s.color,border:s.borderColor,card:s.getPropertyValue('--bg-elevated').trim(),accent:s.getPropertyValue('--accent').trim()};});
  await frame.waitForFunction(border=>getComputedStyle(document.querySelector('.board-card')).borderColor===border,{},expected.border);
  const actual=await frame.evaluate(()=>{const s=getComputedStyle(document.body),card=getComputedStyle(document.querySelector('.board-card')),detail=getComputedStyle(document.querySelector('.detail-panel'));return {background:s.backgroundColor,image:s.backgroundImage,text:s.color,card:card.backgroundColor,detail:detail.backgroundColor,border:card.borderColor,accent:getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').trim()};});
  assert.equal(actual.background,expected.background,theme+' background');assert.equal(actual.image,'none',theme+' decorative wash');assert.equal(actual.text,expected.text,theme+' text');assert.equal(actual.border,expected.border,theme+' border');
  const rgb=hex=>'rgb('+hex.match(/\w\w/g).map(v=>parseInt(v,16)).join(', ')+')';
  assert.equal(actual.card,rgb(expected.card),theme+' card');assert.equal(actual.detail,rgb(expected.card),theme+' details');assert.equal('rgb('+actual.accent+')',rgb(expected.accent),theme+' accent');
  assert.equal(await frame.$eval('.color-swatch-large',e=>getComputedStyle(e).backgroundImage),swatch,'theme must preserve RGBA');
 }
 // The host owns its palette, including future changes to the same theme.
 await page.evaluate(()=>{document.documentElement.style.setProperty('--accent','#123456');document.documentElement.dataset.theme='brand';});
 await frame.waitForFunction(()=>getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').trim()==='18, 52, 86');
 }finally{await close();}
});

test('opaque shaded swatches render identically over every theme surface',async()=>{
 const {page,close}=await open();try{
 const swatch=await page.waitForSelector('[id="board-card-filament:19"] .swatch');
 await page.evaluate(()=>document.fonts.ready);let reference;
 for(const theme of ['brand','light','dark']){
  await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const box=await swatch.boundingBox(),clip={x:box.x+20,y:box.y+20,width:50,height:50};
  const pixels=await page.screenshot({clip});if(reference)assert.deepEqual(pixels,reference,theme+' must not recolor opaque filament');else reference=pixels;
 }
 }finally{await close();}
});

test('discovery mode controls use compact native typography and bundled icons',async()=>{
 const {page,requests,close}=await open();try{
 assert.equal(await page.$eval('.discovery-modes',e=>e.getAttribute('role')),'tablist');
 const controls=await page.$$eval('.discovery-modes button',buttons=>buttons.map(e=>{const s=getComputedStyle(e),icon=e.querySelector('svg, .color-library-icon');return {name:e.textContent.trim(),family:s.fontFamily,size:s.fontSize,weight:s.fontWeight,icon:!!icon,iconWidth:icon?.getBoundingClientRect().width,hidden:icon?.getAttribute('aria-hidden')};}));
 assert.equal(controls.length,2);for(const c of controls){assert.match(c.family,/Space Grotesk/);assert.equal(c.size,'14px');assert.equal(c.weight,'600');assert.ok(c.icon);assert.ok(c.iconWidth>=18);assert.equal(c.hidden,'true');}
 assert.ok(requests.includes(origin+'/plugin-fonts.css'));assert.ok(!requests.some(u=>u.includes('fonts.googleapis.com')));
 await page.focus('.discovery-modes button:first-child');await page.keyboard.press('ArrowRight');await page.waitForFunction(()=>document.body.innerText.includes('Transparent'));assert.equal(await page.$eval('.discovery-modes button:last-child',e=>e.getAttribute('aria-selected')),'true');await page.keyboard.press('Home');await page.waitForFunction(()=>document.querySelector('[id="board-card-filament:17"]'));assert.equal(await page.$eval('.discovery-modes button:first-child',e=>e.getAttribute('aria-selected')),'true');
 }finally{await close();}
});

test('a full 1392-color catalog leaves cards and detail content scrollable',async()=>{
 const {page,errors,close}=await open({query:'&mode=catalog',largeCatalog:true});try{
 await page.waitForFunction(()=>document.querySelectorAll('.minimap-dot').length===1392);
 const cardCount=()=>page.$$eval('.board-card',cards=>cards.length);
 assert.ok(await cardCount()<65,'the initial catalog window should be small');
 assert.equal(await page.$('[id="board-card-color:11391"]'),null);
 await typeSearch(page,'Catalog 1391');
 await page.waitForFunction(()=>document.querySelectorAll('.board-card').length===1 &&
  document.querySelector('.card-name')?.textContent==='Catalog 1391');
 await typeSearch(page,'',true);
 await page.waitForFunction(()=>document.querySelectorAll('.minimap-dot').length===1392);
 const lastName=await page.$eval('.minimap-dot:last-child',e=>e.title);
 const lastId=`board-card-color:${10000+Number(lastName.slice('Catalog '.length))}`;
 const size=await page.evaluate(()=>({map:document.querySelector('.minimap').getBoundingClientRect().height,grid:document.querySelector('.board-grid').getBoundingClientRect().height}));assert.ok(size.map<=56,'minimap must remain a compact strip');assert.ok(size.grid>=200,'cards need a usable viewport');
 await page.evaluate(()=>{
  const bounds=Element.prototype.getBoundingClientRect;
  const offset=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'offsetTop');
  window.cardLayoutReads=0;
  Element.prototype.getBoundingClientRect=function(){if(this.matches('.board-card'))window.cardLayoutReads++;return bounds.call(this);};
  Object.defineProperty(HTMLElement.prototype,'offsetTop',{...offset,get(){if(this.matches('.board-card'))window.cardLayoutReads++;return offset.get.call(this);}});
 });
 await page.$eval('.board-grid',e=>{e.scrollTop=e.scrollHeight;});
 await page.waitForFunction(()=>{
  const dots=[...document.querySelectorAll('.minimap-dot')];
  return dots.indexOf(document.querySelector('.minimap-dot.active'))>1300;
 });
 assert.ok(await page.evaluate(()=>window.cardLayoutReads)<150,'scrolling should measure only visible rows');
 await page.$eval('.minimap-dot:last-child',e=>e.click());
 await page.waitForFunction(id=>{
  const card=document.getElementById(id)?.getBoundingClientRect();
  const grid=document.querySelector('.board-grid').getBoundingClientRect();
  return card && card.top>=grid.top && card.bottom<=grid.bottom+1;
 },{},lastId);
 assert.ok(await cardCount()<80,'scrolling should release rows that are far away');
 await page.focus(`[id="${lastId}"] .card-name`);
 await page.keyboard.press('Home');
 await page.waitForFunction(()=>document.activeElement.closest('.board-card')?.id==='board-card-color:10000');
 await page.keyboard.press('End');
 await page.waitForFunction(id=>document.activeElement.closest('.board-card')?.id===id,{},lastId);
 await page.keyboard.press('Enter');
 await page.waitForSelector('.detail-panel',{timeout:5000});
 assert.equal(await page.$eval('.detail-title',e=>e.textContent),lastName);
 await page.waitForFunction(()=>{const body=document.querySelector('.detail-body');body.scrollTop=body.scrollHeight;return body.scrollTop>0;});
 await page.setViewport({width:390,height:844});assert.ok(await page.$eval('body',e=>e.scrollWidth<=innerWidth));assert.ok(await page.$eval('.detail-body',e=>e.clientHeight>100));
 await page.$eval('.detail-header button',e=>e.click());
 await page.waitForSelector('.detail-panel',{hidden:true});
 await page.$eval('button[aria-label="Carousel"]',e=>e.click());
 await page.waitForSelector('.carousel-track');
 const reads=await page.$eval('.carousel-track',track=>{
  const property=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'offsetLeft');
  let reads=0;
  Object.defineProperty(HTMLElement.prototype,'offsetLeft',{...property,get(){
   if(this.matches('.carousel-card'))reads++;
   return property.get.call(this);
  }});
  track.dispatchEvent(new Event('scroll'));
  return new Promise(resolve=>requestAnimationFrame(()=>{
   Object.defineProperty(HTMLElement.prototype,'offsetLeft',property);
   resolve(reads);
  }));
 });
 assert.ok(reads>0 && reads<40,`expected nearby carousel reads, received ${reads}`);
 }finally{await close();}
});

test('catalog revalidation keeps an unchanged window and removes denied data',async()=>{
 const options={query:'&mode=catalog',catalogSnapshot:1};
 const {page,requests,close}=await open(options);try{
  await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===3);
  await page.$eval('.card-name',e=>e.dataset.marker='retained');
  const refresh=async()=>{
   const response=page.waitForResponse(r=>r.url().endsWith('/colors/discovery/snapshot'));
   await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   return response;
  };
  const unchanged=await refresh();
  assert.equal(unchanged.status(),304);
  assert.equal(unchanged.request().headers()['if-none-match'],'"catalog-1"');
  await page.waitForNetworkIdle();
  assert.equal(await page.$eval('.card-name',e=>e.dataset.marker),'retained');
  assert.ok(!requests.some(url=>url.includes('/colors?page=')));
  options.catalogSnapshot=2;
  assert.equal((await refresh()).status(),200);
  await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===2);
  options.denyCatalog=true;
  assert.equal((await refresh()).status(),403);
  await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===0);
  assert.ok(!requests.some(url=>url.includes('/colors?page=')));
 }finally{await close();}
});

test('wheel separates clean RGB display from alpha preview without changing native colors',async()=>{
 const {page,close}=await open();try{
 await page.$eval('[id="board-card-filament:17"]',e=>e.click());await page.waitForSelector('.detail-panel');
 assert.equal(await page.$eval('.wheel-center',e=>e.getAttribute('fill')),'#FF0000');assert.equal(await page.$$('.wheel-svg pattern').then(x=>x.length),0);
 await page.waitForFunction(()=>Math.abs(document.querySelector('.detail-panel').getBoundingClientRect().right-innerWidth)<1);
 await page.click('.wheel-transparency input');assert.equal(await page.$eval('.wheel-center',e=>e.getAttribute('fill')),'#FF000000');assert.equal(await page.$$('.wheel-svg pattern').then(x=>x.length),1);assert.equal(await page.$$('.wheel-svg circle[r="100"]').then(x=>x.length),0);
 assert.equal(await page.$eval('.color-hex',e=>e.textContent),'#FF000000');await page.click('.wheel-transparency input');assert.equal(await page.$$('.wheel-svg pattern').then(x=>x.length),0);
 }finally{await close();}
});

test('FilaMan wheel keeps all five modes, exact stop selection, and pinnable matches',
 {skip:!process.env.SHARED_HARMONY_DIR},async()=>{
 const {page,errors,requests,close}=await open({sharedHarmony:true,gradient:true});try{
  assert.ok(!requests.some(url=>url.includes('/color-harmonies.')));
  await page.$eval('[id="board-card-filament:17"] .card-name',e=>e.click());
  await page.waitForSelector('.harmony-mode',{timeout:5000});
  assert.ok(await page.$eval('.harmony-reference',reference=>Boolean(reference.compareDocumentPosition(document.querySelector('.harmony-modes')) & Node.DOCUMENT_POSITION_FOLLOWING)));
  assert.ok(await page.$eval('.harmony-modes',modes=>Boolean(modes.compareDocumentPosition(document.querySelector('.spools-list')) & Node.DOCUMENT_POSITION_FOLLOWING)));
  const modes=['similar','complementary','analogous','triadic','split-complementary'];
  assert.deepEqual(await page.$$eval('.harmony-mode',nodes=>nodes.map(e=>e.dataset.harmonyMode)),modes);
  const selectedMode=()=>page.$eval('.harmony-mode[aria-pressed=true]',e=>e.dataset.harmonyMode);
  assert.equal(await selectedMode(),'similar');
  assert.equal(await page.$eval('.fm-plugin-color-harmonies select',e=>getComputedStyle(e).display),'none');
  await page.waitForSelector('.harmony-result');
  assert.ok((await page.$$eval('.harmony-result',items=>items.map(item=>item.textContent))).some(name=>name.includes('Blue')));
  // Force a layout scrollbar even when the OS normally overlays it.
  await page.addStyleTag({content: `
   .detail-body { scrollbar-width: auto !important; }
   .detail-body::-webkit-scrollbar { width: 14px; }
  `});
  const geometry = () => page.$eval('.detail-body', body => {
   const panel = body.closest('.detail-panel').getBoundingClientRect();
   const wheel = body.querySelector('.fm-header-color-wheel').getBoundingClientRect();
   return {
    overflow: body.scrollHeight - body.clientHeight,
    gutter: body.offsetWidth - body.clientWidth,
    position: {
     panelWidth: panel.width,
     contentWidth: body.clientWidth,
     wheelLeft: wheel.left,
     wheelTop: wheel.top - body.getBoundingClientRect().top + body.scrollTop,
    },
   };
  });
  for (const width of [1440, 320]) {
   const shortHeight = 800;
   await page.setViewport({width, height: shortHeight});
   await page.$eval('[data-harmony-mode="similar"]', button => button.click());
   const {overflow} = await geometry();
   assert.ok(overflow > 0, `Similar overflows in the short drawer at ${width}px`);
   await page.setViewport({width, height: shortHeight + overflow + 2});
   const similar = await geometry();
   assert.equal(similar.overflow, 0, `Similar fits at ${width}px`);
   for (const mode of modes) {
    await page.$eval(`[data-harmony-mode="${mode}"]`, button => button.click());
    assert.equal(await selectedMode(), mode);
    const current = await geometry();
    if (mode === 'triadic') {
     assert.ok(current.overflow > 0, `Triadic overflows at ${width}px`);
     assert.ok(current.gutter > 0, `Triadic has a layout scrollbar at ${width}px`);
    }
    assert.deepEqual(current.position, similar.position, `${mode} at ${width}px`);
   }
  }
  await page.setViewport({width:320,height:680});
  const layout=await page.$eval('.harmony-modes',group=>{
   const primary=group.querySelector('.harmony-mode-primary').getBoundingClientRect();
   const hues=Array.from(group.querySelectorAll('.hue-modes button'),e=>e.getBoundingClientRect());
   return {primary:primary.toJSON(),hues:hues.map(e=>e.toJSON())};
  });
  assert.ok(layout.hues.every((box,i)=>box.top===layout.hues[0].top && box.top>=layout.primary.bottom &&
   box.left>=(layout.hues[i-1]?.right ?? layout.primary.left) && box.right<=layout.primary.right+1));
  await page.$eval('.transparency-toggle input',e=>e.click());
  await page.$eval('.color-stop:nth-child(2)',e=>e.click());
  await page.waitForFunction(()=>document.querySelector('.is-reference')?.getAttribute('data-color-marker')==='#BB00B8AA');
  assert.equal(await selectedMode(),'split-complementary');
  await page.$eval('.average-reference',e=>e.click());
  await page.waitForFunction(()=>document.querySelector('.is-reference')?.getAttribute('data-color-marker')==='#6F1B7EAA');
  assert.equal(await page.$eval('.average-reference',e=>e.getAttribute('aria-pressed')),'true');
  assert.equal(await page.$eval('.harmony-reference code',e=>e.textContent),'#6F1B7EAA');
  await page.$eval('[data-harmony-mode="similar"]',e=>e.click());
  await page.$eval('.harmony-pin',e=>e.click());
  assert.equal(await page.$eval('.harmony-pin',e=>e.getAttribute('aria-pressed')),'true');
  assert.equal(await page.$('.wheel-svg'),null);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('native detail links and opacity badges stay compact; RGB and four metrics fit',async()=>{
 const options={detailMetrics:true};const {page,close}=await open(options);try{
 const layout=await page.$eval('.board-card:first-child',card=>{
  const title=card.querySelector('.card-name').getBoundingClientRect();
  const rgb=card.querySelector('.card-rgb').getBoundingClientRect();
  const button=card.querySelector('.pin-btn');
  const pin=button.getBoundingClientRect();
  return {titleWidth:title.width,metaWidth:card.querySelector('.card-meta').clientWidth,
   rgbHeight:rgb.height,pinHeight:button.offsetHeight,sameRow:Math.abs(rgb.y+rgb.height/2-pin.y-pin.height/2)<1,pinRight:pin.left>rgb.right};
 });
 assert.ok(layout.titleWidth>layout.metaWidth*.75);
 assert.equal(layout.pinHeight,28);
 assert.ok(layout.rgbHeight<20 && layout.sameRow && layout.pinRight);
 assert.doesNotMatch(await page.$eval('.board-card .card-actions',e=>e.textContent),/FilaMan/);
 const labels=await page.$$eval('.board-card:first-child .rgb-label',x=>x.map(e=>e.textContent.trim()));assert.deepEqual(labels,['R:','G:','B:']);
 await page.$eval('[id="board-card-filament:17"]',e=>e.click());await page.waitForSelector('.detail-panel');
 assert.equal(await page.$eval('.detail-filaman-link',e=>e.getAttribute('href')),'/filaments/17');assert.equal(await page.$eval('.detail-filaman-link',e=>e.target),'_top');assert.equal(await page.$eval('.detail-title',e=>e.textContent),await page.$eval('.detail-filaman-link',e=>e.textContent));
 assert.equal(await page.$('.detail-header .source-badge'),null);
 assert.equal(await page.$eval('.color-stop-opacity',e=>e.textContent.trim()),'0%');
 const tops=await page.$$eval('.info-badges .info-badge',items=>items.map(e=>Math.round(e.getBoundingClientRect().top)));assert.equal(tops.length,4);assert.equal(new Set(tops).size,1,'four metrics occupy one desktop row');
 options.failSettings=true;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.waitForFunction(()=>document.body.innerText.includes('503'));
 options.failSettings=false;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await page.mouse.click(8,8);await page.waitForSelector('.detail-panel',{hidden:true});
 await page.waitForSelector('[id="board-card-filament:19"]');await page.$eval('[id="board-card-filament:19"]',e=>e.click());await page.waitForSelector('.detail-panel');assert.equal(await page.$('.opacity-badge'),null,'opaque colors need no opacity badge');
 }finally{await close();}
});

test('keyboard opens card details and carousel pin shares the RGB row',async()=>{
 const {page,close}=await open();try{

 await page.focus('.board-card:first-child .card-name');
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.activeElement?.closest('.detail-panel'),{timeout:5000});
 await page.keyboard.press('Escape');
 await page.waitForSelector('.detail-panel',{hidden:true,timeout:5000});
 await page.click('button[aria-label="Carousel"]');await page.waitForSelector('.card-container .card-name');
 assert.deepEqual(await page.$eval('.card-container',card=>[...card.querySelectorAll('.card-actions button')].map(e=>e.offsetHeight)),[28,28]);
 assert.ok(await page.$eval('.card-container',card=>{
  const rgb=card.querySelector('.card-rgb').getBoundingClientRect();
  const pin=card.querySelector('.pin-btn').getBoundingClientRect();
  return Math.abs(rgb.y+rgb.height/2-pin.y-pin.height/2)<1 && pin.left>rgb.right;
 }));
 assert.doesNotMatch(await page.$eval('.card-container .card-actions',e=>e.textContent),/FilaMan/);
 const details = await page.$$eval('.card-container', cards => {
  const card = cards.find(card => card.querySelector('.card-name')?.textContent.trim() === 'Red pair');
  return card?.innerText.split(/\s+/).filter(word => word === 'Example' || word === 'PLA');
 });
 assert.deepEqual(details, ['Example', 'PLA'], 'Carousel lists the manufacturer and material once');
 for (const width of [390, 1400]) {
  await page.setViewport({width, height: 900});
  assert.ok(await page.$eval('.card-container .pin-btn', button => {
   const bounds = button.getBoundingClientRect();
   const icon = button.querySelector('svg')?.getBoundingClientRect();
   return icon && Math.abs(icon.x + icon.width / 2 - bounds.x - bounds.width / 2) < 1 &&
    Math.abs(icon.y + icon.height / 2 - bounds.y - bounds.height / 2) < 1;
  }), `pin icon is centered at ${width}px`);
 }
 await page.focus('.card-container .card-name');await page.keyboard.press('Enter');await page.waitForSelector('.detail-panel');
 }finally{await close();}
});

test('embedded mobile toolbar stays clear of the FilaMan hamburger',async()=>{
 const {page,close}=await open({parent:true,mobileHost:true});try{
 const frame=page.frames().find(f=>f.url().includes('/plugins/'));await frame.waitForSelector('.card-name');const host=await page.$eval('#sidebar-toggle',e=>e.getBoundingClientRect().right);
 const buttons=await frame.$$eval('nav button',items=>items.map(e=>e.getBoundingClientRect()).filter(r=>r.width>0).map(r=>({left:r.left,right:r.right})));assert.ok(buttons.length>0);assert.ok(buttons.every(b=>b.left>=host&&b.right<=390),'header actions must be visible beside host navigation');
 }finally{await close();}
});

test('a mounted account change discards old query and pins before restoring the new owner',async()=>{
 const options={parent:true};const {page,close}=await open(options);try{
 let frame=page.frames().find(f=>f.url().includes('/plugins/'));await frame.waitForSelector('.card-name');
 await typeSearch(frame,'Transparent');
 await frame.waitForFunction(()=>document.querySelectorAll('.board-card').length===1);
 await frame.click('.pin-btn');
 await frame.evaluate(()=>{
  sessionStorage.setItem('filaman-swatch:discovery:2',JSON.stringify({mode:'inventory',filters:{inventory:{search:'Blue'}},pins:[]}));
 });
 options.userId=2;options.currencyFailed=true;await frame.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await page.waitForFunction(()=>{const f=document.querySelector('iframe');return f?.contentWindow && new URL(f.contentWindow.location.href).searchParams.get('q')==='Blue';},{timeout:5000});
 frame=page.frames().find(f=>f.url().includes('/plugins/'));
 assert.equal((new URL(frame.url()).searchParams.get('q')??''),'Blue');
 assert.notEqual(new URL(frame.url()).searchParams.get('q'),'Transparent');
 assert.deepEqual(await frame.evaluate(()=>JSON.parse(sessionStorage.getItem('filaman-swatch:discovery:2')).pins),[]);
 assert.equal(await frame.$('.detail-panel'),null);
 }finally{await close();}
});

test('resetting native filters restores a valid inventory scope',async()=>{
 const {page,close}=await open();try{
 await page.waitForSelector('.col-scope .fm-header-filter-trigger');await page.click('.col-scope .fm-header-filter-trigger');
 await page.click('[data-value="on_hand_spools"]');await page.click('.fm-header-filter-panel.open .fm-btn-primary');
 assert.equal(new URL(page.url()).searchParams.has('cf'),true);
 await page.click('[data-clear-filters]');assert.equal(new URL(page.url()).searchParams.has('i'),false);assert.equal(new URL(page.url()).searchParams.has('cf'),false);
 }finally{await close();}
});

for(const failProfileAfterDenial of [false,true])test(`focus removes revoked inventory pins (postflight failure: ${failProfileAfterDenial})`,async()=>{
 const options={};const {page,close}=await open(options);try{
  await page.$eval('[id="board-card-filament:17"] .pin-btn',button=>button.click());
  await page.waitForSelector('.palette-panel .chip-name');
  await page.$eval('.palette-header button',button=>button.click());
  await click(page,'Color Library');
  await page.waitForSelector('[id="board-card-color:17"]');
  Object.assign(options,{denyInventory:true,failProfileAfterDenial});
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(()=>!document.querySelector('.chip-name'),{timeout:5000});
  assert.equal(await page.$eval('#discovery-tab-catalog',e=>e.getAttribute('aria-selected')),'true');
 }finally{await close();}
});


for(const denyCatalog of [false,true])test(`a session change during catalog paging invalidates the mounted account (403: ${denyCatalog})`,async()=>{
 const options={};const {page,close}=await open(options);try{
  options.switchDuringCatalog=true;
  options.denyCatalog=denyCatalog;
  await click(page,'Color Library');
  await page.waitForFunction(()=>sessionStorage.getItem('filaman-swatch:discovery:2')!==null,{timeout:5000});
  assert.equal(await page.$eval('#discovery-tab-inventory',e=>e.getAttribute('aria-selected')),'true');
 }finally{await close();}
});

test('a saved inventory pin can open its details after reloading in catalog',async()=>{
 const {page,close}=await open();try{
  await page.$eval('[id="board-card-filament:17"] .pin-btn',e=>e.click());
  await page.waitForSelector('.palette-panel .chip-name');
  await page.$eval('.palette-header button',e=>e.click());
  await click(page,'Color Library');
  await page.reload({waitUntil:'networkidle0'});
  await page.waitForSelector('.palette-chip',{timeout:5000});
  await page.$eval('.chip-target',e=>e.click());
  await page.waitForSelector('.detail-panel',{timeout:5000});
  assert.equal(await page.$eval('.detail-filaman-link',e=>e.getAttribute('href')),'/filaments/17');
 }finally{await close();}
});

test('palette stays reachable at tablet widths',async()=>{
 const {page,close}=await open();try{
  await page.setViewport({width:700,height:844});
  await page.waitForSelector('button[aria-label="Open palette"]',{visible:true});
 }finally{await close();}
});


test('an optional currency response cannot delay discovery startup',async()=>{
 let releaseCurrency;
 const currencyGate=new Promise(resolve=>{releaseCurrency=resolve;});
 const {page,close}=await open({currencyGate,waitUntil:'domcontentloaded'});try{
  await page.waitForSelector('.board-card',{timeout:5000});
 }finally{releaseCurrency();await close();}
});

for(const closeDrawer of [false,true])test(`a pending pin cannot override the latest palette action (close: ${closeDrawer})`, async () => {
  const options = {};
  const {page,close} = await open(options);
  let release;
  try {
    const names = await page.$$eval('.board-card .card-name', nodes => nodes.slice(0,2).map(node=>node.textContent));
    await page.$$eval('.board-card .pin-btn', nodes => nodes.slice(0,2).forEach(node=>node.click()));
    await page.waitForFunction(()=>document.querySelectorAll('.chip-target').length===2);
    await page.$eval('.palette-header button', node=>node.click());
    await click(page,'Color Library');
    await page.waitForSelector('[id="board-card-color:17"]');
    await page.$eval('button[aria-label="Open palette"]', node=>node.click());
    options.inventoryGate = new Promise(resolve=>{release=resolve});
    await page.$eval('.chip-target', node=>node.click());
    await page.waitForFunction(()=>document.querySelector('#discovery-tab-inventory').getAttribute('aria-selected')==='true');
    if(closeDrawer)await page.$eval('.palette-header button',node=>node.click());
    else {
      await page.$$eval('.chip-target', nodes=>nodes[1].click());
      await page.waitForFunction(name=>document.querySelector('.detail-title')?.textContent===name,{timeout:5000},names[1]);
    }
    release();
    await page.waitForNetworkIdle();
    if(closeDrawer)assert.equal(await page.$('.detail-panel'),null);
    else assert.equal(await page.$eval('.detail-title',node=>node.textContent),names[1]);
  } finally { release?.(); await close(); }
});


for(const gradient of [false,true])test(`detail swatch labels ordered colors and positions (${gradient?'gradient':'striped'})`,async()=>{
 const {page,close}=await open({gradient,language:gradient?'fr':'en'});try{
  await page.$eval('[id="board-card-filament:17"] .card-name',e=>e.click());
  await page.waitForSelector('.color-stop');
  assert.equal(await page.$eval('.color-pattern',e=>e.textContent.trim()),gradient?'Multicolore\u00a0: Dégradé':'Multicolor: Striped');
  assert.deepEqual(await page.$$eval('.color-stop .color-hex',labels=>labels.map(e=>e.textContent)),
    gradient?['#FF0000AA','#BB00B8AA','#006A3FAA','#0000FFAA']:['#FF000000','#FF000088']);
  assert.deepEqual(await page.$$eval('.color-stop',labels=>labels.map(e=>Number(e.style.getPropertyValue('--stop-position')))),
    gradient?[0,1/3,2/3,1]:[.25,.75]);
  assert.match(await page.$eval('.color-swatch-large',e=>getComputedStyle(e).backgroundImage),/linear-gradient\(90deg/);
  if(gradient){
    await page.setViewport({width:320,height:640});
    const {bounds,labels}=await page.$eval('.color-swatch-large',swatch=>({
      bounds:swatch.getBoundingClientRect().toJSON(),
      labels:[...swatch.querySelectorAll('.color-stop')].map(label=>label.getBoundingClientRect().toJSON()),
    }));
    assert.ok(labels.every((label,i)=>label.bottom===labels[0].bottom &&
      label.left>=(labels[i-1]?.right ?? bounds.left) && label.right<=bounds.right));
  }
 }finally{await close();}
});

test('mobile cards fill their tracks and results own the view controls', async () => {
 const {page,close}=await open();
 try {
  for (const width of [320,390,440]) {
   await page.setViewport({width,height:844});
   const layout=await page.$eval('.board-cards',grid=>{
    const [first,second]=[...grid.children].map(card=>card.getBoundingClientRect());
    return {width:grid.clientWidth,first:first.width,columns:second.top===first.top?2:1,
      right:second.right-grid.getBoundingClientRect().right};
   });
   assert.equal(layout.columns,width===440?2:1);
   assert.ok(layout.columns===1?Math.abs(layout.first-layout.width)<1:Math.abs(layout.right)<1);
   assert.ok(await page.$eval('body',element=>element.scrollWidth<=innerWidth));
  }
  assert.equal(await page.$$eval('button[aria-label="Carousel"]',buttons=>buttons.length),1);
  await page.focus('button[aria-label="Carousel"]');
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.activeElement?.matches('button[aria-label="Carousel"][aria-pressed=true]'));
 } finally { await close(); }
});

test('discovery dialogs contain focus, close on Escape, and restore focus', async () => {
 const {page,close}=await open();
 try {
  const verifyDialog=async (trigger,panel)=>{
   await page.focus(trigger);
   await page.keyboard.press('Enter');
   await page.waitForSelector(panel,{timeout:5000});
   await page.waitForFunction(panel=>document.activeElement?.closest(panel),{timeout:5000},panel);
   assert.ok(await page.$eval(panel,element=>element.matches('[role=dialog]') &&
     document.getElementById(element.getAttribute('aria-labelledby'))?.textContent.trim()));
   await page.keyboard.down('Shift');
   await page.keyboard.press('Tab');
   await page.keyboard.up('Shift');
   assert.ok(await page.evaluate(panel=>document.activeElement?.closest(panel)!==null,panel));
   await page.keyboard.press('Escape');
   await page.waitForSelector(panel,{hidden:true});
   await page.waitForFunction(trigger=>document.activeElement?.matches(trigger),{timeout:5000},trigger);
  };
  await page.setViewport({width:390,height:844});
  await page.waitForSelector('[data-color-search]:not(:disabled)');
  await verifyDialog('[data-color-search]','.swatch-color-sidebar');
  await page.setViewport({width:1400,height:900});
  await verifyDialog('.board-card:first-child .card-name','.detail-panel');
  await verifyDialog('button[aria-label="Open palette"]','.palette-panel');
 } finally { await close(); }
});

test('catalog search can be cleared from empty results', async () => {
 const {page,close}=await open({query:'&mode=catalog&q=zzz-unknown'});
 try {
  assert.match(await page.$eval('#discovery-panel',element=>element.innerText),/No colors match/);
  await click(page,'Clear search');
  await page.waitForSelector('.board-card');
  assert.equal(await page.$eval('#color-search-input',input=>input.value),'');
  assert.equal(new URL(page.url()).searchParams.has('q'),false);
  assert.ok(await page.evaluate(()=>document.activeElement?.matches('#color-search-input')));
 } finally { await close(); }
});

test('resetting empty inventory filters keeps the current search and sort', async () => {
 const {page,close}=await open({query:'&m=Unknown&q=Blue&dir=desc'});
 try {
  assert.match(await page.$eval('#discovery-panel',element=>element.innerText),/No filaments match/);
  await click(page,'Reset filters');
  await page.waitForSelector('.board-card');
  assert.match(await page.$eval('.card-name',element=>element.textContent),/Blue/);
  const query=new URL(page.url()).searchParams;
  assert.equal(query.get('q'),'Blue');
  assert.equal(query.get('dir'),'desc');
  assert.equal(query.has('m'),false);
 } finally { await close(); }
});

test('filter action uses readable contrast in all three FilaMan themes', async () => {
 const {page,close}=await open({parent:true});
 try {
  const frame=page.frames().find(frame=>frame.url().includes('/plugins/'));
  await frame.waitForSelector('[data-color-search]:not(:disabled)');
  for (const theme of ['brand','light','dark']) {
   await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);
   await frame.waitForFunction(theme=>document.documentElement.dataset.theme===theme,{},theme);
   const contrast=await frame.$eval('[data-color-search]',button=>{
    const canvas=document.createElement('canvas').getContext('2d');
    const luminance=value=>{
     canvas.clearRect(0,0,1,1);
     canvas.fillStyle=value;
     canvas.fillRect(0,0,1,1);
     return [...canvas.getImageData(0,0,1,1).data].slice(0,3).reduce((total,channel,index)=>{
      const component=channel/255;
      return total+[.2126,.7152,.0722][index]*(component<=.04045?component/12.92:((component+.055)/1.055)**2.4);
     },0);
    };
    const {color,backgroundColor}=getComputedStyle(button);
    const background = backgroundColor === 'rgba(0, 0, 0, 0)' ? getComputedStyle(document.body).backgroundColor : backgroundColor;
    const values=[luminance(color),luminance(background)].sort((a,b)=>b-a);
    return (values[0]+.05)/(values[1]+.05);
   });
   assert.ok(contrast>=4.5,`${theme}: ${contrast.toFixed(2)}:1`);
  }
 } finally { await close(); }
});

for (const language of ['en','de','fr']) test(`${language}: guide and controls render in the FilaMan language`,async()=>{
 const names={en:{guide:'FilaMan Swatch Guide',pinning:'Pinning',palette:'Pinned palette',clear:'Clear palette',details:'Details',changes:"What's New"},de:{guide:'FilaMan Swatch Anleitung',pinning:'Anheften',palette:'Gepinnte Palette',clear:'Palette leeren',details:'Details',changes:"Was gibt's Neues"},fr:{guide:'Guide FilaMan Swatch',pinning:'Épinglage',palette:'Palette',clear:'Vider la palette',details:'Détails',changes:'Nouveautés'}}[language];
 const {page,errors,close}=await open({language});try{
  await page.waitForSelector('.pin-btn');
  assert.ok(await page.$eval('.pin-btn',e=>e.title.length>20));
  await page.click('.pin-btn');
  await page.waitForSelector('.palette-panel');
  assert.equal(await page.$eval('.palette-title h2',e=>e.textContent.trim()),names.palette);
  await click(page,names.clear);
  await page.waitForSelector('[data-slot="dialog-content"]',{hidden:true});
  await page.waitForFunction(()=>getComputedStyle(document.body).pointerEvents !== 'none');
  await page.waitForSelector('nav button[data-guide]');
  assert.equal(await page.$eval('nav button[data-guide]',e=>e.textContent.trim()),'');
  assert.equal(await page.$('nav button[title="Filters"]'),null);
  assert.ok(await page.$('[data-color-search]'));
  assert.equal(await page.$eval('nav button[data-guide]',e=>e.getAttribute('aria-label')),names.guide);
  assert.ok(await page.$('nav button[data-guide] svg.lucide-book-open'));
  await page.setViewport({width:1920,height:1080});
  await page.focus('nav button[data-guide]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-slot="dialog-content"] [data-guide-section="harmonies"]');
  await page.waitForFunction(()=>document.querySelector('[data-slot="dialog-content"]')?.getAnimations({subtree:true}).every(animation=>animation.playState!=='running'));
  assert.ok(await page.$eval('[data-slot="dialog-content"]',e=>!e.textContent.includes('guide.')));
  assert.equal(await page.$eval('[data-slot="dialog-content"] h2',e=>e.textContent.trim()),names.guide);
  assert.equal(await page.$$eval('[data-slot="dialog-content"] h4',headings=>headings.length),0);
  assert.ok(await page.$$eval('.guide-section h3',headings=>headings.every(heading=>getComputedStyle(heading).textAlign==='left' && !/^\d/.test(heading.textContent.trim()))));
  assert.ok(await page.$$eval('[data-color-lesson] dt',titles=>titles.every(title=>!!title.lastElementChild?.querySelector('svg'))));
  assert.equal(await page.$$eval('[data-color-lesson] dt svg',icons=>new Set(icons.map(icon=>Math.round(icon.getBoundingClientRect().right))).size),1);
  assert.ok(await page.$eval('[data-slot="dialog-content"]',e=>e.getBoundingClientRect().width>=1150),'desktop guide should use the available width');
  const guideOverflow=await page.$eval('.guide-body',e=>e.scrollHeight-e.clientHeight);
  assert.ok(guideOverflow<=1,`guide fits a 1920×1080 desktop (overflow ${guideOverflow}px)`);
  assert.ok(await page.$eval('.guide-logo',e=>e.classList.contains('lucide-palette') && e.getBoundingClientRect().left>e.closest('.flex').querySelector('h2').getBoundingClientRect().right));
  if(process.env.CAPTURE_GUIDE)await page.screenshot({path:`${process.env.CAPTURE_GUIDE}/guide-desktop-${language}.png`});
  assert.equal(await page.$$eval('.guide-section',sections=>sections.slice(0,-1).filter(section=>parseFloat(getComputedStyle(section).borderBottomWidth)>0).length),5);
  assert.ok(await page.$$eval('[data-color-lesson]',rows=>rows.every(row=>{const title=row.querySelector('dt'),copy=row.querySelector('dd');const content=row.closest('section').querySelector('p').getBoundingClientRect();return title.getBoundingClientRect().right<copy.getBoundingClientRect().left && Math.abs(copy.getBoundingClientRect().left-content.left)<1 && getComputedStyle(title).textAlign==='right';})),'color-mode titles should be right aligned in the left column, beside their descriptions');
  assert.ok(await page.$eval('[data-guide-section=palette] h3',(e,title)=>e.textContent.trim().endsWith(title),names.pinning));
  assert.equal(await page.$('.guide-footer p'),null);
  assert.equal(await page.$$eval('[data-slot="dialog-content"] [data-color-lesson]',items=>items.length),5);
  assert.ok(await page.$$eval('[data-slot="dialog-content"] [data-color-lesson] dd',items=>items.every(item=>item.textContent.length>30)));
  for(const icon of ['circle-dot','arrow-left-right','blend','triangle','split'])assert.ok(await page.$(`[data-color-lesson] dt svg.lucide-${icon}[aria-hidden=true]`));
  assert.ok(await page.$('[data-guide-section=browse] .color-library-icon[aria-hidden=true]'));
  assert.ok(await page.$('#discovery-tab-catalog svg.color-library-icon[aria-hidden=true]'));
  assert.ok(await page.$('[data-guide-section=filter] .color-wheel-icon[aria-hidden=true]'));
  assert.ok(await page.$('[data-color-search] .color-wheel-icon[aria-hidden=true]'));
  assert.ok(await page.$('nav .app-brand svg.lucide-palette[aria-hidden=true]'));
  for(const icon of ['boxes','search','arrow-up','arrow-down','layout-grid','gallery-horizontal','pin','pin-off','bookmark','trash-2'])assert.ok(await page.$(`[data-guide-section] li svg.lucide-${icon}[aria-hidden=true]`));
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-slot="dialog-content"]',{hidden:true});
  assert.equal(await page.evaluate(()=>document.activeElement?.hasAttribute('data-guide')),true);
  await page.click('button[aria-label="'+names.changes+'"]');
  await page.waitForSelector('[data-slot="dialog-content"]');
  assert.ok(!(await page.$eval('[data-slot="dialog-content"]',e=>e.textContent)).includes('changelog.'));
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-slot="dialog-content"]',{hidden:true});
  await page.setViewport({width:390,height:844});
  await page.focus('nav button[data-guide]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-slot="dialog-content"] [data-guide-section="palette"]');
  assert.ok(await page.$eval('[data-slot="dialog-content"]',e=>e.getBoundingClientRect().width<=innerWidth));
  assert.ok(await page.$eval('.guide-body',e=>e.scrollHeight>e.clientHeight && getComputedStyle(e).scrollbarWidth==='thin'),'mobile guide retains a thin scrollbar');
  assert.ok(await page.$eval('.guide-footer button',e=>{const rect=e.getBoundingClientRect();return rect.top>=0 && rect.bottom<=innerHeight;}),'Close must remain visible without scrolling');
  await page.waitForFunction(()=>document.querySelector('[data-slot="dialog-content"]')?.getAnimations({subtree:true}).every(animation=>animation.playState!=='running'));
  if(process.env.CAPTURE_GUIDE)await page.screenshot({path:`${process.env.CAPTURE_GUIDE}/guide-${language}.png`});
  assert.deepEqual(errors,[]);
 }finally{await close();}
});

test('host language remains selected after focus refresh and updates an open guide',async()=>{
 const options={parent:true};const {page,close}=await open(options);try{
  const frame=page.frames().find(f=>f.url().includes('/plugins/'));
  await frame.waitForSelector('nav button[data-guide]');
  await typeSearch(frame,'Transparent');
  await frame.click('nav button[data-guide]');
  await frame.waitForSelector('[data-slot="dialog-content"] [data-guide-section=harmonies]');
  for(const [language,title] of [['de','FilaMan Swatch Anleitung'],['fr','Guide FilaMan Swatch'],['en','FilaMan Swatch Guide']]){
   await page.evaluate(language=>document.documentElement.lang=language,language);
   await frame.waitForFunction(language=>document.documentElement.lang===language,{},language);
   await frame.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await page.waitForNetworkIdle();
   assert.equal(await frame.$eval('html',e=>e.lang),language);
   assert.equal(await frame.$eval('[data-slot="dialog-content"] h2',e=>e.textContent.trim()),title);
   assert.equal((new URL(frame.url()).searchParams.get('q')??''),'Transparent');
  }
 }finally{await close();}
});

for (const width of [390,1400]) test(`pin opens a visible, usable palette at ${width}px`, async()=>{
 const {page,close}=await open();try{
  await page.setViewport({width,height:844});
  await page.waitForSelector('.board-card .pin-btn');
  await page.click('.board-card .pin-btn');
  await page.waitForSelector('.palette-panel .chip-name');
  await page.waitForFunction(()=>{const r=document.querySelector('.palette-panel')?.getBoundingClientRect();return r && r.left>=0 && r.right<=innerWidth+1;},{timeout:2000});
  const bounds=await page.$eval('.palette-panel',panel=>{
   const r=panel.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,viewport:innerWidth};
  });
  assert.ok(bounds.left>=0 && bounds.right<=bounds.viewport+1,JSON.stringify(bounds));
  await page.click('.palette-header button');
  await page.waitForSelector('.palette-panel',{hidden:true});
  assert.equal(await page.$eval('.board-card .pin-btn',button=>button.getAttribute('aria-pressed')),'true');
 }finally{await close();}
});


test('native color sidebar narrows cards, filters all stops, restores state, and clears zero results',async()=>{
 const {page,errors,close}=await open();try{
  await page.waitForSelector('[data-color-search]:not(:disabled)');
  const before=await page.$eval('#discovery-panel',e=>e.getBoundingClientRect().width);
  await page.click('[data-color-search]');await page.waitForSelector('.swatch-color-sidebar');
  assert.ok(await page.$eval('#discovery-panel',(e,before)=>e.getBoundingClientRect().width<before-300,before));
  assert.equal(await page.$eval('.swatch-color-sidebar',e=>e.getAttribute('aria-modal')),'false');
  assert.equal(await page.$eval('#color-search-input',e=>document.activeElement===e),true);
  await page.click('.swatch-color-panel [data-color-preset="green"]');
  await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===0);
  assert.ok(await page.$('[data-clear-filters]:not(:disabled)'));
  await page.click('[data-clear-filters]');await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===3);
  await page.click('.swatch-color-panel [data-color-preset="red"]');
  await page.click('.swatch-color-panel input[type=checkbox]');
  await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===1);
  assert.match(await page.$eval('.card-name',e=>e.textContent),/Red pair/);
  await page.focus('.swatch-color-panel input[type=checkbox]');await page.keyboard.press('Escape');await page.waitForSelector('.swatch-color-sidebar',{hidden:true});
  assert.equal(await page.$eval('[data-color-search]',e=>document.activeElement===e),true);
  assert.ok(new URL(page.url()).searchParams.has('cf'));
  await page.reload({waitUntil:'networkidle0'});await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===1);
  assert.match(await page.$eval('.card-name',e=>e.textContent),/Red pair/);
  await click(page,'Color Library');await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===3);
  await page.click('[data-color-search]');await page.type('#color-search-input','Transparent');
  await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===1);
  await page.click('[data-clear-filters]');await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===3);
  assert.deepEqual(errors,[]);
 }finally{await close();}
});


test('hue sort keeps reds together and follows the active wheel arc',async()=>{
 const catalogColors=[
  ['Gray','#808080'],['Pure red','#FF0000'],['White','#FFFFFF'],['Black','#000000'],
  ['Blue','#0000FF'],['Red near 360','#FF0020'],['Orange red','#E62216'],['Rose tint','#F9C1BD'],
  ['Near neutral','#E8E2E2'],['Transparent red','#FF000000'],['Pink at 320','#FF00AA'],
  ['Muted violet-red','#E8E2E4'],
 ];
 const {page,close}=await open({catalogColors,query:'&mode=catalog'});try{
  const sort='.col-color .fm-header-sort-trigger';
  const order=()=>page.$$eval('.minimap-dot',dots=>dots.map(dot=>dot.title));
  await page.waitForSelector(sort);
  await page.click(sort);
  const colors=['Red near 360','Pure red','Orange red','Rose tint','Blue','Pink at 320'];
  const neutrals=['Gray','White','Black','Near neutral','Transparent red','Muted violet-red'];
  assert.deepEqual(await order(),[...colors,...neutrals]);
  await page.click(sort);
  assert.deepEqual(await order(),[...colors.toReversed(),...neutrals]);
  await page.click(sort);
  await page.click('[data-color-search]');
  await page.click('.swatch-color-panel [data-color-preset="red"]');
  const filtered=['Pink at 320','Red near 360','Pure red','Orange red','Rose tint'];
  await page.waitForFunction(()=>document.querySelectorAll('.minimap-dot').length===5);
  assert.deepEqual(await order(),filtered);
  assert.deepEqual(await page.$$eval('.card-name',cards=>cards.map(card=>card.textContent.trim())),filtered);
  await page.focus('.swatch-color-panel [data-color-field="saturationFrom"]');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(()=>document.querySelectorAll('.minimap-dot').length===7);
  assert.deepEqual(await order(),['Pink at 320','Muted violet-red','Red near 360','Pure red','Near neutral','Orange red','Rose tint']);
 }finally{await close();}
});

for(const {name,gradient,preset} of [
 {name:'filtered hue sorting uses the matching stop of a multicolor filament',gradient:true,preset:'blue'},
 {name:'a transparent matching stop does not hide a visible hue on the same filament',gradient:false,preset:'red'},
])test(name,async()=>{
 const {page,close}=await open({gradient});try{
  const sort='.col-color .fm-header-sort-trigger';
  await page.waitForSelector(sort);
  await page.click(sort);
  if(gradient)await page.click(sort);
  await page.click('[data-color-search]');
  await page.click(`.swatch-color-panel [data-color-preset="${preset}"]`);
  if(preset==='red')await page.click('.swatch-color-panel [data-color-harmony="triadic"]');
  await page.click('.swatch-color-panel input[type=checkbox]');
  await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===2);
  assert.deepEqual(await page.$$eval('.card-name',cards=>cards.map(card=>card.textContent.trim())),['Red pair','Blue']);
 }finally{await close();}
});

test('header selections replace legacy facet URLs and show restored choices',async()=>{
 const {page,close}=await open({query:'&m=PLA'});try{
  await page.waitForSelector('.col-material .fm-header-filter-trigger');await page.click('.col-material .fm-header-filter-trigger');
  assert.equal(await page.$eval('[data-value="PLA"]',e=>e.checked),true);
  await page.click('.fm-header-filter-panel.open .fm-header-filter-selection-actions button:nth-child(2)');await page.click('[data-value="PETG"]');await page.click('.fm-header-filter-panel.open .fm-btn-primary');
  await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===1);
  assert.match(await page.$eval('.card-name',e=>e.textContent),/Unknown/);
  assert.equal(new URL(page.url()).searchParams.has('m'),false);
 }finally{await close();}
});
test('inventory scope sorts spool counts numerically',async()=>{
 const {page,close}=await open({countSorting:true});try{
  await page.waitForSelector('.col-scope .fm-header-sort-trigger');
  await page.click('.col-scope .fm-header-sort-trigger');
  assert.deepEqual(await page.$$eval('.card-name',names=>names.map(e=>e.textContent.trim())),['Blue','Red pair','Unknown']);
  await page.click('.col-scope .fm-header-sort-trigger');
  assert.deepEqual(await page.$$eval('.card-name',names=>names.map(e=>e.textContent.trim())),['Unknown','Red pair','Blue']);
 }finally{await close();}
});


test('Color search highlights only while open and distributes harmony labels and icons evenly', async () => {
 const {page, close} = await open();
 const toggle = '[data-color-search]';
 const filterIcon = toggle + ' [data-color-filter-icon]';
 const nativeFilterIcon = '.native-color-anchor .fm-header-filter-trigger svg';
 const panel = '.swatch-color-sidebar';
 const modes = '.swatch-color-panel .fm-header-color-harmonies label';
 try {
  await page.waitForSelector(toggle + ':not(:disabled)');
  const nativePath = await page.$eval(nativeFilterIcon + ' path', path => path.getAttribute('d'));
  assert.equal(await page.$eval(filterIcon + ' path', path => path.getAttribute('d')), nativePath);
  const stroke = selector => page.$eval(selector, el => getComputedStyle(el).stroke);
  for (const theme of ['dark', 'light', 'brand']) {
   for (const width of [1400, 390]) {
    await page.setViewport({width, height: 900});
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
    const closedBorder = await page.$eval(toggle, el => getComputedStyle(el).borderTopColor);
    const closedFill = await page.$eval(toggle, el => getComputedStyle(el).backgroundColor);
    assert.equal(closedFill, 'rgba(0, 0, 0, 0)');
    assert.equal(await page.$eval(filterIcon, el => el.getAttribute('fill')), 'none');
    const inactiveStroke = await stroke(filterIcon);
    assert.equal(inactiveStroke, await stroke(nativeFilterIcon));
    if (process.env.CAPTURE_SWATCH) await page.screenshot({path: `${process.env.CAPTURE_SWATCH}/color-search-${theme}-${width}-closed.png`});
    await page.click(toggle);
    await page.waitForSelector(panel, {visible: true});
    assert.equal(await page.$eval(toggle, el => el.getAttribute('aria-expanded')), 'true');
    assert.notEqual(await page.$eval(toggle, el => getComputedStyle(el).backgroundColor), closedFill);
    assert.notEqual(await page.$eval(toggle, el => getComputedStyle(el).borderTopColor), closedBorder);
    assert.deepEqual(await page.$$eval(modes, labels => labels.map(label => {
     const icon = label.lastElementChild;
     const line = label.querySelector('.fm-color-harmony-name');
     const iconName = [...(icon?.classList ?? [])].find(name => name.startsWith('lucide-'));
     return [label.textContent.trim(), iconName, icon?.getAttribute('aria-hidden'), line && getComputedStyle(line).borderBottomWidth];
    })), [
     ['Single', 'lucide-circle-dot-icon', 'true', null],
     ['Complementary', 'lucide-arrow-left-right-icon', 'true', '2px'],
     ['Triadic', 'lucide-triangle-icon', 'true', '2px'],
    ]);
    const gaps = await page.$$eval(modes, labels => {
     const row = labels[0].parentElement.getBoundingClientRect();
     const [single, complementary, triadic] = labels.map(label => label.getBoundingClientRect());
     return [single.left - row.left, complementary.left - single.right, triadic.left - complementary.right, row.right - triadic.right];
    });
    assert.ok(Math.min(...gaps) > 0 && Math.max(...gaps) - Math.min(...gaps) < 1);
    await page.click('.swatch-color-panel [data-color-preset="blue"]');
    await page.click('.swatch-color-panel [data-color-harmony="single"]');
    await page.click(modes + ':has([data-color-harmony="triadic"]) svg');
    assert.equal(await page.$eval('[data-color-harmony="triadic"]', el => el.checked), true);
    const sidebarClear = panel + ' footer button';
    const toolbarClear = '[data-clear-filters]';
    for (const clear of [sidebarClear, toolbarClear]) {
     assert.equal(await page.$eval(clear, el => el.getAttribute('aria-label')), 'Clear filters');
     assert.equal(await page.$eval(clear, el => el.textContent.trim()), '');
     assert.equal(await stroke(clear + ' svg'), await stroke(nativeFilterIcon));
     assert.equal(await page.$eval(clear, el => getComputedStyle(el).borderRadius), '999px');
    }
    if (process.env.CAPTURE_SWATCH) await page.screenshot({path: `${process.env.CAPTURE_SWATCH}/color-search-${theme}-${width}-open.png`});
    await page.keyboard.press('Escape');
    await page.waitForSelector(panel, {hidden: true});
    await page.waitForSelector('[data-slot="dialog-overlay"]', {hidden: true});
    assert.equal(await page.$eval(toggle, el => el.getAttribute('aria-expanded')), 'false');
    assert.equal(await page.$eval(toggle, el => getComputedStyle(el).borderTopColor), closedBorder);
    assert.equal(await page.$eval(toggle, el => getComputedStyle(el).backgroundColor), closedFill);
    assert.equal(await page.$eval(filterIcon, el => el.getAttribute('fill')), 'none');
    assert.equal(await stroke(filterIcon), await stroke(nativeFilterIcon));
    assert.notEqual(await stroke(filterIcon), inactiveStroke);
    assert.equal(await page.$eval('#color-search-filter-status', el => el.textContent), 'Color filter active');
    if (process.env.CAPTURE_SWATCH) await page.screenshot({path: `${process.env.CAPTURE_SWATCH}/color-search-${theme}-${width}-filtered.png`});
    await page.click(toolbarClear);
    await page.waitForSelector(filterIcon + '[data-active="false"]', {timeout: 5000});
    assert.equal(await stroke(filterIcon), inactiveStroke);
   }
  }
 } finally { await close(); }
});

test('filter controls share one desktop row; results and Add color belong to tabs',async()=>{
 const {page,close}=await open();try{
  await page.waitForSelector('[data-color-search]:not(:disabled)');
  assert.equal(await page.$('nav input'),null);
  assert.equal(await page.$('[data-clear-filters]'),null);
  for(const mode of ['inventory','catalog']){
   await page.click(`#discovery-tab-${mode}`);
   const layout=await page.evaluate(()=>{
    const box=selector=>document.querySelector(selector).getBoundingClientRect().toJSON();
    return {views:box('.discovery-view-modes'),headers:box('.discovery-header-scroll'),hue:box('.col-color'),count:box('.results-count'),tabs:box('.discovery-mode-row'),color:box('[data-color-search]')};
   });
   assert.ok(await page.$eval('.discovery-controls',e=>e.getBoundingClientRect().height<=49),'stacking controls must not grow the row');
   assert.ok(await page.$eval('.col-name',cell=>{const label=document.createRange();label.selectNodeContents(cell.firstChild);return cell.querySelector('.fm-header-filter-wrap').getBoundingClientRect().top>=label.getBoundingClientRect().bottom;}),'buttons belong below the label');
   const cy=rect=>rect.y+rect.height/2;
   assert.ok(Math.abs(cy(layout.views)-cy(layout.color))<2);
   assert.ok(Math.abs(cy(layout.headers)-cy(layout.color))<2);
   assert.ok(layout.views.right<=layout.headers.left);
   assert.ok(layout.headers.right<=layout.color.left+1);
   assert.ok(Math.abs(layout.count.right-layout.tabs.right)<1);
   assert.ok(Math.abs(cy(layout.count)-cy(layout.tabs))<2);
   assert.ok(layout.color.left>=layout.hue.right && layout.color.left-layout.hue.right<=13,'Color search sits beside Hue');
   if(mode==='catalog')assert.ok(await page.$eval('[data-add-color]',e=>{const row=e.closest('.discovery-mode-row');return !!row&&e.getBoundingClientRect().right<=row.querySelector('.results-count').getBoundingClientRect().left;}));
  }
  await typeSearch(page,'Transparent');await page.waitForSelector('[data-clear-filters]');
  assert.equal(await page.$eval('[data-clear-filters] svg path',e=>e.getAttribute('d')),'M3 4h18l-7 8v2M10 18v-6L3 4m13 12 5 5m0-5-5 5');
  await page.click('[data-clear-filters]');await page.waitForSelector('[data-clear-filters]',{hidden:true});
  assert.equal(await page.$eval('[data-color-search]',e=>document.activeElement===e),true);
 }finally{await close();}
});


for(const [language,labels] of Object.entries({en:['Contains','Apply','Green'],de:['Enthält','Übernehmen','Grün'],fr:['Contient','Appliquer','Vert']}))test(`${language}: native filter menus and wheel use the host language`,async()=>{
 const {page,close}=await open({language});try{
  await page.waitForSelector('.col-name .fm-header-filter-trigger');await page.click('.col-name .fm-header-filter-trigger');
  assert.equal(await page.$eval('.fm-header-filter-panel.open option:checked',e=>e.textContent.trim()),labels[0]);
  assert.equal(await page.$eval('.fm-header-filter-panel.open .fm-btn-primary',e=>e.textContent.trim()),labels[1]);
  await page.keyboard.press('Escape');await page.click('[data-color-search]');
  assert.equal(await page.$eval('.swatch-color-panel [data-color-preset="green"]',e=>e.textContent.trim()),labels[2]);
 }finally{await close();}
});
for(const direction of ['legacy-location','legacy-scope'])test(`${direction}: stock and location filters cannot match different spools`,async()=>{
 const {page,close}=await open({splitSpools:true,query:direction==='legacy-location'?'&l=Shelf':'&i=on_hand_spools'});try{
  const key=direction==='legacy-location'?'scope':'location',value=direction==='legacy-location'?'on_hand_spools':'Shelf';
  await page.waitForSelector(`.col-${key} .fm-header-filter-trigger`);await page.click(`.col-${key} .fm-header-filter-trigger`);
  await page.click(`.fm-header-filter-panel.open [data-value="${value}"]`);await page.click('.fm-header-filter-panel.open .fm-btn-primary');
  assert.equal(await page.$('[id="board-card-filament:17"]'),null);
 }finally{await close();}
});
test('saved column filters can be cleared when the native module is unavailable',async()=>{
 const cf={name:{type:'text',operator:'contains',value:'Blue'}};
 const {page,close}=await open({failNativeFilters:true,query:'&cf='+encodeURIComponent(JSON.stringify(cf))});try{
  await page.waitForSelector('[role=alert]');
  assert.ok(await page.$('[data-clear-filters]'),'stored filters must keep their Clear action');
  await page.click('[data-clear-filters]');await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===3);
  assert.equal(new URL(page.url()).searchParams.has('cf'),false);
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'discovery-panel');
 }finally{await close();}
});

test('background refresh preserves an unapplied filter and focus',async()=>{
 const {page,close}=await open();try{
  await page.waitForSelector('.col-material .fm-header-filter-trigger');await page.click('.col-material .fm-header-filter-trigger');
  const choice='.fm-header-filter-panel.open [data-value="PLA"]';await page.click(choice);
  const refreshed=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/v1/filaments');
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await refreshed;await page.waitForNetworkIdle();
  assert.equal(await page.$eval(choice,e=>e.checked),true);
  assert.equal(await page.$eval(choice,e=>document.activeElement===e),true);
  await page.click('.fm-header-filter-panel.open .fm-btn-primary');assert.ok(new URL(page.url()).searchParams.get('cf')?.includes('PLA'));
 }finally{await close();}
});
test('Add color preserves recovery after native controls fail',async()=>{
 const options={failNativeFilters:true,nativeEditor:true,query:'&mode=catalog'};
 const {page,close}=await open(options);try{
  await page.waitForSelector('[role=alert]');await page.click('[data-add-color]');
  const handle=await page.waitForSelector('.native-color-editor-frame:not([hidden])');const editor=await handle.contentFrame();await editor.click('button[type=button]');
  await page.waitForSelector('.native-color-editor-frame',{hidden:true});assert.ok(await page.$('[role=alert]'));
  options.failNativeFilters=false;await page.click('[role=alert] button');await page.waitForSelector('[data-color-search]:not(:disabled)');
 }finally{await close();}
});

test('clearing legacy filters also resets native column menus',async()=>{
 const {page,close}=await open({query:'&m=PETG'});try{
  await page.waitForSelector('.col-material .fm-header-filter-trigger');await page.click('.col-material .fm-header-filter-trigger');
  assert.equal(await page.$eval('.fm-header-filter-panel.open [data-value="PETG"]',e=>e.checked),true);
  await page.keyboard.press('Escape');await page.click('[data-clear-filters]');
  await page.waitForFunction(()=>document.querySelectorAll('.card-name').length===3);await page.click('.col-material .fm-header-filter-trigger');
  assert.equal(await page.$eval('.fm-header-filter-panel.open [data-value="PETG"]',e=>e.checked),false);
 }finally{await close();}
});
