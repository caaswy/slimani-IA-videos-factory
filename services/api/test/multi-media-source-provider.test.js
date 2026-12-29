import test from "node:test";
import assert from "node:assert/strict";
import { createMultiMediaSourceProvider } from "../src/media/multi-media-source-provider.js";

function response(payload) {
  return {ok: true, json: async () => payload};
}

test("searches independent image/video providers and preserves per-asset rights metadata", async () => {
  const calls = [];
  const provider = createMultiMediaSourceProvider({
    commonsProvider: {searchCommons: async ({query}) => ({results: [{
      id: "commons:1", provider: "wikimedia-commons", mediaType: "image",
      title: query, downloadUrl: "https://commons.example/file.jpg",
      filePageUrl: "https://commons.example/page", licenseName: "CC BY 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by/4.0/", creator: "Creator",
      reviewRequired: true
    }]})},
    fetchImpl: async url => {
      const parsed = new URL(url);
      calls.push(parsed.hostname + parsed.pathname);
      if (parsed.hostname === "api.openverse.org") return response({results: [{
        id: "ov1", title: "Open photo", url: "https://media.example/photo.jpg",
        foreign_landing_url: "https://source.example/photo", license: "by",
        license_url: "https://creativecommons.org/licenses/by/4.0/", creator: "Artist",
        thumbnail: "https://media.example/thumb.jpg"
      }]});
      if (parsed.hostname === "images-api.nasa.gov") return response({collection: {items: [{
        data: [{nasa_id: "N1", title: "Earth from space", center: "NASA"}],
        links: [{rel: "preview", href: "https://images.example/nasa.jpg"}]
      }]}});
      throw new Error("unexpected endpoint");
    }
  });
  const result = await provider.searchAll({
    query: "ocean", mediaType: "image", limit: 4,
    providers: ["wikimedia-commons", "openverse", "nasa"]
  });
  assert.equal(result.results.length, 3);
  assert.equal(result.reviewRequired, true);
  assert.equal(result.automaticAssetSelection, false);
  assert.ok(result.results.every(row => row.reviewRequired === true));
  assert.ok(result.providers.every(row => row.status === "ok"));
  assert.ok(calls.some(path => path.includes("/v1/images/")));
  assert.ok(calls.some(path => path.endsWith("/search")));
});

test("isolates unavailable providers without losing successful source results", async () => {
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async () => { throw new Error("network offline"); }
  });
  const result = await provider.searchAll({
    query: "forest", mediaType: "image", limit: 3, providers: ["openverse", "unknown-source"]
  });
  assert.equal(result.providers.length, 2);
  assert.equal(result.providers[0].status, "unavailable");
  assert.equal(result.providers[1].status, "not_configured");
  assert.equal(result.results.length, 0);
});

test("rejects invalid requests and prevents unbounded provider fan-out", async () => {
  const provider = createMultiMediaSourceProvider();
  await assert.rejects(provider.searchAll({query: "x", limit: 3}), /INVALID_MEDIA_SEARCH_REQUEST/);
  await assert.rejects(provider.searchAll({query: "valid query", limit: 3, providers: Array(15).fill("openverse")}), /INVALID_MEDIA_SEARCH_REQUEST/);
});

test("supports public-domain Art Institute records and Europeana open-reuse records", async () => {
  const provider = createMultiMediaSourceProvider({
    europeanaApiKey: "test-key",
    commonsProvider: {searchCommons: async () => ({results: []})},
    fetchImpl: async url => {
      const parsed = new URL(url);
      if (parsed.hostname === "api.artic.edu") return response({data: [{
        id: 42, title: "Ocean study", artist_display: "Artist", image_id: "image-42", is_public_domain: true
      }]});
      if (parsed.hostname === "api.europeana.eu") return response({items: [{
        id: "/2020000/item/123", guid: "https://www.europeana.eu/item/2020000/item/123",
        type: "IMAGE", title: ["Historic harbour"], edmIsShownBy: ["https://media.example/harbour.jpg"],
        edmPreview: ["https://media.example/preview.jpg"], rights: ["http://creativecommons.org/publicdomain/zero/1.0/"],
        dcCreator: ["Photographer"]
      }]});
      throw new Error("unexpected endpoint");
    }
  });
  const result = await provider.searchAll({
    query: "harbour", mediaType: "image", limit: 3, providers: ["artic", "europeana"]
  });
  assert.equal(result.results.length, 2);
  assert.ok(result.results.some(row => row.provider === "art-institute-chicago" && row.licenseName.includes("CC0")));
  assert.ok(result.results.some(row => row.provider === "europeana" && row.licenseUrl.includes("creativecommons.org")));
});

test("requires explicit API keys for quota-managed free media APIs", async () => {
  const provider = createMultiMediaSourceProvider({fetchImpl: async () => response({})});
  const result = await provider.searchAll({
    query: "wildlife", mediaType: "image", limit: 2,
    providers: ["pexels", "pixabay", "flickr"]
  });
  assert.ok(result.providers.every(row => row.status === "unavailable"));
  assert.deepEqual(result.providers.map(row => row.reason), [
    "PEXELS_API_KEY_REQUIRED", "PIXABAY_API_KEY_REQUIRED", "FLICKR_API_KEY_REQUIRED"
  ]);
});

test("keeps only commercially reusable GBIF and iNaturalist media licences", async () => {
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async url => {
      const parsed = new URL(url);
      if (parsed.hostname === "api.gbif.org") return response({results: [{
        key: 123, scientificName: "Panthera leo",
        media: [
          {identifier: "https://media.example/lion.jpg", type: "StillImage", license: "http://creativecommons.org/licenses/by/4.0/", creator: "Photographer"},
          {identifier: "https://media.example/restricted.jpg", type: "StillImage", license: "http://creativecommons.org/licenses/by-nc/4.0/"}
        ]
      }]});
      if (parsed.hostname === "api.inaturalist.org") return response({results: [{
        id: 7, taxon: {name: "Panthera leo"}, user: {login: "observer"},
        photos: [
          {id: 1, url: "https://media.example/lion-inat.jpg", license_code: "cc-by"},
          {id: 2, url: "https://media.example/nc.jpg", license_code: "cc-by-nc"}
        ]
      }]});
      throw new Error("unexpected endpoint");
    }
  });
  const result = await provider.searchAll({
    query: "lion", mediaType: "image", limit: 4, providers: ["gbif", "inaturalist"]
  });
  assert.equal(result.results.length, 2);
  assert.ok(result.results.every(row => !String(row.licenseName).includes("NC")));
  assert.ok(result.results.some(row => row.provider === "gbif"));
  assert.ok(result.results.some(row => row.provider === "inaturalist"));
});
