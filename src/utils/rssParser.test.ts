import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanHeadline,
  decodeHtmlEntities,
  extractParagraphsFromHtml,
  inferSector,
  parseRssFeed,
} from './rssParser';

test('decodeHtmlEntities decodes named and numeric entities', () => {
  assert.equal(decodeHtmlEntities('A &amp; B &lt;C&gt; &#39;D&#39;'), "A & B <C> 'D'");
  assert.equal(decodeHtmlEntities('<![CDATA[Hello &quot;World&quot;]]>'), 'Hello "World"');
});

test('cleanHeadline strips trailing publisher attribution', () => {
  assert.equal(cleanHeadline('Global energy demand surges - Reuters', 'Reuters'), 'Global energy demand surges');
  assert.equal(cleanHeadline('国务院召开常务会议 - 中国政府网', '中国政府网'), '国务院召开常务会议');
});

test('inferSector classifies Chinese and English news accurately', () => {
  assert.equal(inferSector('国家发改委发布新能源储能补贴政策', ['society']), 'energy');
  assert.equal(inferSector('Global wheat harvest eases food security pressure', ['economy']), 'agriculture');
  assert.equal(inferSector('Semiconductor breakthrough in quantum research', ['society']), 'tech');
  assert.equal(inferSector('IMF upgrades inflation and trade outlook', ['tech']), 'economy');
  assert.equal(inferSector('全国多地完善养老与医保异地结算', ['economy']), 'livelihood');
});

test('parseRssFeed parses RSS 2.0 items, deduplicates titles, and sorts newest first', () => {
  const sampleXml = `
    <rss version="2.0"><channel>
      <item>
        <title><![CDATA[Older headline on oil supply - Reuters]]></title>
        <link>https://www.reuters.com/energy/old</link>
        <description><![CDATA[<p>Oil output remains steady across major producers.</p>]]></description>
        <pubDate>Tue, 22 Dec 2026 08:00:00 GMT</pubDate>
      </item>
      <item>
        <title>Newer headline on AI chips - Reuters</title>
        <link>https://www.reuters.com/tech/new</link>
        <description>Chipmakers announce next-generation AI accelerators.</description>
        <pubDate>Wed, 23 Dec 2026 10:00:00 GMT</pubDate>
      </item>
      <item>
        <title>Newer headline on AI chips - Reuters</title>
        <link>https://www.reuters.com/tech/dup</link>
        <description>Duplicate entry should be dropped.</description>
        <pubDate>Wed, 23 Dec 2026 09:00:00 GMT</pubDate>
      </item>
    </channel></rss>
  `;

  const result = parseRssFeed(
    sampleXml,
    { id: 'reuters', name: 'Reuters', region: 'international', language: 'en', sectors: ['economy'] },
    'rss'
  );

  assert.equal(result.length, 2);
  assert.equal(result[0].title, 'Newer headline on AI chips');
  assert.equal(result[0].sector, 'tech');
  assert.equal(result[1].title, 'Older headline on oil supply');
  assert.equal(result[1].sector, 'energy');
});

test('parseRssFeed clears redundant Google News title-plus-publisher excerpts', () => {
  const xml = `
    <rss version="2.0"><channel>
      <item>
        <title>全国粮食总产量再创历史新高 - 新华网</title>
        <link>https://news.google.com/rss/articles/example</link>
        <description><![CDATA[<a href="https://news.google.com">全国粮食总产量再创历史新高</a>&nbsp;&nbsp;<font>新华网</font>]]></description>
        <pubDate>Wed, 23 Dec 2026 10:00:00 GMT</pubDate>
      </item>
    </channel></rss>
  `;
  const result = parseRssFeed(
    xml,
    { id: 'xinhua', name: '新华社', region: 'domestic', language: 'zh', sectors: ['agriculture'] },
    'google_news_rss'
  );
  assert.equal(result.length, 1);
  assert.equal(result[0].excerpt, '');
});

test('extractParagraphsFromHtml filters scripts, navigation, and boilerplate', () => {
  const html = `
    <html>
      <body>
        <nav><p>Navigation item that is long enough to otherwise pass length filtering.</p></nav>
        <article>
          <p>First authoritative paragraph discussing macroeconomic growth indicators across Asia this quarter.</p>
          <p>All rights reserved. Subscribe to our newsletter for daily policy updates.</p>
          <p>Second meaningful paragraph detailing renewable grid storage investments in coastal provinces.</p>
        </article>
      </body>
    </html>
  `;
  const paras = extractParagraphsFromHtml(html);
  assert.equal(paras.length, 2);
  assert.match(paras[0], /macroeconomic growth/);
  assert.match(paras[1], /renewable grid storage/);
});
