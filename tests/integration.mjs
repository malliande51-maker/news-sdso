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
const check=async(path,code,contains)=>{const r=await request(path);const text=await r.text();assert.equal(r.status,code,path+': '+text.slice(0,300));if(contains)assert.ok(text.includes(contains),path+' missing '+contains);if(code===200&&text.includes('<html'))for(const a of text.matchAll(/<a\s[^>]*>/g)){assert.ok(a[0].includes('target="_blank"'),path+' anchor missing new tab');assert.ok(a[0].includes('rel="noopener noreferrer"'),path+' anchor missing safe rel')}return text};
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
const orig=globalThis.fetch;globalThis.fetch=async()=>new Response('<rss version="2.0"><channel><item><title>DEMO feed item</title><link>https://example.org/feed-item</link><description>DEMO fixture</description><pubDate>'+now+'</pubDate></item></channel></rss>',{headers:{'Content-Type':'application/xml'}});
await worker.scheduled({},env,ctx);await Promise.all(pending.splice(0));
await worker.scheduled({},env,ctx);await Promise.all(pending.splice(0));globalThis.fetch=orig;
assert.equal(sql.prepare('SELECT count(*) n FROM incoming').get().n,1);assert.equal(sql.prepare('SELECT original_published FROM incoming').get().original_published,now);
assert.equal(sql.prepare("SELECT count(*) n FROM articles WHERE headline='DEMO feed item'").get().n,0);
await check('/',200,'DEMO test article');
// Licensed link display is separate from public articles; dates and rejected/sensitive stories stay guarded.
sql.prepare("UPDATE rss_sources SET mode='links',name='Factly Telugu' WHERE enabled=1").run();
const linkPage=await check('/',200,'తాజా లింకులు');
assert.ok(linkPage.includes('DEMO feed item')&&linkPage.includes('CC BY 4.0'));
assert.ok(linkPage.includes('href="https://example.org/feed-item" target="_blank" rel="noopener noreferrer"'));
assert.ok(!(await check('/news-sitemap.xml',200)).includes('feed-item'));
const incomingId=sql.prepare('SELECT id FROM incoming LIMIT 1').get().id;
sql.prepare("UPDATE incoming SET category='health' WHERE id=?").run(incomingId);
assert.ok(!(await check('/',200)).includes('DEMO feed item'));
sql.prepare("UPDATE incoming SET category='national',original_published=? WHERE id=?").run(new Date(Date.now()-49*3600000).toISOString(),incomingId);
const archivePage=await check('/',200,'DEMO feed item');
assert.ok(!archivePage.includes('class="source-ribbon"'));
await check('/national/',200,'DEMO feed item');
assert.ok(!(await check('/latest-news/',200)).includes('DEMO feed item'));
assert.ok(!(await check('/trending/',200)).includes('DEMO feed item'));
sql.prepare("UPDATE incoming SET original_published=? WHERE id=?").run(new Date(Date.now()-8*24*3600000).toISOString(),incomingId);
assert.ok(!(await check('/',200)).includes('DEMO feed item'));
sql.prepare("UPDATE incoming SET original_published=?,status='rejected' WHERE id=?").run(now,incomingId);
assert.ok(!(await check('/',200)).includes('DEMO feed item'));

res=await post('/admin/action',{action:'unpublish',id:'1'},cookie);assert.equal(res.status,303);await check('/national/demo-test/',404,'404');
const old=new Date(Date.now()-72*3600000).toISOString();sql.prepare("UPDATE articles SET status='published',published_at=? WHERE id=1").run(old);assert.ok(!(await check('/news-sitemap.xml',200,'urlset')).includes('demo-test'));assert.ok(!(await check('/latest-news/',200)).includes('DEMO test article'));
console.log('PASS: all public category/district routes, policy routes, admin authentication and all admin sections, author creation, publication/unpublication, SSR article metadata, search, sitemap, API, feed ingestion, duplicate prevention, old-news exclusion, 404.');
