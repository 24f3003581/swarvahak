import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  linearToMuLawSample,
  muLawToLinearSample,
  twilioMuLawB64ToGeminiPcm16B64,
  geminiPcm24kB64ToTwilioMuLawB64,
  resamplePcm16
} from "../src/audio.js";
import { escapeXml, mapTwilioLanguage } from "../src/telephony/types.js";
import { loadConfig } from "../src/config.js";
import { createRelayApp } from "../src/server.js";

test("mu-law codec roundtrips speech-range PCM samples accurately", () => {
  const inputs = [-16000, -4000, -500, 0, 500, 4000, 16000];
  for (const s of inputs) {
    const encoded = linearToMuLawSample(s);
    const decoded = muLawToLinearSample(encoded);
    assert.ok(Math.abs(decoded - s) <= 600, `sample ${s} decoded to ${decoded}`);
  }
});

test("resampler and base64 bridge helpers preserve expected lengths", () => {
  const pcm8k = new Int16Array(160); // 20ms at 8kHz
  for (let i = 0; i < pcm8k.length; i++) pcm8k[i] = Math.round(Math.sin(i / 6) * 8000);
  const up = resamplePcm16(pcm8k, 8000, 16000);
  assert.equal(up.length, 320);

  const muLaw = Buffer.alloc(160, 0xff);
  const geminiB64 = twilioMuLawB64ToGeminiPcm16B64(muLaw.toString("base64"));
  assert.equal(Buffer.from(geminiB64, "base64").length, 320 * 2);

  const pcm24k = new Int16Array(480); // 20ms at 24kHz
  const twilioB64 = geminiPcm24kB64ToTwilioMuLawB64(
    Buffer.from(pcm24k.buffer).toString("base64")
  );
  assert.equal(Buffer.from(twilioB64, "base64").length, 160);
});

test("TwiML XML escaping and Hinglish language mapping work", () => {
  assert.equal(escapeXml(`Hi <Ankit> & "Rahul"'s`), "Hi &lt;Ankit&gt; &amp; &quot;Rahul&quot;&apos;s");
  assert.equal(mapTwilioLanguage("hi-Latn"), "hi-IN");
  assert.equal(mapTwilioLanguage("ta-IN"), "ta-IN");
});

test("Cloud Relay API enforces Bearer auth, runs scheduler, simulates call with Whisper, and updates Away rules", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mitra-relay-test-"));
  const config = loadConfig({
    port: 0,
    dataDir: tmpDir,
    relayApiKey: "test-secret-token",
    telephonyProvider: "simulator",
    geminiApiKey: ""
  });

  const relay = createRelayApp(config);
  const port = await relay.start();
  const base = `http://127.0.0.1:${port}`;
  const auth = {
    Authorization: "Bearer test-secret-token",
    "Content-Type": "application/json"
  };

  try {
    // Public health check
    const health = await fetch(`${base}/api/health`).then((r) => r.json() as Promise<any>);
    assert.equal(health.ok, true);
    assert.equal(health.telephonyProvider, "simulator");

    // Unauthorized access blocked
    const unauth = await fetch(`${base}/api/tasks`);
    assert.equal(unauth.status, 401);

    // Schedule due task
    const created = await fetch(`${base}/api/tasks`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        ownerName: "Ankit Gupta",
        title: "Starbucks Meeting",
        instruction: "Tell Rahul to come to Starbucks at 6pm",
        script: "I am Ankit Gupta's AI call assistant. Please come to Starbucks at 6pm onwards.",
        whatsappMessage: "Hi Rahul, please join at Starbucks at 6pm!",
        recipients: [{ name: "Rahul", phone: "+919876543210" }],
        languageCode: "en-IN",
        channel: "call_then_whatsapp",
        scheduledFor: new Date(Date.now() - 5000).toISOString()
      })
    }).then((r) => r.json() as Promise<any>);
    assert.ok(created.id);

    // Execute scheduler tick directly
    const processed = await relay.scheduler.tick(new Date());
    assert.equal(processed, 1);

    // Verify call session created by scheduler
    const callsRes = await fetch(`${base}/api/calls`, { headers: auth }).then((r) => r.json() as Promise<any>);
    assert.equal(callsRes.calls.length, 1);
    const callId = callsRes.calls[0].id as string;
    assert.equal(callsRes.calls[0].transcript[0].speaker, "assistant");

    // Inject silent whisper and simulate recipient response
    const whisperRes = await fetch(`${base}/api/calls/${callId}/whisper`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ instruction: "Mention 6:15pm is fine too" })
    }).then((r) => r.json() as Promise<any>);
    assert.equal(whisperRes.ok, true);

    const simRes = await fetch(`${base}/api/calls/${callId}/simulate-reply`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ text: "I might be 15 minutes late." })
    }).then((r) => r.json() as Promise<any>);
    assert.match(simRes.reply, /6:15pm/i);

    // End call & capture summary
    const ended = await fetch(`${base}/api/calls/${callId}/end`, {
      method: "POST",
      headers: auth
    }).then((r) => r.json() as Promise<any>);
    assert.equal(ended.status, "completed");
    assert.ok(ended.summary.length > 0);

    // Update WhatsApp Away mode settings
    const away = await fetch(`${base}/api/whatsapp/away`, {
      method: "PUT",
      headers: auth,
      body: JSON.stringify({
        enabled: true,
        customStatus: "In a meeting until 7pm",
        allowedNumbers: ["+919876543210"]
      })
    }).then((r) => r.json() as Promise<any>);
    assert.equal(away.enabled, true);
    assert.deepEqual(away.allowedNumbers, ["+919876543210"]);

    // Verify Twilio TwiML answer webhook returns valid XML
    const twiml = await fetch(`${base}/webhooks/twilio/answer?callId=${encodeURIComponent(callId)}`, {
      method: "POST"
    }).then((r) => r.text());
    assert.match(twiml, /<Response>/);
    assert.match(twiml, /Ankit Gupta&apos;s AI call assistant/);
  } finally {
    await relay.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
