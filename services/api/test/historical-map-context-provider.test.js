import test from "node:test";
import assert from "node:assert/strict";
import {createHistoricalMapContextProvider} from "../src/media/historical-map-context-provider.js";

test("Allmaps discovers georeferenced historical maps and keeps original image rights separate", async () => {
  let called;
  const provider = createHistoricalMapContextProvider({
    fetchImpl: async url => {
      called = new URL(url);
      return {
        ok: true,
        json: async () => ({
          type: "AnnotationPage",
          items: [
            {
              id: "https://annotations.allmaps.org/maps/map-123",
              label: {en:["Historical map of London"]},
              target: {
                source: {
                  id: "https://iiif.example.org/image/abc",
                  type: "ImageService3",
                  partOf: [{id:"https://library.example.org/collection/1"}]
                },
                selector: {type:"FragmentSelector", value:"xywh=0,0,100,100"}
              }
            },
            {id:"https://annotations.allmaps.org/maps/no-image",target:{source:{type:"ImageService3"}}}
          ]
        })
      };
    }
  });
  const result = await provider.search({limit:5,latitude:51.5072,longitude:-0.1276});
  assert.equal(called.hostname,"annotations.allmaps.org");
  assert.equal(called.searchParams.get("limit"),"5");
  assert.equal(called.searchParams.get("intersects"),"51.5072,-0.1276");
  assert.equal(result.status,"ok");
  assert.equal(result.resultCount,1);
  assert.equal(result.results[0].title,"Historical map of London");
  assert.equal(result.results[0].dataLicense,"CC0");
  assert.equal(result.results[0].imageRightsStatus,"external-institution-license-review-required");
  assert.equal(result.results[0].imageMayBeUsedAutomatically,false);
  assert.equal(result.results[0].iiifImageServiceUrl,"https://iiif.example.org/image/abc");
});

test("Allmaps validates query bounds and rejects invalid limits", async () => {
  const provider = createHistoricalMapContextProvider({fetchImpl:async()=>{throw new Error("should not fetch");}});
  await assert.rejects(provider.search({limit:0}),/INVALID_HISTORICAL_MAP_LIMIT/);
  await assert.rejects(provider.search({latitude:91,longitude:0}),/INVALID_HISTORICAL_MAP_LOCATION/);
  await assert.rejects(provider.search({latitude:10}),/INVALID_HISTORICAL_MAP_LOCATION/);
});
