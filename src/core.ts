import {XMLParser,XMLValidator} from 'fast-xml-parser';
export type Env={DB:D1Database;ASSETS:Fetcher;MEDIA?:R2Bucket;AI?:{run(model:string,input:Record<string,unknown>):Promise<unknown>};SITE_URL:string;SITE_NAME:string;CONTACT_EMAIL?:string;ADSENSE_PUBLISHER_ID?:string;NEWSLETTER_ENABLED?:string;TURNSTILE_SECRET?:string;TURNSTILE_SITE_KEY?:string}
export type Category={slug:string;name:string;parent:string|null;sort_order:number}
export type Article={id:number;category:string;slug:string;headline:string;summary:string;body:string;author_id:number;author_name:string;author_bio:string;media_id:number;object_key:string;alt:string;credit:string;license:string;status:string;published_at:string;updated_at:string;breaking_until:string;featured:number;seo_title:string;seo_description:string;ai_assisted:number;views:number;category_name:string}
export type Source={id:number;name:string;url:string;category:string;license_note:string;terms_url:string;enabled:number;mode:'review'|'links';last_success:string;last_attempt:string;last_error:string;failures:number;next_attempt:string;etag:string;last_modified:string}
export type Incoming={id:number;source_id:number;original_url:string;normalized_title:string;headline:string;description:string;original_published:string|null;retrieved_at:string;category:string;confidence:number;status:string;publisher?:string;source_url?:string;source_terms_url?:string;translation_record?:string|null;headline_te?:string;photo_record?:string|null;photo_url?:string}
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
// Geography and subject are independent: a Hyderabad technology report belongs to both.
const regionRules:[string,RegExp][]=[
 ['andhra-pradesh/vizianagaram',/విజయనగరం|విజయనగర|vizianagaram/i],['andhra-pradesh/visakhapatnam',/విశాఖ|vizag|visakhapatnam|పూడిమడక|pudimadaka/i],['andhra-pradesh/vijayawada',/విజయవాడ|vijayawada/i],['andhra-pradesh/guntur',/గుంటూరు|guntur/i],['andhra-pradesh/tirupati',/తిరుపతి|tirupati/i],['andhra-pradesh/rajahmundry',/రాజమండ్రి|రాజమహేంద్రవరం|rajahmundry|rajamahendravaram/i],['andhra-pradesh/kurnool',/కర్నూలు|kurnool/i],['andhra-pradesh/ananthapur',/అనంతపురం|ananthapur|anantapur/i],['andhra-pradesh/srikakulam',/శ్రీకాకుళం|srikakulam/i],['telangana/hyderabad',/హైదరాబాద్|hyderabad/i],['telangana/warangal',/వరంగల్|warangal/i],['telangana/karimnagar',/కరీంనగర్|karimnagar/i],['andhra-pradesh',/ఆంధ్రప్రదేశ్|ఆంధ్ర ప్రదేశ్|అమరావతి|శ్రీహరికోట|పోలవరం|polavaram|మంగళగిరి|mangalagiri|అనకాపల్లి|anakapalli|నెల్లూరు|nellore|కాకినాడ|kakinada|andhra pradesh|amaravati|amaravathi|sriharikota/i],['telangana',/తెలంగాణ|telangana|సికింద్రాబాద్|secunderabad|సంగారెడ్డి|sangareddy|ఖమ్మం|khammam|నిజామాబాద్|nizamabad|మహబూబ్‌నగర్|mahabubnagar|హనుమకొండ|hanumakonda/i]
];
const topicRules:[string,RegExp][]=[
 ['sports',/క్రికెట్|క్రీడ|ఫుట్‌బాల్|చాంపియన్|ఖేలో ఇండియా|ఒలింపిక్|ఒలంపిక్|పతకాలు|బ్యాడ్మింటన్|టెన్నిస్|హాకీ|\b(?:cricket|football|sports?|khelo india|championship|athletics|badminton|hockey|tournament|olympics?|olympic|medall?ists?|medals?|tennis|swimming|boxing|kabaddi)\b/i],
 ['education-jobs',/ఉద్యోగ|నియామక|పరీక్ష|విద్య|స్కాలర్‌షిప్|\b(?:exam|recruitment|admissions?|scholarship|education|university|employment|skilling)\b/i],
 ['business',/స్టాక్ మార్కెట్|బ్యాంకింగ్|వ్యాపార|ఆర్థిక|పారిశ్రామిక|పరిశ్రమ|వాణిజ్య|ఎగుమత|దిగుమత|పెట్టుబడ|జీఎస్టీ|\b(?:economy|economic|banking|business|commerce|industry|industries|trade|exports?|imports?|manufacturing|msme|investment|gdp|gst|budget|finance|tariff)\b/i],
 ['technology',/టెక్నాలజీ|సాంకేతిక|స్మార్ట్‌ఫోన్|డిజిటల్|అంతరిక్ష|ఉపగ్రహ|కృత్రిమ మేధ|\b(?:artificial intelligence|technology|science|scientific|digital|isro|nasa|satellite|space|semiconductor|electronics|software|innovation|robotics|cybersecurity)\b/i],
 ['health',/ఆరోగ్య|వైద్య|\b(?:health|medical|hospital|vaccine)\b/i],['cinema',/సినిమా|చలనచిత్ర|చిత్ర పరిశ్రమ|\b(?:cinema|film|bollywood|tollywood|ott)\b/i],['politics',/రాజకీయ|ఎన్నిక|\b(?:politics|political|election)\b/i],['spirituality',/దేవాలయ|ఆలయ|వైకుంఠ|ఏకాదశి|గీత జయంతి|\b(?:temple|festival|gita jayanti|pilgrimage)\b/i],['lifestyle',/జీవనశైలి|పర్యాటక|\b(?:lifestyle|tourism|travel|food festival)\b/i],['international',/అంతర్జాతీయ|\b(?:united nations|international|bilateral|foreign affairs|global summit)\b/i]
];
export function classify(headline:string,description:string,fallback:string){
 const text=headline+' '+description,found=regionRules.find(([,re])=>re.test(text))||topicRules.find(([,re])=>re.test(text));
 return found?{category:found[0],confidence:0.8}:{category:fallback||'national',confidence:0.5}
}
export function linkCategories(item:Pick<Incoming,'category'|'headline'|'description'>){
 const text=item.headline+' '+item.description;
 return [...new Set([item.category,...regionRules.filter(([,re])=>re.test(text)).map(([c])=>c),...topicRules.filter(([,re])=>re.test(text)).map(([c])=>c)])];
}
// Government reporting is not political campaigning: only native Telugu, attributed, neutral events from official sources.
const governanceSubject=/రాష్ట్రపతి|ఉపరాష్ట్రపతి|ముఖ్యమంత్రి|ప్రధానమంత్రి|ప్రధాని|పార్లమెంట్|పార్లమెంటరీ|లోక్.?సభ|రాజ్య.?సభ|శాసనసభ|మంత్రివర్గ|కేబినెట్|క్యాబినెట్|\b(?:president|prime minister|chief minister|parliament|cabinet|lok sabha|rajya sabha)\b/i;
const governanceEvent=/పర్యటన|భేటీ|కలిసిన|సమావేశ|సమావేశాల|ప్రారంభ|ప్రదానం|హాజర|ఆవిష్కరణ|స్వాగత|బాధ్యతల స్వీకార|ప్రమాణ స్వీకార|\b(?:visit|visits|meeting|meets|session|inaugurat(?:es|ion)|sworn in|appointment)\b/i;
const politicalRisk=/ఆరోపణ|విమర్శ|వివాద|అరెస్టు|ఓట్లు|ఓటు|ఎన్నిక|ప్రచార|పార్టీ|తీవ్రవాద|దాడి|హింస|మృతి|మరణ|అక్రమ|కుంభకోణ|నక్సల|\b(?:allegations?|accusations?|elections?|vote|campaign|part(?:y|ies)|attack|violence|scam|fraud|arrest|death|terror|naxalism|extremism)\b/i;
export function governanceHeadline(headline:string){return governanceSubject.test(headline)&&governanceEvent.test(headline)&&!politicalRisk.test(headline)}
function approvedPmoLink(item:Incoming){try{const u=new URL(item.original_url);return item.publisher?.startsWith('PM India Telugu - ')&&u.origin==='https://www.pmindia.gov.in'&&u.pathname.startsWith('/te/news_updates/')&&item.source_terms_url==='https://www.pmindia.gov.in/en/website-policies/'}catch{return false}}
export function safePoliticsLink(item:Incoming){return hasTelugu(item.headline)&&(approvedPibLink(item)||approvedPmoLink(item))&&governanceHeadline(item.headline)&&!politicalRisk.test(item.headline+' '+item.description)}
export function matchesLinkCategory(item:Incoming,category:string){if(category==='politics')return safePoliticsLink(item);return !category||(category!=='health'&&linkCategories(item).some(c=>c===category||c.startsWith(category+'/')))}
export async function rows<T>(db:D1Database,sql:string,...args:unknown[]):Promise<T[]>{return (await db.prepare(sql).bind(...args).all<T>()).results}
export async function one<T>(db:D1Database,sql:string,...args:unknown[]):Promise<T|null>{return db.prepare(sql).bind(...args).first<T>()}
export const selectArticle='SELECT a.*, c.name category_name, au.name author_name,au.bio author_bio,m.object_key,m.alt,m.credit,m.license FROM articles a JOIN categories c ON c.slug=a.category LEFT JOIN authors au ON au.id=a.author_id LEFT JOIN media m ON m.id=a.media_id';
export const publicWhere="a.status='published' AND a.published_at IS NOT NULL AND a.published_at<=?";
export async function getCategories(db:D1Database){return rows<Category>(db,'SELECT * FROM categories ORDER BY sort_order, name')}
export async function publicArticles(db:D1Database,category='',limit=20,offset=0,latest=false){return rows<Article>(db,selectArticle+' WHERE '+publicWhere+(category?' AND (a.category=? OR a.category LIKE ?)':'')+(latest?' AND a.published_at>=?':'')+' ORDER BY a.published_at DESC LIMIT ? OFFSET ?',iso(),...(category?[category,category+'/%']:[]),...(latest?[cutoff(24)]:[]),limit,offset)}
// Translate short attributed first-party headline links only; do not translate ND-licensed or review-only feeds.
export const hasTelugu=(s:string)=>/[\u0c05-\u0c39]/u.test(s);
const pibListPolicies=new Set(['https://www.pib.gov.in/allRel.aspx?lang=1&reg=1','https://www.pib.gov.in/allRel.aspx?lang=16&reg=5','https://www.pib.gov.in/allRel.aspx?lang=46&reg=45','https://www.pib.gov.in/allRel.aspx?lang=1&reg=45','https://www.pib.gov.in/allRel.aspx?lang=1&reg=5','https://www.pib.gov.in/allRel.aspx?lang=1&reg=48']);
export function approvedPibLink(item:Incoming){
 if(!pibListPolicies.has(item.source_url||'')||item.source_terms_url!=='https://www.pib.gov.in/ContentPage.aspx?lang=2&menuid=19&reg=48')return false;
 try{const u=new URL(item.original_url);return u.origin==='https://www.pib.gov.in'&&u.pathname==='/PressReleasePage.aspx'&&/^\d{4,10}$/.test(u.searchParams.get('PRID')||'')}catch{return false}
}
// Business announcements are source-attributed factual information, never market tips or personal financial advice.
export function safeBusinessLink(item:Incoming){
 return approvedPibLink(item)&&!/(?:\b(?:stocks?|share prices?|buy|sell|trading|investment advice|recommendation|loans?|interest rates?|banking|insurance|guaranteed returns|fraud|scam|allegation)\b|స్టాక్|షేర్ ధర|ట్రేడింగ్|కొనండి|అమ్మండి|రుణం|వడ్డీ రేటు|బీమా|మోసం)/i.test(item.headline+' '+item.description);
}
export function publicLinkAllowed(item:Incoming){
 const cats=linkCategories(item);
 if(cats.includes('health')||(cats.includes('politics')&&!safePoliticsLink(item)))return false;
 if(cats.includes('business')&&!safeBusinessLink(item))return false;
 return true;
}
const riskyHeadline=/\b(elections?|politic(?:al|s)?|part(?:y|ies)|campaign|vote|alleg(?:ation|ed)|accus(?:ation|ed)|arrest|crime|murder|kill(?:ed|ing)?|deaths?|fatal(?:ity|ities)?|casualt(?:y|ies)|loss of lives|mishap|injur(?:y|ed)|attack|bomb|war|terror|violence|suicide|disaster|earthquake|flood|cyclone|warning|emergency|evacuat(?:ion|e)|disease|health|medical|medicine|doctor|hospital|vaccine|treatment|stock|share price|financial advice|loan|banking|interest rate|fraud|scam|court|judg(?:e|ment)|legal|lawsuit)\b/i;
export function translationEligible(item:Incoming){
 if(!item.source_url||!item.source_terms_url||!safeUrl(item.source_terms_url)||!item.publisher||!item.headline||hasTelugu(item.headline)||!/[a-z]{3}/i.test(item.headline)||riskyHeadline.test(item.headline+' '+item.description)||['politics','health','viral'].includes(item.category)||linkCategories(item).includes('business')&&!safeBusinessLink(item))return false;
 try{const source=new URL(item.source_url),article=new URL(item.original_url);
  if(!safeUrl(source.href)||!safeUrl(article.href))return false;
  const nasa=(u:URL)=>u.hostname==='nasa.gov'||u.hostname.endsWith('.nasa.gov');
  const pib=(u:URL)=>['pib.gov.in','www.pib.gov.in'].includes(u.hostname);
  const pibPolicy=approvedPibLink(item)&&item.publisher.startsWith('PIB English - ')&&pib(source)&&source.pathname==='/allRel.aspx'&&source.searchParams.get('lang')==='1'&&pib(article)&&/^\/PressRelease(?:Page|Detail)\.aspx$/i.test(article.pathname)&&/^\d+$/.test(article.searchParams.get('PRID')||'');
  return pibPolicy||(item.publisher==='NASA Science and Technology'&&nasa(source)&&nasa(article)&&!/(third.party|guest contributor)/i.test(item.headline+' '+item.description));
 }catch{return false}
}
export type TranslationRecord={original:string;url:string;source:string;text:string;updated_at:string;retry_at?:string;attempt_version?:number;failure?:string};
export function savedTranslation(item:Incoming):TranslationRecord|null{
 try{const t=JSON.parse(item.translation_record||'null') as TranslationRecord|null;
  return t&&t.original===item.headline&&t.url===item.original_url&&t.source===item.source_url&&typeof t.text==='string'?t:null;
 }catch{return null}
}
export function displayHeadline(item:Incoming){return item.headline_te||item.headline}
// Validation checks script, structure and numeric facts; it is not a substitute for editorial verification.
export function checkTranslation(original:string,text:unknown):{text:string;reason:string}{
 if(typeof text!=='string'||!text.trim())return {text:'',reason:'empty or unrecognized response'};
 const v=text.normalize('NFC').trim().replace(/^["“]|["”]$/g,'').trim();
 if(v.length<8||v.length>430||v.length>original.length*3+40||/[<>\n\r]|https?:|\bSKIP\b/i.test(v)||!/^[\u0c00-\u0c7f\x20-\x7e\u200c\u200d\u2010-\u201f\u2026\u00a0₹]+$/u.test(v))return {text:'',reason:'unexpected format or length'};
 const letters=v.match(/\p{L}/gu)||[],te=letters.filter(c=>hasTelugu(c)).length;
 if(te<5||te/Math.max(letters.length,1)<.6)return {text:'',reason:'not enough Telugu text'};
 const numbers=(x:string)=>(x.replace(/[౦౧౨౩౪౫౬౭౮౯]/g,d=>String('౦౧౨౩౪౫౬౭౮౯'.indexOf(d))).replace(/(?<=\d),(?=\d)/g,'').match(/\d+(?:\.\d+)?/g)||[]).sort();
 if(JSON.stringify(numbers(original))!==JSON.stringify(numbers(v)))return {text:'',reason:'numeric facts differ'};
 return {text:v,reason:''};
}
export function validTranslation(original:string,text:unknown):string{return checkTranslation(original,text).text}
// Only exact, registered public PIB source releases and their publisher-hosted photo directory.
export function pibPhotoSource(item:Incoming){return approvedPibLink(item)}
export function pibPhotoUrl(value:string){
 try{const u=new URL(value);return u.origin==='https://static.pib.gov.in'&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/WriteReadData\/userfiles\/image\/[^?#]+\.(?:jpe?g|png|webp)$/i.test(u.pathname)&&!/(?:logo|icon|banner|social|facebook|instagram|twitter|email|whatsapp-icon|azadi|emblem|placeholder)/i.test(u.pathname)?u.href:''}catch{return ''}
}
export function nasaPhotoSource(item:Incoming){
 if(item.publisher!=='NASA Science and Technology'||!item.source_terms_url||!item.source_url||/^APOD\b/i.test(item.headline))return false;
 try{const own=(s:string)=>{const u=new URL(s);return !!safeUrl(s)&&(u.hostname==='nasa.gov'||u.hostname.endsWith('.nasa.gov'))};return own(item.source_url)&&own(item.original_url)&&own(item.source_terms_url)&&!new URL(item.original_url).pathname.includes('/apod')}catch{return false}
}
export function nasaPhotoUrl(value:string){try{const u=new URL(value);return !!safeUrl(value)&&['www.nasa.gov','science.nasa.gov','images-assets.nasa.gov'].includes(u.hostname)&&/\.(?:jpe?g|png|webp)$/i.test(u.pathname)&&!/(?:logo|icon|banner|placeholder|insignia)/i.test(u.pathname)?u.href:''}catch{return ''}}
export function savedPhoto(item:Incoming){
 if((!pibPhotoSource(item)&&!nasaPhotoSource(item))||!item.photo_record)return '';
 try{const r=JSON.parse(item.photo_record);return r.url===item.original_url&&r.original===item.headline&&r.source===item.source_url&&r.image?(pibPhotoSource(item)?pibPhotoUrl(r.image):nasaPhotoUrl(r.image)):''}catch{return ''}
}
export async function publicLinks(db:D1Database,category='',limit=12,ageHours=24){
 const items=await rows<Incoming>(db,"SELECT i.*,s.name publisher,s.url source_url,s.terms_url source_terms_url,t.value translation_record,p.value photo_record FROM incoming i JOIN rss_sources s ON s.id=i.source_id LEFT JOIN site_settings t ON t.key='headline_te_v1:'||i.id LEFT JOIN site_settings p ON p.key='source_photo_v1:'||i.id WHERE s.enabled=1 AND s.mode='links' AND s.license_note<>'' AND i.status<>'rejected' AND i.category<>'health' AND (i.headline GLOB '*[అ-హ]*' OR (json_valid(t.value) AND json_extract(t.value,'$.text')<>'')) AND ((length(i.original_published)>10 AND i.original_published>=? AND i.original_published<=?) OR (length(i.original_published)=10 AND i.original_published>=? AND i.original_published<=?)) ORDER BY i.original_published DESC LIMIT 300",cutoff(Math.max(1,Math.min(168,ageHours))),iso(),istDay(Date.now()-Math.max(0,Math.min(6,Math.floor(ageHours/24)-1))*86400000),istDay());
 return items.filter(i=>publicLinkAllowed(i)&&matchesLinkCategory(i,category)).map(i=>{const record=savedTranslation(i);return {...i,photo_url:savedPhoto(i)||undefined,headline_te:translationEligible(i)&&record?validTranslation(i.headline,record.text)||undefined:undefined}}).filter(i=>hasTelugu(displayHeadline(i))).slice(0,limit)
}
