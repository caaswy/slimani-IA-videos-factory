import test from "node:test";
import assert from "node:assert/strict";
import { createMultiMediaSourceProvider } from "../src/media/multi-media-source-provider.js";

function response(payload) {
  return {ok: true, json: async () => payload};
}

test("ESO TAP adapter returns only public reduced image previews with CC BY 4.0 provenance", async () => {
  const calls = [];
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async url => {
      const parsed = new URL(url);
      calls.push(parsed);
      if (parsed.hostname === "archive.eso.org" && parsed.pathname === "/tap_obs/sync") {
        assert.equal(parsed.searchParams.get("REQUEST"), "doQuery");
        assert.match(parsed.searchParams.get("QUERY"), /data_rights='public'/);
        assert.match(parsed.searchParams.get("QUERY"), /dataproduct_type='image'/);
        return response({metadata:[
          {name:"obs_publisher_did"},{name:"obs_id"},{name:"obs_title"},{name:"obs_collection"},
          {name:"access_url"},{name:"dataproduct_type"},{name:"calib_level"},{name:"data_rights"},
          {name:"s_ra"},{name:"s_dec"},{name:"t_min"},{name:"t_max"},{name:"dp_id"},{name:"publication_date"}
        ],data:[
          ["ivo://eso.org/ID?ADP.1","ADP.1","Deep field galaxy image","ESO-PUBLIC",
           "https://archive.eso.org/datalink/links?ID=ivo://eso.org/ID?ADP.1","image",3,"public",
           12.3,-45.6,60000,60001,"ADP.1","2025-01-01"],
          ["ivo://eso.org/ID?ADP.2","ADP.2","Private image","ESO","https://archive.eso.org/datalink/links?ID=ADP.2","image",3,"proprietary",
           12.3,-45.6,60000,60001,"ADP.2","2025-01-01"],
          ["ivo://eso.org/ID?ADP.3","ADP.3","Galaxy spectrum","ESO","https://archive.eso.org/datalink/links?ID=ADP.3","spectrum",3,"public",
           12.3,-45.6,60000,60001,"ADP.3","2025-01-01"]
        ]});
      }
      if (parsed.pathname === "/datalink/links") return response({links:[
        {semantics:"#this",content_type:"application/fits",access_url:"https://archive.eso.org/files/science.fits"},
        {semantics:"#preview",content_type:"image/jpeg",access_url:"https://archive.eso.org/previews/ADP.1.jpg"}
      ]});
      throw new Error("unexpected ESO endpoint " + parsed.href);
    }
  });
  const result = await provider.searchAll({query:"deep field",mediaType:"image",limit:3,providers:["eso"]});
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"eso-archive");
  assert.equal(result.results[0].downloadUrl,"https://archive.eso.org/previews/ADP.1.jpg");
  assert.equal(result.results[0].licenseName,"Creative Commons Attribution 4.0 International (ESO Data Access Policy)");
  assert.equal(result.results[0].attributionRequired,true);
  assert.equal(calls.length,2);
});

test("ESO adapter never returns spectra or videos as scene images", async () => {
  const provider = createMultiMediaSourceProvider({fetchImpl:async()=>{throw new Error("must not fetch");}});
  const result = await provider.searchAll({query:"galaxy",mediaType:"video",limit:2,providers:["eso"]});
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,0);
});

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
  await assert.rejects(provider.searchAll({query: "valid query", limit: 3, providers: Array(36).fill("openverse")}), /INVALID_MEDIA_SEARCH_REQUEST/);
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


test("integrates Smithsonian CC0 image search and rejects non-CC0 media", async () => {
  const provider = createMultiMediaSourceProvider({
    smithsonianApiKey: "test-key",
    fetchImpl: async url => {
      const parsed = new URL(url);
      assert.equal(parsed.hostname, "api.si.edu");
      return response({response: {rows: [{
        id: "edanmdm:nmnh_123",
        content: {
          descriptiveNonRepeating: {
            record_link: "https://www.si.edu/object/nmnh_123",
            usage: {access: "CC0"},
            online_media: {media: [
              {content: "https://ids.si.edu/openaccess/media/123.jpg", thumbnail: "https://ids.si.edu/thumb/123.jpg", usage: {access: "CC0"}},
              {content: "https://ids.si.edu/restricted/456.jpg", usage: {access: "Usage conditions apply"}}
            ]}
          },
          freetext: {title: [{content: "Wildlife specimen"}], name: [{content: "Museum photographer"}]}
        }
      }]}}); 
    }
  });
  const result = await provider.searchAll({query:"wildlife",mediaType:"image",limit:2,providers:["smithsonian"]});
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"smithsonian-open-access");
  assert.equal(result.results[0].licenseName.startsWith("CC0"),true);
});

test("requires Smithsonian API key without attempting paid or anonymous fallback", async () => {
  const provider = createMultiMediaSourceProvider({fetchImpl: async () => { throw new Error("should not call"); }});
  const result = await provider.searchAll({query:"science",mediaType:"image",limit:2,providers:["smithsonian"]});
  assert.equal(result.providers[0].status,"unavailable");
  assert.equal(result.providers[0].reason,"SMITHSONIAN_API_KEY_REQUIRED");
});

test("Internet Archive verifies item licence before returning a matching media file", async () => {
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async url => {
      const parsed = new URL(url);
      if (parsed.pathname === "/advancedsearch.php") return response({response:{docs:[
        {identifier:"public-ocean",title:"Ocean footage",mediatype:"movies"},
        {identifier:"restricted-ocean",title:"Restricted ocean footage",mediatype:"movies"}
      ]}});
      if (parsed.pathname === "/metadata/public-ocean") return response({
        metadata:{identifier:"public-ocean",licenseurl:"https://creativecommons.org/licenses/by/4.0/",creator:"Archive creator"},
        files:[{name:"ocean.mp4",source:"original",format:"MPEG4"}]
      });
      if (parsed.pathname === "/metadata/restricted-ocean") return response({
        metadata:{identifier:"restricted-ocean",licenseurl:"https://rights.example/restricted"},
        files:[{name:"restricted.mp4",source:"original",format:"MPEG4"}]
      });
      throw new Error("unexpected endpoint " + parsed.pathname);
    }
  });
  const result = await provider.searchAll({query:"ocean",mediaType:"video",limit:3,providers:["internetArchive"]});
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"internet-archive");
  assert.equal(result.results[0].licenseName,"CC BY 4.0");
  assert.equal(result.results[0].licenseUrl,"https://creativecommons.org/licenses/by/4.0/");
  assert.match(result.results[0].downloadUrl,/ocean\.mp4$/);
});


test("NPS adapter returns park images with item-level rights review metadata", async () => {
  const provider = createMultiMediaSourceProvider({
    npsApiKey: "test-nps-key",
    fetchImpl: async (url, options) => {
      assert.equal(new URL(url).hostname, "developer.nps.gov");
      assert.equal(options.headers.Authorization, "test-nps-key");
      return response({data:[{id:"yell",fullName:"Yellowstone National Park",parkCode:"yell",images:[
        {url:"https://images.example/yellowstone.jpg",title:"Grand Prismatic Spring",credit:"NPS"}
      ]}]});
    }
  });
  const result = await provider.searchAll({query:"Yellowstone",mediaType:"image",limit:2,providers:["nps"]});
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"national-park-service");
  assert.match(result.results[0].licenseName,/verify item-level/);
});

test("DVIDS adapter fetches detail records and selects a real MP4 file", async () => {
  const provider = createMultiMediaSourceProvider({
    dvidsApiKey: "test-dvids-key",
    fetchImpl: async url => {
      const parsed = new URL(url);
      if (parsed.pathname === "/search") return response({results:[{id:"video:123",title:"Ocean research",url:"https://www.dvidshub.net/video/123"}]});
      if (parsed.pathname === "/asset") return response({results:{
        id:"video:123",title:"Ocean research",url:"https://www.dvidshub.net/video/123",
        files:[{src:"https://media.example/ocean-low.mp4",type:"video/mp4",width:640},{src:"https://media.example/ocean-hd.mp4",type:"video/mp4",width:1280}],
        credit:[{name:"DVIDS creator"}],duration:40,thumbnail:{url:"https://media.example/thumb.jpg"}
      }});
      throw new Error("unexpected endpoint " + parsed.pathname);
    }
  });
  const result = await provider.searchAll({query:"ocean",mediaType:"video",limit:2,providers:["dvids"]});
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].downloadUrl,"https://media.example/ocean-hd.mp4");
  assert.equal(result.results[0].durationSeconds,40);
  assert.equal(result.results[0].reviewRequired,true);
});

test("NPS and DVIDS remain unavailable without keys and never use paid fallback", async () => {
  const provider = createMultiMediaSourceProvider({fetchImpl:async()=>{throw new Error("must not call");}});
  const result = await provider.searchAll({query:"nature",mediaType:"image",limit:2,providers:["nps","dvids"]});
  assert.deepEqual(result.providers.map(row=>row.reason),["NPS_API_KEY_REQUIRED","DVIDS_API_KEY_REQUIRED"]);
});


test("USGS NIMS discovers matching camera images and time-lapse videos", async () => {
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async url => {
      const parsed = new URL(url);
      if (parsed.pathname.endsWith("/cameras")) return response([{
        camId:"river_cam",camName:"Chippewa River",siteId:"05366800",
        smallDir:"https://images.example/720/",thumbDir:"https://images.example/thumb/",
        tlDir:"https://images.example/timelapse/"
      }]);
      if (parsed.pathname.endsWith("/listFiles")) return response(["river_cam_latest.jpg"]);
      throw new Error("unexpected NIMS endpoint");
    }
  });
  const images = await provider.searchAll({query:"Chippewa River",mediaType:"image",limit:2,providers:["usgsNims"]});
  assert.equal(images.results[0].downloadUrl,"https://images.example/720/river_cam_latest.jpg");
  const videos = await provider.searchAll({query:"Chippewa River",mediaType:"video",limit:2,providers:["usgsNims"]});
  assert.equal(videos.results[0].downloadUrl,"https://images.example/timelapse/river_cam_720.mp4");
  assert.equal(videos.results[0].reviewRequired,true);
});

test("DPLA adapter requires a key and filters item-level open rights", async () => {
  const provider = createMultiMediaSourceProvider({
    dplaApiKey:"test-dpla-key",
    fetchImpl: async url => {
      const parsed = new URL(url);
      assert.equal(parsed.hostname,"api.dp.la");
      assert.equal(parsed.searchParams.get("api_key"),"test-dpla-key");
      return response({docs:[
        {id:"open-1",object:"https://media.example/photo.jpg",isShownAt:"https://library.example/item/1",rights:"http://creativecommons.org/publicdomain/zero/1.0/",sourceResource:{title:["Open archive photo"],type:"image"}},
        {id:"closed-2",object:"https://media.example/closed.jpg",rights:"All rights reserved",sourceResource:{title:["Closed"],type:"image"}}
      ]});
    }
  });
  const result = await provider.searchAll({query:"archive photo",mediaType:"image",limit:2,providers:["dpla"]});
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"digital-public-library-of-america");
  assert.equal(result.results[0].licenseName,"http://creativecommons.org/publicdomain/zero/1.0/");
});

test("DPLA remains unavailable without a key", async () => {
  const provider = createMultiMediaSourceProvider({fetchImpl:async()=>{throw new Error("must not call");}});
  const result = await provider.searchAll({query:"library",mediaType:"image",limit:2,providers:["dpla"]});
  assert.equal(result.providers[0].reason,"DPLA_API_KEY_REQUIRED");
});

test("Rijksmuseum resolves image records and only returns explicit CC0 or CC BY rights", async () => {
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async url => {
      const parsed = new URL(url);
      if (!["data.rijksmuseum.nl", "id.rijksmuseum.nl"].includes(parsed.hostname)) throw new Error("unexpected host");
      if (parsed.pathname === "/search/collection") return response({orderedItems:[
        {id:"https://id.rijksmuseum.nl/200100988"},
        {id:"https://id.rijksmuseum.nl/200100989"}
      ]});
      if (parsed.pathname === "/200100988") return response({
        title:[{value:"The Night Watch"}], creator:[{value:"Rembrandt"}],
        isShownBy:{id:"https://images.example/night-watch.jpg"},
        rights:{id:"http://creativecommons.org/publicdomain/zero/1.0/"}
      });
      if (parsed.pathname === "/200100989") return response({
        title:[{value:"Restricted painting"}],
        isShownBy:{id:"https://images.example/restricted.jpg"},
        rights:{id:"https://rights.example/restricted"}
      });
      throw new Error("unexpected path " + parsed.pathname);
    }
  });
  const result = await provider.searchAll({
    query:"night watch", mediaType:"image", limit:3, providers:["rijksmuseum"]
  });
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"rijksmuseum");
  assert.equal(result.results[0].licenseName,"CC0");
  assert.equal(result.results[0].downloadUrl,"https://images.example/night-watch.jpg");
  assert.equal(result.results[0].attributionRequired,false);
});


test("accepts 21 provider requests with the 35-provider fan-out limit", async () => {
  const provider = createMultiMediaSourceProvider({fetchImpl: async () => { throw new Error("unexpected call"); }});
  const names = Array.from({length:21}, (_, index) => "future-provider-" + index);
  const result = await provider.searchAll({query:"wildlife",mediaType:"image",limit:1,providers:names});
  assert.equal(result.providers.length,21);
  assert.ok(result.providers.every(row => row.status === "not_configured"));
  await assert.rejects(
    () => provider.searchAll({query:"wildlife",mediaType:"image",limit:1,providers:Array.from({length:36},(_,index)=>"provider-"+index)}),
    /INVALID_MEDIA_SEARCH_REQUEST/
  );
});

test("NASA GIBS searches its official layer catalogue and returns a WMS image with NASA attribution", async () => {
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async url => {
      const parsed = new URL(url);
      assert.equal(parsed.hostname, "gibs.earthdata.nasa.gov");
      if (parsed.searchParams.get("REQUEST") === "GetCapabilities") {
        return {ok:true, text:async()=>`<?xml version="1.0"?>
          <WMS_Capabilities><Capability><Layer>
            <Layer><Name>MODIS_Terra_CorrectedReflectance_TrueColor</Name><Title>True Color Earth Satellite Imagery</Title><Abstract>Daily earth observation imagery</Abstract></Layer>
            <Layer><Name>VIIRS_NOAA20_Thermal_Anomalies_375m_All</Name><Title>Thermal Anomalies</Title><Abstract>Fire and heat observations</Abstract></Layer>
          </Layer></Capability></WMS_Capabilities>`};
      }
      assert.equal(parsed.searchParams.get("REQUEST"),"GetMap");
      return {ok:true, text:async()=>""};
    }
  });
  const result = await provider.searchAll({query:"earth satellite imagery",mediaType:"image",limit:2,providers:["nasaGibs"]});
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"nasa-gibs");
  assert.equal(result.results[0].mediaType,"image");
  assert.match(result.results[0].downloadUrl,/REQUEST=GetMap/);
  assert.equal(result.results[0].attributionRequired,true);
  assert.match(result.results[0].licenseName,/NASA GIBS/);
});

test("NASA GIBS does not pretend to provide video footage", async () => {
  const provider = createMultiMediaSourceProvider({fetchImpl:async()=>{throw new Error("must not fetch");}});
  const result = await provider.searchAll({query:"earth satellite",mediaType:"video",limit:2,providers:["nasaGibs"]});
  assert.equal(result.results.length,0);
  assert.equal(result.providers[0].status,"ok");
});


test("Getty Museum returns only image records whose item-level rights explicitly allow CC0 reuse", async () => {
  const imageUrl = "https://media.getty.edu/iiif/image/open-image/full/full/0/default.jpg";
  const restrictedUrl = "https://media.getty.edu/iiif/image/restricted-image/full/full/0/default.jpg";
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async url => {
      const parsed = new URL(url);
      if (parsed.hostname === "data.getty.edu" && parsed.pathname.endsWith("/sparql")) {
        assert.match(parsed.searchParams.get("query"), /P138i_has_representation/);
        return response({results:{bindings:[
          {obj:{value:"https://data.getty.edu/museum/collection/object/open"},label:{value:"Open landscape"},img:{value:imageUrl}},
          {obj:{value:"https://data.getty.edu/museum/collection/object/restricted"},label:{value:"Restricted landscape"},img:{value:restrictedUrl}}
        ]}});
      }
      if (parsed.pathname.endsWith("/object/open")) return response({representation:[{
        id:imageUrl,subject_to:[{classified_as:[{id:"https://creativecommons.org/publicdomain/zero/1.0/"}]}]
      }]});
      if (parsed.pathname.endsWith("/object/restricted")) return response({representation:[{
        id:restrictedUrl,subject_to:[{classified_as:[{id:"https://creativecommons.org/licenses/by/4.0/"}]}]
      }]});
      throw new Error("unexpected Getty endpoint " + parsed.href);
    }
  });
  const result = await provider.searchAll({query:"landscape",mediaType:"image",limit:3,providers:["getty"]});
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"getty-museum");
  assert.equal(result.results[0].downloadUrl,imageUrl);
  assert.equal(result.results[0].licenseName,"CC0 - Getty Open Content image (item-level rights verified)");
  assert.equal(result.results[0].attributionRequired,false);
});

test("Getty Museum does not return videos or images without explicit CC0 image rights", async () => {
  const provider = createMultiMediaSourceProvider({fetchImpl:async()=>{throw new Error("must not fetch");}});
  const result = await provider.searchAll({query:"landscape",mediaType:"video",limit:2,providers:["getty"]});
  assert.equal(result.results.length,0);
  assert.equal(result.providers[0].status,"ok");
});


test("NOAA Satellite Maps returns the latest GOES GeoColor image only for relevant subjects with NOAA attribution", async () => {
  const calls = [];
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async url => {
      const parsed = new URL(url);
      calls.push(parsed);
      assert.equal(parsed.pathname, "/arcgis/rest/services/Most_Recent_MERGEDGC/ImageServer");
      assert.equal(parsed.searchParams.get("f"), "pjson");
      return response({
        serviceDescription: "Merged GOES East and West - GeoColor image service - Latest imagery - Time-enabled layer",
        extent: {xmin: -180, ymin: -76, xmax: 180, ymax: 76},
        timeInfo: {timeExtent: [1798521000000, 1798521540000]}
      });
    }
  });
  const result = await provider.searchAll({query: "hurricane satellite clouds", mediaType: "image", limit: 2, providers: ["noaaSatelliteMaps"]});
  assert.equal(result.results.length, 1);
  assert.equal(result.results[0].provider, "noaa-goes-satellite-maps");
  assert.match(result.results[0].downloadUrl, /exportImage/);
  assert.equal(result.results[0].attributionRequired, true);
  assert.match(result.results[0].licenseName, /cite NOAA/);
  assert.equal(calls.length, 1);
});

test("NOAA Satellite Maps skips unrelated subjects and does not pretend to provide video", async () => {
  const provider = createMultiMediaSourceProvider({fetchImpl: async () => { throw new Error("must not fetch"); }});
  const unrelated = await provider.searchAll({query: "ancient pottery museum", mediaType: "image", limit: 2, providers: ["noaaSatelliteMaps"]});
  assert.equal(unrelated.results.length, 0);
  const video = await provider.searchAll({query: "hurricane satellite", mediaType: "video", limit: 2, providers: ["noaaSatelliteMaps"]});
  assert.equal(video.results.length, 0);
  assert.equal(video.providers[0].status, "ok");
});


test("Wellcome Collection adapter returns only item-level CC0 and CC-BY licensed images", async () => {
  const calls = [];
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async url => {
      const parsed = new URL(url);
      calls.push(parsed);
      assert.equal(parsed.hostname, "api.wellcomecollection.org");
      assert.equal(parsed.pathname, "/catalogue/v2/images");
      assert.equal(parsed.searchParams.get("query"), "horse");
      return response({results: [
        {
          id: "img-open",
          source: {title: "Horse study", contributors: [{agent: {label: "Photographer"}}]},
          thumbnail: {url: "https://iiif.example/open/full/800,/0/default.jpg", credit: "Wellcome", license: {id: "cc-by", label: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/"}},
          locations: []
        },
        {
          id: "img-nc",
          source: {title: "Restricted horse"},
          thumbnail: {url: "https://iiif.example/nc/full/800,/0/default.jpg", license: {id: "cc-by-nc", label: "CC BY-NC 4.0", url: "https://creativecommons.org/licenses/by-nc/4.0/"}},
          locations: []
        },
        {
          id: "img-unknown",
          source: {title: "Unclear rights"},
          thumbnail: {url: "https://iiif.example/unknown/full/800,/0/default.jpg"},
          locations: []
        }
      ]});
    }
  });
  const result = await provider.searchAll({query:"horse",mediaType:"image",limit:3,providers:["wellcome"]});
  assert.equal(calls.length,1);
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"wellcome-collection");
  assert.equal(result.results[0].licenseName,"CC BY 4.0");
  assert.equal(result.results[0].licenseUrl,"https://creativecommons.org/licenses/by/4.0/");
  assert.equal(result.results[0].attributionRequired,true);
  assert.equal(result.results[0].reviewRequired,true);
});

test("Wellcome Collection adapter skips video requests and never infers missing licences", async () => {
  const provider = createMultiMediaSourceProvider({fetchImpl: async () => { throw new Error("must not fetch"); }});
  const video = await provider.searchAll({query:"biology",mediaType:"video",limit:2,providers:["wellcome"]});
  assert.equal(video.providers[0].status,"ok");
  assert.equal(video.results.length,0);
});


test("NGA Open Access adapter searches only pre-indexed item-level Open Access images", async () => {
  const provider = createMultiMediaSourceProvider({
    ngaIndex: [
      {objectID:"123",uuid:"img-123",title:"The Great Wave",attribution:"Katsushika Hokusai",medium:"woodblock print",classification:"Print",displayDate:"1831",imageUrl:"https://media.nga.gov/iiif/example/full/1600,/0/default.jpg",thumbnailUrl:"https://media.nga.gov/iiif/example/full/200,/0/default.jpg",pageUrl:"https://www.nga.gov/content/ngaweb/collection/art-object-page.123.html"},
      {objectID:"456",uuid:"img-456",title:"Unrelated portrait",attribution:"Unknown",imageUrl:"https://media.nga.gov/iiif/restricted/full/1600,/0/default.jpg",pageUrl:"https://www.nga.gov/content/ngaweb/collection/art-object-page.456.html"}
    ],
    fetchImpl: async () => { throw new Error("NGA search must use the locally refreshed index"); }
  });
  const result = await provider.searchAll({query:"Great Wave",mediaType:"image",limit:3,providers:["ngaOpenAccess"]});
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"national-gallery-of-art-open-access");
  assert.equal(result.results[0].licenseUrl,"https://www.nga.gov/artworks/free-images-and-open-access");
  assert.equal(result.results[0].attributionRequired,false);
  assert.equal(result.results[0].reviewRequired,true);
  assert.ok(result.results[0].downloadUrl.includes("/iiif/example"));
});

test("NGA Open Access adapter does not claim to provide video", async () => {
  const provider = createMultiMediaSourceProvider({ngaIndex:[],fetchImpl:async()=>{throw new Error("must not fetch");}});
  const result = await provider.searchAll({query:"painting",mediaType:"video",limit:2,providers:["ngaOpenAccess"]});
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,0);
});


test("PeerTube federation discovers only videos with item-declared reusable licences and direct files", async () => {
  const calls = [];
  const provider = createMultiMediaSourceProvider({
    peerTubeInstances:["https://peer.example"],
    fetchImpl: async url => {
      const parsed = new URL(url);
      calls.push(parsed);
      if (parsed.pathname === "/api/v1/videos/licences") {
        return response([{id:1,label:"Attribution"}, {id:2,label:"Attribution - Share Alike"}, {id:3,label:"All rights reserved"}, {id:4,label:"Attribution - Non Commercial"}]);
      }
      if (parsed.pathname === "/api/v1/search/videos") {
        assert.equal(parsed.searchParams.get("nsfw"),"false");
        assert.match(parsed.searchParams.get("licenceOneOf"),/1/);
        return response({data:[
          {uuid:"licensed-uuid",url:"https://peer.example/videos/watch/licensed-uuid",name:"Open science film",licence:{id:2,label:"Attribution - Share Alike"},account:{displayName:"Creator"},thumbnailPath:"/lazy-static/thumbnails/a.jpg"},
          {uuid:"reserved-uuid",url:"https://peer.example/videos/watch/reserved-uuid",name:"Copyrighted clip",licence:{id:3,label:"All rights reserved"}}
        ]});
      }
      if (parsed.pathname === "/api/v1/videos/licensed-uuid") {
        return response({files:[{fileUrl:"https://peer.example/static/web-videos/licensed.mp4",fileDownloadUrl:"https://peer.example/download/videos/licensed.mp4",resolution:{id:720}}]});
      }
      throw new Error("UNEXPECTED_PEERTUBE_REQUEST");
    }
  });
  const result = await provider.searchAll({query:"open science",mediaType:"video",limit:4,providers:["peerTubeFederation"]});
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"peertube-federation");
  assert.equal(result.results[0].licenseName,"Attribution - Share Alike (declared on source instance; verify creator rights)");
  assert.equal(result.results[0].attributionRequired,true);
  assert.equal(result.results[0].downloadUrl,"https://peer.example/static/web-videos/licensed.mp4");
  assert.ok(calls.length >= 3);
});

test("PeerTube federation returns no images and rejects instances with no reusable licence declarations", async () => {
  const provider = createMultiMediaSourceProvider({
    peerTubeInstances:["https://peer.example"],
    fetchImpl: async url => {
      const parsed = new URL(url);
      if (parsed.pathname === "/api/v1/videos/licences") return response([{id:1,label:"All rights reserved"}]);
      throw new Error("NO_SEARCH_ALLOWED_WITHOUT_REUSABLE_LICENCE");
    }
  });
  const result = await provider.searchAll({query:"wildlife",mediaType:"image",limit:2,providers:["peerTubeFederation"]});
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,0);
});


test("BHL adapter returns only illustration pages from items explicitly marked public domain", async () => {
  const calls = [];
  const provider = createMultiMediaSourceProvider({
    bhlApiKey: "test-key",
    fetchImpl: async url => {
      const parsed = new URL(url);
      calls.push(parsed);
      assert.equal(parsed.hostname, "www.biodiversitylibrary.org");
      assert.equal(parsed.searchParams.get("format"), "json");
      assert.equal(parsed.searchParams.get("apikey"), "test-key");
      if (parsed.searchParams.get("op") === "PublicationSearch") {
        assert.equal(parsed.searchParams.get("searchtype"), "F");
        return response({Status:"ok",Result:[
          {ItemID:"100",Title:"Birds of the World"},
          {ItemID:"200",Title:"Restricted Bird Atlas"},
          {ItemID:"300",Title:"Unclear Rights Birds"}
        ]});
      }
      if (parsed.searchParams.get("op") === "GetItemMetadata") {
        const id = parsed.searchParams.get("id");
        const rights = id === "100" ? "NOT_IN_COPYRIGHT" : id === "200"
          ? "In copyright. Digitized with permission" : "No known copyright restrictions";
        return response({Status:"ok",Result:[{
          ItemID:id, CopyrightStatus:rights, HoldingInstitution:"Natural History Library",
          Pages:[
            {PageID:id+"-1",PageUrl:"https://www.biodiversitylibrary.org/page/"+id+"-1",FullSizeImageUrl:"https://www.biodiversitylibrary.org/pageimage/"+id+"-1",ThumbnailUrl:"https://www.biodiversitylibrary.org/pagethumb/"+id+"-1",PageTypes:[{PageTypeName:"Illustration"}]},
            {PageID:id+"-2",PageUrl:"https://www.biodiversitylibrary.org/page/"+id+"-2",FullSizeImageUrl:"https://www.biodiversitylibrary.org/pageimage/"+id+"-2",PageTypes:[{PageTypeName:"Text"}]}
          ]
        }]});
      }
      throw new Error("UNEXPECTED_BHL_ENDPOINT");
    }
  });
  const result = await provider.searchAll({query:"birds",mediaType:"image",limit:5,providers:["bhl"]});
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"biodiversity-heritage-library");
  assert.match(result.results[0].licenseName,/NOT_IN_COPYRIGHT/);
  assert.equal(result.results[0].attributionRequired,true);
  assert.match(result.results[0].downloadUrl,/pageimage/);
  assert.equal(calls.length,4);
});

test("BHL adapter requires its free API key and never returns video", async () => {
  const provider = createMultiMediaSourceProvider({fetchImpl:async()=>{throw new Error("must not fetch");}});
  const missingKey = await provider.searchAll({query:"birds",mediaType:"image",limit:2,providers:["bhl"]});
  assert.equal(missingKey.providers[0].status,"unavailable");
  assert.equal(missingKey.providers[0].reason,"BHL_API_KEY_REQUIRED");
  const video = await provider.searchAll({query:"birds",mediaType:"video",limit:2,providers:["bhl"]});
  assert.equal(video.providers[0].status,"ok");
  assert.equal(video.results.length,0);
});

// BHL contract coverage: explicit public-domain status and illustration-only page filtering.


test("NARA adapter returns only online digital objects with unrestricted use and access status", async () => {
  const calls = [];
  const provider = createMultiMediaSourceProvider({
    naraApiKey: "test-nara-key",
    fetchImpl: async (url, options) => {
      const parsed = new URL(url);
      calls.push({parsed,options});
      assert.equal(parsed.hostname,"catalog.archives.gov");
      assert.equal(parsed.pathname,"/api/v2/records/search");
      assert.equal(options.headers["x-api-key"],"test-nara-key");
      assert.equal(parsed.searchParams.get("availableOnline"),"true");
      return response({body:{hits:{hits:[
        {_id:"123",_source:{record:{
          naId:123,title:"Historic aircraft photograph",
          useRestriction:{status:"Unrestricted"},accessRestriction:{status:"Unrestricted"},
          digitalObjects:[
            {objectId:1,objectType:"Image",objectFilename:"aircraft.jpg",objectUrl:"https://catalog.archives.gov/media/aircraft.jpg"}
          ]
        }}},
        {_id:"456",_source:{record:{
          naId:456,title:"Restricted donated photograph",
          useRestriction:{status:"Restricted"},accessRestriction:{status:"Unrestricted"},
          digitalObjects:[{objectId:2,objectType:"Image",objectUrl:"https://catalog.archives.gov/media/restricted.jpg"}]
        }}},
        {_id:"789",_source:{record:{
          naId:789,title:"Unknown rights photograph",
          accessRestriction:{status:"Unrestricted"},
          digitalObjects:[{objectId:3,objectType:"Image",objectUrl:"https://catalog.archives.gov/media/unknown.jpg"}]
        }}}
      ]}}});
    }
  });
  const result=await provider.searchAll({query:"aircraft",mediaType:"image",limit:4,providers:["nara"]});
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"us-national-archives");
  assert.equal(result.results[0].licenseName,"NARA Use Restrictions: Unrestricted (item-level rights review still required)");
  assert.equal(result.results[0].attributionRequired,true);
  assert.match(result.results[0].attributionText,/not endorsed or certified/);
  assert.equal(result.results[0].downloadUrl,"https://catalog.archives.gov/media/aircraft.jpg");
  assert.equal(calls.length,1);
});

test("NARA adapter requires its API key and does not guess unknown rights", async () => {
  const provider=createMultiMediaSourceProvider({fetchImpl:async()=>{throw new Error("must not fetch");}});
  const result=await provider.searchAll({query:"history",mediaType:"any",limit:2,providers:["nara"]});
  assert.equal(result.providers[0].status,"unavailable");
  assert.equal(result.providers[0].reason,"NARA_API_KEY_REQUIRED");
});


test("OpenAerialMap STAC adapter returns matching image assets only with explicit CC BY 4.0 rights", async () => {
  const calls = [];
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async url => {
      const parsed = new URL(url);
      calls.push(parsed);
      assert.equal(parsed.hostname, "api.imagery.hotosm.org");
      assert.equal(parsed.pathname, "/stac/search");
      assert.equal(parsed.searchParams.get("collections"), "openaerialmap");
      assert.equal(parsed.searchParams.get("limit"), "32");
      assert.match(parsed.searchParams.get("filter"), /title LIKE/);
      assert.equal(parsed.searchParams.get("filter-lang"), "cql2-text");
      return response({features:[
        {
          id:"oam-1", collection:"openaerialmap", license:"CC-BY-4.0",
          properties:{title:"Coastal forest aerial survey", providers:[{name:"Mapping contributor"}]},
          links:[{rel:"self",href:"https://api.imagery.hotosm.org/stac/collections/openaerialmap/items/oam-1"}],
          assets:{visual:{href:"https://cdn.example/oam-1.tif",roles:["data"]},thumbnail:{href:"https://cdn.example/oam-1.jpg",roles:["thumbnail"]}}
        },
        {
          id:"oam-2", license:"proprietary", properties:{title:"Coastal forest restricted"},
          assets:{visual:{href:"https://cdn.example/private.tif",roles:["data"]}}
        },
        {
          id:"oam-3", properties:{title:"Coastal forest unknown licence"},
          assets:{visual:{href:"https://cdn.example/unknown.tif",roles:["data"]}}
        },
        {
          id:"oam-4", license:"CC-BY-4.0", properties:{title:"Urban industrial aerial image"},
          assets:{visual:{href:"https://cdn.example/unrelated.tif",roles:["data"]}}
        }
      ]});
    }
  });
  const result = await provider.searchAll({query:"coastal forest",mediaType:"image",limit:4,providers:["openAerialMap"]});
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"open-aerial-map");
  assert.equal(result.results[0].downloadUrl,"https://cdn.example/oam-1.tif");
  assert.equal(result.results[0].previewUrl,"https://cdn.example/oam-1.jpg");
  assert.equal(result.results[0].attributionRequired,true);
  assert.match(result.results[0].licenseName,/CC BY 4.0/);
  assert.match(result.results[0].attributionText,/contributor attribution/);
  assert.equal(calls.length,1);
});

test("OpenAerialMap adapter skips video and rejects items without explicit CC BY 4.0 rights", async () => {
  let called = false;
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async () => { called = true; return response({features:[]}); }
  });
  const video = await provider.searchAll({query:"forest",mediaType:"video",limit:2,providers:["openAerialMap"]});
  assert.equal(video.providers[0].status,"ok");
  assert.equal(video.results.length,0);
  assert.equal(called,false);
  const image = await provider.searchAll({query:"forest",mediaType:"image",limit:2,providers:["openAerialMap"]});
  assert.equal(image.providers[0].status,"ok");
  assert.equal(image.results.length,0);
});


test("Open Images adapter returns directly playable video only with reusable item licence", async () => {
  const requested = [];
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async url => {
      const parsed = new URL(url);
      requested.push(parsed.href);
      if (parsed.pathname === "/media.en") {
        assert.equal(parsed.searchParams.get("q"), "Den Haag");
        return {ok:true,text:async()=>'<a href="/media/1480524/Opening_nieuwe_passage_arm_in_Den_Haag">Opening nieuwe passage-arm</a><a href="/media/1480525/restricted">Restricted</a>'};
      }
      if (parsed.pathname === "/media/1480524") return {ok:true,text:async()=>`
        <h3>Opening nieuwe passage-arm in Den Haag</h3>
        <video><source type="video/webm" src="https://openimages.eu/files/sample.webm"/></video>
        <span class="license"><a href="/media/1480524" rel="cc:attributionURL">Opening nieuwe passage-arm</a>,
        by <a href="https://www.openbeelden.nl/users/creator" property="cc:attributionName">Archive Creator</a>,
        is licensed under <a href="https://creativecommons.org/publicdomain/mark/1.0/" rel="license">Public Domain Mark</a>.</span>`};
      if (parsed.pathname === "/media/1480525") return {ok:true,text:async()=>`
        <h3>Restricted clip</h3><video><source type="video/webm" src="https://openimages.eu/files/restricted.webm"/></video>
        <a href="https://creativecommons.org/licenses/by-nc/4.0/" rel="license">CC BY-NC</a>`};
      throw new Error("Unexpected Open Images URL " + parsed.href);
    }
  });
  const result = await provider.searchAll({query:"Den Haag",mediaType:"video",limit:3,providers:["openImages"]});
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"open-images");
  assert.equal(result.results[0].downloadUrl,"https://openimages.eu/files/sample.webm");
  assert.equal(result.results[0].licenseName,"Public Domain Mark");
  assert.equal(result.results[0].creator,"Archive Creator");
  assert.equal(result.results[0].attributionRequired,false);
  assert.equal(requested.length,3);
});

test("Open Images adapter excludes non-commercial, no-derivatives and unlicensed items", async () => {
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async url => {
      const parsed = new URL(url);
      if (parsed.pathname === "/media.en") return {ok:true,text:async()=>'<a href="/media/1/one">One</a><a href="/media/2/two">Two</a><a href="/media/3/three">Three</a>'};
      const id = parsed.pathname.split("/").pop();
      const licence = id === "1" ? "https://creativecommons.org/licenses/by-nc/4.0/" :
        id === "2" ? "https://creativecommons.org/licenses/by-nd/4.0/" : "";
      return {ok:true,text:async()=>'<h3>Clip '+id+'</h3><video><source type="video/webm" src="https://openimages.eu/files/'+id+'.webm"/></video>'+
        (licence ? '<a href="'+licence+'" rel="license">Licence</a>' : "")};
    }
  });
  const result = await provider.searchAll({query:"test",mediaType:"video",limit:3,providers:["openImages"]});
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,0);
});


test("Zenodo adapter returns direct image and video files only from open records with approved item licences", async () => {
  const calls = [];
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async url => {
      const parsed = new URL(url);
      calls.push(parsed);
      assert.equal(parsed.hostname, "zenodo.org");
      assert.equal(parsed.pathname, "/api/records/");
      assert.equal(parsed.searchParams.get("q"), "wildlife");
      assert.equal(parsed.searchParams.get("size"), "12");
      return response({hits:{hits:[
        {id:"100",metadata:{
          title:"Wildlife camera trap image",access:{right:"open"},
          license:{id:"cc-by-4.0"},creators:[{name:"Research Team"}]
        },links:{html:"https://zenodo.org/records/100"},files:[
          {key:"camera-trap.jpg",type:"image/jpeg",links:{download:"https://zenodo.org/records/100/files/camera-trap.jpg"}}
        ]},
        {id:"200",metadata:{
          title:"Wildlife field video",access:{right:"open"},
          license:{id:"cc0-1.0"},creators:[{name:"Field Lab"}]
        },links:{html:"https://zenodo.org/records/200"},files:[
          {key:"field-video.mp4",type:"video/mp4",links:{self:"https://zenodo.org/api/records/200/files/field-video.mp4"}}
        ]},
        {id:"300",metadata:{
          title:"Restricted wildlife image",access:{right:"restricted"},
          license:{id:"cc0-1.0"}
        },links:{html:"https://zenodo.org/records/300"},files:[
          {key:"restricted.jpg",type:"image/jpeg",links:{download:"https://example.test/restricted.jpg"}}
        ]},
        {id:"400",metadata:{
          title:"Non-commercial wildlife image",access:{right:"open"},
          license:{id:"cc-by-nc-4.0"}
        },links:{html:"https://zenodo.org/records/400"},files:[
          {key:"nc.jpg",type:"image/jpeg",links:{download:"https://example.test/nc.jpg"}}
        ]}
      ]}});
    }
  });
  const result = await provider.searchAll({query:"wildlife",mediaType:"any",limit:3,providers:["zenodo"]});
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,2);
  assert.equal(result.results[0].provider,"zenodo");
  assert.equal(result.results[0].mediaType,"image");
  assert.equal(result.results[0].licenseName,"CC BY 4.0");
  assert.equal(result.results[0].creator,"Research Team");
  assert.equal(result.results[0].attributionRequired,true);
  assert.equal(result.results[1].mediaType,"video");
  assert.equal(result.results[1].licenseName,"CC0 1.0");
  assert.equal(result.results[1].attributionRequired,false);
  assert.equal(calls.length,1);
});

test("Zenodo adapter excludes non-media files, unknown licences and non-open records", async () => {
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async () => response({hits:{hits:[
      {id:"1",metadata:{title:"Dataset",access:{right:"open"},license:{id:"cc-by-4.0"}},links:{html:"https://zenodo.org/records/1"},files:[
        {key:"dataset.zip",type:"application/zip",links:{download:"https://example.test/dataset.zip"}}
      ]},
      {id:"2",metadata:{title:"Unknown rights image",access:{right:"open"}},links:{html:"https://zenodo.org/records/2"},files:[
        {key:"unknown.jpg",type:"image/jpeg",links:{download:"https://example.test/unknown.jpg"}}
      ]},
      {id:"3",metadata:{title:"Embargoed image",access:{right:"embargoed"},license:{id:"cc0-1.0"}},links:{html:"https://zenodo.org/records/3"},files:[
        {key:"embargoed.jpg",type:"image/jpeg",links:{download:"https://example.test/embargoed.jpg"}}
      ]}
    ]}})
  });
  const result = await provider.searchAll({query:"wildlife",mediaType:"any",limit:3,providers:["zenodo"]});
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,0);
});


test("CDC B-roll retains a verified public-domain Ebola MP4 when its catalogue pages are blocked", async () => {
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async () => ({ok:false,status:403,text:async()=>""})
  });
  const result = await provider.searchAll({query:"Ebola",mediaType:"video",limit:3,providers:["cdcBroll"]});
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].downloadUrl,"https://www.cdc.gov/media/video/b-roll/EbolaTrainCDCAL.mp4");
  assert.equal(result.results[0].provider,"cdc-b-roll");
  assert.equal(result.results[0].attributionRequired,true);
  assert.match(result.results[0].licenseName,/public domain/i);
});

test("CDC B-roll discovers public-domain direct MP4 footage and preserves CDC attribution", async () => {
  const calls = [];
  const root = '<a href="/media/media/b-roll/outbreaks-and-diseases.html">Outbreaks and Diseases</a>';
  const detail = '<h1>Mosquitoes and Ticks</h1><p>Mosquito laboratory footage.</p><a href="/media/video/b-roll/mosquito-lab.mp4">B-Roll Video Download File</a><a href="https://evil.example/steal.mp4">bad</a><a href="/media/video/not-video.zip">zip</a>';
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async (url, options) => {
      calls.push({url,options});
      if (url === "https://www.cdc.gov/media/b-roll/index.html") {
        return {ok:true,text:async()=>root};
      }
      if (url === "https://www.cdc.gov/media/media/b-roll/outbreaks-and-diseases.html") {
        return {ok:true,text:async()=>detail};
      }
      throw new Error("unexpected URL " + url);
    }
  });
  const result = await provider.searchAll({query:"mosquito",mediaType:"video",limit:3,providers:["cdcBroll"]});
  assert.equal(calls.length,2);
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"cdc-b-roll");
  assert.equal(result.results[0].downloadUrl,"https://www.cdc.gov/media/video/b-roll/mosquito-lab.mp4");
  assert.match(result.results[0].licenseName,/public domain/i);
  assert.equal(result.results[0].attributionRequired,true);
  assert.match(result.results[0].attributionText,/Source: CDC/);
});

test("CDC B-roll rejects off-domain media links and skips image-only searches", async () => {
  let called = false;
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async () => {
      called = true;
      return {ok:true,text:async()=>'<h1>Mosquito</h1><a href="https://evil.example/mosquito.mp4">video</a>'};
    }
  });
  const images = await provider.searchAll({query:"mosquito",mediaType:"image",limit:2,providers:["cdcBroll"]});
  assert.equal(called,false);
  assert.equal(images.results.length,0);
  const videos = await provider.searchAll({query:"mosquito",mediaType:"video",limit:2,providers:["cdcBroll"]});
  assert.equal(videos.providers[0].status,"ok");
  assert.equal(videos.results.length,0);
});

test("NOAA Ocean Exploration returns only direct MP4 assets with public-domain evidence and attribution", async () => {
  const calls = [];
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async (url, options) => {
      calls.push({url, options});
      assert.equal(url, "https://data.noaa.gov/onestop/api/search/search/granule");
      assert.equal(options.method, "POST");
      const body = JSON.parse(options.body);
      assert.equal(body.filters.find(f => f.name === "projects").values[0], "NOAAOceanExploration");
      return response({data:[{id:"record-1",attributes:{
        title:"Deep sea exploration video",
        links:[
          {linkProtocol:"HTTP",linkUrl:"https://www.ncei.noaa.gov/data/oceans/oer/video/EX1907/clip.mp4"},
          {linkProtocol:"video:mp4 or video:mov",linkUrl:"https://www.nodc.noaa.gov/oer/video/?oerkey=fileIdentifier:EX1907"}
        ]
      }}]});
    }
  });
  const result = await provider.searchAll({query:"deep sea exploration",mediaType:"video",limit:3,providers:["noaaOceanExploration"]});
  assert.equal(calls.length,1);
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"noaa-ocean-exploration");
  assert.equal(result.results[0].downloadUrl,"https://www.ncei.noaa.gov/data/oceans/oer/video/EX1907/clip.mp4");
  assert.equal(result.results[0].attributionRequired,true);
  assert.equal(result.results[0].rightsReviewRequired,true);
  assert.match(result.results[0].licenseName,/Public Domain/);
  assert.equal(result.results[0].attributionText,"Courtesy of NOAA Ocean Exploration");
});

test("NOAA Ocean Exploration rejects non-NOAA and non-MP4 links", async () => {
  const provider = createMultiMediaSourceProvider({fetchImpl:async()=>response({data:[{id:"bad",attributes:{title:"Test",links:[
    {linkUrl:"https://example.com/video.mp4"},
    {linkUrl:"https://www.ncei.noaa.gov/access/ocean-exploration/video/?oerkey=fileIdentifier:test"}
  ]}}]})});
  const result = await provider.searchAll({query:"test ocean video",mediaType:"video",limit:2,providers:["noaaOceanExploration"]});
  assert.equal(result.results.length,0);
});

test("Antisepia returns shot-level archive footage with exact cut points and rights review metadata", async () => {
  let requested;
  const provider = createMultiMediaSourceProvider({
    antisepiaApiKey: "test-antisepia-key",
    fetchImpl: async (url, options) => {
      requested = {url: new URL(url), options};
      return {
        ok: true,
        json: async () => ({
          rights: {status:"public-domain",territory:"US"},
          results: [
            {
              id:"ia:newsreel-1960/171605",
              title:"Crowd at Political Event",
              description:"A crowd cheers at a public event",
              film:"newsreel-1960",
              film_title:"News Highlights of 1960",
              t0:171.605,
              t1:173.273,
              duration:1.668,
              original_url:"https://archive.org/download/newsreel-1960/newsreel.mp4",
              source_name:"Universal Newsreels",
              source_url:"https://archive.org/details/newsreel-1960",
              thumb_url:"https://antisepia.com/thumbs/shot.jpg",
              credit:"News Highlights of 1960, Internet Archive",
              license:"Public domain"
            },
            {
              id:"bad-url",
              title:"Unsafe URL",
              t0:0,t1:2,
              original_url:"https://evil.example/video.mp4",
              source_url:"https://archive.org/details/evil"
            }
          ]
        })
      };
    }
  });
  const result = await provider.searchAll({query:"crowd at a public event",mediaType:"video",limit:3,providers:["antisepia"]});
  assert.equal(requested.url.origin,"https://antisepia.com");
  assert.equal(requested.url.pathname,"/api/v1/search");
  assert.equal(requested.url.searchParams.get("q"),"crowd at a public event");
  assert.equal(requested.options.headers.authorization,"Bearer test-antisepia-key");
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"antisepia-shot-index");
  assert.equal(result.results[0].clipStartSeconds,171.605);
  assert.equal(result.results[0].clipEndSeconds,173.273);
  assert.equal(result.results[0].rightsReviewRequired,true);
  assert.match(result.results[0].licenseName,/territorial status review required/);
});

test("Antisepia reports missing API key without making an upstream request", async () => {
  let called = false;
  const provider = createMultiMediaSourceProvider({fetchImpl:async()=>{called=true;throw new Error("unexpected");}});
  const result = await provider.searchAll({query:"ocean waves",mediaType:"video",limit:2,providers:["antisepia"]});
  assert.equal(called,false);
  assert.equal(result.providers[0].status,"unavailable");
  assert.equal(result.providers[0].reason,"ANTISEPIA_API_KEY_REQUIRED");
  assert.equal(result.results.length,0);
});


test("TIB AV-Portal discovers scientific videos only when item-level Creative Commons rights and a video file are present", async () => {
  const calls = [];
  const xml = '<?xml version="1.0"?><OAI-PMH xmlns:dc="http://purl.org/dc/elements/1.1/"><ListRecords>' +
    '<record><metadata><dc:title>Climate change laboratory experiment</dc:title><dc:creator>Research Institute</dc:creator><dc:description>Scientific video about climate systems and experiments.</dc:description><dc:identifier>https://av.tib.eu/media/12345</dc:identifier><dc:rights>https://creativecommons.org/licenses/by/4.0/</dc:rights></metadata></record>' +
    '<record><metadata><dc:title>Climate change restricted lecture</dc:title><dc:creator>Private University</dc:creator><dc:description>Climate change lecture.</dc:description><dc:identifier>https://av.tib.eu/media/67890</dc:identifier><dc:rights>All rights reserved</dc:rights></metadata></record>' +
    '<record><metadata><dc:title>Ocean ecology lecture</dc:title><dc:creator>Ocean Lab</dc:creator><dc:description>Marine science.</dc:description><dc:identifier>https://av.tib.eu/media/11111</dc:identifier><dc:rights>https://creativecommons.org/licenses/by/4.0/</dc:rights></metadata></record>' +
    '</ListRecords></OAI-PMH>';
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async url => {
      const parsed = new URL(url);
      calls.push(parsed);
      if (parsed.hostname === "www.tib.eu") {
        assert.equal(parsed.pathname, "/oai/public/repository/open");
        assert.equal(parsed.searchParams.get("verb"), "ListRecords");
        assert.equal(parsed.searchParams.get("metadataPrefix"), "oai_dc");
        return {ok:true, text:async()=>xml};
      }
      if (parsed.pathname === "/media/12345") return {ok:true,text:async()=>'<h1>Climate change laboratory experiment</h1><a rel="license" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a><video><source src="/media/12345/video.mp4" type="video/mp4"></video>'};
      if (parsed.pathname === "/media/67890") return {ok:true,text:async()=>'<h1>Climate change restricted lecture</h1><video><source src="/media/67890/video.mp4" type="video/mp4"></video>'};
      if (parsed.pathname === "/media/11111") return {ok:true,text:async()=>'<h1>Ocean ecology lecture</h1><a rel="license" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a><video><source src="/media/11111/video.mp4" type="video/mp4"></video>'};
      throw new Error("unexpected URL " + url);
    }
  });
  const result = await provider.searchAll({query:"climate change",mediaType:"video",limit:3,providers:["tibAvPortal"]});
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].provider,"tib-av-portal");
  assert.equal(result.results[0].title,"Climate change laboratory experiment");
  assert.equal(result.results[0].downloadUrl,"https://av.tib.eu/media/12345/video.mp4");
  assert.equal(result.results[0].licenseName,"CC BY 4.0");
  assert.equal(result.results[0].creator,"Research Institute");
  assert.equal(result.results[0].attributionRequired,true);
  assert.equal(calls.length,3);
});

test("TIB AV-Portal returns no assets for image-only searches", async () => {
  let called = false;
  const provider = createMultiMediaSourceProvider({fetchImpl:async()=>{called=true;throw new Error("unexpected");}});
  const result = await provider.searchAll({query:"climate change",mediaType:"image",limit:2,providers:["tibAvPortal"]});
  assert.equal(called,false);
  assert.equal(result.providers[0].status,"ok");
  assert.equal(result.results.length,0);
});


test("TIB AV-Portal reports bot challenge HTML as unavailable instead of an empty successful search", async () => {
  const provider = createMultiMediaSourceProvider({
    fetchImpl: async () => ({ok:true,text:async()=>'<html><title>Making sure you are not a bot</title></html>'})
  });
  const result = await provider.searchAll({query:"science",mediaType:"video",limit:2,providers:["tibAvPortal"]});
  assert.equal(result.providers[0].status,"unavailable");
  assert.equal(result.providers[0].reason,"TIB_OAI_ACCESS_BLOCKED_OR_NON_XML");
  assert.equal(result.results.length,0);
});
