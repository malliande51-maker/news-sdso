import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFeed,canonical,normalize,similarity,freshness,isBreaking,slugify,safeUrl,xml,classify} from '../src/core.ts';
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
