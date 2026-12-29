import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
const OPENVERSE = "https://api.openverse.org/v1";
const NASA = "https://images-api.nasa.gov";
const MET = "https://collectionapi.metmuseum.org/public/collection";
const CLEVELAND = "https://openaccess-api.clevelandart.org/api";
const LOC = "https://www.loc.gov";
const AIC = "https://api.artic.edu/api/v1";
const EUROPEANA = "https://api.europeana.eu/record/v2";
const PEXELS = "https://api.pexels.com";
const PIXABAY = "https://pixabay.com/api";
const FLICKR = "https://www.flickr.com/services/rest/";
const GBIF = "https://api.gbif.org/v1";
const INAT = "https://api.inaturalist.org/v1";
const SMITHSONIAN = "https://api.si.edu/openaccess/api/v1.0";
const INTERNET_ARCHIVE = "https://archive.org";
const NPS = "https://developer.nps.gov/api/v1";
const DVIDS = "https://api.dvidshub.net";
const USGS_NIMS = "https://api.waterdata.usgs.gov/nims/v0";
const DPLA = "https://api.dp.la/v2";
const RIJKSMUSEUM = "https://data.rijksmuseum.nl";
const NASA_GIBS_WMS = "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi";
const NOAA_GOES_IMAGE_SERVER = "https://satellitemaps.nesdis.noaa.gov/arcgis/rest/services/Most_Recent_MERGEDGC/ImageServer";
const ESO_TAP = "https://archive.eso.org/tap_obs/sync";
const GETTY = "https://data.getty.edu/museum/collection";
const WELLCOME = "https://api.wellcomecollection.org/catalogue/v2";
const BHL_API = "https://www.biodiversitylibrary.org/api3";
const NARA_API = "https://catalog.archives.gov/api/v2/records/search";
const OPEN_AERIAL_MAP_STAC = "https://api.imagery.hotosm.org/stac";
const OPEN_IMAGES = "https://openimages.eu";
const NGA_INDEX_URL = new URL("./data/nga-open-access-index.json.gz", import.meta.url);
const PEERTUBE_INSTANCES = [
  "https://peertube.cpy.re",
  "https://tilvids.com",
  "https://tube.tchncs.de"
];
const PEERTUBE_LICENSE_ALLOW = /(?:creative commons\s*)?(?:cc0|cc-by(?:-sa)?|public domain|attribution(?:\s*[-/]\s*share alike)?)/i;


function safeText(value) {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1000);
}
function item({id, provider, mediaType, title, url, pageUrl, licenseName, licenseUrl, creator, thumbnail, durationSeconds = null, attributionRequired}) {
  if (!url || !pageUrl) return null;
  return {
    id: String(id || pageUrl), provider, mediaType, title: safeText(title) || "Untitled media",
    downloadUrl: url, previewUrl: thumbnail || (mediaType === "image" ? url : null),
    filePageUrl: pageUrl, licenseName: safeText(licenseName) || "Rights not stated by API",
    licenseUrl: licenseUrl || null, creator: safeText(creator) || "Creator not identified",
    attributionRequired: attributionRequired ?? !/^(?:CC0|Public Domain Mark)/i.test(String(licenseName || "")), durationSeconds, reuseStatus: licenseName ? "license-metadata-found-review-required" : "rights-review-required",
    reviewRequired: true
  };
}
async function getJson(fetchImpl, url, headers = {}) {
  const response = await fetchImpl(url, {headers: {accept: "application/json", ...headers}, signal: AbortSignal.timeout(18000)});
  if (!response.ok) throw new Error("UPSTREAM_HTTP_" + response.status);
  return response.json();
}
function scoreResult(query, result) {
  const tokens = value => new Set((String(value || "").toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(token => token.length > 2));
  const wanted = tokens(query);
  const title = tokens(result.title);
  const shared = [...wanted].filter(token => title.has(token)).length;
  const relevance = wanted.size ? shared / wanted.size : 0;
  const rights = result.licenseName && result.licenseUrl ? 1 : result.licenseName ? 0.65 : 0;
  const provenance = result.filePageUrl && result.provider ? 1 : 0;
  const score = Math.round((relevance * 0.75 + rights * 0.15 + provenance * 0.10) * 100);
  return {...result, relevanceScore: Math.round(relevance * 100), rightsMetadataScore: Math.round(rights * 100), rankingScore: score};
}
async function getText(fetchImpl, url) {
  const response = await fetchImpl(url, {headers: {accept: "application/xml, text/xml"}, signal: AbortSignal.timeout(18000)});
  if (!response.ok) throw new Error("UPSTREAM_HTTP_" + response.status);
  return response.text();
}

function decodeHtml(value) {
  return String(value || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}
function htmlText(value) {
  return decodeHtml(String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")).trim();
}
function openImagesLicense(url) {
  const value = String(url || "").toLowerCase();
  if (/publicdomain\/(?:mark|zero)/.test(value) || /creativecommons\.org\/publicdomain\/mark/.test(value)) {
    return {name: /zero/.test(value) ? "CC0" : "Public Domain Mark", url};
  }
  const match = value.match(/creativecommons\.org\/licenses\/(by(?:-sa)?)\/(2\.0|3\.0|4\.0)(?:\/|$)/);
  if (!match || /-nc(?:-|\/)|-nd(?:-|\/)/.test(value)) return null;
  return {name: "CC " + match[1].toUpperCase() + " " + match[2], url};
}

function queryUrl(base, params) {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  return url.toString();
}

export function createMultiMediaSourceProvider({fetchImpl = fetch, commonsProvider, ngaIndex = null, peerTubeInstances = PEERTUBE_INSTANCES, europeanaApiKey = process.env.EUROPEANA_API_KEY, pexelsApiKey = process.env.PEXELS_API_KEY, pixabayApiKey = process.env.PIXABAY_API_KEY, flickrApiKey = process.env.FLICKR_API_KEY, smithsonianApiKey = process.env.SMITHSONIAN_API_KEY, npsApiKey = process.env.NPS_API_KEY, dvidsApiKey = process.env.DVIDS_API_KEY, dplaApiKey = process.env.DPLA_API_KEY, bhlApiKey = process.env.BHL_API_KEY, naraApiKey = process.env.NARA_API_KEY, antisepiaApiKey = process.env.ANTISEPIA_API_KEY} = {}) {
  if (typeof fetchImpl !== "function") throw new Error("INVALID_MEDIA_SOURCE_CONFIGURATION");
  const searchers = {
    smithsonian: async ({query, mediaType, limit}) => {
      if (!smithsonianApiKey) throw new Error("SMITHSONIAN_API_KEY_REQUIRED");
      if (mediaType === "video") return [];
      const payload = await getJson(fetchImpl, queryUrl(SMITHSONIAN + "/search", {
        q: query, api_key: smithsonianApiKey, rows: limit, start: 0
      }));
      return (payload.response?.rows || []).flatMap(row => {
        const record = row.content || {};
        const descriptive = record.descriptiveNonRepeating || {};
        const usage = descriptive.online_media?.media || [];
        const recordAccess = String(descriptive.usage?.access || "").toLowerCase();
        return usage.filter(media => {
          const access = String(media.usage?.access || recordAccess || "").toLowerCase();
          return access === "cc0" || access.includes("creative commons zero");
        }).map(media => item({
          id: row.id + ":" + (media.guid || media.content || ""),
          provider: "smithsonian-open-access", mediaType: "image",
          title: record.freetext?.title?.[0]?.content || record.indexedStructured?.name?.[0] || query,
          url: media.content, pageUrl: descriptive.record_link || ("https://www.si.edu/object/" + encodeURIComponent(row.id)),
          licenseName: "CC0 - confirm item-level access and third-party rights",
          licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
          creator: record.freetext?.name?.map(entry => entry.content).filter(Boolean).join(", "),
          thumbnail: media.thumbnail
        }));
      }).filter(Boolean);
    },
    internetArchive: async ({query, mediaType, limit}) => {
      const mediaTypes = mediaType === "any" ? ["image", "movies"] : [mediaType === "video" ? "movies" : "image"];
      const responses = await Promise.all(mediaTypes.map(async type => {
        const searchQuery = "(" + query.replace(/[^\p{L}\p{N}\s-]/gu, " ") + ") AND mediatype:" + type;
        const payload = await getJson(fetchImpl, queryUrl(INTERNET_ARCHIVE + "/advancedsearch.php", {
          q: searchQuery, output: "json", rows: limit,
          "fl[]": "identifier,title,creator,licenseurl,mediatype"
        }));
        const docs = payload.response?.docs || [];
        return Promise.all(docs.map(async doc => {
          if (!doc.identifier) return null;
          const metadata = await getJson(fetchImpl, INTERNET_ARCHIVE + "/metadata/" + encodeURIComponent(doc.identifier));
          const meta = metadata.metadata || {};
          const licenseValue = Array.isArray(meta.licenseurl) ? meta.licenseurl[0] : meta.licenseurl;
          const license = String(licenseValue || "");
          const normalized = license.toLowerCase();
          const allowed = /^https?:\/\/creativecommons\.org\/(?:publicdomain\/zero\/1\.0|licenses\/by\/4\.0|licenses\/by-sa\/4\.0)\/?$/i.test(license);
          if (!allowed) return null;
          const files = (metadata.files || []).filter(file => !file.source || file.source === "original");
          const file = type === "movies"
            ? files.find(candidate => /\.mp4$/i.test(candidate.name || "") && !candidate.name.startsWith("__"))
            : files.find(candidate => /\.(?:jpe?g|png|webp)$/i.test(candidate.name || "") && !candidate.name.startsWith("__"));
          if (!file) return null;
          const video = type === "movies";
          const creator = Array.isArray(meta.creator) ? meta.creator.join(", ") : meta.creator;
          const licenseName = normalized.includes("/publicdomain/zero/") ? "CC0" : normalized.includes("/by-sa/") ? "CC BY-SA 4.0" : "CC BY 4.0";
          return item({
            id: doc.identifier + ":" + file.name, provider: "internet-archive",
            mediaType: video ? "video" : "image", title: doc.title || meta.title || query,
            url: INTERNET_ARCHIVE + "/download/" + encodeURIComponent(doc.identifier) + "/" + file.name.split("/").map(encodeURIComponent).join("/"),
            pageUrl: INTERNET_ARCHIVE + "/details/" + encodeURIComponent(doc.identifier),
            licenseName, licenseUrl: license, creator,
            thumbnail: video ? INTERNET_ARCHIVE + "/services/img/" + encodeURIComponent(doc.identifier) : INTERNET_ARCHIVE + "/services/img/" + encodeURIComponent(doc.identifier),
            durationSeconds: null
          });
        }));
      }));
      return responses.flat().filter(Boolean);
    },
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
    pexels: async ({query, mediaType, limit}) => {
      if (!pexelsApiKey) throw new Error("PEXELS_API_KEY_REQUIRED");
      const types = mediaType === "any" ? ["image", "video"] : [mediaType];
      const responses = await Promise.all(types.map(async type => {
        const endpoint = type === "video" ? "/videos/search" : "/v1/search";
        const payload = await getJson(fetchImpl, queryUrl(PEXELS + endpoint, {query, per_page: limit}), {Authorization: pexelsApiKey});
        if (type === "image") return (payload.photos || []).map(row => item({
          id: row.id, provider: "pexels", mediaType: "image", title: row.alt || query,
          url: row.src?.original || row.src?.large, pageUrl: row.url,
          licenseName: "Pexels License - verify current terms", licenseUrl: "https://www.pexels.com/license/",
          creator: row.photographer, thumbnail: row.src?.medium
        })).filter(Boolean);
        return (payload.videos || []).map(row => {
          const file = (row.video_files || []).filter(candidate => candidate.link).sort((a, b) => (b.width || 0) - (a.width || 0))[0];
          return item({
            id: row.id, provider: "pexels", mediaType: "video", title: row.url || query,
            url: file?.link, pageUrl: row.url, licenseName: "Pexels License - verify current terms",
            licenseUrl: "https://www.pexels.com/license/", attributionRequired: false, creator: row.user?.name,
            thumbnail: row.image, durationSeconds: row.duration
          });
        }).filter(Boolean);
      }));
      return responses.flat();
    },
    pixabay: async ({query, mediaType, limit}) => {
      if (!pixabayApiKey) throw new Error("PIXABAY_API_KEY_REQUIRED");
      const types = mediaType === "any" ? ["image", "video"] : [mediaType];
      const responses = await Promise.all(types.map(async type => {
        const endpoint = type === "video" ? "/videos/" : "/";
        const payload = await getJson(fetchImpl, queryUrl(PIXABAY + endpoint, {
          key: pixabayApiKey, q: query, per_page: limit, image_type: type === "image" ? "photo" : undefined
        }));
        return (payload.hits || []).map(row => {
          const file = type === "video" ? (row.videos?.large || row.videos?.medium || row.videos?.small) : null;
          return item({
            id: row.id, provider: "pixabay", mediaType: type, title: row.tags || query,
            url: type === "video" ? file?.url : row.largeImageURL || row.webformatURL,
            pageUrl: row.pageURL, licenseName: "Pixabay Content License - verify current terms",
            licenseUrl: "https://pixabay.com/service/license-summary/", attributionRequired: false, creator: row.user,
            thumbnail: type === "video" ? null : row.previewURL,
            durationSeconds: row.duration
          });
        }).filter(Boolean);
      }));
      return responses.flat();
    },
    flickr: async ({query, mediaType, limit}) => {
      if (!flickrApiKey) throw new Error("FLICKR_API_KEY_REQUIRED");
      if (mediaType === "video") return [];
      const payload = await getJson(fetchImpl, queryUrl(FLICKR, {
        method: "flickr.photos.search", api_key: flickrApiKey, text: query,
        license: "4,5,7,8,9,10", extras: "url_o,url_c,license,owner_name",
        per_page: limit, format: "json", nojsoncallback: 1
      }));
      const licenses = {
        "4": "CC BY 2.0", "5": "CC BY-SA 2.0",
        "7": "No known copyright restrictions - verify item", "8": "US Government Work - verify item",
        "9": "CC0", "10": "Public Domain Mark"
      };
      return (payload.photos?.photo || []).map(row => {
        const imageUrl = row.url_o || row.url_c;
        return item({
          id: row.id, provider: "flickr", mediaType: "image", title: row.title,
          url: imageUrl, pageUrl: "https://www.flickr.com/photos/" + row.owner + "/" + row.id,
          licenseName: licenses[String(row.license)] || "Rights review required",
          licenseUrl: "https://www.flickr.com/services/api/flickr.photos.licenses.getInfo.html",
          creator: row.ownername, thumbnail: imageUrl
        });
      }).filter(Boolean);
    },
    gbif: async ({query, mediaType, limit}) => {
      const types = mediaType === "any" ? ["StillImage", "MovingImage"] : [mediaType === "video" ? "MovingImage" : "StillImage"];
      const responses = await Promise.all(types.map(async type => {
        const payload = await getJson(fetchImpl, queryUrl(GBIF + "/occurrence/search", {
          q: query, mediaType: type, limit
        }), {"User-Agent": "SlimaniAIVideosFactory/0.1"});
        return (payload.results || []).flatMap(row => (row.media || []).map(media => {
          const license = String(media.license || "");
          if (!/creativecommons.org\/(?:publicdomain\/zero|licenses\/by\/4\.0|licenses\/by-sa\/4\.0)/i.test(license)) return null;
          const video = media.type === "MovingImage";
          if (video !== (type === "MovingImage")) return null;
          return item({
            id: row.key + ":" + media.identifier, provider: "gbif", mediaType: video ? "video" : "image",
            title: media.title || row.scientificName || query, url: media.identifier,
            pageUrl: "https://www.gbif.org/occurrence/" + row.key,
            licenseName: license.includes("publicdomain/zero") ? "CC0" : license.includes("by-sa") ? "CC BY-SA 4.0" : "CC BY 4.0",
            licenseUrl: license, creator: media.creator || media.publisher, thumbnail: video ? null : media.identifier
          });
        })).filter(Boolean);
      }));
      return responses.flat();
    },
    inaturalist: async ({query, mediaType, limit}) => {
      if (mediaType === "video") return [];
      const payload = await getJson(fetchImpl, queryUrl(INAT + "/observations", {
        q: query, photos: true, photo_license: "cc0,cc-by,cc-by-sa", per_page: limit
      }));
      const licenseMap = {
        cc0: {name: "CC0", url: "https://creativecommons.org/publicdomain/zero/1.0/"},
        "cc-by": {name: "CC BY", url: "https://creativecommons.org/licenses/by/4.0/"},
        "cc-by-sa": {name: "CC BY-SA", url: "https://creativecommons.org/licenses/by-sa/4.0/"}
      };
      return (payload.results || []).flatMap(row => (row.photos || []).map(photo => {
        const license = licenseMap[String(photo.license_code || "").toLowerCase()];
        if (!license) return null;
        return item({
          id: photo.id, provider: "inaturalist", mediaType: "image", title: row.taxon?.name || query,
          url: photo.url, pageUrl: "https://www.inaturalist.org/observations/" + row.id,
          licenseName: license.name, licenseUrl: license.url, creator: row.user?.login,
          thumbnail: photo.url, attributionRequired: license.name !== "CC0"
        });
      })).filter(Boolean);
    },
    nps: async ({query, mediaType, limit}) => {
      if (!npsApiKey) throw new Error("NPS_API_KEY_REQUIRED");
      if (mediaType === "video") return [];
      const payload = await getJson(fetchImpl, queryUrl(NPS + "/parks", {q: query, limit, fields: "images"}), {Authorization: npsApiKey});
      return (payload.data || []).flatMap(park => (park.images || []).map(photo => item({
        id: park.id + ":" + (photo.url || photo.name || ""), provider: "national-park-service", mediaType: "image",
        title: photo.title || photo.altText || park.fullName || query, url: photo.url,
        pageUrl: photo.url || ("https://www.nps.gov/" + park.parkCode),
        licenseName: "U.S. government/NPS media - verify item-level third-party rights and notices",
        licenseUrl: "https://www.nps.gov/aboutus/disclaimer.htm", creator: photo.credit || photo.caption, thumbnail: photo.url
      }))).filter(Boolean);
    },
    dvids: async ({query, mediaType, limit}) => {
      if (!dvidsApiKey) throw new Error("DVIDS_API_KEY_REQUIRED");
      const types = mediaType === "any" ? ["image", "video"] : [mediaType];
      const responses = await Promise.all(types.map(async type => {
        const search = await getJson(fetchImpl, queryUrl(DVIDS + "/search", {
          q: query, type, max_results: Math.min(limit, 12), api_key: dvidsApiKey,
          fields: "title,description,credit,duration,thumbnail,url"
        }));
        return Promise.all((search.results || []).map(async row => {
          if (!row.id) return null;
          const detailPayload = await getJson(fetchImpl, queryUrl(DVIDS + "/asset", {id: row.id, api_key: dvidsApiKey}));
          const asset = detailPayload.results || {};
          const video = type === "video";
          const files = Array.isArray(asset.files) ? asset.files.filter(file => file.type === "video/mp4" && file.src) : [];
          const bestFile = files.sort((a, b) => (b.width || 0) - (a.width || 0))[0];
          return item({
            id: asset.id || row.id, provider: "dvids", mediaType: video ? "video" : "image",
            title: asset.title || row.title || query, url: video ? bestFile?.src : asset.image,
            pageUrl: asset.url || row.url,
            licenseName: "DVIDS terms and item-specific rights - review required",
            licenseUrl: "https://www.dvidshub.net/about/copyright",
            creator: Array.isArray(asset.credit) ? asset.credit.map(person => person.name || person).join(", ") : asset.credit,
            thumbnail: typeof asset.thumbnail === "string" ? asset.thumbnail : asset.thumbnail?.url || row.thumbnail,
            durationSeconds: asset.duration || row.duration || null
          });
        }));
      }));
      return responses.flat().filter(Boolean);
    },
    usgsNims: async ({query, mediaType, limit}) => {
      const cameraPayload = await getJson(fetchImpl, queryUrl(USGS_NIMS + "/cameras", {
        returnFields: "camId,camName,siteId,overlayDir,smallDir,thumbDir,tlDir,newestImageDT"
      }));
      const terms = query.toLowerCase().split(/\\s+/).filter(Boolean);
      const cameras = (Array.isArray(cameraPayload) ? cameraPayload : cameraPayload.cameras || [])
        .filter(camera => terms.some(term => (String(camera.camName || "") + " " + String(camera.camId || "") + " " + String(camera.siteId || "")).toLowerCase().includes(term)))
        .slice(0, limit);
      const rows = await Promise.all(cameras.map(async camera => {
        const camId = camera.camId;
        if (!camId) return null;
        if (mediaType === "video") {
          if (!camera.tlDir) return null;
          const videoUrl = camera.tlDir + camId + "_720.mp4";
          return item({
            id: camId + ":timelapse", provider: "usgs-nims", mediaType: "video",
            title: (camera.camName || camId) + " - USGS camera time-lapse",
            url: videoUrl, pageUrl: "https://api.waterdata.usgs.gov/docs/nims/",
            licenseName: "USGS NIMS imagery - verify camera-specific rights and usage restrictions",
            licenseUrl: "https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits",
            creator: "U.S. Geological Survey", thumbnail: null
          });
        }
        const files = await getJson(fetchImpl, queryUrl(USGS_NIMS + "/listFiles", {camId, limit: 1, recent: true}));
        const filename = Array.isArray(files) ? files[0] : files.files?.[0];
        if (!filename || !camera.smallDir) return null;
        return item({
          id: camId + ":" + filename, provider: "usgs-nims", mediaType: "image",
          title: (camera.camName || camId) + " - " + filename,
          url: camera.smallDir + filename, pageUrl: "https://api.waterdata.usgs.gov/docs/nims/",
          licenseName: "USGS NIMS imagery - verify camera-specific rights and usage restrictions",
          licenseUrl: "https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits",
          creator: "U.S. Geological Survey", thumbnail: camera.thumbDir ? camera.thumbDir + filename : camera.smallDir + filename
        });
      }));
      return rows.filter(Boolean);
    },
    rijksmuseum: async ({query, mediaType, limit}) => {
      if (mediaType === "video") return [];
      const searchPayload = await getJson(fetchImpl, queryUrl(RIJKSMUSEUM + "/search/collection", {
        description: query, imageAvailable: "true"
      }));
      const identifiers = (searchPayload.orderedItems || [])
        .map(entry => entry.id)
        .filter(uri => typeof uri === "string" && /^https:\/\/id\.rijksmuseum\.nl\//.test(uri))
        .slice(0, limit);
      const records = await Promise.all(identifiers.map(async uri => {
        const record = await getJson(fetchImpl, uri + "?_profile=edm");
        const rightsValue = Array.isArray(record.rights) ? record.rights[0] : record.rights;
        const rights = String(rightsValue?.id || rightsValue || "");
        const normalized = rights.toLowerCase();
        const isCC0 = normalized.includes("creativecommons.org/publicdomain/zero/") || normalized === "cc0";
        const isCCBY = normalized.includes("creativecommons.org/licenses/by/4.0") || normalized === "cc-by";
        const isCCBYSA = normalized.includes("creativecommons.org/licenses/by-sa/4.0") || normalized === "cc-by-sa";
        if (!isCC0 && !isCCBY && !isCCBYSA) return null;
        const shownBy = Array.isArray(record.isShownBy) ? record.isShownBy[0] : record.isShownBy;
        const mediaUrl = shownBy?.id || shownBy;
        const titleValue = Array.isArray(record.title) ? record.title[0] : record.title;
        const creatorValue = Array.isArray(record.creator) ? record.creator[0] : record.creator;
        const title = titleValue?.value || titleValue?.id || titleValue;
        const creator = creatorValue?.value || creatorValue?.id || creatorValue;
        return item({
          id: uri, provider: "rijksmuseum", mediaType: "image", title: title || query,
          url: mediaUrl, pageUrl: uri,
          licenseName: isCC0 ? "CC0" : isCCBYSA ? "CC BY-SA 4.0" : "CC BY 4.0",
          licenseUrl: rights.startsWith("http") ? rights : (isCC0 ? "https://creativecommons.org/publicdomain/zero/1.0/" : isCCBYSA ? "https://creativecommons.org/licenses/by-sa/4.0/" : "https://creativecommons.org/licenses/by/4.0/"),
          creator, thumbnail: mediaUrl, attributionRequired: !isCC0
        });
      }));
      return records.filter(Boolean);
    },
    dpla: async ({query, mediaType, limit}) => {
      if (!dplaApiKey) throw new Error("DPLA_API_KEY_REQUIRED");
      const payload = await getJson(fetchImpl, queryUrl(DPLA + "/items", {
        q: query, api_key: dplaApiKey, page_size: limit,
        fields: "id,object,isShownAt,sourceResource,rights"
      }));
      return (payload.docs || []).map(record => {
        const source = record.sourceResource || {};
        const rights = String(record.rights || "");
        const normalizedRights = rights.toLowerCase();
        const isOpen = normalizedRights.includes("public domain") || normalizedRights.includes("cc0") || normalizedRights.includes("creativecommons.org/publicdomain/zero/") || normalizedRights.includes("creativecommons.org/licenses/by/") || normalizedRights.includes("creativecommons.org/licenses/by-sa/");
        if (!isOpen) return null;
        const objectUrl = typeof record.object === "string" ? record.object : record.object?.url;
        const format = String(source.type || "").toLowerCase() + " " + String(source.format || "").toLowerCase();
        const inferredType = /video|moving image|film/.test(format) ? "video" : "image";
        if (!objectUrl || (mediaType !== "any" && inferredType !== mediaType)) return null;
        const creator = Array.isArray(source.creator) ? source.creator.map(entry => typeof entry === "string" ? entry : entry.name).filter(Boolean).join(", ") : source.creator?.name || source.creator;
        const title = Array.isArray(source.title) ? source.title[0] : source.title;
        return item({
          id: record.id, provider: "digital-public-library-of-america", mediaType: inferredType,
          title: title || query, url: objectUrl, pageUrl: record.isShownAt || ("https://dp.la/item/" + record.id),
          licenseName: rights,
          licenseUrl: rights.startsWith("https://") || rights.startsWith("http://") ? rights : null,
          creator, thumbnail: inferredType === "image" ? objectUrl : null
        });
      }).filter(Boolean);
    },
    eso: async ({query, mediaType, limit}) => {
      if (mediaType === "video") return [];
      const safeQuery = query.replace(/'/g, "''").replace(/[\\%_]/g, " ");
      const adql = "SELECT TOP " + Math.min(limit * 4, 40) +
        " obs_publisher_did, obs_id, obs_title, obs_collection, access_url, dataproduct_type, calib_level, data_rights, s_ra, s_dec, t_min, t_max, dp_id, publication_date" +
        " FROM ivoa.ObsCore WHERE dataproduct_type='image' AND calib_level >= 2 AND data_rights='public' AND UPPER(obs_title) LIKE '%" +
        safeQuery.toUpperCase() + "%' ORDER BY t_min DESC";
      const tapPayload = await getJson(fetchImpl, queryUrl(ESO_TAP, {
        REQUEST: "doQuery", LANG: "ADQL", FORMAT: "json", MAXREC: Math.min(limit * 4, 40), QUERY: adql
      }));
      const columns = (tapPayload.metadata || tapPayload.columns || []).map(column =>
        String(column.name || column.column_name || "").toLowerCase()
      );
      const rawRows = tapPayload.data || tapPayload.rows || tapPayload.results || [];
      const rows = rawRows.map(row => Array.isArray(row)
        ? Object.fromEntries(columns.map((name, index) => [name, row[index]]))
        : row
      );
      const publicImages = rows.filter(row =>
        String(row.dataproduct_type || "").toLowerCase() === "image" &&
        Number(row.calib_level) >= 2 &&
        String(row.data_rights || "").toLowerCase() === "public" &&
        row.access_url && row.dp_id
      ).slice(0, limit);
      const assets = await Promise.all(publicImages.map(async row => {
        const datalinkUrl = new URL(String(row.access_url));
        datalinkUrl.searchParams.set("RESPONSEFORMAT", "json");
        const linksPayload = await getJson(fetchImpl, datalinkUrl.toString());
        const links = linksPayload.links || linksPayload.data || linksPayload.results || [];
        const preview = links.find(link =>
          /(?:#|\/)preview(?:$|[/?#])/i.test(String(link.semantics || link.standard_id || "")) ||
          /preview/i.test(String(link.description || "")) &&
            /image/i.test(String(link.content_type || link.contentType || ""))
        );
        const previewUrl = preview?.access_url || preview?.url || preview?.href;
        if (!previewUrl) return null;
        const title = row.obs_title || row.obs_id || query;
        const datasetId = row.dp_id || row.obs_publisher_did || row.obs_id;
        return item({
          id: datasetId, provider: "eso-archive", mediaType: "image",
          title, url: previewUrl,
          pageUrl: "https://archive.eso.org/scienceportal/home?dataset=" + encodeURIComponent(datasetId),
          licenseName: "Creative Commons Attribution 4.0 International (ESO Data Access Policy)",
          licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
          creator: "European Southern Observatory (ESO)", thumbnail: previewUrl,
          attributionRequired: true
        });
      }));
      return assets.filter(Boolean);
    },
    getty: async ({query, mediaType, limit}) => {
      if (mediaType === "video") return [];
      const escapedQuery = query.replace(/\\/g, " ").replace(/"/g, '\\"').slice(0, 160);
      const sparql = [
        "PREFIX crm: <http://www.cidoc-crm.org/cidoc-crm/>",
        "PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>",
        "SELECT DISTINCT ?obj ?label ?img WHERE {",
        "?obj a crm:E22_Human-Made_Object .",
        "?obj rdfs:label ?label .",
        "?obj crm:P138i_has_representation ?img .",
        "FILTER(CONTAINS(LCASE(STR(?label)), LCASE(\"" + escapedQuery + "\")))",
        "} LIMIT " + Math.min(limit * 5, 40)
      ].join("\n");
      const payload = await getJson(fetchImpl, queryUrl(GETTY + "/sparql", {query: sparql}));
      const bindings = payload.results?.bindings || [];
      const candidates = bindings.slice(0, Math.min(limit * 5, 40));
      const assets = await Promise.all(candidates.map(async binding => {
        const objectUrl = binding.obj?.value;
        const imageUrl = binding.img?.value;
        if (!objectUrl || !imageUrl || !/^https:\/\/media\.getty\.edu\/iiif\/image\//i.test(imageUrl)) return null;
        const record = await getJson(fetchImpl, objectUrl, {accept: "application/ld+json, application/json"});
        const nodes = [];
        const visit = (value, depth = 0) => {
          if (!value || typeof value !== "object" || depth > 12) return;
          if (Array.isArray(value)) { value.forEach(entry => visit(entry, depth + 1)); return; }
          nodes.push(value);
          Object.values(value).forEach(entry => visit(entry, depth + 1));
        };
        visit(record);
        const imageRecord = nodes.find(node => String(node.id || node["@id"] || "") === imageUrl);
        const rights = imageRecord?.subject_to || imageRecord?.subjectTo || [];
        const isCC0 = rights.some(right =>
          (right.classified_as || right.classifiedAs || []).some(type =>
            String(type.id || type["@id"] || "").replace(/\/$/, "") === "https://creativecommons.org/publicdomain/zero/1.0"
          )
        );
        if (!isCC0) return null;
        const title = binding.label?.value || query;
        return item({
          id: objectUrl + ":" + imageUrl, provider: "getty-museum", mediaType: "image",
          title, url: imageUrl, pageUrl: objectUrl,
          licenseName: "CC0 - Getty Open Content image (item-level rights verified)",
          licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
          creator: "J. Paul Getty Museum", thumbnail: imageUrl, attributionRequired: false
        });
      }));
      return assets.filter(Boolean).slice(0, limit);
    },
    nasaGibs: async ({query, mediaType, limit}) => {
      if (mediaType === "video") return [];
      const capabilitiesUrl = queryUrl(NASA_GIBS_WMS, {
        SERVICE: "WMS", REQUEST: "GetCapabilities", VERSION: "1.1.1"
      });
      const xml = await getText(fetchImpl, capabilitiesUrl);
      const layers = [...xml.matchAll(/<Layer\b[^>]*>(?:(?!<Layer\b)[\s\S])*?<Name>([\s\S]*?)<\/Name>(?:(?!<Layer\b)[\s\S])*?<Title>([\s\S]*?)<\/Title>(?:(?!<Layer\b)[\s\S])*?(?:<Abstract>([\s\S]*?)<\/Abstract>)?/gi)]
        .map(match => ({
          name: safeText(match[1].replace(/<[^>]*>/g, " ")),
          title: safeText(match[2].replace(/<[^>]*>/g, " ")),
          abstract: safeText((match[3] || "").replace(/<[^>]*>/g, " "))
        })).filter(layer => layer.name && layer.title);
      const terms = (query.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(term => term.length > 2);
      const matches = layers.map(layer => {
        const haystack = (layer.name + " " + layer.title + " " + layer.abstract).toLowerCase();
        const score = terms.filter(term => haystack.includes(term)).length;
        return {...layer, score};
      }).filter(layer => layer.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
      return matches.map(layer => {
        const mapUrl = queryUrl(NASA_GIBS_WMS, {
          SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetMap",
          LAYERS: layer.name, STYLES: "", SRS: "EPSG:4326",
          BBOX: "-180,-90,180,90", WIDTH: 1600, HEIGHT: 900,
          FORMAT: "image/jpeg", TRANSPARENT: "FALSE"
        });
        return item({
          id: "nasa-gibs:" + layer.name, provider: "nasa-gibs", mediaType: "image",
          title: layer.title, url: mapUrl,
          pageUrl: "https://nasa-gibs.github.io/gibs-api-docs/available-visualizations/",
          licenseName: "NASA GIBS imagery - NASA open data guidance; preserve NASA acknowledgement and verify underlying product notices",
          licenseUrl: "https://nasa-gibs.github.io/gibs-api-docs/",
          creator: "NASA Earth Science Data and Information System (ESDIS)",
          thumbnail: mapUrl, attributionRequired: true
        });
      }).filter(Boolean);
    },
    peerTubeFederation: async ({query, mediaType, limit}) => {
      if (mediaType === "image") return [];
      const perInstance = await Promise.allSettled(peerTubeInstances.map(async host => {
        const base = host + "/api/v1";
        const licences = await getJson(fetchImpl, base + "/videos/licences");
        const allowedIds = (Array.isArray(licences) ? licences : Object.values(licences || {}))
          .filter(license => PEERTUBE_LICENSE_ALLOW.test(String(license.label || license.name || "")))
          .map(license => license.id).filter(id => id !== undefined && id !== null);
        if (!allowedIds.length) return [];
        const searchUrl = queryUrl(base + "/search/videos", {
          search: query, count: Math.min(limit * 3, 15), nsfw: "false",
          licenceOneOf: allowedIds.join(",")
        });
        const payload = await getJson(fetchImpl, searchUrl);
        const candidates = (payload.data || []).filter(video =>
          !video.nsfw && PEERTUBE_LICENSE_ALLOW.test(String(video.licence?.label || "")) &&
          video.uuid && video.url
        );
        const results = await Promise.all(candidates.slice(0, limit).map(async video => {
          const detail = await getJson(fetchImpl, base + "/videos/" + encodeURIComponent(video.uuid));
          const files = (detail.files || []).filter(file => file.fileUrl && file.fileDownloadUrl);
          const selected = files.sort((a,b) => (b.resolution?.id || 0) - (a.resolution?.id || 0))[0];
          if (!selected) return null;
          const licenseLabel = String(video.licence.label);
          const creator = video.account?.displayName || video.account?.name || video.channel?.displayName || "Unknown creator";
          return item({
            id: video.uuid, provider: "peertube-federation", mediaType: "video",
            title: video.name || query, url: selected.fileUrl,
            pageUrl: video.url, licenseName: licenseLabel + " (declared on source instance; verify creator rights)",
            licenseUrl: base + "/videos/licences",
            creator, thumbnail: video.thumbnailPath ? new URL(video.thumbnailPath, host).toString() : null,
            attributionRequired: /attribution|by-sa/i.test(licenseLabel)
          });
        }));
        return results.filter(Boolean);
      }));
      const healthyInstances = perInstance.filter(result => result.status === "fulfilled");
      if (!healthyInstances.length) throw new Error("PEERTUBE_INSTANCES_UNAVAILABLE");
      return healthyInstances.flatMap(result => result.value).slice(0, limit);
    },
    ngaOpenAccess: async ({query, mediaType, limit}) => {
      if (mediaType === "video") return [];
      let index = ngaIndex;
      if (!Array.isArray(index)) {
        try {
          const compressed = await readFile(NGA_INDEX_URL);
          index = JSON.parse(gunzipSync(compressed).toString("utf8"));
        } catch (error) {
          if (error?.code === "ENOENT") throw new Error("NGA_OPEN_ACCESS_INDEX_NOT_BUILT");
          throw error;
        }
      }
      const terms = query.toLowerCase().split(/\s+/).map(term => term.replace(/[^\p{L}\p{N}]/gu, "")).filter(term => term.length > 2);
      const ranked = (Array.isArray(index) ? index : []).map(record => {
        const haystack = [record.title, record.attribution, record.medium, record.classification, record.displayDate, record.assistiveText].join(" ").toLowerCase();
        const score = terms.filter(term => haystack.includes(term)).length;
        return {...record, score};
      }).filter(record => record.score > 0).sort((a,b) => b.score-a.score).slice(0,limit);
      return ranked.map(record => item({
        id: record.uuid || record.objectID,
        provider: "national-gallery-of-art-open-access",
        mediaType: "image",
        title: record.title || record.assistiveText || query,
        url: record.imageUrl,
        pageUrl: record.pageUrl,
        licenseName: "NGA Open Access - item flagged openaccess=1; image rights subject to NGA Open Access Policy",
        licenseUrl: "https://www.nga.gov/artworks/free-images-and-open-access",
        creator: record.attribution || "Artist not listed",
        thumbnail: record.thumbnailUrl || record.imageUrl,
        attributionRequired: false
      })).filter(Boolean);
    },
    tibAvPortal: async ({query, mediaType, limit}) => {
      if (mediaType === "image") return [];
      const xml = await getText(fetchImpl, queryUrl("https://www.tib.eu/oai/public/repository/open", {
        verb: "ListRecords", metadataPrefix: "oai_dc"
      }));
      if (!/<(?:[\w.-]+:)?OAI-PMH\b/i.test(xml) || /<!doctype\s+html|<html\b/i.test(xml)) {
        throw new Error("TIB_OAI_ACCESS_BLOCKED_OR_NON_XML");
      }
      if (/<(?:\w+:)?error\b/i.test(xml)) throw new Error("TIB_OAI_HARVEST_ERROR");
      const readFields = (record, field) => [...record.matchAll(new RegExp("<(?:[\\w.-]+:)?" + field + "(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?" + field + "\\s*>", "gi"))]
        .map(match => htmlText(match[1]));
      const terms = [...new Set(query.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || [])].filter(term => term.length > 2);
      const records = [...xml.matchAll(/<record\b[\s\S]*?<\/record>/gi)].map(match => match[0]);
      const candidates = records.map(record => {
        const title = readFields(record, "title")[0] || "";
        const description = readFields(record, "description").join(" ");
        const creators = readFields(record, "creator");
        const identifiers = readFields(record, "identifier");
        const rights = readFields(record, "rights");
        const haystack = (title + " " + description + " " + creators.join(" ")).toLocaleLowerCase();
        const matches = terms.filter(term => haystack.includes(term)).length;
        const pageUrl = identifiers.find(value => /^https:\/\/(?:av\.tib\.eu|av\.getinfo\.de)\/media\/\d+/i.test(value));
        return {title, description, creator: creators.join("; "), identifiers, rights, pageUrl, matches};
      }).filter(record => record.pageUrl && record.matches > 0)
        .sort((a, b) => b.matches - a.matches).slice(0, Math.min(limit * 3, 24));
      const results = [];
      for (const record of candidates) {
        const html = await getText(fetchImpl, record.pageUrl);
        const licenseMatch = html.match(/<a\b[^>]*href=["'](https?:\/\/creativecommons\.org\/[^"']+)["'][^>]*rel=["']license["'][^>]*>/i) ||
          html.match(/<a\b[^>]*rel=["']license["'][^>]*href=["'](https?:\/\/creativecommons\.org\/[^"']+)["'][^>]*>/i);
        const license = openImagesLicense(licenseMatch?.[1]) ||
          (record.rights.map(value => openImagesLicense(value)).find(Boolean) || null);
        if (!license) continue;
        const sources = [...html.matchAll(/<source\b([^>]*)>/gi)].map(match => {
          const attrs = match[1];
          const src = attrs.match(/\bsrc=["']([^"']+)["']/i)?.[1];
          const type = attrs.match(/\btype=["']([^"']+)["']/i)?.[1] || "";
          return {src: decodeHtml(src), type};
        }).filter(entry => entry.src && /video\//i.test(entry.type));
        const direct = sources.find(entry => /mp4/i.test(entry.type)) || sources[0];
        if (!direct) continue;
        const mediaUrl = new URL(direct.src, record.pageUrl).toString();
        if (!/^https:\/\//i.test(mediaUrl)) continue;
        const asset = item({
          id: "tib-av-portal:" + record.pageUrl.split("/").filter(Boolean).pop(),
          provider: "tib-av-portal",
          mediaType: "video",
          title: record.title || query,
          url: mediaUrl,
          pageUrl: record.pageUrl,
          licenseName: license.name,
          licenseUrl: license.url,
          creator: record.creator || "Creator not identified",
          thumbnail: null,
          attributionRequired: license.name !== "CC0" && license.name !== "Public Domain Mark"
        });
        if (asset) results.push({...asset, attributionText: (record.creator || "Creator not identified") + " — " + record.pageUrl + " — " + license.name});
        if (results.length >= limit) break;
      }
      return results;
    },
    cdcBroll: async ({query, mediaType, limit}) => {
      if (mediaType === "image") return [];
      const seedUrls = [
        "https://www.cdc.gov/media/b-roll/index.html",
        "https://archive.cdc.gov/www_cdc_gov/globalhealth/newsroom/b-roll/index.html"
      ];
      const headers = {
        accept:"text/html,application/xhtml+xml",
        "user-agent":"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        "accept-language":"en-US,en;q=0.9"
      };
      const wanted = (query.toLocaleLowerCase().match(/[\\p{L}\\p{N}]+/gu) || []).filter(token => token.length > 2);
      const curated = [{
        id:"cdc-b-roll:ebola-healthcare-training",provider:"cdc-b-roll",mediaType:"video",
        title:"Ebola: CDC Safety Training for Healthcare Workers",
        url:"https://www.cdc.gov/media/video/b-roll/EbolaTrainCDCAL.mp4",
        pageUrl:"https://www.cdc.gov/media/media/b-roll/outbreaks-and-diseases.html",
        licenseName:"U.S. Government public domain (CDC-produced B-roll; verify third-party elements and territorial use)",
        licenseUrl:"https://www.cdc.gov/other/imagereuse.html",
        creator:"Centers for Disease Control and Prevention",thumbnail:null,attributionRequired:true
      }];
      const results = curated.filter(asset => {
        const searchable = (asset.title + " Ebola outbreak disease healthcare West Africa training").toLocaleLowerCase();
        return !wanted.length || wanted.some(token => searchable.includes(token));
      }).map(asset => ({...item(asset),attributionText:"Source: CDC. This material does not imply CDC or U.S. Government endorsement."}));
      const pages = [];
      for (const seedUrl of seedUrls) {
        try {
          const response = await fetchImpl(seedUrl,{headers,signal:AbortSignal.timeout(18000)});
          if (!response.ok) continue;
          const html = await response.text();
          pages.push({url:seedUrl,html});
          if (page.url.startsWith("https://archive.cdc.gov/")) continue;
        for (const match of html.matchAll(/href=["']([^"']*\/media\/media\/b-roll\/[^"']+\.html?)["']/gi)) {
            pages.push({url:new URL(decodeHtml(match[1]),seedUrl).toString(),html:null});
          }
          if (pages.length >= 2) break;
        } catch {}
      }
      if (!pages.length) return results;
      const uniquePages = [...new Map(pages.map(page=>[page.url,page])).values()].slice(0,12);
      for (const page of uniquePages) {
        let html = page.html;
        if (html === null) {
          try {
            const response = await fetchImpl(page.url,{headers,signal:AbortSignal.timeout(18000)});
            if (!response.ok) continue;
            html = await response.text();
          } catch { continue; }
        }
        const pageText = htmlText(html);
        if (wanted.length && !wanted.some(token=>pageText.toLocaleLowerCase().includes(token))) continue;
        const heading = [...html.matchAll(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/gi)]
          .map(match=>htmlText(match[1])).filter(Boolean).slice(-1)[0] || pageText.slice(0,120);
        for (const match of html.matchAll(/<a\b([^>]*?)href=["']([^"']+\.mp4(?:\?[^"']*)?)["']([^>]*)>([\s\S]*?)<\/a>/gi)) {
          const mediaHref = decodeHtml(match[2]);
          const mediaUrl = new URL(page.url.startsWith("https://archive.cdc.gov/") && mediaHref.startsWith("/") ? mediaHref.replace(/^\/+/, "") : mediaHref, page.url.startsWith("https://archive.cdc.gov/") ? "https://archive.cdc.gov/www_cdc_gov/" : page.url).toString();
          const host = new URL(mediaUrl).hostname.toLowerCase();
          if (!["www.cdc.gov","cdc.gov","archive.cdc.gov","ftp.cdc.gov"].includes(host)) continue;
          const title = heading || htmlText(html.slice(Math.max(0,match.index-1600),match.index)).slice(-180) || query;
          const asset = item({
            id:"cdc-b-roll:"+mediaUrl,provider:"cdc-b-roll",mediaType:"video",title,url:mediaUrl,pageUrl:page.url,
            licenseName:"U.S. Government public domain (CDC B-roll; verify third-party elements and territorial use)",
            licenseUrl:"https://www.cdc.gov/other/imagereuse.html",
            creator:"Centers for Disease Control and Prevention",thumbnail:null,attributionRequired:true
          });
          if(asset) results.push({...asset,attributionText:"Source: CDC. This material does not imply CDC or U.S. Government endorsement."});
          if(results.length>=limit) return results;
        }
      }
      return results;
    },
    noaaOceanExploration: async ({query, mediaType, limit}) => {
      if (mediaType === "image") return [];
      const body = {
        queries: [{type: "queryText", value: query}],
        sort: [{beginDate: "desc"}],
        filters: [
          {type: "facet", name: "projects", values: ["NOAAOceanExploration"]},
          {type: "facet", name: "dataFormats", values: [
            "MP4 WRAPPED/.MP4, CODEC=H.264, 360P, 1.5MBPS",
            "HIGH RESOLUTION FILE: MP4 (MPEG 4), CODEC=H.264, 720X480 PIXELS, 63MB/MIN, AUDIO 48 KHZ & 128 KBPS. LOW RESOLUTION: MP4 WRAPPED/.MP4, CODEC=H.264, 360P, 1.5MBPS."
          ]}
        ],
        facets: false,
        page: {max: Math.min(limit * 5, 25), offset: 0},
        summary: false
      };
      const response = await fetchImpl("https://data.noaa.gov/onestop/api/search/search/granule", {
        method: "POST",
        headers: {accept: "application/json", "content-type": "application/json"},
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(18000)
      });
      if (!response.ok) throw new Error("UPSTREAM_HTTP_" + response.status);
      const payload = await response.json();
      const results = [];
      for (const record of payload.data || []) {
        const attrs = record.attributes || {};
        const links = Array.isArray(attrs.links) ? attrs.links : [];
        const directLinks = links.filter(link => {
          const url = String(link.linkUrl || link.uri || link.href || "");
          return /^https:\/\/www\.ncei\.noaa\.gov\/data\/oceans\/oer\/video\/.+\.mp4(?:\?.*)?$/i.test(url) ||
            (/^https:\/\/www\.ncei\.noaa\.gov\//i.test(url) && /\.mp4(?:\?.*)?$/i.test(url));
        });
        const pageLink = links.find(link => /oer\/video\/\?oerkey=/i.test(String(link.linkUrl || "")));
        for (const link of directLinks) {
          const mediaUrl = link.linkUrl || link.uri || link.href;
          const filePageUrl = pageLink?.linkUrl || ("https://www.ncei.noaa.gov/access/ocean-exploration/video/");
          const creator = attrs.publisher || attrs.creator || "NOAA Ocean Exploration";
          const asset = item({
            id: "noaa-ocean-exploration:" + (record.id || mediaUrl),
            provider: "noaa-ocean-exploration",
            mediaType: "video",
            title: attrs.title || attrs.description || query,
            url: mediaUrl,
            pageUrl: filePageUrl,
            licenseName: "Public Domain (NOAA Ocean Exploration; verify item-level notices and applicable jurisdiction)",
            licenseUrl: "https://www.ncei.noaa.gov/access/ocean-exploration/video/",
            creator,
            thumbnail: attrs.thumbnail || null,
            attributionRequired: true
          });
          if (asset) {
            asset.attributionText = "Courtesy of NOAA Ocean Exploration";
            asset.rightsReviewRequired = true;
            asset.rightsEvidence = "NOAA Ocean Exploration portal states its video content is public domain; review item record before reuse.";
            results.push(asset);
          }
          if (results.length >= limit) return results;
        }
      }
      return results;
    },
    antisepia: async ({query, mediaType, limit}) => {
      if (!antisepiaApiKey) throw new Error("ANTISEPIA_API_KEY_REQUIRED");
      if (mediaType === "image") return [];
      const payload = await getJson(fetchImpl, queryUrl("https://antisepia.com/api/v1/search", {
        q: query, n: Math.min(limit, 10), sort: "rel", safe: true
      }), {authorization: "Bearer " + antisepiaApiKey});
      const results = [];
      for (const shot of payload.results || []) {
        const originalUrl = shot.original_url;
        const start = Number(shot.t0);
        const end = Number(shot.t1);
        if (!originalUrl || !/^https:\/\/archive\.org\/download\//i.test(originalUrl) ||
            !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start ||
            !shot.id || !shot.source_url) continue;
        results.push(item({
          id: "antisepia:" + shot.id,
          provider: "antisepia-shot-index",
          mediaType: "video",
          title: shot.title || shot.description || query,
          url: originalUrl,
          pageUrl: shot.source_url,
          licenseName: "Public domain - Antisepia API assertion; territorial status review required",
          licenseUrl: "https://antisepia.com/docs",
          creator: shot.credit || shot.source_name || "Internet Archive source; creator not identified",
          thumbnail: shot.thumb_url || null,
          attributionRequired: false,
          durationSeconds: end - start
        }));
        const last = results[results.length - 1];
        last.clipStartSeconds = start;
        last.clipEndSeconds = end;
        last.sourceFilmId = shot.film || null;
        last.sourceFilmTitle = shot.film_title || null;
        last.sourceArchive = shot.source_name || "Internet Archive";
        last.sourcePageUrl = shot.source_url;
        last.shotIndexService = "Antisepia";
        last.downloadPolicy = "Download the original archive.org file and cut only between clipStartSeconds and clipEndSeconds; API does not provide the video binary.";
        last.rightsEvidence = payload.rights || null;
        last.rightsReviewRequired = true;
        if (results.length >= limit) break;
      }
      return results;
    },
    zenodo: async ({query, mediaType, limit}) => {
      const payload = await getJson(fetchImpl, queryUrl("https://zenodo.org/api/records/", {
        q: query, size: Math.min(limit * 4, 25), sort: "mostrecent"
      }), {"user-agent": "SlimaniAIVideosFactory/1.0 (media discovery)"});
      const hits = payload.hits?.hits || [];
      const results = [];
      const allowedLicenses = new Map([
        ["cc0-1.0", {name:"CC0 1.0", url:"https://creativecommons.org/publicdomain/zero/1.0/"}],
        ["cc-by-4.0", {name:"CC BY 4.0", url:"https://creativecommons.org/licenses/by/4.0/"}],
        ["cc-by-sa-4.0", {name:"CC BY-SA 4.0", url:"https://creativecommons.org/licenses/by-sa/4.0/"}],
        ["public-domain-mark", {name:"Public Domain Mark 1.0", url:"https://creativecommons.org/publicdomain/mark/1.0/"}]
      ]);
      for (const hit of hits) {
        const metadata = hit.metadata || {};
        if (metadata.access?.right !== "open") continue;
        const licenseId = String(metadata.license?.id || "").toLowerCase();
        const license = allowedLicenses.get(licenseId);
        if (!license) continue;
        const recordId = hit.id || hit.recid;
        if (!recordId) continue;
        const pageUrl = hit.links?.html || "https://zenodo.org/records/" + encodeURIComponent(recordId);
        const creators = (metadata.creators || []).map(creator => creator.name).filter(Boolean).join(", ");
        const files = hit.files || [];
        for (const file of files) {
          const key = String(file.key || file.filename || "");
          const mime = String(file.type || file.mimetype || "").toLowerCase();
          const isVideo = /^video\//.test(mime) || /\.(?:mp4|webm|mov|m4v|ogv)$/i.test(key);
          const isImage = /^image\//.test(mime) || /\.(?:jpe?g|png|webp|tiff?|gif)$/i.test(key);
          if (!isVideo && !isImage) continue;
          if (mediaType !== "any" && mediaType !== (isVideo ? "video" : "image")) continue;
          const downloadUrl = file.links?.download || file.links?.self;
          if (!downloadUrl || !/^https:\/\//i.test(downloadUrl)) continue;
          const asset = item({
            id: "zenodo:" + recordId + ":" + key,
            provider: "zenodo",
            mediaType: isVideo ? "video" : "image",
            title: metadata.title || key || query,
            url: downloadUrl,
            pageUrl,
            licenseName: license.name,
            licenseUrl: license.url,
            creator: creators || "Creator not identified",
            thumbnail: isImage ? downloadUrl : null,
            attributionRequired: licenseId !== "cc0-1.0" && licenseId !== "public-domain-mark"
          });
          if (asset) results.push({...asset, attributionText: creators + " — " + pageUrl + " — " + license.name});
          if (results.length >= limit) return results;
        }
      }
      return results;
    },
    openImages: async ({query, mediaType, limit}) => {
      if (mediaType === "image") return [];
      const searchHtml = await getText(fetchImpl, queryUrl(OPEN_IMAGES + "/media.en", {
        q: query, max: Math.min(limit * 5, 30), sf: "date", so: "down"
      }));
      const ids = [...new Set([...searchHtml.matchAll(/href=["'](?:https?:\/\/(?:www\.)?(?:openimages\.eu|openbeelden\.nl))?\/media\/(\d+)(?:\/[^"'#]*)?["']/gi)]
        .map(match => match[1]))].slice(0, Math.min(limit * 5, 30));
      const results = [];
      for (const id of ids) {
        const pageUrl = OPEN_IMAGES + "/media/" + id;
        const html = await getText(fetchImpl, pageUrl);
        const titleMatch = html.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i);
        const licenseMatch = html.match(/<a[^>]*href=["'](https?:\/\/creativecommons\.org\/[^"']+)["'][^>]*rel=["']license["'][^>]*>/i) ||
          html.match(/<a[^>]*rel=["']license["'][^>]*href=["'](https?:\/\/creativecommons\.org\/[^"']+)["'][^>]*>/i);
        const license = openImagesLicense(licenseMatch?.[1]);
        if (!license) continue;
        const sources = [...html.matchAll(/<source\b([^>]*)>/gi)].map(match => {
          const attrs = match[1];
          const src = attrs.match(/\bsrc=["']([^"']+)["']/i)?.[1];
          const type = attrs.match(/\btype=["']([^"']+)["']/i)?.[1] || "";
          return {src: decodeHtml(src), type};
        }).filter(entry => entry.src && /^https:\/\//i.test(entry.src) && /video\//i.test(entry.type));
        const video = sources.find(entry => /webm/i.test(entry.type)) || sources[0];
        if (!video) continue;
        const creatorMatch = html.match(/<a[^>]*property=["']cc:attributionName["'][^>]*>([\s\S]*?)<\/a>/i);
        const attributionUrlMatch = html.match(/<a[^>]*href=["']([^"']+)["'][^>]*rel=["']cc:attributionURL["']/i) ||
          html.match(/<a[^>]*rel=["']cc:attributionURL["'][^>]*href=["']([^"']+)["']/i);
        const creator = htmlText(creatorMatch?.[1]) || "Creator not identified";
        const asset = item({
          id: "open-images:" + id, provider: "open-images",
          mediaType: "video", title: htmlText(titleMatch?.[1]) || query,
          url: video.src, pageUrl: attributionUrlMatch?.[1] || pageUrl,
          licenseName: license.name, licenseUrl: license.url,
          creator, thumbnail: null, attributionRequired: license.name !== "CC0" && license.name !== "Public Domain Mark"
        });
        if (asset) results.push({...asset, attributionText: creator + " — " + (attributionUrlMatch?.[1] || pageUrl) + " — " + license.name});
        if (results.length >= limit) break;
      }
      return results;
    },
    openAerialMap: async ({query, mediaType, limit}) => {
      if (mediaType === "video") return [];
      const queryTokens = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])]
        .filter(token => token.length > 2).slice(0, 8);
      const textFilter = queryTokens.map(token =>
        "title LIKE '%" + token.replace(/'/g, "''") + "%'"
      ).join(" OR ");
      const payload = await getJson(fetchImpl, queryUrl(OPEN_AERIAL_MAP_STAC + "/search", {
        collections: "openaerialmap", limit: Math.min(limit * 8, 100),
        filter: textFilter, "filter-lang": "cql2-text"
      }));
      const features = Array.isArray(payload.features) ? payload.features : [];
      const results = [];
      for (const feature of features) {
        const properties = feature.properties || {};
        const license = safeText(feature.license || properties.license || "");
        // Current OAM documentation says each image has its own licence.
        // Accept only an explicit CC BY 4.0 declaration; reject missing/other rights.
        if (!/^(?:CC-BY-4\.0|CC BY 4\.0|CC-BY 4\.0)$/i.test(license)) continue;
        const metadataText = [feature.id, feature.collection, properties.title, properties.description,
          ...(Array.isArray(properties.keywords) ? properties.keywords : [])].join(" ").toLowerCase();
        const metadataTokens = metadataText.match(/[\p{L}\p{N}]+/gu) || [];
        if (queryTokens.length && !queryTokens.some(token =>
          metadataTokens.some(candidate => candidate.startsWith(token) || token.startsWith(candidate))
        )) continue;
        const assets = feature.assets || {};
        const assetEntries = Object.entries(assets);
        const visual = assetEntries.find(([key, asset]) => key === "visual" || (asset.roles || []).includes("data")) ||
          assetEntries.find(([, asset]) => (asset.roles || []).includes("data"));
        if (!visual?.[1]?.href) continue;
        const [assetKey, asset] = visual;
        const thumbnail = assetEntries.find(([key, entry]) => key === "thumbnail" || (entry.roles || []).includes("thumbnail"));
        const pageUrl = feature.links?.find(link => link.rel === "self")?.href ||
          feature.links?.find(link => link.rel === "parent")?.href ||
          (feature.id ? "https://imagery.hotosm.org/map?item=" + encodeURIComponent(feature.id) : null);
        const result = item({
          id: "open-aerial-map:" + feature.id,
          provider: "open-aerial-map",
          mediaType: "image",
          title: properties.title || properties.description || feature.id || query,
          url: asset.href,
          pageUrl,
          licenseName: "CC BY 4.0 (OpenAerialMap item metadata; verify attribution and any item-specific conditions)",
          licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
          creator: properties.providers?.map(entry => entry.name || entry).filter(Boolean).join(", ") ||
            properties.platform || "Open Imagery Network contributor",
          thumbnail: thumbnail?.[1]?.href || asset.href,
          attributionRequired: true
        });
        if (result) results.push({...result, assetKey, attributionText: "Open Imagery Network contributor attribution; retain the item's creator/provider credit and source link."});
        if (results.length >= limit) break;
      }
      return results;
    },
    nara: async ({query, mediaType, limit}) => {
      if (!naraApiKey) throw new Error("NARA_API_KEY_REQUIRED");
      const materialTypes = mediaType === "image" ? ["Photographs and other Graphic Materials"]
        : mediaType === "video" ? ["Moving Images"]
        : ["Photographs and other Graphic Materials", "Moving Images"];
      const payloads = await Promise.all(materialTypes.map(typeOfMaterials =>
        getJson(fetchImpl, queryUrl(NARA_API, {
          q: query, availableOnline: "true", typeOfMaterials,
          rows: Math.min(limit * 4, 40)
        }), {"x-api-key": naraApiKey})
      ));
      const records = payloads.flatMap(payload => payload.body?.hits?.hits || []);
      const results = [];
      for (const hit of records) {
        const record = hit._source?.record || {};
        const useStatus = safeText(record.useRestriction?.status || "");
        const accessStatus = safeText(record.accessRestriction?.status || "");
        // NARA warns that donated/third-party records may remain copyrighted.
        // Only explicitly unrestricted records are surfaced, and still require human rights review.
        if (useStatus.toLowerCase() !== "unrestricted" || accessStatus.toLowerCase() !== "unrestricted") continue;
        const naId = record.naId || hit._id;
        if (!naId) continue;
        const objects = record.digitalObjects || [];
        for (const object of objects) {
          const objectType = safeText(object.objectType || "");
          const isVideo = /moving image|video|film/i.test(objectType);
          const isImage = /photograph|image|graphic/i.test(objectType);
          if ((mediaType === "image" && !isImage) || (mediaType === "video" && !isVideo) ||
              (mediaType === "any" && !isImage && !isVideo) || !object.objectUrl) continue;
          const pageUrl = "https://catalog.archives.gov/id/" + encodeURIComponent(naId);
          const creator = (record.creators || []).map(entry => entry.heading).filter(Boolean).join(", ");
          const asset = item({
            id: "nara:" + naId + ":" + (object.objectId || object.objectFilename || ""),
            provider: "us-national-archives",
            mediaType: isVideo ? "video" : "image",
            title: record.title || object.objectFilename || query,
            url: object.objectUrl,
            pageUrl,
            licenseName: "NARA Use Restrictions: Unrestricted (item-level rights review still required)",
            licenseUrl: "https://www.archives.gov/research/catalog/help/api",
            creator: creator || "U.S. National Archives and Records Administration",
            attributionRequired: true
          });
          if (asset) results.push({
            ...asset,
            attributionText: "This product uses the National Archives Catalog API but is not endorsed or certified by the National Archives and Records Administration."
          });
          if (results.length >= limit) return results;
        }
      }
      return results;
    },
    bhl: async ({query, mediaType, limit}) => {
      if (mediaType === "video") return [];
      if (!bhlApiKey) throw new Error("BHL_API_KEY_REQUIRED");
      const searchPayload = await getJson(fetchImpl, queryUrl(BHL_API, {
        op: "PublicationSearch", searchterm: query, searchtype: "F",
        page: 1, pageSize: Math.min(limit * 6, 30), format: "json", apikey: bhlApiKey
      }));
      if (String(searchPayload.Status || "").toLowerCase() !== "ok") {
        throw new Error("BHL_SEARCH_FAILED");
      }
      const publications = searchPayload.Result || [];
      const itemIds = [...new Set(publications.map(row => String(row.ItemID || ""))
        .filter(id => /^\d+$/.test(id)))].slice(0, limit * 3);
      const details = await Promise.all(itemIds.map(async id => {
        const payload = await getJson(fetchImpl, queryUrl(BHL_API, {
          op: "GetItemMetadata", id, idtype: "bhl", pages: "t",
          ocr: "f", parts: "f", format: "json", apikey: bhlApiKey
        }));
        if (String(payload.Status || "").toLowerCase() !== "ok") return [];
        const record = (payload.Result || [])[0] || {};
        const copyrightStatus = safeText(record.CopyrightStatus || "");
        // Commercial-safe discovery: only explicit public-domain declarations are accepted. "No known copyright",
        // blank and all permission/NC statements are intentionally excluded.
        if (!/^(?:NOT_IN_COPYRIGHT|public domain)$/i.test(copyrightStatus.trim())) return [];
        const publication = publications.find(row => String(row.ItemID || "") === id);
        const pages = record.Pages || record.Page || [];
        return pages.filter(page => {
          const types = (page.PageTypes || page.PageType || []).map(entry =>
            String(entry.PageTypeName || "").trim().toLowerCase()
          );
          return types.includes("illustration") && page.FullSizeImageUrl && page.PageUrl;
        }).slice(0, limit).map(page => item({
          id: "bhl:" + id + ":" + page.PageID,
          provider: "biodiversity-heritage-library",
          mediaType: "image",
          title: safeText(publication?.Title || record.Title || query) + " - " + (page.PageNumber || page.PageID),
          url: page.FullSizeImageUrl,
          pageUrl: page.PageUrl,
          licenseName: "Public domain (explicit BHL item CopyrightStatus: " + copyrightStatus + ")",
          licenseUrl: "https://about.biodiversitylibrary.org/help/copyright-and-reuse/",
          creator: record.HoldingInstitution || "Biodiversity Heritage Library contributing institution",
          thumbnail: page.ThumbnailUrl,
          attributionRequired: true
        })).filter(Boolean);
      }));
      return details.flat().slice(0, limit);
    },
    wellcome: async ({query, mediaType, limit}) => {
      if (mediaType === "video") return [];
      const payload = await getJson(fetchImpl, queryUrl(WELLCOME + "/images", {
        query, pageSize: Math.min(limit * 4, 40), include: "source.contributors"
      }));
      return (payload.results || []).flatMap(record => {
        const locations = [record.thumbnail, ...(record.locations || [])].filter(Boolean);
        const usable = locations.map(location => {
          const license = location.license || {};
          const id = String(license.id || "").toLowerCase();
          const label = String(license.label || "");
          const url = String(license.url || "");
          const allowed = id === "cc0" || id === "cc-by" || id === "cc-by-sa" ||
            /creativecommons.org\/(?:publicdomain\/zero|licenses\/(?:by|by-sa))\//i.test(url);
          if (!allowed || !location.url) return null;
          return {location, license, id, label, url};
        }).filter(Boolean);
        const selected = usable.find(entry => entry.location.locationType?.id === "iiif") || usable[0];
        if (!selected) return [];
        const creator = (record.source?.contributors || []).map(entry => entry.agent?.label).filter(Boolean).join(", ");
        const licenseName = selected.label || (selected.id === "cc0" ? "CC0" : selected.id.replace("cc-", "CC ").toUpperCase());
        const sourceImageUrl = new URL(selected.location.url);
        const pathname = sourceImageUrl.pathname;
        const imageUrl = pathname.toLowerCase().endsWith("/info.json")
          ? sourceImageUrl.origin + pathname.slice(0, -"/info.json".length) + "/full/1600,/0/default.jpg"
          : /\/image\/[^/]+$/i.test(pathname)
            ? sourceImageUrl.toString().replace(/\/$/, "") + "/full/1600,/0/default.jpg"
            : sourceImageUrl.toString();
        return [item({
          id: record.id, provider: "wellcome-collection", mediaType: "image",
          title: record.source?.title || record.id || query,
          url: imageUrl, pageUrl: "https://wellcomecollection.org/images/" + encodeURIComponent(record.id),
          licenseName, licenseUrl: selected.url || null,
          creator: selected.location.credit || creator || "Wellcome Collection",
          thumbnail: imageUrl,
          attributionRequired: selected.id !== "cc0"
        })].filter(Boolean);
      });
    },
    noaaSatelliteMaps: async ({query, mediaType, limit}) => {
      if (mediaType === "video") return [];
      const relevant = /weather|cloud|atmosphere|earth|ocean|storm|hurricane|cyclone|climate|satellite|space|water vapor|fire|smoke|volcano|طقس|سحاب|غلاف جوي|أرض|محيط|عاصفة|إعصار|مناخ|قمر صناعي|فضاء|بخار ماء|حريق|دخان|بركان/i.test(query);
      if (!relevant) return [];
      const metadata = await getJson(fetchImpl, queryUrl(NOAA_GOES_IMAGE_SERVER, {f: "pjson"}));
      const description = String(metadata.serviceDescription || metadata.description || "");
      if (!/GOES East and West.*GeoColor|Merged GOES.*GeoColor/i.test(description) ||
          !metadata.extent || !metadata.timeInfo) throw new Error("NOAA_GOES_SERVICE_METADATA_UNEXPECTED");
      const imageUrl = queryUrl(NOAA_GOES_IMAGE_SERVER + "/exportImage", {
        bbox: "-180,-76,180,76", bboxSR: 4326, size: "1600,680",
        imageSR: 4326, format: "jpg", f: "image"
      });
      return [item({
        id: "noaa-goes-most-recent-merged-geocolor",
        provider: "noaa-goes-satellite-maps",
        mediaType: "image",
        title: "NOAA GOES East and West - Latest merged GeoColor satellite imagery",
        url: imageUrl,
        pageUrl: "https://www.nesdis.noaa.gov/imagery/interactive-maps/how-use-the-interactive-satellite-maps",
        licenseName: "NOAA open imagery - not copyrighted; cite NOAA and retain source permalink",
        licenseUrl: "https://www.nesdis.noaa.gov/imagery/interactive-maps/how-use-the-interactive-satellite-maps",
        creator: "NOAA NESDIS",
        thumbnail: imageUrl,
        attributionRequired: true
      })].filter(Boolean).slice(0, limit);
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

  async function searchAll({query, mediaType = "any", limit = 8, providers = ["wikimedia-commons", "openverse", "nasa", "met", "cleveland", "loc", "artic", "europeana", "pexels", "pixabay", "flickr", "gbif", "inaturalist", "smithsonian", "internetArchive", "nps", "dvids", "usgsNims", "dpla", "rijksmuseum", "nasaGibs", "noaaSatelliteMaps", "eso", "getty", "wellcome", "ngaOpenAccess", "peerTubeFederation", "bhl", "nara", "openAerialMap", "openImages", "zenodo", "antisepia", "noaaOceanExploration", "cdcBroll"]}) {
    if (typeof query !== "string" || query.trim().length < 2 || query.length > 180 ||
        !["any", "image", "video"].includes(mediaType) || !Number.isInteger(limit) || limit < 1 || limit > 12 ||
        !Array.isArray(providers) || providers.length > 35) throw new Error("INVALID_MEDIA_SEARCH_REQUEST");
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
    const results = statuses.flatMap(row => row.results).map(result => scoreResult(query.trim(), result))
      .sort((a, b) => b.rankingScore - a.rankingScore).slice(0, limit * 6);
    return {
      query: query.trim(), requestedMediaType: mediaType, providers: statuses.map(({provider, status, reason}) => ({provider, status, ...(reason ? {reason} : {})})),
      results, reviewRequired: true, automaticAssetSelection: false,
      rankingPolicy: "Scene-query relevance first, then item-level rights metadata and source provenance. Ranking is advisory; no asset is auto-selected.",
      notice: "Discovery only. Verify each asset's item-level licence, attribution, privacy, trademark and other restrictions before production. No paid fallback is enabled."
    };
  }
  return Object.freeze({searchAll});
}
