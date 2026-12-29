const OPENVERSE = "https://api.openverse.org/v1";
const NASA = "https://images-api.nasa.gov";
const MET = "https://collectionapi.metmuseum.org/public/collection";
const CLEVELAND = "https://openaccess-api.clevelandart.org/api";
const LOC = "https://www.loc.gov";
const AIC = "https://api.artic.edu/api/v1";
const EUROPEANA = "https://api.europeana.eu/record/v2";

function safeText(value) {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1000);
}
function item({id, provider, mediaType, title, url, pageUrl, licenseName, licenseUrl, creator, thumbnail, durationSeconds = null}) {
  if (!url || !pageUrl) return null;
  return {
    id: String(id || pageUrl), provider, mediaType, title: safeText(title) || "Untitled media",
    downloadUrl: url, previewUrl: thumbnail || (mediaType === "image" ? url : null),
    filePageUrl: pageUrl, licenseName: safeText(licenseName) || "Rights not stated by API",
    licenseUrl: licenseUrl || null, creator: safeText(creator) || "Creator not identified",
    attributionRequired: true, durationSeconds, reuseStatus: licenseName ? "license-metadata-found-review-required" : "rights-review-required",
    reviewRequired: true
  };
}
async function getJson(fetchImpl, url, headers = {}) {
  const response = await fetchImpl(url, {headers: {accept: "application/json", ...headers}, signal: AbortSignal.timeout(18000)});
  if (!response.ok) throw new Error("UPSTREAM_HTTP_" + response.status);
  return response.json();
}
function scoreResult(query, result) {
  const tokens = value => new Set((String(value || "").toLocaleLowerCase().match(/[\\p{L}\\p{N}]+/gu) || []).filter(token => token.length > 2));
  const wanted = tokens(query);
  const title = tokens(result.title);
  const shared = [...wanted].filter(token => title.has(token)).length;
  const relevance = wanted.size ? shared / wanted.size : 0;
  const rights = result.licenseName && result.licenseUrl ? 1 : result.licenseName ? 0.65 : 0;
  const provenance = result.filePageUrl && result.provider ? 1 : 0;
  const score = Math.round((relevance * 0.75 + rights * 0.15 + provenance * 0.10) * 100);
  return {...result, relevanceScore: Math.round(relevance * 100), rightsMetadataScore: Math.round(rights * 100), rankingScore: score};
}
function queryUrl(base, params) {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  return url.toString();
}

export function createMultiMediaSourceProvider({fetchImpl = fetch, commonsProvider, europeanaApiKey = process.env.EUROPEANA_API_KEY} = {}) {
  if (typeof fetchImpl !== "function") throw new Error("INVALID_MEDIA_SOURCE_CONFIGURATION");
  const searchers = {
    openverse: async ({query, mediaType, limit}) => {
      if (mediaType === "video") return [];
      const types = ["images"];
      const responses = await Promise.all(types.map(async type => {
        const payload = await getJson(fetchImpl, queryUrl(OPENVERSE + "/" + type + "/", {q: query, page_size: limit}));
        return (payload.results || []).map(row => item({
          id: row.id, provider: "openverse", mediaType: type === "images" ? "image" : "video",
          title: row.title, url: row.url, pageUrl: row.foreign_landing_url || row.detail_url,
          licenseName: row.license, licenseUrl: row.license_url, creator: row.creator,
          thumbnail: row.thumbnail
        })).filter(Boolean);
      }));
      return responses.flat();
    },
    nasa: async ({query, mediaType, limit}) => {
      const types = mediaType === "any" ? ["image", "video"] : [mediaType];
      const responses = await Promise.all(types.map(async type => {
        const payload = await getJson(fetchImpl, queryUrl(NASA + "/search", {q: query, media_type: type, page_size: limit}));
        const rows = await Promise.all((payload.collection?.items || []).map(async row => {
          const data = row.data?.[0] || {};
          const preview = (row.links || []).find(entry => entry.rel === "preview")?.href;
          let mediaUrl = preview;
          if (type === "video") {
            const manifest = await getJson(fetchImpl, row.href);
            const assets = manifest.collection?.items || [];
            mediaUrl = assets.map(asset => asset.href).find(href => /\.mp4(?:$|\\?)/i.test(href || "")) || null;
          }
          return item({
            id: data.nasa_id, provider: "nasa-images", mediaType: type, title: data.title,
            url: mediaUrl, pageUrl: "https://images.nasa.gov/details/" + encodeURIComponent(data.nasa_id || ""),
            licenseName: "NASA media usage policy - verify item restrictions", licenseUrl: "https://www.nasa.gov/nasa-brand-center/images-and-media/",
            creator: data.photographer || data.center, thumbnail: preview
          });
        }));
        return rows.filter(Boolean);
      }));
      return responses.flat();
    },
    met: async ({query, mediaType, limit}) => {
      if (mediaType === "video") return [];
      const payload = await getJson(fetchImpl, queryUrl(MET + "/v1.1/search", {q: query, hasImages: true, isPublicDomain: true, limit}));
      const ids = (payload.objectIDs || []).slice(0, limit);
      const objects = await Promise.all(ids.map(id => getJson(fetchImpl, MET + "/v1/objects/" + id)));
      return objects.filter(row => row.isPublicDomain && row.primaryImage).map(row => item({
        id: row.objectID, provider: "met-museum", mediaType: "image", title: row.title,
        url: row.primaryImage, pageUrl: row.objectURL, licenseName: "CC0 / public domain (verify object record)",
        licenseUrl: "https://www.metmuseum.org/hubs/open-access", creator: row.artistDisplayName, thumbnail: row.primaryImageSmall
      })).filter(Boolean);
    },
    cleveland: async ({query, mediaType, limit}) => {
      if (mediaType === "video") return [];
      const payload = await getJson(fetchImpl, queryUrl(CLEVELAND + "/artworks/", {q: query, has_image: 1, cc0: 1, limit}));
      return (payload.data || []).filter(row => row.share_license_status === "CC0" && row.images?.web?.url).map(row => item({
        id: row.id, provider: "cleveland-museum", mediaType: "image", title: row.title,
        url: row.images.web.url, pageUrl: row.url, licenseName: "CC0", licenseUrl: "https://www.clevelandart.org/open-access",
        creator: row.creators?.map(creator => creator.description).join(", "), thumbnail: row.images.web.url
      })).filter(Boolean);
    },
    artic: async ({query, mediaType, limit}) => {
      if (mediaType === "video") return [];
      const params = new URLSearchParams({
        q: query,
        limit: String(limit),
        fields: "id,title,artist_display,image_id,is_public_domain",
        "query[term][is_public_domain]": "true"
      });
      const payload = await getJson(fetchImpl, AIC + "/artworks/search?" + params.toString(), {
        "AIC-User-Agent": "SlimaniAIVideosFactory (media discovery)"
      });
      return (payload.data || []).filter(row => row.is_public_domain && row.image_id).map(row => {
        const imageUrl = "https://www.artic.edu/iiif/2/" + encodeURIComponent(row.image_id) + "/full/843,/0/default.jpg";
        return item({
          id: row.id, provider: "art-institute-chicago", mediaType: "image", title: row.title,
          url: imageUrl, pageUrl: "https://www.artic.edu/artworks/" + row.id,
          licenseName: "CC0 / public domain (verify artwork record)",
          licenseUrl: "https://api.artic.edu/docs/", creator: row.artist_display, thumbnail: imageUrl
        });
      }).filter(Boolean);
    },
    europeana: async ({query, mediaType, limit}) => {
      if (!europeanaApiKey) throw new Error("EUROPEANA_API_KEY_REQUIRED");
      const payload = await getJson(fetchImpl, queryUrl(EUROPEANA + "/search.json", {
        query, wskey: europeanaApiKey, media: true, reusability: "open", rows: limit
      }));
      return (payload.items || []).map(row => {
        const mediaUrl = row.edmIsShownBy?.[0] || row.edmPreview?.[0];
        const recordType = String(row.type || "").toLowerCase();
        const inferredType = recordType.includes("video") ? "video" : "image";
        if (mediaType !== "any" && inferredType !== mediaType) return null;
        return item({
          id: row.id, provider: "europeana", mediaType: inferredType, title: row.title?.[0],
          url: mediaUrl, pageUrl: row.guid || ("https://www.europeana.eu/item" + row.id),
          licenseName: row.rights?.[0] || "Open reusability flag - inspect item rights",
          licenseUrl: row.rights?.[0] || null, creator: row.dcCreator?.[0],
          thumbnail: row.edmPreview?.[0]
        });
      }).filter(Boolean);
    },
    loc: async ({query, mediaType, limit}) => {
      if (mediaType === "video") return [];
      const payload = await getJson(fetchImpl, queryUrl(LOC + "/photos/", {fo: "json", q: query, c: limit}));
      return (payload.results || []).filter(row => row.image_url?.length).map(row => item({
        id: row.id, provider: "library-of-congress", mediaType: "image", title: row.title,
        url: row.image_url[0], pageUrl: row.url, licenseName: row.rights || "Rights advisory - item-level review required",
        licenseUrl: row.rights_url, creator: row.contributor, thumbnail: row.image_url[0]
      })).filter(Boolean);
    }
  };

  async function searchAll({query, mediaType = "any", limit = 8, providers = ["wikimedia-commons", "openverse", "nasa", "met", "cleveland", "loc", "artic", "europeana"]}) {
    if (typeof query !== "string" || query.trim().length < 2 || query.length > 180 ||
        !["any", "image", "video"].includes(mediaType) || !Number.isInteger(limit) || limit < 1 || limit > 12 ||
        !Array.isArray(providers) || providers.length > 8) throw new Error("INVALID_MEDIA_SEARCH_REQUEST");
    const requested = [...new Set(providers)];
    const tasks = requested.map(async provider => {
      try {
        if (provider === "wikimedia-commons") {
          if (!commonsProvider) throw new Error("PROVIDER_NOT_CONFIGURED");
          const result = await commonsProvider.searchCommons({query, mediaType, limit});
          return {provider, status: "ok", results: result.results};
        }
        const search = searchers[provider];
        if (!search) return {provider, status: "not_configured", results: []};
        return {provider, status: "ok", results: await search({query: query.trim(), mediaType, limit})};
      } catch (error) {
        return {provider, status: "unavailable", reason: /^[A-Z0-9_]+$/.test(error?.message || "") ? error.message : "SOURCE_UNAVAILABLE", results: []};
      }
    });
    const statuses = await Promise.all(tasks);
    const results = statuses.flatMap(row => row.results).map(result => scoreResult(query.trim(), result))\n      .sort((a, b) => b.rankingScore - a.rankingScore).slice(0, limit * 6);
    return {
      query: query.trim(), requestedMediaType: mediaType, providers: statuses.map(({provider, status, reason}) => ({provider, status, ...(reason ? {reason} : {})})),
      results, reviewRequired: true, automaticAssetSelection: false,\n      rankingPolicy: "Scene-query relevance first, then item-level rights metadata and source provenance. Ranking is advisory; no asset is auto-selected.",
      notice: "Discovery only. Verify each asset's item-level licence, attribution, privacy, trademark and other restrictions before production. No paid fallback is enabled."
    };
  }
  return Object.freeze({searchAll});
}
