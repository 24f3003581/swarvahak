// SwarVahak interactive site scripts — architecture pipeline switcher, API explorer,
// multilingual Web Speech previewer, copy buttons, mobile menu, and scroll reveal.

document.documentElement.classList.add("js-ready");

// Mobile nav drawer
const mobileToggle = document.getElementById("mobile-toggle");
const mobileDrawer = document.getElementById("mobile-drawer");
mobileToggle?.addEventListener("click", () => {
  mobileDrawer?.classList.toggle("open");
  mobileToggle.setAttribute(
    "aria-expanded",
    mobileDrawer?.classList.contains("open") ? "true" : "false"
  );
});
mobileDrawer?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => mobileDrawer.classList.remove("open"));
});

// Generic tab switcher
document.querySelectorAll("[data-tab-group]").forEach((group) => {
  const buttons = group.querySelectorAll(".tab-btn");
  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-tab");
      const containerId = group.getAttribute("data-tab-group");
      const scope = containerId ? document.getElementById(containerId) : document;
      buttons.forEach((b) => b.classList.remove("active"));
      scope?.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(target)?.classList.add("active");
    });
  });
});

// Shared Bridge API Explorer
const API_SAMPLES = {
  health: {
    title: "GET /api/health — Public bridge preflight & status",
    cmd: `curl -s http://<bridge-host>:8790/api/health | jq .`,
    resp: `{
  "ok": true,
  "telephonyProvider": "mac_continuity_continuity",
  "whatsappState": "connected",
  "hasGeminiKey": true
}`
  },
  tasks: {
    title: "POST /api/tasks — Schedule multilingual call & WhatsApp",
    cmd: `curl -X POST http://<bridge-host>:8790/api/tasks \\
  -H "Authorization: Bearer $RELAY_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "ownerName": "Rohan",
    "title": "Meeting Reminder",
    "recipients": [{"name": "Rahul", "phone": "+919876543210"}],
    "languageCode": "hi-Latn",
    "channel": "call_then_whatsapp",
    "scheduledFor": "2026-12-30T10:00:00+05:30",
    "script": "Namaste Rahul! Main Rohan ka AI call assistant bol raha hoon..."
  }'`,
    resp: `{
  "id": "b6d9f1a4-7a82-4e11-94c8-2c71f92a001e",
  "status": "scheduled",
  "discloseAI": true
}`
  },
  whisper: {
    title: "POST /api/calls/:id/whisper — Silent live mid-call steering",
    cmd: `curl -X POST http://<bridge-host>:8790/api/calls/<callId>/whisper \\
  -H "Authorization: Bearer $RELAY_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"instruction": "Mention 6:15pm works too if he is stuck in traffic"}'`,
    resp: `{
  "ok": true,
  "injectedLive": true
}`
  },
  monitor: {
    title: "WS /ws/monitor?token=<RELAY_API_KEY> — Realtime transcript stream",
    cmd: `wscat -c "ws://<bridge-host>:8790/ws/monitor?token=$RELAY_API_KEY"`,
    resp: `{
  "type": "transcript",
  "payload": {
    "callId": "f2a4c91e-...",
    "entry": {
      "speaker": "recipient",
      "text": "Yes, I'll reach Starbucks by 6:10pm."
    }
  },
  "timestamp": "2026-12-30T04:30:18.421Z"
}`
  }
};

const apiTitle = document.getElementById("api-title");
const apiCmd = document.getElementById("api-cmd");
const apiResp = document.getElementById("api-resp");
document.querySelectorAll(".api-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.getAttribute("data-api");
    const sample = API_SAMPLES[key];
    if (!sample) return;
    document.querySelectorAll(".api-item").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    if (apiTitle) apiTitle.textContent = sample.title;
    if (apiCmd) apiCmd.textContent = sample.cmd;
    if (apiResp) apiResp.textContent = sample.resp;
  });
});

// 1-click Copy helper for code blocks & checksums
document.querySelectorAll("[data-copy-target], [data-copy-text]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const targetId = btn.getAttribute("data-copy-target");
    const text = targetId
      ? document.getElementById(targetId)?.textContent?.trim() || ""
      : btn.getAttribute("data-copy-text") || "";
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      const original = btn.textContent;
      btn.textContent = "Copied ✓";
      btn.classList.add("copied");
      setTimeout(() => {
        btn.textContent = original;
        btn.classList.remove("copied");
      }, 1600);
    } catch {
      btn.textContent = "Press Ctrl/Cmd+C";
    }
  });
});

// Interactive Multilingual Call Script Lab (Always-On AI Disclosure!)
const SCRIPTS = {
  "en-IN": (name, msg) =>
    `Hello! I am ${name}'s AI call assistant. I wanted to inform you that ${name} has requested: ${msg}. Please let me know your response.`,
  "hi-IN": (name, msg) =>
    `नमस्ते! मैं ${name} का AI कॉल असिस्टेंट बोल रहा हूँ। ${name} ने आपको संदेश देने को कहा है कि: ${msg}। कृपया अपना जवाब बताएं।`,
  "hi-Latn": (name, msg) =>
    `Namaste! Main ${name} ka AI call assistant bol raha hoon. ${name} ne aapko batane ko kaha hai: ${msg}. Please apna response bataiye.`,
  "ta-IN": (name, msg) =>
    `வணக்கம்! நான் ${name} அவர்களின் AI அழைப்பு உதவியாளர் பேசுகிறேன். அவர் தெரிவிக்கச் சொன்ன தகவல்: ${msg}. தயவுசெய்து உங்கள் பதிலைச் சொல்லுங்கள்.`,
  "te-IN": (name, msg) =>
    `నమస్కారం! నేను ${name} యొక్క AI కాల్ అసిస్టెంట్ మాట్లాడుతున్నాను. వారు తెలియజేయమన్న విషయం: ${msg}. దయచేసి మీ సమాధానం చెప్పండి.`,
  "es-ES": (name, msg) =>
    `¡Hola! Soy el asistente de llamadas de IA de ${name}. Me pidió informarte: ${msg}. Por favor dime tu respuesta.`
};

const nameInput = document.getElementById("demo-name");
const msgInput = document.getElementById("demo-msg");
const langSelect = document.getElementById("demo-lang");
const voiceSelect = document.getElementById("demo-voice");
const outputBox = document.getElementById("demo-output");
const speakBtn = document.getElementById("demo-speak");
const stopBtn = document.getElementById("demo-stop");
const eqBars = document.getElementById("demo-eq");

function buildScript() {
  const name = (nameInput?.value || "").trim() || "Rohan";
  const lang = langSelect?.value || "en-IN";
  const msg = (msgInput?.value || "").trim() || "come to Starbucks at 6pm onwards for a meeting";
  const text = (SCRIPTS[lang] || SCRIPTS["en-IN"])(name, msg);
  if (outputBox) outputBox.textContent = text;
  return { lang, text };
}

// Keep "AI" crisp visually, while normalizing pronunciation for local browser TTS
// (prevents macOS compact voices from slurring "Rohan's AI" into "Rohan's HI").
function toSpeechText(text, lang) {
  let out = text
    .replace(/\b(\d{1,2})\s*pm\b/gi, "$1 PM")
    .replace(/\b(\d{1,2})\s*am\b/gi, "$1 AM");
  if (lang === "hi-IN") {
    out = out.replace(/\bAI\b/g, "ए आई");
  } else if (lang === "es-ES") {
    out = out.replace(/\bIA\b/g, "I. A.");
  } else {
    // Small pause before A.I. avoids sibilant "'s" blending into "HI"
    out = out.replace(/'s\s+AI\b/g, "'s, A. I.").replace(/\bAI\b/g, "A. I.");
  }
  return out;
}

const NOVELTY_VOICES = /albert|bad news|bahh|bells|boing|bubbles|cellos|eddy|flo|fred|good news|grandma|grandpa|jester|junior|kathy|organ|ralph|reed|rocko|sandy|shelley|superstar|trinoids|whisper|wobble|zarvox/i;

function scoreVoice(v, targetLang) {
  const vLang = (v.lang || "").toLowerCase();
  const tLang = targetLang.toLowerCase();
  const tBase = tLang.slice(0, 2);
  let score = 0;

  if (NOVELTY_VOICES.test(v.name)) score -= 200;
  if (vLang === tLang) score += 60;
  else if (vLang.startsWith(tBase)) score += 35;
  else if (tBase === "en" && vLang.startsWith("en")) score += 28;
  else score -= 80;

  // Strongly prefer neural / natural / enhanced / Google voices over compact legacy voices
  if (/natural|neural|online/i.test(v.name)) score += 120;
  if (/google/i.test(v.name)) score += 85;
  if (/siri|premium|enhanced|studio/i.test(v.name)) score += 80;
  if (/neerja|prabhat|tara|isha|samantha|karen|moira|tessa|daniel|serena/i.test(v.name)) score += 25;
  // macOS compact en-IN voices ("Aman", "Rishi") tend to sound robotic & slur "AI"
  if (/^(aman|rishi)\b/i.test(v.name) && !/enhanced|premium|siri/i.test(v.name)) score -= 45;
  if (!v.localService) score += 12;
  return score;
}

function getRankedVoices(lang) {
  if (!("speechSynthesis" in window)) return [];
  const targetLang = lang === "hi-Latn" ? "en-IN" : lang;
  const voices = window.speechSynthesis.getVoices();
  return [...voices]
    .filter((v) => !NOVELTY_VOICES.test(v.name))
    .map((v) => ({ v, s: scoreVoice(v, targetLang) }))
    .sort((a, b) => b.s - a.s);
}

function populateVoices() {
  if (!voiceSelect || !("speechSynthesis" in window)) return;
  const prev = voiceSelect.value;
  const { lang } = buildScript();
  const ranked = getRankedVoices(lang);
  const top = ranked.filter((x) => x.s > -20).slice(0, 14);
  voiceSelect.innerHTML = "";
  const autoOpt = document.createElement("option");
  autoOpt.value = "";
  autoOpt.textContent = top.length
    ? `Auto — ${top[0].v.name} (${top[0].v.lang})`
    : "Auto (system default)";
  voiceSelect.appendChild(autoOpt);
  for (const { v } of top) {
    const opt = document.createElement("option");
    opt.value = v.name;
    opt.textContent = `${v.name} (${v.lang})`;
    voiceSelect.appendChild(opt);
  }
  if (prev && [...voiceSelect.options].some((o) => o.value === prev)) {
    voiceSelect.value = prev;
  }
}

nameInput?.addEventListener("input", buildScript);
msgInput?.addEventListener("input", buildScript);
langSelect?.addEventListener("change", () => {
  buildScript();
  populateVoices();
});
if ("speechSynthesis" in window) {
  populateVoices();
  window.speechSynthesis.addEventListener?.("voiceschanged", populateVoices);
}
if (outputBox) buildScript();

speakBtn?.addEventListener("click", () => {
  if (!("speechSynthesis" in window)) {
    alert("Your browser does not support Web Speech synthesis.");
    return;
  }
  window.speechSynthesis.cancel();
  const { lang, text } = buildScript();
  const spoken = toSpeechText(text, lang);
  const utt = new SpeechSynthesisUtterance(spoken);
  utt.lang = lang === "hi-Latn" ? "en-IN" : lang;
  const chosenName = voiceSelect?.value || "";
  const voices = window.speechSynthesis.getVoices();
  const ranked = getRankedVoices(lang);
  const match =
    (chosenName && voices.find((v) => v.name === chosenName)) ||
    ranked[0]?.v ||
    voices.find((v) => v.lang.toLowerCase() === utt.lang.toLowerCase());
  if (match) {
    utt.voice = match;
    utt.lang = match.lang || utt.lang;
  }
  utt.rate = 0.94;
  utt.pitch = 1.0;
  utt.onstart = () => eqBars?.classList.add("playing");
  utt.onend = () => eqBars?.classList.remove("playing");
  utt.onerror = () => eqBars?.classList.remove("playing");
  window.speechSynthesis.speak(utt);
});

stopBtn?.addEventListener("click", () => {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  eqBars?.classList.remove("playing");
});

// Privacy-first lite YouTube facades (zero cookies/scripts until user clicks Play)
document.querySelectorAll(".yt-lite[data-yt-id]").forEach((card) => {
  const activate = () => {
    if (card.querySelector("iframe")) return;
    const id = card.getAttribute("data-yt-id");
    const title = card.getAttribute("data-yt-title") || "SwarVahak Video";
    const iframe = document.createElement("iframe");
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&modestbranding=1`;
    iframe.title = title;
    iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    iframe.allowFullscreen = true;
    card.innerHTML = "";
    card.appendChild(iframe);
  };
  card.addEventListener("click", activate);
});

// Subtle scroll reveal
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add("in-view");
          io.unobserve(e.target);
        }
      });
    },
    { threshold: 0.08 }
  );
  document.querySelectorAll(".reveal").forEach((el) => io.observe(el));
} else {
  document.querySelectorAll(".reveal").forEach((el) => el.classList.add("in-view"));
}
