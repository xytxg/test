const SITE = 'https://hongguoduanju.com';
const CATEGORIES = [
  { id: 'real-drama', name: '真人剧' },
  { id: 'comic-drama', name: '漫剧' },
  { id: 'ai-drama', name: 'AI剧' },
];
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const catalog = new Map();
let homeLoaded = false;

const seriesID = (id) => /^\d{10,30}$/.test(id);
const episodeID = (id) => /^(?:v1_[\w-]{8,100}|\d{10,30})$/.test(id);
const list = (value) => Array.isArray(value) ? value : [];
const text = (value) => typeof value === 'string' ? value.trim() : '';

async function page(path) {
  const response = await host.http.get(SITE + path, {
    headers: { 'User-Agent': UA, Accept: 'text/html' },
    timeout: 15_000, // iDuanJu expects milliseconds.
  });
  if (response.status === 404) throw host.error('E_NOT_FOUND', '红果官网没有这个页面');
  if (response.status === 429) throw host.error('E_RATE_LIMIT', '红果官网请求过多');
  if (response.status !== 200) throw host.error('E_HTTP', `红果官网返回 HTTP ${response.status}`);
  if (typeof response.body !== 'string') throw host.error('E_PARSE', '红果官网没有返回网页');
  return response.body;
}

function getPageData(html, field) {
  const marker = /\b_ROUTER_DATA\s*=\s*(\{)/.exec(html);
  if (!marker) throw host.error('E_PARSE', '找不到红果网页数据');
  const start = marker.index + marker[0].length - 1;
  let depth = 0;
  let quoted = false;
  for (let i = start; i < html.length; i++) {
    const char = html[i];
    if (quoted) {
      if (char === '\\') i++;
      else if (char === '"') quoted = false;
    } else if (char === '"') {
      quoted = true;
    } else if (char === '{') {
      depth++;
    } else if (char === '}' && --depth === 0) {
      let data;
      try { data = JSON.parse(html.slice(start, i + 1)); }
      catch (_) { throw host.error('E_PARSE', '红果网页数据不是有效的 JSON'); }
      const route = Object.values(data.loaderData || {}).find((value) =>
        value && Object.prototype.hasOwnProperty.call(value, field));
      if (route && route.isSuccess !== false) return route;
      break;
    }
  }
  throw host.error('E_PARSE', '红果官网未返回所需内容');
}

function asCard(raw) {
  if (!raw) return null;
  const id = String(raw.series_id || '');
  const title = text(raw.series_name || raw.series_title);
  if (!seriesID(id) || !title) return null;
  return {
    id, title, cover: text(raw.series_cover),
    remarks: text(raw.episode_right_text), episodeCount: Number(raw.episode_cnt) || 0,
    orientation: 'portrait', tags: list(raw.tags),
  };
}

function collect(rows) {
  const items = new Map();
  for (const raw of rows) {
    const item = asCard(raw);
    if (item && !items.has(item.id)) {
      items.set(item.id, item);
      catalog.delete(item.id);
      catalog.set(item.id, item);
    }
  }
  while (catalog.size > 800) catalog.delete(catalog.keys().next().value);
  return Array.from(items.values());
}

async function home() {
  const data = getPageData(await page('/'), 'homeSections');
  const rows = list(data.homeSections).flatMap((section) => list(section.video_list));
  const items = collect(rows.concat(list(data.bannerList)));
  homeLoaded = true;
  return { categories: CATEGORIES, items };
}

async function category({ id, page: requested, offset }) {
  if (!CATEGORIES.some((entry) => entry.id === id)) {
    throw host.error('E_NOT_FOUND', '找不到红果分类');
  }
  const number = Math.max(1, Math.floor(Number(offset || requested) || 1));
  const data = getPageData(await page(`/category/${id}?page=${number}`), 'recommendList');
  const items = collect(list(data.recommendList));
  const current = Number(data.pagination?.pageNum) || number;
  return {
    items, page: current, nextOffset: current + 1,
    hasMore: items.length > 0 && current === number && current < Number(data.pagination?.totalPages),
  };
}

async function search({ keyword, page: requested }) {
  const query = text(keyword).toLowerCase();
  const number = Math.max(1, Math.floor(Number(requested) || 1));
  if (!query) return { items: [], page: number, hasMore: false };
  if (!homeLoaded) await home();
  const matches = Array.from(catalog.values()).filter((item) => item.title.toLowerCase().includes(query));
  const size = 30;
  return { items: matches.slice((number - 1) * size, number * size), page: number, hasMore: matches.length > number * size };
}

async function detail({ id }) {
  if (!seriesID(id)) throw host.error('E_NOT_FOUND', '剧集编号无效');
  const route = getPageData(await page(`/detail?series_id=${id}`), 'seriesDetail');
  const data = route.seriesDetail;
  const item = asCard(data);
  if (!item || item.id !== id) throw host.error('E_NOT_FOUND', '红果官网未返回该剧集');
  const first = String(list(data.vid_list)[0] || '');
  const lines = episodeID(first) ? [{ name: '官网预览', episodes: [{ id: first, name: '第 1 集预览' }] }] : [];
  return {
    title: item.title, cover: item.cover, desc: text(data.series_intro), tags: item.tags,
    totalEps: item.episodeCount, episodeLabel: item.remarks,
    cast: list(data.celebrities).filter((actor) => actor && text(actor.nickname)).map((actor) => ({
      name: text(actor.nickname), avatar: text(actor.avatar),
    })),
    rating: Number(route.seriesSocialInfo?.rating) || 0,
    lines,
  };
}

function publicPreviewURL(value, episodeId) {
  const source = text(value);
  const expectedPath = `/video/public/${episodeId}/`;
  const relative = source.startsWith(SITE + '/') ? source.slice(SITE.length) : source;
  return relative.startsWith(expectedPath) && /^\d{3,4}p\.mp4$/.test(relative.slice(expectedPath.length))
    ? SITE + relative : '';
}

function readPreview(html, path, episodeId) {
  const structuredData = /<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi;
  for (const [, json] of html.matchAll(structuredData)) {
    let data;
    try { data = JSON.parse(json); } catch (_) { continue; }
    for (const entry of [data, ...list(data?.['@graph'])]) {
      if (entry?.['@type'] !== 'VideoObject') continue;
      const url = publicPreviewURL(entry.contentUrl, episodeId);
      if (url) return url;
    }
  }

  const document = host.html.parse(html, SITE + path);
  for (const node of document.select('video[src], video source[src]')) {
    const url = publicPreviewURL(node.attr('src'), episodeId);
    if (url) return url;
  }
  return '';
}

async function play({ id, episodeId }) {
  if (!seriesID(id) || !episodeID(episodeId)) throw host.error('E_NOT_FOUND', '分集编号无效');
  const seriesPath = `/player/${id}`;
  for (const path of [`${seriesPath}/${episodeId}`, seriesPath]) {
    let html;
    try { html = await page(path); }
    catch (error) {
      if (error.code === 'E_NOT_FOUND') continue;
      throw error;
    }
    const url = readPreview(html, path, episodeId);
    if (url) return { streams: [{ name: '官网预览', url, format: 'mp4', headers: { Referer: SITE + path, 'User-Agent': UA } }] };
  }
  throw host.error('E_PREVIEW_UNAVAILABLE', '红果官网当前未提供这一集的公开预览，可以在官网查看该剧');
}

export default { home, category, search, detail, play };
