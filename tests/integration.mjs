import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync} from 'node:fs';
import {randomBytes,pbkdf2Sync} from 'node:crypto';
import worker from '../.test-build/worker.mjs';
const sql=new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8'));
class Statement{
 constructor(query,args=[]){this.query=query;this.args=args}
 bind(...args){return new Statement(this.query,args)}
 async first(){return sql.prepare(this.query).get(...this.args)||null}
 async all(){return {results:sql.prepare(this.query).all(...this.args)}}
 async run(){const result=sql.prepare(this.query).run(...this.args);return {meta:{changes:Number(result.changes),last_row_id:Number(result.lastInsertRowid)}}}
}
const DB={prepare:q=>new Statement(q),batch:async stmts=>Promise.all(stmts.map(s=>s.run()))};
const env={DB,ASSETS:{fetch:async()=>new Response('asset')},SITE_URL:'https://news.sdso.in',SITE_NAME:'News SDSO'};
const pending=[];const ctx={waitUntil:p=>pending.push(p)};
const request=async(path,options={})=>worker.fetch(new Request('https://news.sdso.in'+path,options),env,ctx);
const check=async(path,code,contains)=>{const r=await request(path);const text=await r.text();assert.equal(r.status,code,path+': '+text.slice(0,300));if(contains)assert.ok(text.includes(contains),path+' missing '+contains);if(code===200&&text.includes('<html'))for(const a of text.matchAll(/<a\s[^>]*>/g)){assert.ok(a[0].includes('target="_self"'),path+' anchor missing same-tab navigation');assert.ok(a[0].includes('rel="noopener noreferrer"'),path+' anchor missing safe rel')}return text};
const post=(path,data,cookie)=>request(path,{method:'POST',headers:{Origin:'https://news.sdso.in',...(cookie?{Cookie:cookie}:{})},body:new URLSearchParams(data)});
const preview=await check('/',200,'News SDSO'); if(process.env.PREVIEW)writeFileSync('public/.preview.html',preview.replaceAll('href="/fonts/','href="fonts/').replaceAll('href="/styles.css','href="styles.css').replaceAll('src="/client.js','src="client.js'));await check('/andhra-pradesh/',200,'noindex');await check('/andhra-pradesh/visakhapatnam/',200,'విశాఖపట్నం');await check('/contact-us/',200,'సందేశం');await check('/search/?q=test',200,'noindex');await check('/does-not-exist/',404,'404');await check('/robots.txt',200,'/news-sitemap.xml');await check('/sitemap.xml',200,'urlset');await check('/feed.xml',200,'<rss');await check('/ads.txt',200,'not configured');await check('/admin/dashboard',303);
for(const cat of sql.prepare('SELECT slug FROM categories').all())await check('/'+cat.slug+'/',200);
const salt=randomBytes(16);const pass='Local-test-only-1234';const hash='pbkdf2$100000$'+salt.toString('hex')+'$'+pbkdf2Sync(pass,salt,100000,32,'sha256').toString('hex');
sql.prepare('INSERT INTO users(email,password_hash,role_id) VALUES(?,?,?)').run('test@example.org',hash,1);
let res=await post('/admin/login',{email:'test@example.org',password:pass});assert.equal(res.status,303);const cookie=res.headers.get('set-cookie').split(';')[0];assert.ok(cookie.startsWith('sdso_session='));
for(const p of ['dashboard','news','categories','sources','feeds','authors','media','seo','settings','analytics']){res=await request('/admin/'+p,{headers:{Cookie:cookie}});assert.equal(res.status,200,p+': '+(await res.text()).slice(0,200))}
res=await post('/admin/action',{action:'save-author',name:'DEMO test author',bio:'DEMO test author for automated test only'},cookie);assert.equal(res.status,303);
res=await post('/admin/action',{action:'save-article',headline:'DEMO test article',slug:'demo-test',summary:'DEMO only',body:'DEMO test article content. This fixture exists only inside an in-memory test database and must never be published to production.',category:'national',author_id:'1',decision:'published',verified:'on',publisher:'DEMO source',source_url:'https://example.org/demo'},cookie);assert.equal(res.status,303,await res.clone().text());
await check('/national/demo-test/',200,'NewsArticle');await check('/news-sitemap.xml',200,'DEMO test article');await check('/search/?q=DEMO',200,'DEMO test article');await check('/api/news',200,'demo-test');
const now=new Date().toISOString();
const orig=globalThis.fetch;globalThis.fetch=async()=>new Response('<rss version="2.0"><channel><item><title>DEMO తెలుగు వార్తా సమాచారం</title><link>https://example.org/feed-item</link><description>DEMO fixture</description><pubDate>'+now+'</pubDate></item></channel></rss>',{headers:{'Content-Type':'application/xml'}});
await worker.scheduled({},env,ctx);await Promise.all(pending.splice(0));
await worker.scheduled({},env,ctx);await Promise.all(pending.splice(0));globalThis.fetch=orig;
assert.equal(sql.prepare('SELECT count(*) n FROM incoming').get().n,1);assert.equal(sql.prepare('SELECT original_published FROM incoming').get().original_published,now);
assert.equal(sql.prepare("SELECT count(*) n FROM articles WHERE headline='DEMO తెలుగు వార్తా సమాచారం'").get().n,0);
await check('/',200,'DEMO test article');
// Licensed link display is separate from public articles; dates and rejected/sensitive stories stay guarded.
sql.prepare("UPDATE rss_sources SET mode='links',name='Factly Telugu' WHERE enabled=1").run();
const linkPage=await check('/',200,'తాజా లింకులు');
assert.ok(linkPage.includes('DEMO తెలుగు వార్తా సమాచారం')&&linkPage.includes('CC BY 4.0'));
assert.ok(linkPage.includes('href="https://example.org/feed-item" target="_self" rel="noopener noreferrer"'));
assert.ok(!(await check('/news-sitemap.xml',200)).includes('feed-item'));
const incomingId=sql.prepare('SELECT id FROM incoming LIMIT 1').get().id;
sql.prepare("UPDATE incoming SET category='health' WHERE id=?").run(incomingId);
assert.ok(!(await check('/',200)).includes('DEMO తెలుగు వార్తా సమాచారం'));
sql.prepare("UPDATE incoming SET category='national',original_published=? WHERE id=?").run(new Date(Date.now()-49*3600000).toISOString(),incomingId);
const archivePage=await check('/',200,'DEMO తెలుగు వార్తా సమాచారం');
assert.ok(!archivePage.includes('class="source-ribbon"'));
await check('/national/',200,'DEMO తెలుగు వార్తా సమాచారం');
assert.ok(!(await check('/latest-news/',200)).includes('DEMO తెలుగు వార్తా సమాచారం'));
assert.ok(!(await check('/trending/',200)).includes('DEMO తెలుగు వార్తా సమాచారం'));
sql.prepare("UPDATE incoming SET original_published=? WHERE id=?").run(new Date(Date.now()-8*24*3600000).toISOString(),incomingId);
assert.ok(!(await check('/',200)).includes('DEMO తెలుగు వార్తా సమాచారం'));
sql.prepare("UPDATE incoming SET original_published=?,status='rejected' WHERE id=?").run(now,incomingId);
assert.ok(!(await check('/',200)).includes('DEMO తెలుగు వార్తా సమాచారం'));

res=await post('/admin/action',{action:'unpublish',id:'1'},cookie);assert.equal(res.status,303);await check('/national/demo-test/',404,'404');
const old=new Date(Date.now()-72*3600000).toISOString();sql.prepare("UPDATE articles SET status='published',published_at=? WHERE id=1").run(old);assert.ok(!(await check('/news-sitemap.xml',200,'urlset')).includes('demo-test'));assert.ok(!(await check('/latest-news/',200)).includes('DEMO test article'));
// Run the actual scheduled handler with mocked publisher HTML and the auto-registered sources.
// No demo content or mock network response is used in production.
assert.equal(sql.prepare("SELECT count(*) n FROM rss_sources WHERE url LIKE 'https://www.pib.gov.in/allRel.aspx%' OR url LIKE 'https://www.pmindia.gov.in/te/%'").get().n,7);
sql.prepare("UPDATE rss_sources SET enabled=0").run();
sql.prepare("UPDATE rss_sources SET name='PIB English - అధికారిక ప్రకటనలు' WHERE url='https://www.pib.gov.in/allRel.aspx?lang=1&reg=1'" ).run();
sql.prepare("UPDATE rss_sources SET name='PM India Telugu - అధికారిక ప్రకటనలు' WHERE url LIKE 'https://www.pmindia.gov.in/te/%'" ).run();
sql.prepare("UPDATE rss_sources SET enabled=1,mode='links',next_attempt=NULL,last_attempt=NULL WHERE url LIKE 'https://www.pmindia.gov.in/te/%' OR url='https://www.pib.gov.in/allRel.aspx?lang=1&reg=1'").run();
const testPhoto='https://static.pib.gov.in/WriteReadData/userfiles/image/2026/dec/DEMO-event.jpeg';
const istDayLabel=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}).format(new Date());
const oldFetch=globalThis.fetch;
const officialFetch=async(url)=>{
 const u=new URL(String(url));
 if(u.hostname==='www.pmindia.gov.in')return new Response('<h3><a href="https://www.pmindia.gov.in/te/news_updates/demo-telangana/">DEMO తెలంగాణ సమాచారం</a></h3><span class="date">'+istDayLabel+'</span>');
 if(u.pathname==='/allRel.aspx')return new Response('<a href="/PressReleaseDetail.aspx?PRID=1234567">DEMO Andhra Pradesh notice</a>');
 if(u.pathname==='/PressReleasePage.aspx'){
  const past=new Date(Date.now()-60*60000);
  const stamp=new Intl.DateTimeFormat('en-US',{day:'2-digit',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true,timeZone:'Asia/Kolkata'}).formatToParts(past);
  const field=type=>stamp.find(p=>p.type===type).value;
  return new Response('<h1>DEMO Andhra Pradesh notice</h1><div>Posted On: '+field('day')+' '+field('month')+' '+field('year')+' '+field('hour')+':'+field('minute')+field('dayPeriod')+' by PIB Delhi</div><div id="pibReleaseBody"><div><img src="https://static.pib.gov.in/WriteReadData/userfiles/image/twitter-icon.jpg" style="width:20px;height:20px"><img src="'+testPhoto+'" style="height:400px; width:600px"></div></div>');
 }
 throw Error('Unexpected test request');
};
globalThis.fetch=officialFetch;
await worker.scheduled({},env,ctx);await Promise.all(pending.splice(0));
await worker.scheduled({},env,ctx);await Promise.all(pending.splice(0));
globalThis.fetch=oldFetch;
assert.equal(sql.prepare("SELECT count(*) n FROM incoming WHERE headline LIKE 'DEMO తెలంగాణ%' OR headline='DEMO Andhra Pradesh notice'").get().n,2);
assert.match(sql.prepare("SELECT original_published FROM incoming WHERE headline LIKE 'DEMO తెలంగాణ%'").get().original_published,/^\d{4}-\d{2}-\d{2}$/);
await check('/telangana/',200,'DEMO తెలంగాణ సమాచారం');
assert.ok(!(await check('/andhra-pradesh/',200)).includes('DEMO Andhra Pradesh notice'));
const officialHome=await check('/',200,'DEMO తెలంగాణ సమాచారం');
assert.ok(officialHome.includes('class="source-card'));
assert.ok(officialHome.includes('category-directory'));
assert.ok(officialHome.includes('అధికారిక ప్రాంతీయ వార్తా మూలాలు'));
const health=await request('/admin/dashboard',{headers:{Cookie:cookie}});
assert.equal(health.status,200);
const healthHtml=await health.text();
assert.ok(healthHtml.includes('Latest source publication (IST)')&&healthHtml.includes('Total collected')&&healthHtml.includes('Fresh items'));
assert.equal(sql.prepare("SELECT count(*) n FROM articles WHERE headline LIKE 'DEMO తెలంగాణ%' OR headline='DEMO Andhra Pradesh notice'").get().n,0);
// Workers AI calls are mocked, so tests never consume live AI credits or publish test data.
let aiCalls=0;
env.AI={run:async(model,input)=>{
 assert.equal(model,'@cf/ai4bharat/indictrans2-en-indic-1B');assert.equal(input.target_language,'tel_Telu');assert.equal(input.text,'DEMO Andhra Pradesh notice');
 aiCalls++;return {translations:['ఆంధ్రప్రదేశ్ అధికారిక ప్రకటన']};
}};
globalThis.fetch=officialFetch;
const before=sql.prepare("SELECT headline,original_published,original_url FROM incoming WHERE headline='DEMO Andhra Pradesh notice'").get();
// Previously rejected v1 records should be immediately retried; admin-only manual action.
const oldItem=sql.prepare("SELECT id,headline,original_url FROM incoming WHERE headline='DEMO Andhra Pradesh notice'").get();
const src=sql.prepare("SELECT url FROM rss_sources WHERE url='https://www.pib.gov.in/allRel.aspx?lang=1&reg=1'").get();
sql.prepare("INSERT INTO site_settings(key,value) VALUES(?,?)").run('headline_te_v1:'+oldItem.id,JSON.stringify({original:oldItem.headline,url:oldItem.original_url,source:src.url,text:'',updated_at:now,retry_at:new Date(Date.now()+12*3600000).toISOString()}));
assert.equal((await post('/admin/action',{action:'translate-feeds'})).status,303);
assert.equal(aiCalls,0);
const manual=await post('/admin/action',{action:'translate-feeds'},cookie);
assert.equal(manual.status,303);
assert.match(decodeURIComponent(manual.headers.get('location')),/1 Telugu headline/);
await worker.scheduled({},env,ctx);await Promise.all(pending.splice(0));
globalThis.fetch=oldFetch;
assert.equal(aiCalls,1,'eligible official headline translated once; existing native Telugu not translated');
assert.deepEqual(sql.prepare("SELECT headline,original_published,original_url FROM incoming WHERE headline='DEMO Andhra Pradesh notice'").get(),before);
const translated=await check('/andhra-pradesh/',200,'ఆంధ్రప్రదేశ్ అధికారిక ప్రకటన');
assert.ok(translated.includes('AI తెలుగు అనువాదం'));
assert.ok(translated.includes('src="'+testPhoto+'"'),'Associated source image displayed');
assert.ok(translated.includes('చిత్రం: PIB అధికారిక వార్తా ప్రకటన'));
assert.ok(!translated.includes('twitter-icon.jpg'));
assert.ok(translated.includes('referrerPolicy="no-referrer"')||translated.includes('referrerpolicy="no-referrer"'));
assert.ok((await request('/')).headers.get('content-security-policy').includes('https://static.pib.gov.in'));
assert.ok(translated.includes('DEMO Andhra Pradesh notice'));
// Validated English-source headlines open the translated full website; native Telugu and the original fallback keep direct URLs.
const googleUrl='https://translate.google.com/translate?sl=en&tl=te&u='+encodeURIComponent(before.original_url);
const escapedUrl=googleUrl.replaceAll('&','&amp;');
const escapedOriginal=before.original_url.replaceAll('&','&amp;');
for(const path of ['/','/andhra-pradesh/','/latest-news/']){
 const html=await check(path,200,'ఆంధ్రప్రదేశ్ అధికారిక ప్రకటన');
 assert.ok(html.includes('href="'+escapedUrl+'" target="_self" rel="noopener noreferrer"'),path+' needs translated destination');
 assert.ok(html.includes('href="'+escapedOriginal+'" target="_self" rel="noopener noreferrer">అసలు ఆంగ్ల వార్త'),path+' needs original fallback');
}
const native=await check('/telangana/',200,'DEMO తెలంగాణ సమాచారం');
assert.ok(native.includes('href="https://www.pmindia.gov.in/te/news_updates/demo-telangana/"'));
assert.ok(!native.includes('translate.google.com/translate?'));
const aiHealth=await request('/admin/dashboard',{headers:{Cookie:cookie}});const aiHtml=await aiHealth.text();assert.ok(aiHtml.includes('1 Telugu headline(s) saved')&&aiHtml.includes('Translate now'));
const sourceId=sql.prepare("SELECT id FROM rss_sources WHERE url='https://www.pib.gov.in/allRel.aspx?lang=1&reg=1'").get().id;
// Disabled or review sources must not leak their translated headlines.
sql.prepare("UPDATE rss_sources SET mode='review' WHERE id=?").run(sourceId);
assert.ok(!(await check('/',200)).includes('ఆంధ్రప్రదేశ్ అధికారిక ప్రకటన'));
sql.prepare("UPDATE rss_sources SET mode='links' WHERE id=?").run(sourceId);
// A protected, sensitive headline is skipped, and invalid/number-changing AI results are never shown.
const makeItem=(headline,slug)=>sql.prepare("INSERT INTO incoming(source_id,original_url,normalized_title,headline,description,original_published,retrieved_at,category,confidence) VALUES(?,?,?,?,?,?,?,?,?)").run(sourceId,'https://www.pib.gov.in/PressReleasePage.aspx?PRID='+slug,headline.toLowerCase(),headline,'',now,now,'national',.8);
makeItem('DEMO science event with 10 exhibits','7654321');
makeItem('DEMO election campaign notice','7654322');
env.AI={run:async()=>{aiCalls++;return {translations:['విజ్ఞాన ప్రదర్శనలో 20 అంశాలు']}}};
globalThis.fetch=officialFetch;await worker.scheduled({},env,ctx);await Promise.all(pending.splice(0));globalThis.fetch=oldFetch;
assert.equal(aiCalls,2,'sensitive headline not sent; invalid numeral change withheld');
assert.ok(!(await check('/',200)).includes('విజ్ఞాన ప్రదర్శనలో 20 అంశాలు'));
assert.ok(!(await check('/',200)).includes('DEMO science event with 10 exhibits'));
assert.ok((await (await request('/admin/dashboard',{headers:{Cookie:cookie}})).text()).includes('numeric facts differ'));
// Service failure keeps existing links live.
makeItem('DEMO new scientific conference','7654323');
env.AI={run:async()=>{aiCalls++;throw Error('mock AI unavailable')}};
globalThis.fetch=officialFetch;await worker.scheduled({},env,ctx);await Promise.all(pending.splice(0));globalThis.fetch=oldFetch;
assert.equal(aiCalls,3);assert.ok(!(await check('/',200)).includes('DEMO new scientific conference'));
await check('/',200,'ఆంధ్రప్రదేశ్ అధికారిక ప్రకటన');
assert.ok(sql.prepare("SELECT value FROM site_settings WHERE key='translation_te_pause'").get());
console.log('PASS: AI translation caching, original dates and links, source and sensitivity gates, numeral validation, graceful AI failure.');
console.log('PASS: all public category/district routes, policy routes, admin authentication and all admin sections, author creation, publication/unpublication, SSR article metadata, search, sitemap, API, feed ingestion, duplicate prevention, old-news exclusion, 404.');

// Actual production regional registration and category presentation, with synthetic test fixtures only.
const apSource=sql.prepare("SELECT id FROM rss_sources WHERE url='https://www.pib.gov.in/allRel.aspx?lang=46&reg=45'").get().id;
sql.prepare("UPDATE rss_sources SET enabled=1,mode='links' WHERE id=?").run(apSource);
const regionalHeadline='DEMO విశాఖపట్నంలో డిజిటల్ పరిశ్రమ అభివృద్ధి';
sql.prepare("INSERT INTO incoming(source_id,original_url,normalized_title,headline,description,original_published,retrieved_at,category,confidence) VALUES(?,?,?,?,?,?,?,?,?)").run(apSource,'https://www.pib.gov.in/PressReleasePage.aspx?PRID=8765432',regionalHeadline,regionalHeadline,'',now,now,'andhra-pradesh/visakhapatnam',.8);
for(const path of ['/','/andhra-pradesh/','/andhra-pradesh/visakhapatnam/','/technology/','/business/'])await check(path,200,regionalHeadline);
console.log('PASS: regional source pack and multi-category Telugu news routing.');

// Exercise the monthly archive adapter end-to-end with local test fixtures only.
const teSource=sql.prepare("SELECT id FROM rss_sources WHERE url='https://www.pib.gov.in/allRel.aspx?lang=16&reg=5'").get().id;
sql.prepare("UPDATE rss_sources SET enabled=0").run();
sql.prepare("UPDATE rss_sources SET enabled=1,mode='links',next_attempt=NULL,last_attempt=NULL,name=? WHERE id=?").run('PIB Telugu - అధికారిక ప్రకటనలు',teSource);
const regionalSource=sql.prepare("SELECT id FROM rss_sources WHERE url='https://www.pib.gov.in/allRel.aspx?lang=46&reg=45'").get().id;
sql.prepare("UPDATE rss_sources SET enabled=1,mode='links',next_attempt=NULL,last_attempt=NULL,name=? WHERE id=?").run('PIB Telugu - విజయవాడ',regionalSource);
const archiveTime=new Date(Date.now()-48*3600000);
const archiveDay=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}).format(archiveTime);
const stampParts=new Intl.DateTimeFormat('en-US',{day:'2-digit',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true,timeZone:'Asia/Kolkata'}).formatToParts(archiveTime);
const f=type=>stampParts.find(x=>x.type===type).value;
const titles={'9876541':'DEMO తెలంగాణ హైదరాబాద్ క్రీడా పోటీలు','9876542':'DEMO రాష్ట్రపతి తెలంగాణ పర్యటన','9876543':'DEMO ఆంధ్రప్రదేశ్ హరిత పరిశ్రమల సమాచారం'};
const archiveLink=(id)=>'<li><a href="/PressReleseDetail.aspx?PRID='+id+'">'+titles[id]+'</a><span>Posted on: '+archiveDay+'</span></li>';
globalThis.fetch=async(url)=>{
 const u=new URL(String(url));
 if(u.pathname==='/allRel.aspx')return new Response('<html>no new releases today</html>');
 if(u.pathname==='/AllRelease.aspx')return new Response('<ul>'+((u.searchParams.get('reg')==='45')?archiveLink('9876543'):archiveLink('9876541')+archiveLink('9876542'))+'</ul>');
 if(u.pathname==='/PressReleasePage.aspx'&&titles[u.searchParams.get('PRID')])return new Response('<h1 id="Titleh2">'+titles[u.searchParams.get('PRID')]+'</h1><div>నాడు పోస్టు చేయడమైనది: '+f('day')+' '+f('month')+' '+f('year')+' '+f('hour')+':'+f('minute')+f('dayPeriod')+' by PIB Hyderabad</div><div id="pibReleaseBody"><img src="'+testPhoto+'" style="width:600px;height:400px"></div>');
 throw Error('Unmocked archive request');
};
await worker.scheduled({},env,ctx);await Promise.all(pending.splice(0));globalThis.fetch=oldFetch;
await check('/sports/',200,titles['9876541']);
await check('/telangana/',200,titles['9876541']);
await check('/politics/',200,titles['9876542']);
await check('/andhra-pradesh/',200,titles['9876543']);
assert.ok(!(await check('/latest-news/',200)).includes(titles['9876541']));
assert.ok((await check('/sports/',200)).includes('src="'+testPhoto+'"'));
console.log('PASS: actual archive discovery, same-window routing, regional sports, official governance, source photos and freshness.');
