import {type Env,type Source,type Incoming,canonical,parseFeed,normalize,similarity,classify,rows,iso,cutoff,safeUrl,istDay,translationEligible,savedTranslation,checkTranslation,type TranslationRecord,pibPhotoSource,nasaPhotoSource,hasTelugu} from './core.ts';
import {officialSources,regionalSources,pibLists,pibHome,pibArchive,pibArchiveUrls,recentRegionalRecovery,PMO_LIST,PMO_HOME,PIB_EN_LIST,PIB_TE_LIST,parsePmoLatest,pibListUrls,parsePibRelease,parsePibPhoto,pibEnglishSibling,pibLinksBack,parseNasaPhoto,type OfficialItem} from './official-feeds.ts';
// Follow only HTTPS redirects within the approved publisher's host (www alias allowed).
// Never automatically follow a redirect to an unrelated domain or an unsafe URL.
export async function fetchApprovedFeed(url:string,headers:Record<string,string>,fetcher:typeof fetch=fetch){
 const approved=safeUrl(url);if(!approved)throw Error('Only approved public HTTPS feed URLs permitted');
 const publisher=(value:string)=>new URL(value).hostname.toLowerCase().replace(/^www\./,'');
 const host=publisher(approved),signal=AbortSignal.timeout(12000),seen=new Set<string>();let current=approved;
 for(let redirects=0;redirects<=4;redirects++){
  if(seen.has(current))throw Error('RSS redirect loop');seen.add(current);
  const res=await fetcher(current,{headers,redirect:'manual',signal});
  if(![301,302,303,307,308].includes(res.status))return res;
  const location=res.headers.get('location');await res.body?.cancel();
  if(!location)throw Error('RSS redirect missing Location header');
  const next=safeUrl(new URL(location,current).href);
  if(!next||publisher(next)!==host)throw Error('RSS redirect to unapproved publisher host');
  if(redirects===4)throw Error('Too many RSS redirects');current=next;
 }
 throw Error('Too many RSS redirects');
}
async function readBounded(res:Response){const reader=res.body?.getReader();if(!reader)throw Error('Empty feed');const decoder=new TextDecoder();let raw='',bytes=0;while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>1_500_000){await reader.cancel();throw Error('RSS too large')}raw+=decoder.decode(value,{stream:true})}return raw+decoder.decode()}
// Auto-register the reviewed source pack once, preserving any later admin disable/delete changes.
async function registerOfficialSources(db:D1Database){
 const marker=await db.prepare("SELECT value FROM site_settings WHERE key='official_source_pack_v1'").first();
 if(!marker)await db.batch([...officialSources.map(s=>db.prepare("INSERT OR IGNORE INTO rss_sources(name,url,category,license_note,terms_url,enabled,mode) VALUES(?,?,?,?,?,1,'links')").bind(...s)),db.prepare("INSERT OR IGNORE INTO site_settings(key,value) VALUES('official_source_pack_v1','1')")]);
 const regional=await db.prepare("SELECT value FROM site_settings WHERE key='regional_source_pack_v1'").first();
 if(!regional)await db.batch([...regionalSources.map(s=>db.prepare("INSERT OR IGNORE INTO rss_sources(name,url,category,license_note,terms_url,enabled,mode) VALUES(?,?,?,?,?,1,'links')").bind(...s)),db.prepare("INSERT OR IGNORE INTO site_settings(key,value) VALUES('regional_source_pack_v1','1')")]);
 // One-time retry of enabled official sources when archive discovery improves; never enable disabled sources.
 const archive=await db.prepare("SELECT value FROM site_settings WHERE key='official_archive_v2'").first();
 if(!archive)await db.batch([db.prepare("UPDATE rss_sources SET last_attempt=NULL,next_attempt=NULL WHERE enabled=1 AND url IN ("+pibLists.map(()=>'?').join(',')+")").bind(...pibLists),db.prepare("INSERT OR IGNORE INTO site_settings(key,value) VALUES('official_archive_v2','1')")]);

}
async function officialHtml(url:string,headers:Record<string,string>){
 const res=await fetchApprovedFeed(url,{...headers,Accept:'text/html, application/xhtml+xml'});
 if(!res.ok)throw Error('Official page HTTP '+res.status);
 return readBounded(res);
}
async function readOfficialSource(s:Source,db:D1Database,headers:Record<string,string>):Promise<{items:OfficialItem[];detail:string}>{
 if(s.url===PMO_LIST){
  let items=parsePmoLatest(await officialHtml(PMO_LIST,headers));
  if(!items.length)items=parsePmoLatest(await officialHtml(PMO_HOME,headers));
  return {items,detail:items.length?'Official Telugu headline links; source calendar dates preserved':'Official PM India page: no dated Telugu headlines'};
 }
 let daily:string[]=[],archive:string[]=[],listError='';
 try{daily=pibListUrls(await officialHtml(s.url,headers),s.url)}catch(e){listError=String(e).slice(0,120)}
 // The publisher's AllRelease.aspx monthly archive is distinct from allRel.aspx today's list.
 // Native Telugu and state sources also search the archive when today's page has no new items.
 if(s.url!==PIB_EN_LIST||daily.length<4){
  try{archive=pibArchiveUrls(await officialHtml(pibArchive(s.url),headers),s.url)}catch(e){console.warn('PIB archive fetch',String(e).slice(0,120))}
 }
 let urls=[...new Set([...daily.slice(0,12),...archive,...recentRegionalRecovery(s.url)])].slice(0,60);
 if(!urls.length){
  try{urls=pibListUrls(await officialHtml(pibHome(s.url),headers),s.url)}catch(e){if(listError)throw Error(listError)}
 }
 if(!urls.length){if(listError)throw Error(listError);return {items:[],detail:'Official PIB daily list/archive currently has no dated releases'}}
 const known=await rows<{original_url:string}>(db,'SELECT original_url FROM incoming WHERE original_url IN ('+urls.map(()=>'?').join(',')+')',...urls);
 const retry=await rows<{key:string}>(db,"SELECT key FROM site_settings WHERE key IN ("+urls.map(()=>'?').join(',')+") AND value>?",...urls.map(u=>'pib_checked_v2:'+u),iso());
 const skipped=new Set(retry.map(x=>x.key.slice('pib_checked_v2:'.length)));
 const knownSet=new Set(known.map(k=>k.original_url)),pending=urls.filter(u=>!knownSet.has(u)&&!skipped.has(u)).slice(0,s.url===PIB_EN_LIST?5:4);
 const results=await Promise.allSettled(pending.map(async u=>parsePibRelease(await officialHtml(u,headers),u)));
 const items=results.flatMap(r=>r.status==='fulfilled'&&r.value&&r.value.published?[r.value]:[]);
 // Prevent a broken or duplicate release from starving newer archive results on every cron.
 if(pending.length)await db.batch(pending.map((u,i)=>db.prepare("INSERT INTO site_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind('pib_checked_v2:'+u,new Date(Date.now()+((results[i].status==='fulfilled'&&results[i].value)?12:2)*3600000).toISOString())));
 if(pending.length&&!items.length)throw Error('PIB releases did not return matching dated headlines; will retry');
 return {items,detail:'Official PIB: '+daily.length+' daily, '+archive.length+' recent archive links; '+items.length+' dated releases verified'};

}
// Dedicated English-to-Indic translation model. Strict output checks and capped retries.
const TRANSLATION_MODEL='@cf/ai4bharat/indictrans2-en-indic-1B';
const TRANSLATION_VERSION=2;
const DAILY_TRANSLATIONS=60;
const TRANSLATION_BATCH=3;
async function setTranslationSetting(db:D1Database,key:string,value:string){await db.prepare('INSERT INTO site_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(key,value).run()}
async function translationStatus(db:D1Database,message:string){await setTranslationSetting(db,'translation_te_status',JSON.stringify({message,checked_at:iso(),model:TRANSLATION_MODEL}));return message}
export async function translateHeadlines(env:Env){
 const db=env.DB;
 if(!env.AI)return translationStatus(db,'Workers AI binding is not connected');
 // Manual and cron runs share this lease and the daily budget.
 const leaseUntil=new Date(Date.now()+240000).toISOString();
 const lease=await db.prepare("INSERT INTO site_settings(key,value) VALUES('translation_te_lease',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE site_settings.value<?").bind(leaseUntil,iso()).run();
 if(!lease.meta.changes)return 'అనువాదం ఇప్పటికే జరుగుతోంది. కొద్దిసేపటి తర్వాత చూడండి.';
 try{
  const day=iso().slice(0,10),budgetKey='translation_te_budget:'+day;
  const budget=await db.prepare('SELECT value FROM site_settings WHERE key=?').bind(budgetKey).first<{value:string}>();
  let used=Number(budget?.value||0);
  if(!Number.isFinite(used)||used<0)used=DAILY_TRANSLATIONS;
  if(used>=DAILY_TRANSLATIONS)return translationStatus(db,'Daily translation limit reached; resumes next UTC day');
  const pause=await db.prepare("SELECT value FROM site_settings WHERE key='translation_te_pause'").first<{value:string}>();
  if(pause&&pause.value>iso())return translationStatus(db,'AI cooldown active until '+pause.value+'; retry automatically');
  const candidates=await rows<Incoming>(db,"SELECT i.*,s.name publisher,s.url source_url,s.terms_url source_terms_url,t.value translation_record FROM incoming i JOIN rss_sources s ON s.id=i.source_id LEFT JOIN site_settings t ON t.key='headline_te_v1:'||i.id WHERE s.enabled=1 AND s.mode='links' AND s.license_note<>'' AND s.terms_url<>'' AND i.status<>'rejected' AND i.category NOT IN ('politics','health','viral') AND (s.name='NASA Science and Technology' OR s.name LIKE 'PIB English - %') AND i.headline NOT GLOB '*[అ-హ]*' AND ((length(i.original_published)>10 AND i.original_published>=? AND i.original_published<=?) OR (length(i.original_published)=10 AND i.original_published>=? AND i.original_published<=?)) AND (t.value IS NULL OR (json_valid(t.value) AND (coalesce(json_extract(t.value,'$.retry_at'),'9999')<=? OR (coalesce(json_extract(t.value,'$.text'),'')='' AND coalesce(json_extract(t.value,'$.attempt_version'),0)<?)))) ORDER BY CASE WHEN i.category LIKE 'andhra-pradesh%' OR i.category LIKE 'telangana%' THEN 0 ELSE 1 END,i.original_published DESC LIMIT 100",cutoff(168),iso(),istDay(Date.now()-6*86400000),istDay(),iso(),TRANSLATION_VERSION);
  const todo=candidates.filter(i=>{const t=savedTranslation(i);return translationEligible(i)&&(!t||(!t.text&&((t.attempt_version||0)<TRANSLATION_VERSION||!t.retry_at||t.retry_at<=iso()))) }).slice(0,Math.min(TRANSLATION_BATCH,DAILY_TRANSLATIONS-used));
  if(!todo.length){const previous=await db.prepare("SELECT value FROM site_settings WHERE key='translation_te_status'").first();return previous?'ప్రస్తుతం కొత్త అనువాదాలు సిద్ధంగా లేవు.':translationStatus(db,'No eligible English headlines awaiting translation');}
  let completed=0,skipped=0;const reasons:Record<string,number>={};
  for(const item of todo){
   // Stop before lease expiry, so overlapping runs cannot spend the same budget.
   if(Date.now()+30000>=Date.parse(leaseUntil))break;
   used++;await setTranslationSetting(db,budgetKey,String(used));
   let result:unknown;
   try{
    result=await env.AI.run(TRANSLATION_MODEL,{text:item.headline,target_language:'tel_Telu'});
   }catch(e){
    await setTranslationSetting(db,'translation_te_pause',new Date(Date.now()+30*60000).toISOString());
    console.error('IndicTrans2 inference failed',String(e).slice(0,200));
    return translationStatus(db,completed+' saved; AI inference unavailable. Retry in 30 minutes. '+used+'/'+DAILY_TRANSLATIONS+' daily calls');
   }
   const output=result as {translations?:unknown[]};
   const {text,reason}=checkTranslation(item.headline,Array.isArray(output?.translations)&&output.translations.length===1?output.translations[0]:null);
   const record:TranslationRecord={original:item.headline,url:item.original_url,source:item.source_url!,text,updated_at:iso(),attempt_version:TRANSLATION_VERSION,...(!text?{failure:reason,retry_at:new Date(Date.now()+60*60000).toISOString()}: {})};
   await setTranslationSetting(db,'headline_te_v1:'+item.id,JSON.stringify(record));
   if(text)completed++;else {skipped++;reasons[reason]=(reasons[reason]||0)+1;}
  }
  return translationStatus(db,completed+' Telugu headline(s) saved; '+skipped+' skipped by validation'+(skipped?' ('+Object.entries(reasons).map(([reason,count])=>reason+': '+count).join(', ')+')':'')+'; '+used+'/'+DAILY_TRANSLATIONS+' daily calls');
 }finally{await db.prepare("DELETE FROM site_settings WHERE key='translation_te_lease' AND value=?").bind(leaseUntil).run()}
}
// Backfill existing articles and new releases in small batches; no paid storage or AI required.
async function collectSourcePhotos(db:D1Database){
 const candidates=await rows<Incoming>(db,"SELECT i.*,s.name publisher,s.url source_url,s.terms_url source_terms_url FROM incoming i JOIN rss_sources s ON s.id=i.source_id LEFT JOIN site_settings p ON p.key='source_photo_v1:'||i.id WHERE s.enabled=1 AND s.mode='links' AND s.license_note<>'' AND (s.url IN ("+pibLists.map(()=>'?').join(',')+") OR s.name='NASA Science and Technology') AND i.status<>'rejected' AND i.category<>'health' AND i.original_published>=? AND i.original_published<=? AND (p.value IS NULL OR (json_valid(p.value) AND (coalesce(json_extract(p.value,'$.retry_at'),'9999')<=? OR (coalesce(json_extract(p.value,'$.image'),'')='' AND coalesce(json_extract(p.value,'$.version'),0)<2)))) ORDER BY CASE WHEN i.category LIKE 'andhra-pradesh%' OR i.category LIKE 'telangana%' OR i.category='sports' THEN 0 ELSE 1 END,i.original_published DESC LIMIT 22",...pibLists,cutoff(168),iso(),iso());
 for(const item of candidates.filter(i=>pibPhotoSource(i)||nasaPhotoSource(i)).slice(0,5)){
  let image='';
  try{
   const headers={'User-Agent':'NewsSDSO/1.0 (editorial photo reader)'};
   const html=await officialHtml(item.original_url,headers);
   if(pibPhotoSource(item)){
    const release=parsePibRelease(html,item.original_url);
    // Exact source headline and timestamp prevent incorrect photo association.
    if(release?.headline===item.headline&&release.published===item.original_published){
     image=parsePibPhoto(html);
     if(!image&&hasTelugu(item.headline)){
      // Only explicitly linked counterpart, with reciprocal Telugu link and identical release time.
      const english=pibEnglishSibling(html,item.original_url);
      if(english){const alternate=await officialHtml(english,headers);const other=parsePibRelease(alternate,english);if(other?.published===release.published&&pibLinksBack(alternate,item.original_url))image=parsePibPhoto(alternate)}
     }
    }
   }else if(nasaPhotoSource(item))image=parseNasaPhoto(html,item.headline);
  }catch(e){console.warn('Official photo lookup',String(e).slice(0,160))}
  await setTranslationSetting(db,'source_photo_v1:'+item.id,JSON.stringify({url:item.original_url,source:item.source_url,original:item.headline,image,version:2,updated_at:iso(),...(!image?{retry_at:new Date(Date.now()+4*3600000).toISOString()}: {})}));
 }
}

export async function ingest(env:Env){
 const db=env.DB,now=iso(),leaseValue=new Date(Date.now()+240000).toISOString();
 // Acquire a D1 lease to prevent overlapping scheduled/manual fetches.
 const lease=await db.prepare("INSERT INTO site_settings(key,value) VALUES('ingestion_lease',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE site_settings.value<?").bind(leaseValue,now).run();
 if(!lease.meta.changes)return {busy:true,added:0,checked:0};
 let total=0,checked=0;
 try{
 await registerOfficialSources(db);
 const sources=await rows<Source>(db,"SELECT * FROM rss_sources WHERE enabled=1 AND license_note<>'' AND (next_attempt IS NULL OR next_attempt<=?) ORDER BY COALESCE(last_attempt,'') LIMIT 5",now);
 for(const s of sources){let added=0;checked++;
  try{
   if(!safeUrl(s.url))throw Error('Only approved public HTTPS feed URLs permitted');
   const headers:Record<string,string>={'Accept':'application/rss+xml, application/atom+xml, application/xml, text/xml','User-Agent':'NewsSDSO/1.0 (editorial feed reader)'};
   const official=s.url===PMO_LIST||pibLists.includes(s.url);
   let res:Response|null=null,items:OfficialItem[]=[],detail='';
   if(official){const parsed=await readOfficialSource(s,db,headers);items=parsed.items;detail=parsed.detail}
   else{
    if(s.etag)headers['If-None-Match']=s.etag;if(s.last_modified)headers['If-Modified-Since']=s.last_modified;
    res=await fetchApprovedFeed(s.url,headers);
    if(res.status!==304&&!res.ok)throw Error('HTTP '+res.status);
    if(res.status!==304)items=parseFeed(await readBounded(res));
    detail=res.status===304?'Not modified':items.length?'Retrieved XML: '+items.length+' valid items':'Feed retrieved but contains no usable news items';
   }
   if(items.length){
    const recent=await rows<Pick<Incoming,'normalized_title'>>(db,"SELECT normalized_title FROM incoming WHERE retrieved_at>=? ORDER BY retrieved_at DESC LIMIT 300",cutoff(48));
    const inserts:D1PreparedStatement[]=[];
    for(const i of items){
     const title=normalize(i.headline);if(!title||recent.some(r=>r.normalized_title===title||similarity(r.normalized_title,title)>=0.9))continue;
     const c=classify(i.headline,i.description,s.category);
     inserts.push(db.prepare('INSERT OR IGNORE INTO incoming(source_id,original_url,normalized_title,headline,description,original_published,retrieved_at,category,confidence) VALUES(?,?,?,?,?,?,?,?,?)').bind(s.id,canonical(i.url),title,i.headline,i.description,i.published,now,c.category,c.confidence));
     recent.push({normalized_title:title})
    }
    if(inserts.length){const results=await db.batch(inserts);added=results.reduce((sum,r)=>sum+Number(r.meta.changes||0),0)}
   }
   await db.batch([db.prepare('UPDATE rss_sources SET last_success=?,last_attempt=?,last_error=NULL,failures=0,next_attempt=NULL,etag=?,last_modified=? WHERE id=?').bind(now,now,res?.headers.get('etag')||s.etag,res?.headers.get('last-modified')||s.last_modified,s.id),db.prepare('INSERT INTO feed_logs(source_id,checked_at,status,added,message) VALUES(?,?,?,?,?)').bind(s.id,now,'ok',added,detail)]);
   total+=added;
  }catch(e){
   const msg=String(e).slice(0,300),next=new Date(Date.now()+Math.min(3600000,300000*2**Math.min(s.failures,4))).toISOString();
   await db.batch([db.prepare('UPDATE rss_sources SET last_attempt=?,last_error=?,failures=failures+1,next_attempt=? WHERE id=?').bind(now,msg,next,s.id),db.prepare('INSERT INTO feed_logs(source_id,checked_at,status,message) VALUES(?,?,?,?)').bind(s.id,now,'error',msg)]);
  }
 }
 await db.prepare("DELETE FROM feed_logs WHERE checked_at<?").bind(cutoff(24*30)).run();
 await db.prepare("DELETE FROM sessions WHERE expires_at<?").bind(Date.now()).run();
 await db.prepare("DELETE FROM rate_limits WHERE expires<?").bind(Date.now()).run();
 // Translation errors must never stop RSS ingestion or the public news website.
 try{await translateHeadlines(env)}catch(e){console.error('Headline translation',String(e))}
 try{await collectSourcePhotos(db)}catch(e){console.error('News photos',String(e))}
 await db.prepare("DELETE FROM site_settings WHERE key LIKE 'pib_checked_v2:%' AND value<?").bind(iso()).run();
 await db.prepare("DELETE FROM site_settings WHERE key LIKE 'source_photo_v1:%' AND json_valid(value) AND json_extract(value,'$.updated_at')<?").bind(cutoff(24*8)).run();
 // Only delete our own expired cache and old usage records.
 await db.prepare("DELETE FROM site_settings WHERE key LIKE 'headline_te_v1:%' AND json_valid(value) AND json_extract(value,'$.updated_at')<?").bind(cutoff(24*8)).run();
 await db.prepare("DELETE FROM site_settings WHERE key LIKE 'translation_te_budget:%' AND key<?").bind('translation_te_budget:'+new Date(Date.now()-7*86400000).toISOString().slice(0,10)).run();
 }finally{await db.prepare("DELETE FROM site_settings WHERE key='ingestion_lease' AND value=?").bind(leaseValue).run()}
 return {busy:false,added:total,checked};
}
