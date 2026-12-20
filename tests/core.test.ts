import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFeed,canonical,normalize,similarity,freshness,isBreaking,slugify,safeUrl,xml,classify} from '../src/core.ts';
import {fetchApprovedFeed} from '../src/ingest.ts';
const now=Date.now(),d=(mins:number)=>new Date(now-mins*60000).toISOString();
test('RSS preserves original date, removes markup, normalizes URL',()=>{
 const date=d(10);const items=parseFeed('<rss version="2.0"><channel><item><title>తెలుగు పరీక్ష</title><description><![CDATA[<p>Demo only</p>]]></description><link>https://example.org/story?utm_source=rss&amp;x=1</link><pubDate>'+date+'</pubDate></item></channel></rss>');
 assert.equal(items.length,1);assert.equal(items[0].published,date);assert.equal(items[0].url,'https://example.org/story?x=1');assert.equal(items[0].description,'Demo only')
});
test('Atom links, missing or future timestamps, XML errors',()=>{
 const list=parseFeed('<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Demo only</title><link rel="alternate" href="https://example.org/a"/><summary>Test</summary></entry></feed>');assert.equal(list[0].published,null);
 assert.throws(()=>parseFeed('<!DOCTYPE foo [<!ENTITY test "x">]><rss/>'));assert.throws(()=>parseFeed('<html/>'));
});
test('Freshness and breaking window',()=>{assert.equal(freshness(d(10),now),'recent');assert.equal(freshness(d(30),now),'fresh');assert.equal(freshness(d(120),now),'today');assert.equal(freshness(d(1500),now),'old');assert.equal(freshness(null,now),'unknown');assert.equal(isBreaking({published_at:d(1500),breaking_until:d(-10)},now),false);assert.equal(isBreaking({published_at:d(10),breaking_until:d(-10)},now),true)});
test('Normalization, similarity, URL rules and Telugu classification',()=>{assert.equal(normalize('తెలుగు! వార్తలు'), 'తెలుగు వార్తలు');assert.equal(slugify('తెలుగు వార్తలు'),'తెలుగు-వార్తలు');assert.equal(similarity('Demo test story','demo test story'),1);assert.equal(canonical('https://example.org/p?fbclid=x#abc'),'https://example.org/p');assert.equal(safeUrl('https://127.0.0.1/'),'');assert.equal(safeUrl('javascript:alert(1)'),'');assert.equal(xml('<&>'),'&lt;&amp;&gt;');assert.equal(classify('విశాఖపట్నం వార్త','', 'national').category,'andhra-pradesh/visakhapatnam')});
test('RSS follows approved www and relative HTTPS redirects only',async()=>{
 const seen:string[]=[];
 const mock=(async(url:string,init:RequestInit)=>{seen.push(url);assert.equal(init.redirect,'manual');return seen.length===1?new Response(null,{status:301,headers:{Location:'https://www.example.org/feed'}}):seen.length===2?new Response(null,{status:302,headers:{Location:'/rss.xml'}}):new Response('<rss/>')}) as typeof fetch;
 assert.equal(await (await fetchApprovedFeed('https://example.org/feed',{},mock)).text(),'<rss/>');
 assert.deepEqual(seen,['https://example.org/feed','https://www.example.org/feed','https://www.example.org/rss.xml']);
});
test('RSS rejects cross-domain, non-HTTPS, and looping redirects',async()=>{
 for(const location of ['https://other.example.org/feed','http://example.org/feed','https://127.0.0.1/feed']){
  const mock=(async()=>new Response(null,{status:302,headers:{Location:location}})) as typeof fetch;
  await assert.rejects(fetchApprovedFeed('https://example.org/feed',{},mock),/unapproved publisher host/);
 }
 const loop=(async()=>new Response(null,{status:302,headers:{Location:'/feed'}})) as typeof fetch;
 await assert.rejects(fetchApprovedFeed('https://example.org/feed',{},loop),/redirect loop/);
});

import {dateLabel,istDay,publicLinks} from '../src/core.ts';
import {parsePmoLatest,pibListUrls,parsePibRelease,PIB_EN_LIST,PIB_TE_LIST} from '../src/official-feeds.ts';
test('Official PM India links keep real calendar date and never invent a time',()=>{
 const today=istDay();
 const date=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}).format(new Date());
 const html='<div class="news-description"><h3><a href="https://www.pmindia.gov.in/te/news_updates/example/?comment=disable">ఆంధ్రప్రదేశ్ ప్రభుత్వ సమాచారం</a></h3><span class="date">'+date+'</span></div><h3><a href="https://www.pmindia.gov.in/en/news_updates/ex/">English update</a></h3><span class="date">'+date+'</span><h3><a href="https://other.org/te/news_updates/x">తెలుగు వార్తలు</a></h3><span class="date">'+date+'</span>';
 const items=parsePmoLatest(html);
 assert.equal(items.length,1);assert.equal(items[0].published,today);assert.match(dateLabel(items[0].published),/సమయం తెలియదు/);
 assert.equal(freshness(today),'unknown');assert.equal(isBreaking({published_at:today,breaking_until:d(-10)}),false);
 assert.equal(items[0].url,'https://www.pmindia.gov.in/te/news_updates/example/');
 assert.equal(classify(items[0].headline,'','national').category,'andhra-pradesh');
});
test('PIB links are restricted to actual release IDs and exact original IST timestamp',()=>{
 const now=Date.parse('2026-12-20T15:00:00+05:30');
 const list='<a href="PressReleaseDetail.aspx?PRID=1234567">Example</a><a href="https://evil.org/PressReleaseDetail.aspx?PRID=1234568">Other</a><a href="/PressReleaseDetail.aspx?PRID=1234567">Duplicate</a>';
 const urls=pibListUrls(list,PIB_EN_LIST);assert.equal(urls.length,1);
 assert.match(urls[0],/PressReleasePage.aspx\?PRID=1234567/);
 const page='<h1>Andhra Pradesh project update</h1><div>Posted On: 20 DEC 2026 9:27AM by PIB Delhi</div>';
 assert.equal(parsePibRelease(page,urls[0],now)?.published,'2026-12-20T03:57:00.000Z');
 assert.equal(parsePibRelease(page.replace('9:27AM','9:27PM'),urls[0],now),null);
 assert.equal(parsePibRelease('<h1>Undated</h1>',urls[0],now),null);
 assert.equal(parsePibRelease(page,pibListUrls(list,PIB_TE_LIST)[0],now),null);
});
test('Calendar-date-only links use conservative IST windows; normal query bindings remain aligned',async()=>{
 let args:unknown[]=[];let sql='';
 const db={prepare(query:string){sql=query;return {bind(...a:unknown[]){args=a;return {all:async()=>({results:[]})}}}}} as unknown as D1Database;
 await publicLinks(db,'andhra-pradesh',12,24);assert.equal(args[2],istDay());assert.equal(args[3],istDay());assert.equal(args.length,4);assert.equal((sql.match(/\?/g)||[]).length,args.length);
});

import {checkTranslation} from '../src/core.ts';
test('Telugu validation preserves numeric facts including reordered dates and Telugu digits',()=>{assert.ok(checkTranslation('December 20, 2026 event','2026 డిసెంబర్ ౨౦న కార్యక్రమం').text);assert.equal(checkTranslation('10 exhibits','20 ప్రదర్శనలు').reason,'numeric facts differ');assert.equal(checkTranslation('Science event',{response:'invalid'}).text,'');assert.equal(checkTranslation('Science event','English unmodified').text,'');assert.ok(checkTranslation('Science event','విజ్ఞాన శాస్త్ర కార్యక్రమం').text)});


import {parsePibPhoto} from '../src/official-feeds.ts';
test('PIB photos only from release body; reject unrelated and agency credit',()=>{
 const photo='https://static.pib.gov.in/WriteReadData/userfiles/image/2026/dec/test.jpeg';
 const pic='<img src="'+photo+'" style="height:400px; width:600px">';
 assert.equal(parsePibPhoto('<div id="pibReleaseBody"><div>'+pic+'</div></div>'),photo);
 assert.equal(parsePibPhoto('<meta property="og:image" content="'+photo+'"><div id="pibReleaseBody"></div>'+pic),'');
 assert.equal(parsePibPhoto('<div id="pibReleaseBody"><p>Photo credit: Getty Images</p>'+pic+'</div>'),'');
 assert.equal(parsePibPhoto('<div id="pibReleaseBody">'+pic.replace('static.pib.gov.in','other.example.org')+'</div>'),'');
 assert.equal(parsePibPhoto('<div id="pibReleaseBody"><blockquote>'+pic+'</blockquote></div>'),'');
 assert.equal(parsePibPhoto('<div id="pibReleaseBody">'+pic.replace('400px','20px')+'</div>'),'');
});

import {matchesLinkCategory,publicLinkAllowed,translationEligible,type Incoming} from '../src/core.ts';
import {PIB_AP_TE,PIB_AP_EN,pibHome} from '../src/official-feeds.ts';
test('Regional official releases can appear in both state and topic sections, without opening financial advice or health claims',()=>{
 const item={category:'andhra-pradesh/visakhapatnam',headline:'విశాఖపట్నంలో సాంకేతిక పరిశ్రమల అభివృద్ధి',description:'',source_url:PIB_AP_TE,source_terms_url:'https://www.pib.gov.in/ContentPage.aspx?lang=2&menuid=19&reg=48',original_url:'https://www.pib.gov.in/PressReleasePage.aspx?PRID=1234567',publisher:'PIB Telugu - విజయవాడ'} as Incoming;
 assert.ok(matchesLinkCategory(item,'andhra-pradesh'));assert.ok(matchesLinkCategory(item,'technology'));assert.ok(matchesLinkCategory(item,'business'));assert.ok(publicLinkAllowed(item));
 assert.ok(!publicLinkAllowed({...item,headline:'విశాఖపట్నంలో స్టాక్ మార్కెట్ షేర్లు కొనండి'}));
 assert.ok(!publicLinkAllowed({...item,headline:'హైదరాబాద్ వైద్య సమాచారం'}));
 assert.ok(translationEligible({...item,headline:'Andhra Pradesh industry development',source_url:PIB_AP_EN,publisher:'PIB English - విజయవాడ'}));
 assert.equal(pibHome(PIB_AP_TE),'https://www.pib.gov.in/index.aspx?reg=45&lang=46');
});

import {pibArchiveUrls,pibEnglishSibling,pibLinksBack,parseNasaPhoto} from '../src/official-feeds.ts';
test('Monthly PIB archive honors dates and identifies both spellings of official release links',()=>{
 const now=Date.parse('2026-12-20T23:00:00+05:30');
 const html='<a href="/PressReleseDetail.aspx?PRID=1234567">తెలంగాణ క్రీడలు</a><span>Posted on: 17 Dec 2026</span><a href="/PressReleaseDetail.aspx?PRID=1234568">ఆంధ్రప్రదేశ్ వార్త</a><span>Posted on: 01 Dec 2026</span><a href="/PressReleseDetail.aspx?PRID=1234569">క్రీడా వార్త</a><span>Posted on: 18 Dec 2026</span><a href="https://evil.example.org/PressReleseDetail.aspx?PRID=1234570">Sports</a><span>Posted on: 18 Dec 2026</span>';
 const urls=pibArchiveUrls(html,PIB_TE_LIST,now);
 assert.equal(urls.length,2);assert.ok(urls[0].includes('1234567'));assert.ok(urls[1].includes('1234569'));
});
test('Native official neutral governance links only, political allegations and unauthorized sources stay in review',()=>{
 const item={category:'national',headline:'రాష్ట్రపతి తెలంగాణ పర్యటన',description:'',source_url:PIB_TE_LIST,source_terms_url:'https://www.pib.gov.in/ContentPage.aspx?lang=2&menuid=19&reg=48',original_url:'https://www.pib.gov.in/PressReleasePage.aspx?PRID=1234567',publisher:'PIB Telugu - అధికారిక ప్రకటనలు'} as Incoming;
 assert.ok(matchesLinkCategory(item,'politics'));
 assert.ok(!matchesLinkCategory({...item,headline:'ఎన్నికల ప్రచారంలో రాష్ట్రపతి సమావేశం'},'politics'));
 assert.ok(!matchesLinkCategory({...item,source_url:'https://example.org/feed'},'politics'));
 assert.ok(!matchesLinkCategory({...item,headline:'ముఖ్యమంత్రి సమావేశం',description:'అవినీతి ఆరోపణ'},'politics'));
});
test('Photos from linked counterpart require reciprocal exact release and NASA figures require explicit credit',()=>{
 const original='https://www.pib.gov.in/PressReleasePage.aspx?PRID=1234567&lang=16&reg=5';
 assert.match(pibEnglishSibling('<a href="/PressReleasePage.aspx?PRID=1234568">English</a>',original),/1234568/);
 assert.equal(pibEnglishSibling('<a href="https://evil.example.org/PressReleasePage.aspx?PRID=1234568">English</a>',original),'');
 assert.ok(pibLinksBack('<a href="/PressReleasePage.aspx?PRID=1234567">Telugu_Vw</a>',original));
 assert.ok(!pibLinksBack('<a href="/PressReleasePage.aspx?PRID=1234568">Telugu</a>',original));
 const image='https://science.nasa.gov/wp-content/uploads/test.jpg';
 const html='<h1>Sample science event</h1><figure><img src="'+image+'"><figcaption>Image Credit: NASA</figcaption></figure>';
 assert.equal(parseNasaPhoto(html,'Sample science event'),image);
 assert.equal(parseNasaPhoto(html.replace('Credit: NASA','Credit: NASA / outside photographer'),'Sample science event'),'');
 assert.equal(parseNasaPhoto(html,'Different event'),'');
});
