import {XMLParser,XMLValidator} from 'fast-xml-parser';
export type Env={DB:D1Database;ASSETS:Fetcher;MEDIA?:R2Bucket;SITE_URL:string;SITE_NAME:string;CONTACT_EMAIL?:string;ADSENSE_PUBLISHER_ID?:string;NEWSLETTER_ENABLED?:string;TURNSTILE_SECRET?:string;TURNSTILE_SITE_KEY?:string}
export type Category={slug:string;name:string;parent:string|null;sort_order:number}
export type Article={id:number;category:string;slug:string;headline:string;summary:string;body:string;author_id:number;author_name:string;author_bio:string;media_id:number;object_key:string;alt:string;credit:string;license:string;status:string;published_at:string;updated_at:string;breaking_until:string;featured:number;seo_title:string;seo_description:string;ai_assisted:number;views:number;category_name:string}
export type Source={id:number;name:string;url:string;category:string;license_note:string;terms_url:string;enabled:number;mode:'review'|'links';last_success:string;last_attempt:string;last_error:string;failures:number;next_attempt:string;etag:string;last_modified:string}
export type Incoming={id:number;source_id:number;original_url:string;normalized_title:string;headline:string;description:string;original_published:string|null;retrieved_at:string;category:string;confidence:number;status:string;publisher?:string}
export const iso=()=>new Date().toISOString();
export const dateOnly=(s:string|null|undefined):boolean=>!!s&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export const istDay=(ms=Date.now())=>new Date(ms+19800000).toISOString().slice(0,10);
export const dateLabel=(s:string|null|undefined)=>dateOnly(s)?new Intl.DateTimeFormat('te-IN',{dateStyle:'medium',timeZone:'Asia/Kolkata'}).format(new Date(s+'T00:00:00+05:30'))+' · సమయం తెలియదు':s&&Number.isFinite(Date.parse(s))?new Intl.DateTimeFormat('te-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(s)):'ప్రచురణ సమయం తెలియదు';
export function freshness(s:string|null|undefined,now=Date.now()){const t=s&&!dateOnly(s)?Date.parse(s):NaN;const minutes=(now-t)/60000;if(!Number.isFinite(minutes)||minutes<0)return 'unknown';if(minutes<15)return 'recent';if(minutes<60)return 'fresh';if(minutes<360)return 'today';if(minutes<1440)return 'day';return 'old'}
export function isBreaking(a:Pick<Article,'published_at'|'breaking_until'>,now=Date.now()){return !!a.breaking_until&&Date.parse(a.breaking_until)>now&&['recent','fresh','today','day'].includes(freshness(a.published_at,now))}
export const cutoff=(hours:number)=>new Date(Date.now()-hours*3600000).toISOString();
export function safeUrl(s:string){try{const u=new URL(s);if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||u.hostname.endsWith('.local')||u.hostname.endsWith('.internal')||/^[0-9.]+$/.test(u.hostname)||u.hostname.includes(':'))return '';return u.href}catch{return ''}}
export function canonical(s:string){const v=safeUrl(s);if(!v)return '';const u=new URL(v);u.hash='';for(const k of [...u.searchParams.keys()])if(/^utm_|^(fbclid|gclid|ref|mc_cid|mc_eid)$/i.test(k))u.searchParams.delete(k);u.searchParams.sort();return u.href}
export const normalize=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
export const slugify=(s:string)=>normalize(s).replace(/ +/g,'-').slice(0,120).replace(/-$/,'');
export function similarity(a:string,b:string){const x=new Set(normalize(a).split(' ').filter(Boolean)),y=new Set(normalize(b).split(' ').filter(Boolean));const common=[...x].filter(v=>y.has(v)).length;return common/(new Set([...x,...y]).size||1)}
export const articlePath=(a:Pick<Article,'category'|'slug'>)=>'/'+a.category+'/'+encodeURIComponent(a.slug)+'/';
export const xml=(s:unknown)=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
export const safeJson=(o:unknown)=>JSON.stringify(o).replace(/</g,'\\u003c').replace(/>/g,'\\u003e');
export function plain(s:unknown){return String(s??'').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|amp|lt|gt|quot|apos);/gi,m=>({'&nbsp;':' ','&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"}[m.toLowerCase()]||' ')).replace(/\s+/g,' ').trim()}
const arr=(x:any):any[]=>Array.isArray(x)?x:x?[x]:[];
const val=(x:any)=>typeof x==='object'&&x!==null?x['#text']??'':x??'';
export function parseFeed(raw:string){
 if(raw.length>1_500_000||/<!DOCTYPE|<!ENTITY/i.test(raw)||XMLValidator.validate(raw)!==true)throw Error('Not a valid, safe RSS/Atom XML document');
 const p=new XMLParser({ignoreAttributes:false,processEntities:true,parseTagValue:false,trimValues:true}).parse(raw);
 const rows=p.rss?.channel?.item??p.feed?.entry??p['rdf:RDF']?.item;
 if(!p.rss?.channel&&!p.feed&&!p['rdf:RDF'])throw Error('Unsupported XML feed');
 return arr(rows).slice(0,35).map(i=>{
   const link=arr(i.link).find(l=>typeof l==='string'||!l?.['@_rel']||l['@_rel']==='alternate');
   const url=canonical(String(link?.['@_href']??val(link)??''));
   const headline=plain(val(i.title)).slice(0,350);
   const description=plain(val(i.description??i.summary)).slice(0,500);
   const date=String(val(i.pubDate??i.published??i['dc:date']));
   const time=Date.parse(date);
   return {url,headline,description,published:Number.isFinite(time)&&time<=Date.now()+300000?new Date(time).toISOString():null}
 }).filter(i=>i.url&&i.headline)
}
const rules:[string,RegExp][]=[
 ['andhra-pradesh/visakhapatnam',/విశాఖ|vizag|visakhapatnam/i],['andhra-pradesh/vizianagaram',/విజయనగరం|vizianagaram/i],['telangana/hyderabad',/హైదరాబాద్|hyderabad/i],['andhra-pradesh',/ఆంధ్రప్రదేశ్|ఆంధ్ర ప్రదేశ్|andhra pradesh/i],['telangana',/తెలంగాణ|telangana/i],['sports',/క్రికెట్|క్రీడలు|cricket|football|sports/i],['education-jobs',/ఉద్యోగ|పరీక్ష|విద్య|exam|recruitment|admission/i],['technology',/టెక్నాలజీ|స్మార్ట్‌ఫోన్|artificial intelligence|technology/i],['health',/ఆరోగ్య|వైద్య|health|medical/i],['business',/స్టాక్ మార్కెట్|బ్యాంకింగ్|వ్యాపార|economy|banking/i],['cinema',/సినిమా|చిత్రం|cinema|film/i],['politics',/రాజకీయ|politics|election/i]
];
export function classify(headline:string,description:string,fallback:string){const found=rules.find(([,re])=>re.test(headline+' '+description));return found?{category:found[0],confidence:0.8}:{category:fallback||'national',confidence:0.5}}
export async function rows<T>(db:D1Database,sql:string,...args:unknown[]):Promise<T[]>{return (await db.prepare(sql).bind(...args).all<T>()).results}
export async function one<T>(db:D1Database,sql:string,...args:unknown[]):Promise<T|null>{return db.prepare(sql).bind(...args).first<T>()}
export const selectArticle='SELECT a.*, c.name category_name, au.name author_name,au.bio author_bio,m.object_key,m.alt,m.credit,m.license FROM articles a JOIN categories c ON c.slug=a.category LEFT JOIN authors au ON au.id=a.author_id LEFT JOIN media m ON m.id=a.media_id';
export const publicWhere="a.status='published' AND a.published_at IS NOT NULL AND a.published_at<=?";
export async function getCategories(db:D1Database){return rows<Category>(db,'SELECT * FROM categories ORDER BY sort_order, name')}
export async function publicArticles(db:D1Database,category='',limit=20,offset=0,latest=false){return rows<Article>(db,selectArticle+' WHERE '+publicWhere+(category?' AND (a.category=? OR a.category LIKE ?)':'')+(latest?' AND a.published_at>=?':'')+' ORDER BY a.published_at DESC LIMIT ? OFFSET ?',iso(),...(category?[category,category+'/%']:[]),...(latest?[cutoff(24)]:[]),limit,offset)}
export async function publicLinks(db:D1Database,category='',limit=12,ageHours=24){return rows<Incoming>(db,"SELECT i.*,s.name publisher FROM incoming i JOIN rss_sources s ON s.id=i.source_id WHERE s.enabled=1 AND s.mode='links' AND s.license_note<>'' AND i.status<>'rejected' AND i.category NOT IN ('politics','health','business') AND ((length(i.original_published)>10 AND i.original_published>=? AND i.original_published<=?) OR (length(i.original_published)=10 AND i.original_published>=? AND i.original_published<=?))"+(category?' AND (i.category=? OR i.category LIKE ?)':'')+" ORDER BY i.original_published DESC LIMIT ?",cutoff(Math.max(1,Math.min(168,ageHours))),iso(),istDay(Date.now()-Math.max(0,Math.min(6,Math.floor(ageHours/24)-1))*86400000),istDay(),...(category?[category,category+'/%']:[]),limit)}
