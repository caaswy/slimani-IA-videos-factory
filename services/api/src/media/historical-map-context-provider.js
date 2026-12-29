const ALLMAPS_ANNOTATIONS = "https://annotations.allmaps.org";

async function getJson(fetchImpl, url) {
  const response = await fetchImpl(url, {
    headers: {accept: "application/ld+json, application/json"},
    signal: AbortSignal.timeout(18000)
  });
  if (!response.ok) throw new Error("ALLMAPS_HTTP_" + response.status);
  return response.json();
}

/**
 * Discovers georeferenced historical-map annotations.
 * This is contextual/geospatial data, not a media-rights grant: original
 * IIIF image rights must be resolved with the owning institution separately.
 */
export function createHistoricalMapContextProvider({fetchImpl = fetch} = {}) {
  if (typeof fetchImpl !== "function") throw new Error("INVALID_HISTORICAL_MAP_CONFIGURATION");

  async function search({limit = 10, latitude, longitude} = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      throw new TypeError("INVALID_HISTORICAL_MAP_LIMIT");
    }
    const hasLat = Number.isFinite(latitude);
    const hasLon = Number.isFinite(longitude);
    if (hasLat !== hasLon || (hasLat && (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180))) {
      throw new TypeError("INVALID_HISTORICAL_MAP_LOCATION");
    }
    const url = new URL(ALLMAPS_ANNOTATIONS + "/maps");
    url.searchParams.set("limit", String(limit));
    if (hasLat) url.searchParams.set("intersects", latitude + "," + longitude);
    const payload = await getJson(fetchImpl, url.toString());
    const annotations = Array.isArray(payload.items) ? payload.items :
      (Array.isArray(payload.annotations) ? payload.annotations : []);
    const results = annotations.map((annotation, index) => {
      const source = annotation.target?.source || annotation.target?.source?.id;
      const imageId = typeof source === "string" ? source : source?.id;
      const mapId = annotation.id || annotation["@id"] || "annotation-" + (index + 1);
      if (!imageId || !/^https?:\/\//i.test(imageId)) return null;
      return {
        id: "allmaps:" + mapId,
        provider: "allmaps-historical-maps",
        dataType: "georeference-annotation",
        title: annotation.label?.en?.[0] || annotation.label?.none?.[0] || "Georeferenced historical map",
        annotationUrl: typeof annotation.id === "string" && /^https?:\/\//i.test(annotation.id)
          ? annotation.id : null,
        iiifImageServiceUrl: imageId,
        sourceCollection: annotation.target?.source?.partOf?.[0]?.id || null,
        geometry: annotation.target?.selector || null,
        dataLicense: "CC0",
        dataLicenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
        imageRightsStatus: "external-institution-license-review-required",
        imageMayBeUsedAutomatically: false,
        reviewRequired: true
      };
    }).filter(Boolean).slice(0, limit);
    return {
      provider: "allmaps-historical-maps",
      status: "ok",
      resultCount: results.length,
      results,
      notice: "Allmaps georeference data is CC0. This does not license the underlying historical map image; verify the source institution's item-level rights before using or rendering it."
    };
  }

  return Object.freeze({search});
}
