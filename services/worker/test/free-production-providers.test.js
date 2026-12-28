import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFreeProductionProviders } from "../src/free-production-providers.js";

test("free image provider returns validated image bytes and requests landscape scenes", async () => {
  let requestedUrl;
  const providers = createFreeProductionProviders({
    imageIntervalMs: 0,
    fetchImpl: async url => {
      requestedUrl = new URL(url);
      return new Response(new Uint8Array(32), {
        status: 200,
        headers: { "content-type": "image/jpeg" }
      });
    }
  });
  const image = await providers.generateSceneVisual({
    prompt: "A newly imagined deep ocean landscape",
    aspectRatio: "16:9"
  });
  assert.equal(image.mimeType, "image/jpeg");
  assert.equal(image.bytes.byteLength, 32);
  assert.equal(requestedUrl.searchParams.get("width"), "768");
  assert.equal(requestedUrl.searchParams.get("height"), "432");
  assert.match(requestedUrl.pathname, /A%20newly%20imagined/);
});

test("free image provider rejects unexpected media and rate-limit responses", async () => {
  const invalid = createFreeProductionProviders({
    imageIntervalMs: 0,
    fetchImpl: async () => new Response("not an image", {
      status: 200, headers: { "content-type": "text/plain" }
    })
  });
  await assert.rejects(
    invalid.generateSceneVisual({ prompt: "A scene", aspectRatio: "16:9" }),
    { message: "FREE_IMAGE_PROVIDER_INVALID_FORMAT" }
  );
  const limited = createFreeProductionProviders({
    imageIntervalMs: 0,
    fetchImpl: async () => new Response("", { status: 429 })
  });
  await assert.rejects(
    limited.generateSceneVisual({ prompt: "A scene", aspectRatio: "16:9" }),
    { message: "FREE_IMAGE_PROVIDER_RATE_LIMITED" }
  );
});

test("free image provider waits for a classic API rate-limit response and retries", async () => {
  let calls = 0;
  const waits = [];
  const providers = createFreeProductionProviders({
    imageIntervalMs: 0,
    sleepImpl: async delay => waits.push(delay),
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) return new Response(JSON.stringify({ code: "FREE_LIMIT" }), {
        status: 402,
        headers: { "content-type": "application/json", "retry-after": "3" }
      });
      return new Response(new Uint8Array(32), {
        status: 200,
        headers: { "content-type": "image/jpeg" }
      });
    }
  });
  const image = await providers.generateSceneVisual({
    prompt: "A faithful new market scene",
    aspectRatio: "16:9"
  });
  assert.equal(image.mimeType, "image/jpeg");
  assert.equal(calls, 2);
  assert.deepEqual(waits, [3000]);
});

test("free narration provider returns MP3 bytes using the configured neural voice", async () => {
  const directory = await mkdtemp(join(tmpdir(), "slimani-tts-test-"));
  try {
    const script = join(directory, "fake-tts.mjs");
    await writeFile(script,
      'import { writeFile } from "node:fs/promises";\n' +
      'if (process.argv[3] !== "en-US-ChristopherNeural") process.exit(9);\n' +
      'await writeFile(process.argv[2], Buffer.from([0x49,0x44,0x33,0x04,0x00,0x00,0x00,0x00,0x00,0x00,0xff,0xfb,0x90,0x64]));\n'
    );
    const providers = createFreeProductionProviders({
      pythonExecutable: process.execPath,
      ttsScript: script,
      imageIntervalMs: 0
    });
    const audio = await providers.generateNarrationAudio({
      text: "Welcome to a new story.",
      language: "en",
      voiceStyle: "engaging"
    });
    assert.equal(audio.mimeType, "audio/mpeg");
    assert.equal(Buffer.from(audio.bytes).toString("ascii", 0, 3), "ID3");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("free providers reject non-English or oversized narration", async () => {
  const providers = createFreeProductionProviders({ imageIntervalMs: 0 });
  await assert.rejects(
    providers.generateNarrationAudio({
      text: "Bonjour", language: "fr", voiceStyle: "engaging"
    }),
    { message: "INVALID_ENGLISH_NARRATION_REQUEST" }
  );
});

test("free provider synthesizes dialogue with the requested stable speaker voice", async () => {
  const directory = await mkdtemp(join(tmpdir(), "slimani-speaker-tts-test-"));
  try {
    const script = join(directory, "fake-tts.mjs");
    await writeFile(script,
      'import { writeFile } from "node:fs/promises";\n' +
      'if (process.argv.at(-1) !== "en-US-AriaNeural") process.exit(9);\n' +
      'await writeFile(process.argv[2], Buffer.from([0x49,0x44,0x33,0x04,0x00,0x00,0x00,0x00,0x00,0x00,0xff,0xfb,0x90,0x64]));\n'
    );
    const providers = createFreeProductionProviders({
      pythonExecutable: process.execPath, ttsScript: script, imageIntervalMs: 0
    });
    const audio = await providers.generateDialogueAudio({
      text: "Welcome back.", voiceId: "en-US-AriaNeural", segmentIndex: 2
    });
    assert.equal(audio.mimeType, "audio/mpeg");
    assert.equal(providers.speakerVoiceProfiles.en.woman.voiceId, "en-US-AriaNeural");
    assert.equal(providers.speakerVoiceProfiles["ar-MA"].man.voiceId, "ar-MA-JamalNeural");
    assert.equal(providers.speakerVoiceProfiles["ar-MA"].woman.voiceId, "ar-MA-MounaNeural");
    assert.equal(providers.speakerVoiceProfiles["ar-EG"].man.voiceId, "ar-EG-ShakirNeural");
    assert.equal(providers.speakerVoiceProfiles["ar-EG"].woman.voiceId, "ar-EG-SalmaNeural");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("unverified child voice environment variables are ignored", () => {
  const oldBoy = process.env.EDGE_TTS_VOICE_BOY;
  const oldGirl = process.env.EDGE_TTS_VOICE_GIRL;
  try {
    process.env.EDGE_TTS_VOICE_BOY = "en-US-ChristopherNeural";
    process.env.EDGE_TTS_VOICE_GIRL = "en-US-AriaNeural";
    const providers = createFreeProductionProviders({ imageIntervalMs: 0 });
    assert.equal(Object.values(providers.speakerVoiceProfiles).some(locale => "boy" in locale), false);
    assert.equal(Object.values(providers.speakerVoiceProfiles).some(locale => "girl" in locale), false);
  } finally {
    if (oldBoy === undefined) delete process.env.EDGE_TTS_VOICE_BOY;
    else process.env.EDGE_TTS_VOICE_BOY = oldBoy;
    if (oldGirl === undefined) delete process.env.EDGE_TTS_VOICE_GIRL;
    else process.env.EDGE_TTS_VOICE_GIRL = oldGirl;
  }
});
