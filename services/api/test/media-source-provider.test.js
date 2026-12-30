import test from "node:test";
import assert from "node:assert/strict";
import { createMediaSourceProvider } from "../src/media/media-source-provider.js";

function page(pageid, title, mime, license, extra = {}) {
  return {
    pageid,
    title,
    imageinfo: [{
      url: "https://upload.wikimedia.org/example/" + pageid,
      thumburl: "https://upload.wikimedia.org/thumb/" + pageid,
      mime,
      width: 1280,
      height: 720,
      duration: mime.startsWith("video/") ? 12.5 : undefined,
      extmetadata: {
        LicenseShortName: { value: license },
        LicenseUrl: { value: license.startsWith("CC") ? "https://creativecommons.org/licenses/by/4.0/" : "" },
        Artist: { value: "<a href='https://example.org'>Example Creator</a>" },
        Credit: { value: "Example credit" },
        ...extra
      }
    }]
  };
}

test("discovers image and video files from Commons with machine-readable license and attribution metadata", async () => {
  let requested;
  const provider = createMediaSourceProvider({
    fetchImpl: async (url, options) => {
      requested = { url: new URL(url), options };
      return {
        ok: true,
        json: async () => ({
          query: { pages: [
            page(1, "File:Ocean whale.jpg", "image/jpeg", "CC BY 4.0"),
            page(2, "File:Whale underwater.webm", "video/webm", "CC BY-SA 4.0"),
            page(3, "File:Unknown license.jpg", "image/jpeg", ""),
            page(4, "File:Non commercial.jpg", "image/jpeg", "CC BY-NC 4.0"),
            page(5, "File:Public domain.jpg", "image/jpeg", "Public domain")
          ] }
        })
      };
    }
  });

  const result = await provider.searchCommons({ query: "whale underwater", mediaType: "any", limit: 8 });
  assert.equal(requested.url.hostname, "commons.wikimedia.org");
  assert.equal(requested.url.searchParams.get("gsrsearch"), "whale underwater");
  assert.match(requested.options.headers["user-agent"], /SlimaniAIVideosFactory/);
  assert.equal(result.results.length, 3);
  assert.deepEqual(result.results.map(item => item.mediaType), ["image", "video", "image"]);
  assert.equal(result.results[0].licenseName, "CC BY 4.0");
  assert.equal(result.results[0].creator, "Example Creator");
  assert.equal(result.results[0].attributionRequired, true);
  assert.equal(result.results[2].attributionRequired, false);
  assert.equal(result.results[2].licenseName, "Public domain");
  assert.equal(result.results[1].durationSeconds, 12.5);
  assert.equal(result.results[0].reviewRequired, true);
});

test("filters by requested media type and rejects malformed requests", async () => {
  const provider = createMediaSourceProvider({
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        query: { pages: [
          page(1, "File:Forest.jpg", "image/jpeg", "CC0"),
          page(2, "File:Forest walk.mp4", "video/mp4", "CC BY 4.0")
        ] }
      })
    })
  });
  const result = await provider.searchCommons({ query: "forest", mediaType: "video", limit: 4 });
  assert.equal(result.results.length, 1);
  assert.equal(result.results[0].mediaType, "video");
  await assert.rejects(
    provider.searchCommons({ query: "x", mediaType: "image", limit: 4 }),
    /INVALID_MEDIA_SEARCH_REQUEST/
  );
  await assert.rejects(
    provider.searchCommons({ query: "forest", mediaType: "audio", limit: 4 }),
    /INVALID_MEDIA_SEARCH_REQUEST/
  );
});

test("fails closed when the source service cannot be reached", async () => {
  const provider = createMediaSourceProvider({
    fetchImpl: async () => { throw new Error("network detail must not leak"); }
  });
  await assert.rejects(
    provider.searchCommons({ query: "space telescope", mediaType: "image", limit: 5 }),
    /WIKIMEDIA_COMMONS_UNAVAILABLE/
  );
});
