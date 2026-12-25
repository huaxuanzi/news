import { GoogleGenAI } from '@google/genai';
import type { NewsSector } from '../../src/types/news.ts';
import { extractParagraphsFromHtml } from '../../src/utils/rssParser.ts';

export interface PagesEnv {
  GEMINI_API_KEY?: string;
}

export interface PagesContext<E = PagesEnv> {
  request: Request;
  env: E;
  params: Record<string, string | string[]>;
  waitUntil?: (promise: Promise<unknown>) => void;
  next?: (input?: Request | string, init?: RequestInit) => Promise<Response>;
}

const USER_AGENT =
  'Mozilla/5.0 (compatible; JingweiPress/1.0; +https://example.org/reader)';

const MAX_HTML_BYTES = 2_000_000;
const MAX_REDIRECTS = 3;

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export async function readJsonBody<T extends Record<string, unknown>>(
  request: Request,
  maxBytes = 1024 * 1024
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  const contentLength = request.headers.get('content-length');
  if (contentLength) {
    const parsedLength = Number.parseInt(contentLength, 10);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      return {
        ok: false,
        response: jsonResponse({ error: '请求体过大，请精简内容后重试。' }, 413),
      };
    }
  }

  try {
    const raw = await request.text();
    if (raw.length > maxBytes) {
      return {
        ok: false,
        response: jsonResponse({ error: '请求体过大，请精简内容后重试。' }, 413),
      };
    }
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        response: jsonResponse({ error: '请求参数格式无效。' }, 400),
      };
    }
    return { ok: true, data: parsed as T };
  } catch {
    return {
      ok: false,
      response: jsonResponse({ error: '无效的 JSON 请求体。' }, 400),
    };
  }
}

export function isValidSector(value: unknown): value is NewsSector {
  return (
    value === 'economy' ||
    value === 'livelihood' ||
    value === 'society' ||
    value === 'tech' ||
    value === 'agriculture' ||
    value === 'energy'
  );
}

function isPrivateIpv4(host: string): boolean {
  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const octets = match.slice(1).map((n) => Number.parseInt(n, 10));
  if (octets.some((n) => n < 0 || n > 255)) return true;
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function isSafePublicUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }

    const host = parsed.hostname
      .toLowerCase()
      .replace(/^\[|\]$/g, '')
      .replace(/\.+$/, '');

    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '::' ||
      host === '::1' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80:')
    ) {
      return false;
    }

    // Block IPv4-mapped IPv6 loopback/private addresses (e.g., ::ffff:127.0.0.1)
    if (host.startsWith('::ffff:')) {
      const mapped = host.slice('::ffff:'.length);
      if (isPrivateIpv4(mapped)) {
        return false;
      }
      // Also guard hex-encoded IPv4-mapped form (e.g., ::ffff:7f00:1)
      const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
      if (hexMatch) {
        const hi = Number.parseInt(hexMatch[1], 16);
        const lo = Number.parseInt(hexMatch[2], 16);
        const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        if (isPrivateIpv4(dotted)) return false;
      }
    }

    if (isPrivateIpv4(host)) {
      return false;
    }

    // Block integer/hex IPv4 hostnames that bypass dotted-quad checks
    if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export async function fetchWithTimeout(
  url: string,
  timeoutMs = 6500,
  accept = 'text/xml, application/xml, application/rss+xml, text/html, */*'
): Promise<Response> {
  let currentUrl = url;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isSafePublicUrl(currentUrl)) {
      throw new Error('Blocked unsafe redirect target');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(currentUrl, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: accept,
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get('location')
      ) {
        const nextLocation = response.headers.get('location') as string;
        currentUrl = new URL(nextLocation, currentUrl).toString();
        continue;
      }

      return response;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Too many redirects');
}

export async function fetchReadableParagraphs(url: string): Promise<string[]> {
  if (!isSafePublicUrl(url)) return [];
  try {
    const res = await fetchWithTimeout(url, 6500, 'text/html,application/xhtml+xml');
    if (!res.ok) return [];
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      return [];
    }
    const contentLength = res.headers.get('content-length');
    if (contentLength) {
      const len = Number.parseInt(contentLength, 10);
      if (Number.isFinite(len) && len > MAX_HTML_BYTES) return [];
    }
    const html = await res.text();
    if (html.length > MAX_HTML_BYTES) return [];
    return extractParagraphsFromHtml(html, 18);
  } catch {
    return [];
  }
}

export function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 18000,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

export function safeParseJsonObject<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

export async function callGeminiJson<T>(
  apiKey: string,
  params: {
    models: string[];
    input: string;
    systemInstruction: string;
    schema: Record<string, unknown>;
    thinkingLevel?: 'minimal' | 'low';
  }
): Promise<T> {
  const ai = createGeminiClient(apiKey);
  let lastError: unknown;
  for (const model of params.models) {
    try {
      const interaction = await ai.interactions.create({
        model,
        input: params.input,
        system_instruction: params.systemInstruction,
        generation_config: params.thinkingLevel
          ? { thinking_level: params.thinkingLevel }
          : undefined,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: params.schema,
        },
      });
      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        throw new Error(`Empty response from ${model}`);
      }
      return safeParseJsonObject<T>(rawJson);
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg)) {
        throw err;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Gemini request failed');
}

export function getGeminiErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|API key not valid|400.*key/i.test(raw)) {
    return {
      status: 400,
      message: 'Gemini API 密钥无效，请在 Cloudflare Pages 环境变量中检查 GEMINI_API_KEY 配置。',
    };
  }
  if (/PERMISSION_DENIED|403/i.test(raw)) {
    return {
      status: 403,
      message: 'Gemini API 权限受限，请确认环境变量中的 GEMINI_API_KEY 可用。',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return {
      status: 429,
      message: 'Gemini API 调用频率或配额达到上限，请稍后重试。',
    };
  }
  return {
    status: 500,
    message: `Gemini 服务暂时无法响应：${raw.slice(0, 160)}`,
  };
}
