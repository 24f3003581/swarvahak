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
const recipientInput = document.getElementById("demo-recipient");
const msgInput = document.getElementById("demo-msg");
const langSelect = document.getElementById("demo-lang");
const voiceSelect = document.getElementById("demo-voice");
const outputBox = document.getElementById("demo-output");
const speakBtn = document.getElementById("demo-speak");
const stopBtn = document.getElementById("demo-stop");
const eqBars = document.getElementById("demo-eq");

// One-click real-world trial scenarios (hooks first-time visitors immediately)
const SCENARIOS = {
  meeting: {
    name: "Rohan",
    recipient: "Rahul",
    lang: "en-IN",
    msg: "come to Starbucks at 6pm onwards for a meeting",
    replies: [
      "Sure, I'll reach by 6:10 PM!",
      "Can we move it to 7 PM instead?",
      "In a meeting — WhatsApp me the location."
    ]
  },
  doctor: {
    name: "Priya",
    recipient: "City Clinic",
    lang: "en-IN",
    msg: "reschedule today's 4pm appointment to tomorrow 11am",
    replies: [
      "Tomorrow 11:30 AM is open, shall I book it?",
      "Okay, noted for tomorrow at 11 AM.",
      "Please send the patient name on WhatsApp."
    ]
  },
  delivery: {
    name: "Arjun",
    recipient: "Courier Partner",
    lang: "hi-Latn",
    msg: "gate code 4821 hai, parcel reception desk pe rakh dena",
    replies: [
      "Theek hai bhaiya, reception pe rakh dunga.",
      "5 minute mein pahunch raha hoon, gate lock hai.",
      "OTP WhatsApp kar dijiye please."
    ]
  },
  family: {
    name: "Ananya",
    recipient: "Maa",
    lang: "hi-IN",
    msg: "मैं ड्राइव कर रही हूँ, 20 मिनट में घर पहुँचूँगी",
    replies: [
      "ठीक है बेटा, आराम से आना।",
      "आते वक्त दूध ले आना।",
      "पहुँचकर WhatsApp कर देना।"
    ]
  }
};

let activeScenario = "meeting";
let lastWhisper = "";
let trialTimerInt = null;
let trialTimers = [];
let trialSeconds = 0;

function buildScript() {
  const name = (nameInput?.value || "").trim() || "Rohan";
  const lang = langSelect?.value || "en-IN";
  const msg = (msgInput?.value || "").trim() || "come to Starbucks at 6pm onwards for a meeting";
  const text = (SCRIPTS[lang] || SCRIPTS["en-IN"])(name, msg);
  if (outputBox) outputBox.textContent = text;
  const callerEl = document.getElementById("trial-caller");
  if (callerEl) {
    const rec = (recipientInput?.value || "").trim() || "Rahul";
    callerEl.textContent = `${rec} · Simulated SIM Call`;
  }
  return { lang, text, name, msg };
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

  if (/natural|neural|online/i.test(v.name)) score += 120;
  if (/google/i.test(v.name)) score += 85;
  if (/siri|premium|enhanced|studio/i.test(v.name)) score += 80;
  if (/neerja|prabhat|tara|isha|samantha|karen|moira|tessa|daniel|serena/i.test(v.name)) score += 25;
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

function speakLine(text, lang, onEnd) {
  if (!("speechSynthesis" in window)) {
    onEnd?.();
    return;
  }
  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(toSpeechText(text, lang));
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
  utt.onend = () => { eqBars?.classList.remove("playing"); onEnd?.(); };
  utt.onerror = () => { eqBars?.classList.remove("playing"); onEnd?.(); };
  window.speechSynthesis.speak(utt);
}

// Scenario chip switcher
document.querySelectorAll(".scenario-chip[data-scenario]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.getAttribute("data-scenario");
    const sc = SCENARIOS[key];
    if (!sc) return;
    activeScenario = key;
    document.querySelectorAll(".scenario-chip").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    if (nameInput) nameInput.value = sc.name;
    if (recipientInput) recipientInput.value = sc.recipient;
    if (langSelect) langSelect.value = sc.lang;
    if (msgInput) msgInput.value = sc.msg;
    buildScript();
    populateVoices();
    resetTrial();
  });
});

nameInput?.addEventListener("input", buildScript);
recipientInput?.addEventListener("input", buildScript);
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

// Live Interactive Trial Session Controller
const trialLog = document.getElementById("trial-log");
const trialStatus = document.getElementById("trial-status");
const trialTimer = document.getElementById("trial-timer");
const trialReplies = document.getElementById("trial-replies");
const replyChips = document.getElementById("reply-chips");
const replyForm = document.getElementById("reply-form");
const replyCustom = document.getElementById("reply-custom");
const whisperForm = document.getElementById("whisper-form");
const whisperInput = document.getElementById("whisper-input");
const trialSummary = document.getElementById("trial-summary");
const summaryBody = document.getElementById("summary-body");
const trialWaLink = document.getElementById("trial-wa-link");
const trialStartBtn = document.getElementById("trial-start");
const trialResetBtn = document.getElementById("trial-reset");

function setStage(idx) {
  document.querySelectorAll(".ts-step").forEach((el) => {
    const s = Number(el.getAttribute("data-stage"));
    el.classList.toggle("done", s < idx);
    el.classList.toggle("active", s === idx);
  });
}

function addBubble(kind, label, text) {
  if (!trialLog) return;
  const div = document.createElement("div");
  div.className = `t-bubble ${kind}`;
  if (label) {
    const strong = document.createElement("strong");
    strong.textContent = label;
    div.appendChild(strong);
  }
  const span = document.createElement("span");
  span.textContent = text;
  div.appendChild(span);
  trialLog.appendChild(div);
  trialLog.scrollTop = trialLog.scrollHeight;
}

function clearTrialTimers() {
  trialTimers.forEach((id) => clearTimeout(id));
  trialTimers = [];
  if (trialTimerInt) { clearInterval(trialTimerInt); trialTimerInt = null; }
}

function fmtSec(s) {
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function resetTrial() {
  clearTrialTimers();
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  eqBars?.classList.remove("playing");
  lastWhisper = "";
  trialSeconds = 0;
  if (trialTimer) trialTimer.textContent = "00:00";
  if (trialStatus) trialStatus.textContent = "Ready — press “Start Simulated Call”";
  setStage(0);
  if (trialReplies) trialReplies.hidden = true;
  if (trialSummary) trialSummary.hidden = true;
  if (trialLog) {
    trialLog.innerHTML = `<div class="t-bubble t-sys">Simulated browser demo — no real call is placed. Reply as the recipient or whisper a live update to the AI.</div>`;
  }
}

function craftFollowUp(callerText, name, rec, lang) {
  const whisperNote = lastWhisper ? ` Also noted: ${lastWhisper}.` : "";
  if (lang === "hi-IN") {
    return `धन्यवाद ${rec}! मैंने नोट कर लिया है: "${callerText}"। मैं ${name} को अभी बता दूँगा।${whisperNote}`;
  }
  if (lang === "hi-Latn") {
    return `Thank you ${rec}! Maine note kar liya: "${callerText}". Main ${name} ko abhi notify kar dunga.${whisperNote}`;
  }
  return `Thanks ${rec}! I've noted "${callerText}" and will update ${name} right away.${whisperNote} Have a great day!`;
}

function handleCallerReply(replyText) {
  const clean = replyText.trim();
  if (!clean) return;
  const { lang, name, msg } = buildScript();
  const rec = (recipientInput?.value || "").trim() || "Rahul";
  if (trialReplies) trialReplies.hidden = true;
  addBubble("t-caller", `${rec} · Cellular Audio`, clean);
  if (trialStatus) trialStatus.textContent = "AI composing response…";

  trialTimers.push(setTimeout(() => {
    const reply = craftFollowUp(clean, name, rec, lang);
    addBubble("t-ai", "SwarVahak AI", reply);
    if (trialStatus) trialStatus.textContent = "AI wrapping up call…";
    speakLine(reply, lang, () => {
      clearTrialTimers();
      setStage(3);
      if (trialStatus) trialStatus.textContent = "Call completed · Summary ready";
      const waText = `Hi ${rec} (this is ${name}'s AI assistant). Confirming our quick call about "${msg}". Noted response: "${clean}".${lastWhisper ? " Update: " + lastWhisper + "." : ""}`;
      if (summaryBody) {
        summaryBody.textContent = `${rec} replied: "${clean}".${lastWhisper ? ` Whisper applied: "${lastWhisper}".` : ""} Ready to follow up on WhatsApp or review in the app.`;
      }
      if (trialWaLink) {
        trialWaLink.href = `https://wa.me/?text=${encodeURIComponent(waText)}`;
      }
      if (trialSummary) trialSummary.hidden = false;
    });
  }, 500));
}

trialStartBtn?.addEventListener("click", () => {
  resetTrial();
  const { lang, text, name } = buildScript();
  const rec = (recipientInput?.value || "").trim() || "Rahul";
  setStage(0);
  if (trialStatus) trialStatus.textContent = `Dialing ${rec} via your own SIM (simulated)…`;
  addBubble("t-sys", "", `Dialing ${rec} · ₹0 Twilio · Always-On AI Disclosure locked ON`);

  trialTimers.push(setTimeout(() => {
    setStage(1);
    if (trialStatus) trialStatus.textContent = "Ringing…";
    addBubble("t-sys", "", "Ringing… (recipient picks up)");
  }, 900));

  trialTimers.push(setTimeout(() => {
    setStage(2);
    if (trialStatus) trialStatus.textContent = "Connected · Live AI speaking";
    trialTimerInt = setInterval(() => {
      trialSeconds += 1;
      if (trialTimer) trialTimer.textContent = fmtSec(trialSeconds);
    }, 1000);
    addBubble("t-ai", "SwarVahak AI · Disclosure ON", text);
    speakLine(text, lang);

    // Populate interactive quick replies right away so user can engage fast
    const sc = SCENARIOS[activeScenario] || SCENARIOS.meeting;
    if (replyChips) {
      replyChips.innerHTML = "";
      sc.replies.forEach((r) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "reply-chip";
        b.textContent = r;
        b.addEventListener("click", () => handleCallerReply(r));
        replyChips.appendChild(b);
      });
    }
    if (trialReplies) trialReplies.hidden = false;
    if (trialStatus) trialStatus.textContent = `Connected · Waiting for ${rec}'s reply (or Whisper)`;
  }, 1900));
});

replyForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!replyCustom?.value.trim()) return;
  const val = replyCustom.value.trim();
  replyCustom.value = "";
  handleCallerReply(val);
});

whisperForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  const note = (whisperInput?.value || "").trim();
  if (!note) return;
  lastWhisper = note;
  whisperInput.value = "";
  addBubble("t-whisper", "Silent Whisper (Recipient can't hear)", `Queued live steering for AI: "${note}"`);
});

trialResetBtn?.addEventListener("click", resetTrial);

speakBtn?.addEventListener("click", () => {
  const { lang, text } = buildScript();
  speakLine(text, lang);
});

stopBtn?.addEventListener("click", () => {
  clearTrialTimers();
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  eqBars?.classList.remove("playing");
  if (trialStatus) trialStatus.textContent = "Stopped";
});

// Early-access pricing selector (no fake checkout — copies reservation note cleanly)
const planNameEl = document.getElementById("plan-selected-name");
const planPriceEl = document.getElementById("plan-selected-price");
const planNoteEl = document.getElementById("plan-selected-note");
const planCopyBtn = document.getElementById("plan-copy-btn");
let selectedPlan = { name: "Managed WhatsApp Relay", price: "₹199/mo" };

document.querySelectorAll(".qp-btn[data-plan-name]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".qp-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    selectedPlan = {
      name: btn.getAttribute("data-plan-name") || "Managed WhatsApp Relay",
      price: btn.getAttribute("data-plan-price") || "₹199/mo"
    };
    if (planNameEl) planNameEl.textContent = selectedPlan.name;
    if (planPriceEl) planPriceEl.textContent = selectedPlan.price;
    if (planNoteEl) planNoteEl.textContent = btn.getAttribute("data-plan-note") || "";
  });
});

planCopyBtn?.addEventListener("click", async () => {
  const msg = `Hi @SwarVahak — interested in early access for: ${selectedPlan.name} (${selectedPlan.price}). My device/OS: `;
  try {
    await navigator.clipboard.writeText(msg);
    const orig = planCopyBtn.textContent;
    planCopyBtn.textContent = "Copied Request ✓";
    setTimeout(() => { planCopyBtn.textContent = orig; }, 1800);
  } catch {
    planCopyBtn.textContent = "Copy manually";
  }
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
