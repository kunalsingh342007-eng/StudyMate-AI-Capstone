import dns from 'dns/promises';
import net from 'net';
import { DiscoveredStudyResource } from '../src/types/index.js';
import { MAX_PDF_SIZE_BYTES, validatePdfBuffer } from './pdfStore.js';

const REQUEST_TIMEOUT_MS = 12000;
const MAX_REDIRECTS = 3;

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10/8, loopback
  if (a === 169 && b === 254) return true; // link-local / cloud metadata 169.254.169.254
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12
  if (a === 192 && b === 168) return true; // 192.168/16
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
  if (a >= 224) return true; // multicast/reserved
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (net.isIPv4(normalized)) {
    return isPrivateOrReservedIpv4(normalized);
  }
  if (net.isIPv6(normalized)) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('::ffff:')) {
      return isPrivateOrReservedIpv4(normalized.replace('::ffff:', ''));
    }
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // Unique local
    if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true; // Link-local fe80::/10
    }
    return false;
  }
  return true;
}

export async function assertSafePublicHttpsUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid external resource URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only secure HTTPS URLs are allowed for external study imports.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs containing embedded credentials are not permitted.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Local or internal hostnames are not allowed.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Private or reserved IP addresses are not permitted.');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (!records || records.length === 0) {
      throw new Error('Could not resolve external host.');
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new Error('External host resolves to a restricted private or internal network address.');
      }
    }
  } catch (err: any) {
    if (err?.message?.includes('restricted') || err?.message?.includes('resolve')) {
      throw err;
    }
    throw new Error('Unable to safely verify external host address.');
  }

  return parsed;
}

export async function fetchSafeExternalPdf(rawUrl: string): Promise<{
  buffer: Buffer;
  finalUrl: string;
  fileName: string;
}> {
  let currentUrl = (await assertSafePublicHttpsUrl(rawUrl)).toString();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept: 'application/pdf,application/octet-stream;q=0.9,*/*;q=0.5',
          'User-Agent': 'StudyMate-AI-Student-Library/1.0',
        },
      });
      clearTimeout(timer);

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location || hop === MAX_REDIRECTS) {
          throw new Error('External PDF URL redirected too many times or lacked a valid location.');
        }
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = (await assertSafePublicHttpsUrl(nextUrl)).toString();
        continue;
      }

      if (!res.ok) {
        throw new Error(`External source returned status ${res.status}. You can open the landing page directly instead.`);
      }

      const contentLength = Number(res.headers.get('content-length') || '0');
      if (contentLength > MAX_PDF_SIZE_BYTES) {
        throw new Error('External PDF exceeds the 15 MB import limit.');
      }

      const arrayBuffer = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const validation = validatePdfBuffer(buffer, 'application/pdf');
      if (!validation.ok) {
        throw new Error(
          validation.error ||
            'The external link did not return a downloadable PDF file. Save it as an external reference link instead.'
        );
      }

      const urlObj = new URL(currentUrl);
      const pathPart = urlObj.pathname.split('/').filter(Boolean).pop() || 'open-access-study.pdf';
      const fileName = pathPart.toLowerCase().endsWith('.pdf') ? pathPart : `${pathPart}.pdf`;

      return { buffer, finalUrl: currentUrl, fileName };
    } catch (err: any) {
      clearTimeout(timer);
      if (err?.name === 'AbortError') {
        throw new Error('Timed out while downloading PDF from external repository.');
      }
      throw err;
    }
  }

  throw new Error('Unable to import PDF from external URL.');
}

function reconstructAbstract(invertedIndex?: Record<string, number[]>): string | undefined {
  if (!invertedIndex || typeof invertedIndex !== 'object') return undefined;
  const words: string[] = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (typeof pos === 'number' && pos >= 0 && pos < 120) {
        words[pos] = word;
      }
    }
  }
  const joined = words.filter(Boolean).join(' ').trim();
  return joined ? `${joined.slice(0, 260)}${joined.length > 260 ? '...' : ''}` : undefined;
}

async function searchOpenAlex(queryText: string): Promise<DiscoveredStudyResource[]> {
  const url = new URL('https://api.openalex.org/works');
  url.searchParams.set('search', queryText);
  url.searchParams.set('filter', 'open_access.is_oa:true');
  url.searchParams.set('per-page', '8');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'StudyMate-AI/1.0' },
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: any[] };
    const results = Array.isArray(data?.results) ? data.results : [];
    const out: DiscoveredStudyResource[] = [];

    for (const item of results) {
      const pdfUrl =
        item?.best_oa_location?.pdf_url ||
        item?.open_access?.oa_url ||
        undefined;
      const landingUrl =
        item?.best_oa_location?.landing_page_url ||
        item?.doi ||
        item?.id;

      if (!item?.title) continue;
      out.push({
        id: `oa-${String(item.id || '').split('/').pop() || Math.random().toString(36).slice(2)}`,
        title: String(item.title),
        authors: Array.isArray(item.authorships)
          ? item.authorships
              .slice(0, 3)
              .map((a: any) => a?.author?.display_name)
              .filter(Boolean)
          : [],
        year: typeof item.publication_year === 'number' ? item.publication_year : undefined,
        subjectOrTopic: item?.primary_topic?.display_name || undefined,
        abstractSnippet: reconstructAbstract(item.abstract_inverted_index),
        pdfUrl: typeof pdfUrl === 'string' && pdfUrl.startsWith('https://') ? pdfUrl : undefined,
        landingUrl: typeof landingUrl === 'string' ? landingUrl : undefined,
        sourceProvider: 'OpenAlex',
        license: item?.best_oa_location?.license || undefined,
        isOpenAccess: true,
      });
    }
    return out;
  } catch {
    clearTimeout(timer);
    return [];
  }
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function searchArxiv(queryText: string): Promise<DiscoveredStudyResource[]> {
  const url = new URL('https://export.arxiv.org/api/query');
  url.searchParams.set('search_query', `all:${queryText}`);
  url.searchParams.set('start', '0');
  url.searchParams.set('max_results', '6');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { 'User-Agent': 'StudyMate-AI/1.0' },
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const xml = await res.text();
    const entries = xml.match(/<entry>([\s\S]*?)<\/entry>/g) || [];
    const out: DiscoveredStudyResource[] = [];

    for (const entry of entries) {
      const idMatch = entry.match(/<id>([\s\S]*?)<\/id>/);
      const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/);
      const summaryMatch = entry.match(/<summary>([\s\S]*?)<\/summary>/);
      const publishedMatch = entry.match(/<published>(\d{4})-/);
      const authorMatches = Array.from(entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/g));
      const rawId = idMatch?.[1]?.trim() || '';
      const arxivId = rawId.split('/abs/').pop()?.trim() || '';

      if (!titleMatch?.[1]) continue;
      const pdfUrl = arxivId ? `https://arxiv.org/pdf/${arxivId}.pdf` : undefined;
      const summaryText = summaryMatch?.[1] ? decodeXmlEntities(summaryMatch[1]) : undefined;

      out.push({
        id: `arxiv-${arxivId || Math.random().toString(36).slice(2)}`,
        title: decodeXmlEntities(titleMatch[1]),
        authors: authorMatches.slice(0, 3).map((m) => decodeXmlEntities(m[1])),
        year: publishedMatch?.[1] ? Number(publishedMatch[1]) : undefined,
        subjectOrTopic: 'Academic Preprint / Open Access',
        abstractSnippet: summaryText
          ? `${summaryText.slice(0, 260)}${summaryText.length > 260 ? '...' : ''}`
          : undefined,
        pdfUrl,
        landingUrl: rawId || undefined,
        sourceProvider: 'arXiv',
        license: 'arXiv Open Access',
        isOpenAccess: true,
      });
    }
    return out;
  } catch {
    clearTimeout(timer);
    return [];
  }
}

export async function discoverStudyMaterials(queryText: string): Promise<{
  resources: DiscoveredStudyResource[];
  providersChecked: string[];
}> {
  const cleanQuery = queryText.trim();
  if (cleanQuery.length < 2) {
    return { resources: [], providersChecked: ['OpenAlex', 'arXiv'] };
  }

  const [oaResults, arxivResults] = await Promise.all([
    searchOpenAlex(cleanQuery),
    searchArxiv(cleanQuery),
  ]);

  // Deduplicate loosely by normalized title and prioritize items that have direct HTTPS PDF links
  const combined = [...oaResults, ...arxivResults];
  const seenTitles = new Set<string>();
  const deduped: DiscoveredStudyResource[] = [];

  for (const item of combined) {
    const key = item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 80);
    if (!key || seenTitles.has(key)) continue;
    seenTitles.add(key);
    deduped.push(item);
  }

  deduped.sort((a, b) => Number(Boolean(b.pdfUrl)) - Number(Boolean(a.pdfUrl)));

  return {
    resources: deduped.slice(0, 12),
    providersChecked: ['OpenAlex', 'arXiv'],
  };
}
