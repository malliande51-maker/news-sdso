// Fixed, public publisher endpoints only. No authenticated scraping or arbitrary HTML discovery.
// Dates are preserved at the precision of the original source, never the fetch time.
import {canonical,plain,istDay,dateOnly,pibPhotoUrl} from './core.ts';
export const PMO_LIST='https://www.pmindia.gov.in/te/%E0%B0%A4%E0%B0%BE%E0%B0%9C%E0%B0%BE-%E0%B0%B8%E2%80%8C%E0%B0%AE%E0%B0%BE%E0%B0%9A%E0%B0%BE%E0%B0%B0%E0%B0%82/';
export const PMO_HOME='https://www.pmindia.gov.in/te/';
export const PIB_EN_LIST='https://www.pib.gov.in/allRel.aspx?lang=1&reg=1';
export const PIB_TE_LIST='https://www.pib.gov.in/allRel.aspx?lang=16&reg=5';
export const PIB_AP_TE='https://www.pib.gov.in/allRel.aspx?lang=46&reg=45';
export const PIB_AP_EN='https://www.pib.gov.in/allRel.aspx?lang=1&reg=45';
export const PIB_TS_EN='https://www.pib.gov.in/allRel.aspx?lang=1&reg=5';
export const PIB_NATIONAL='https://www.pib.gov.in/allRel.aspx?lang=1&reg=48';
export const pibLists=[PIB_EN_LIST,PIB_TE_LIST,PIB_AP_TE,PIB_AP_EN,PIB_TS_EN,PIB_NATIONAL];
export function pibHome(list:string){const u=new URL(list);return 'https://www.pib.gov.in/index.aspx?reg='+u.searchParams.get('reg')+'&lang='+u.searchParams.get('lang')}
const PIB_POLICY='https://www.pib.gov.in/ContentPage.aspx?lang=2&menuid=19&reg=48';
const PMO_POLICY='https://www.pmindia.gov.in/en/website-policies/';
const credit='Official first-party press releases; link to original headline with prominent publisher credit. No third-party media or full article republication. No automatic breaking designation.';
export const officialSources=[
 ['PM India Telugu - అధికారిక ప్రకటనలు',PMO_LIST,'national',credit+' Website policy permits attributed, accurate reuse, excluding third-party content.',PMO_POLICY],
 ['PIB English - అధికారిక ప్రకటనలు',PIB_EN_LIST,'national',credit+' PIB copyright policy permits accurate attributed first-party reuse.',PIB_POLICY],
 ['PIB Telugu - అధికారిక ప్రకటనలు',PIB_TE_LIST,'national',credit+' PIB copyright policy permits accurate attributed first-party reuse.',PIB_POLICY]
] as const;
// Link-only regional feeds, first-party PIB material under the same publisher copyright policy.
export const regionalSources=[
 ['PIB Telugu - విజయవాడ',PIB_AP_TE,'national',credit+' Regional first-party releases only.',PIB_POLICY],
 ['PIB English - విజయవాడ',PIB_AP_EN,'national',credit+' Regional first-party releases only.',PIB_POLICY],
 ['PIB English - హైదరాబాద్',PIB_TS_EN,'national',credit+' Regional first-party releases only.',PIB_POLICY],
 ['PIB English - జాతీయ',PIB_NATIONAL,'national',credit+' National first-party releases only.',PIB_POLICY]
] as const;
// Recovery URLs verified against public PIB releases; fetch and validate from publisher, never seed content or dates.
export function recentRegionalRecovery(list:string){
 const ids:Record<string,string[]>={[PIB_AP_TE]:['2351218','2350684'],[PIB_TE_LIST]:['2350937','2350333'],[PIB_AP_EN]:['2350987','2350680']};
 const u=new URL(list);return (ids[list]||[]).map(id=>canonical('https://www.pib.gov.in/PressReleasePage.aspx?PRID='+id+'&lang='+u.searchParams.get('lang')+'&reg='+u.searchParams.get('reg')))
}
export type OfficialItem={url:string;headline:string;description:string;published:string|null};
const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
function dayFromParts(day:string,month:string,year:string){
 const m=months.indexOf(month.slice(0,3).toUpperCase())+1;
 const s=year+'-'+String(m).padStart(2,'0')+'-'+day.padStart(2,'0');
 return m>0&&dateOnly(s)?s:null;
}
export function htmlText(raw:string){
 return plain(raw.replace(/&#(x[0-9a-f]+|[0-9]+);/gi,(_,value:string)=>{
  const n=value[0].toLowerCase()==='x'?parseInt(value.slice(1),16):Number(value);
  return Number.isInteger(n)&&n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):' ';
 })).replace(/&(?:rsquo|lsquo|rdquo|ldquo|ndash|mdash|hellip);/gi,m=>({'&rsquo;':'’','&lsquo;':'‘','&rdquo;':'”','&ldquo;':'“','&ndash;':'–','&mdash;':'—','&hellip;':'…'}[m.toLowerCase()]||' ')).trim();
}
function resolveSameHost(href:string,base:string,host:string){
 try{const u=new URL(htmlText(href),base);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.hostname.replace(/^www\./,'')===host?u:null}catch{return null}
}
export function parsePmoLatest(html:string,now=Date.now()):OfficialItem[]{
 const items:OfficialItem[]=[];
 // The publisher's latest update cards have a headline anchor in h3 and a dated span.
 // Stop at the next heading to prevent a date from a different card being used.
 const headings=[...html.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3\s*>/gi)];
 for(let n=0;n<headings.length&&items.length<20;n++){
  const h=headings[n],a=/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a\s*>/i.exec(h[1]);if(!a)continue;
  const u=resolveSameHost(a[1],PMO_HOME,'pmindia.gov.in'),headline=htmlText(a[2]);
  if(!u||!u.pathname.startsWith('/te/news_updates/')||!/[\u0C00-\u0C7F]/.test(headline))continue;
  const start=(h.index||0)+h[0].length,end=Math.min(headings[n+1]?.index??html.length,start+1200);
  const dateField=/<(?:span|time)\b[^>]*class\s*=\s*["'][^"']*\bdate\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|time)\s*>/i.exec(html.slice(start,end));
  const dateText=dateField?htmlText(dateField[1]):'';
  const d=/\b(\d{1,2})\s+([A-Za-z]{3,9}),?\s+(\d{4})\b/.exec(dateText);
  const published=d?dayFromParts(d[1],d[2],d[3]):null;
  if(!published||published>istDay(now)||!headline)continue;
  u.search='';const url=canonical(u.href);if(!url||items.some(i=>i.url===url))continue;
  items.push({url,headline:headline.slice(0,350),description:'',published});
 }
 return items;
}
export function pibListUrls(html:string,listUrl:string){
 const list=new URL(listUrl),result:string[]=[];
 for(const a of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>[\s\S]*?<\/a\s*>/gi)){
  const u=resolveSameHost(a[1],listUrl,'pib.gov.in');if(!u||!/^\/PressRelease(?:Detail|Page)\.aspx$/i.test(u.pathname))continue;
  const id=u.searchParams.get('PRID')||u.searchParams.get('prid');
  if(!id||!/^\d{4,10}$/.test(id))continue;
  // Detail is a wrapper around the publisher's public PressReleasePage for the same ID.
  const page=new URL('https://www.pib.gov.in/PressReleasePage.aspx');page.searchParams.set('PRID',id);
  page.searchParams.set('lang',list.searchParams.get('lang')||'1');page.searchParams.set('reg',list.searchParams.get('reg')||'1');
  const url=canonical(page.href);if(url&&!result.includes(url))result.push(url);
  if(result.length>=25)break;
 }
 return result;
}
export function parsePibRelease(html:string,url:string,now=Date.now()):OfficialItem|null{
 const title=/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i.exec(html), headline=title?htmlText(title[1]):'';
 const text=htmlText(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' '));
 // PIB displays the actual publication time with "by PIB <office>". It is IST.
 const d=/\b(\d{1,2})\s+([A-Za-z]{3,9}),?\s+(\d{4})\s+(\d{1,2}):(\d{2})\s*(AM|PM)\s+by\s+PIB\b/i.exec(text);
 if(!headline||!d)return null;
 const telugu=['16','46'].includes(new URL(url).searchParams.get('lang')||'');
 if(telugu?!/[\u0C00-\u0C7F]/.test(headline):!/[a-z]/i.test(headline)||/[\u0900-\u097f\u0C00-\u0C7F]/.test(headline))return null;
 const day=dayFromParts(d[1],d[2],d[3]),hour=Number(d[4]),minute=Number(d[5]);
 if(!day||hour<1||hour>12||minute>59)return null;
 const hours=(hour%12)+(d[6].toUpperCase()==='PM'?12:0);
 const timestamp=Date.parse(day+'T'+String(hours).padStart(2,'0')+':'+d[5]+':00+05:30');
 if(!Number.isFinite(timestamp)||timestamp>now)return null;
 // A publisher subtitle can disambiguate locality and topic, unlike a region selector alone.
 const subtitle=/<h3\b[^>]*\bid\s*=\s*["']Subtitleh3["'][^>]*>([\s\S]*?)<\/h3\s*>/i.exec(html);
 return {url,headline:headline.slice(0,350),description:subtitle?htmlText(subtitle[1]).slice(0,500):'',published:new Date(timestamp).toISOString()};
}

// Extract only images INSIDE the exact release body, never social preview, headers or embeds.
export function parsePibPhoto(html:string){
 const start=/<div\b[^>]*\bid\s*=\s*["']pibReleaseBody["'][^>]*>/i.exec(html);
 if(!start)return '';
 const rest=html.slice(start.index+start[0].length);let depth=1,end=-1;
 for(const tag of rest.matchAll(/<\/?div\b[^>]*>/gi)){depth+=tag[0].startsWith('</')?-1:1;if(!depth){end=tag.index!;break}}
 if(end<0)return '';
 const body=rest.slice(0,end).replace(/<(script|style|iframe|blockquote)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'').replace(/<!--[\s\S]*?-->/g,'');
 // Obvious third-party licensing or agency photo credit requires human review instead.
 if(/(?:photo|image|picture)\s*(?:credit|courtesy|source)\s*[:–-]|(?:getty images|copyright holder|all rights reserved|photo by|image by)/i.test(htmlText(body)))return '';
 for(const tag of body.matchAll(/<img\b[^>]*>/gi)){
  const src=/\ssrc\s*=\s*["']([^"']+)["']/i.exec(tag[0]);if(!src)continue;
  const size=[...tag[0].matchAll(/(?:width|height)\s*(?:=\s*["']?|:\s*)(\d+)\s*(?:px|["' ;])/gi)].map(x=>Number(x[1]));
  if(size.some(n=>n<180))continue;
  const url=pibPhotoUrl(htmlText(src[1]));if(url)return url;
 }
 return '';
}
