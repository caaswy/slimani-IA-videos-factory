const COMMONS_API = "https://commons.wikimedia.org/w/api.php";
const ALLOWED_LICENSE = /^(?:CC0|CC BY(?:-SA)?(?:\\s|$)|Public domain|PD(?:[-\\s]|$))/i;
const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/tiff"]);
const VIDEO_MIMES = new Set(["video/mp4", "video/webm", "video/ogg", "video/quicktime"]);

function cleanMetadata(value) {
  return String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\\s+/g, " ")
    .trim()
    .slice(0, 1200);
}

function metadataValue(metadata, key) {
  return cleanMetadata(metadata?.[key]?.value || metadata?.[key] || "");
}

function normalizeCommonsFile(page) {
  const info = page?.imageinfo?.[0];
  if (!info || typeof info.url !== "string" || typeof info.mime !== "string") return null;
  const mimeType = info.mime.toLowerCase();
  const isImage = IMAGE_MIMES.has(mimeType);
  const isVideo = VIDEO_MIMES.has(mimeType);
  if (!isImage && !isVideo) return null;
  const metadata = info.extmetadata || {};
  const licenseName = metadataValue(metadata, "LicenseShortName");
  const licenseUrl = metadataValue(metadata, "LicenseUrl");
  const creator = metadataValue(metadata, "Artist") || metadataValue(metadata, "Credit");
  if (!licenseName || !ALLOWED_LICENSE.test(licenseName)) return null;
  if (!licenseUrl && !/^CC0|Public domain|PD/i.test(licenseName)) return null;
  const title = String(page.title || "").replace(/^File:/, "");
  return {
    id: "commons:" + String(page.pageid || title),
    provider: "wikimedia-commons",
    mediaType: isImage ? "image" : "video",
    title,
    mimeType,
    downloadUrl: info.url,
    previewUrl: info.thumburl || (isImage ? info.url : null),
    filePageUrl: "https://commons.wikimedia.org/wiki/" + encodeURIComponent(page.title || ""),
    licenseName,
    licenseUrl: licenseUrl || null,
    creator: creator || "Creator not identified in machine-readable metadata",
    attributionRequired: !/^CC0|Public domain|PD/i.test(licenseName),
    creditLine: metadataValue(metadata, "Credit") || creator,
    width: Number.isFinite(info.width) ? info.width : null,
    height: Number.isFinite(info.height) ? info.height : null,
    durationSeconds: Number.isFinite(Number(info.duration)) ? Number(info.duration) : null,
    reuseStatus: "license-metadata-found-review-required",
    reviewRequired: true
  };
}

export function createMediaSourceProvider({ fetchImpl = fetch, userAgent = "SlimaniAIVideosFactory/0.1 (media discovery; contact: project maintainer)" } = {}) {
  if (typeof fetchImpl !== "function" || typeof userAgent !== "string" || !userAgent.trim()) {
    throw new Error("INVALID_MEDIA_SOURCE_CONFIGURATION");
  }

  async function searchCommons({ query, mediaType = "any", limit = 8 }) {
    if (typeof query !== "string" || query.trim().length < 2 || query.length > 180 ||
        !["any", "image", "video"].includes(mediaType) ||
        !Number.isInteger(limit) || limit < 1 || limit > 12) {
      throw new Error("INVALID_MEDIA_SEARCH_REQUEST");
    }
    const url = new URL(COMMONS_API);
    url.searchParams.set("action", "query");
    url.searchParams.set("generator", "search");
    url.searchParams.set("gsrsearch", query.trim());
    url.searchParams.set("gsrnamespace", "6");
    url.searchParams.set("gsrlimit", String(Math.min(30, limit * 3)));
    url.searchParams.set("prop", "imageinfo");
    url.searchParams.set("iiprop", "url|mime|size|extmetadata");
    url.searchParams.set("iiurlwidth", "1280");
    url.searchParams.set("format", "json");
    url.searchParams.set("formatversion", "2");

    let response;
    try {
      response = await fetchImpl(url, {
        method: "GET",
        headers: { accept: "application/json", "user-agent": userAgent },
        signal: AbortSignal.timeout(18000)
      });
    } catch {
      throw new Error("WIKIMEDIA_COMMONS_UNAVAILABLE");
    }
    if (!response.ok) throw new Error("WIKIMEDIA_COMMONS_SEARCH_FAILED");
    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new Error("WIKIMEDIA_COMMONS_INVALID_RESPONSE");
    }
    if (payload?.error) throw new Error("WIKIMEDIA_COMMONS_API_ERROR");
    const pages = Array.isArray(payload?.query?.pages) ? payload.query.pages : [];
    const items = pages.map(normalizeCommonsFile).filter(Boolean)
      .filter(item => mediaType === "any" || item.mediaType === mediaType)
      .slice(0, limit);
    return {
      provider: "wikimedia-commons",
      query: query.trim(),
      requestedMediaType: mediaType,
      results: items,
      rejectedOrUnavailableCount: pages.length - items.length,
      notice: "Only files with recognisable CC0, Creative Commons Attribution/Attribution-ShareAlike, or public-domain metadata are returned. Verify each file page, attribution, share-alike obligations, and non-copyright restrictions before use."
    };
  }

  return Object.freeze({ searchCommons });
}
