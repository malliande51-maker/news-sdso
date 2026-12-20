import {type Env,type Source,type Incoming,canonical,parseFeed,normalize,similarity,classify,rows,iso,cutoff,safeUrl} from './core.ts';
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
export async function ingest(env:Env){
 const db=env.DB,now=iso(),leaseValue=new Date(Date.now()+240000).toISOString();
 // Acquire a D1 lease to prevent overlapping scheduled/manual fetches.
 const lease=await db.prepare("INSERT INTO site_settings(key,value) VALUES('ingestion_lease',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE site_settings.value<?").bind(leaseValue,now).run();
 if(!lease.meta.changes)return {busy:true,added:0,checked:0};
 let total=0,checked=0;
 try{
 const sources=await rows<Source>(db,"SELECT * FROM rss_sources WHERE enabled=1 AND license_note<>'' AND (next_attempt IS NULL OR next_attempt<=?) ORDER BY COALESCE(last_attempt,'') LIMIT 5",now);
 for(const s of sources){let added=0;checked++;
  try{
   if(!safeUrl(s.url))throw Error('Only approved public HTTPS feed URLs permitted');
   const headers:Record<string,string>={'Accept':'application/rss+xml, application/atom+xml, application/xml, text/xml','User-Agent':'NewsSDSO/1.0 (editorial feed reader)'};
   if(s.etag)headers['If-None-Match']=s.etag;if(s.last_modified)headers['If-Modified-Since']=s.last_modified;
   const res=await fetchApprovedFeed(s.url,headers);
   if(res.status!==304&&!res.ok)throw Error('HTTP '+res.status);
   if(res.status!==304){
    const items=parseFeed(await readBounded(res));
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
   await db.batch([db.prepare('UPDATE rss_sources SET last_success=?,last_attempt=?,last_error=NULL,failures=0,next_attempt=NULL,etag=?,last_modified=? WHERE id=?').bind(now,now,res.headers.get('etag')||s.etag,res.headers.get('last-modified')||s.last_modified,s.id),db.prepare('INSERT INTO feed_logs(source_id,checked_at,status,added,message) VALUES(?,?,?,?,?)').bind(s.id,now,'ok',added,res.status===304?'Not modified':'Retrieved XML')]);
   total+=added;
  }catch(e){
   const msg=String(e).slice(0,300),next=new Date(Date.now()+Math.min(3600000,300000*2**Math.min(s.failures,4))).toISOString();
   await db.batch([db.prepare('UPDATE rss_sources SET last_attempt=?,last_error=?,failures=failures+1,next_attempt=? WHERE id=?').bind(now,msg,next,s.id),db.prepare('INSERT INTO feed_logs(source_id,checked_at,status,message) VALUES(?,?,?,?)').bind(s.id,now,'error',msg)]);
  }
 }
 await db.prepare("DELETE FROM feed_logs WHERE checked_at<?").bind(cutoff(24*30)).run();
 await db.prepare("DELETE FROM sessions WHERE expires_at<?").bind(Date.now()).run();
 await db.prepare("DELETE FROM rate_limits WHERE expires<?").bind(Date.now()).run();
 }finally{await db.prepare("DELETE FROM site_settings WHERE key='ingestion_lease' AND value=?").bind(leaseValue).run()}
 return {busy:false,added:total,checked};
}
