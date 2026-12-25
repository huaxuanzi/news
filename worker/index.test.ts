import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './index.ts';
import type { WorkerEnv } from './apiUtils.ts';

function createMockEnv(geminiApiKey?: string): { env: WorkerEnv; assetRequests: string[] } {
  const assetRequests: string[] = [];
  const env: WorkerEnv = {
    GEMINI_API_KEY: geminiApiKey,
    ASSETS: {
      async fetch(input: Request | URL | string): Promise<Response> {
        const url = input instanceof Request ? input.url : String(input);
        assetRequests.push(url);
        return new Response('<!doctype html><title>SPA</title>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      },
    },
  };
  return { env, assetRequests };
}

test('worker enforces HTTP methods and validates inputs across /api/* routes', async () => {
  const { env, assetRequests } = createMockEnv();

  const newsPost = await worker.fetch(
    new Request('https://news.example.com/api/news', { method: 'POST' }),
    env
  );
  assert.equal(newsPost.status, 405);
  assert.equal(newsPost.headers.get('Allow'), 'GET');

  const newsInvalid = await worker.fetch(
    new Request('https://news.example.com/api/news?sourceId=unknown'),
    env
  );
  assert.equal(newsInvalid.status, 400);

  const contentPrivate = await worker.fetch(
    new Request('https://news.example.com/api/article/content', {
      method: 'POST',
      body: JSON.stringify({ url: 'http://127.0.0.1/secret' }),
    }),
    env
  );
  assert.equal(contentPrivate.status, 400);

  const summarizeNoKey = await worker.fetch(
    new Request('https://news.example.com/api/gemini/summarize', {
      method: 'POST',
      body: JSON.stringify({ title: 'Test' }),
    }),
    env
  );
  assert.equal(summarizeNoKey.status, 500);

  const translateNoKey = await worker.fetch(
    new Request('https://news.example.com/api/gemini/translate', {
      method: 'POST',
      body: JSON.stringify({ text: 'energy' }),
    }),
    env
  );
  assert.equal(translateNoKey.status, 500);

  const unknownApi = await worker.fetch(
    new Request('https://news.example.com/api/does-not-exist'),
    env
  );
  assert.equal(unknownApi.status, 404);
  assert.equal(assetRequests.length, 0);
});

test('worker forwards non-/api/* requests to env.ASSETS.fetch', async () => {
  const { env, assetRequests } = createMockEnv();

  const rootRes = await worker.fetch(new Request('https://news.example.com/'), env);
  assert.equal(rootRes.status, 200);
  assert.match(await rootRes.text(), /SPA/);

  const spaRes = await worker.fetch(new Request('https://news.example.com/source/xinhua'), env);
  assert.equal(spaRes.status, 200);

  assert.deepEqual(assetRequests, [
    'https://news.example.com/',
    'https://news.example.com/source/xinhua',
  ]);
});
