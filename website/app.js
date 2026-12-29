// SwarVahak interactive architecture tabs + free Web Speech multilingual call script previewer

const SCRIPTS = {
  "en-IN": (msg) =>
    `Hello! I am Ankit Gupta's AI call assistant. I wanted to inform you that Ankit Gupta has requested: ${msg}. Please let me know your response.`,
  "hi-IN": (msg) =>
    `नमस्ते! मैं अंकित गुप्ता का AI कॉल असिस्टेंट बोल रहा हूँ। अंकित ने आपको संदेश देने को कहा है कि: ${msg}। कृपया अपना जवाब बताएं।`,
  "hi-Latn": (msg) =>
    `Namaste! Main Ankit Gupta ka AI call assistant bol raha hoon. Ankit ne aapko batane ko kaha hai: ${msg}. Please apna response bataiye.`,
  "ta-IN": (msg) =>
    `வணக்கம்! நான் அங்கித் குப்தாவின் AI அழைப்பு உதவியாளர் பேசுகிறேன். அவர் தெரிவிக்கச் சொன்ன தகவல்: ${msg}. தயவுசெய்து உங்கள் பதிலைச் சொல்லுங்கள்.`,
  "es-ES": (msg) =>
    `¡Hola! Soy el asistente de llamadas de IA de Ankit Gupta. Me pidió informarte: ${msg}. Por favor dime tu respuesta.`
};

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.getAttribute("data-tab");
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(target)?.classList.add("active");
  });
});

const langSelect = document.getElementById("demo-lang");
const msgInput = document.getElementById("demo-msg");
const outputBox = document.getElementById("demo-output");
const speakBtn = document.getElementById("demo-speak");
const stopBtn = document.getElementById("demo-stop");

function buildScript() {
  const lang = langSelect?.value || "en-IN";
  const msg = (msgInput?.value || "").trim() || "come to Starbucks at 6pm onwards for a meeting";
  const text = (SCRIPTS[lang] || SCRIPTS["en-IN"])(msg);
  if (outputBox) outputBox.textContent = text;
  return { lang, text };
}

langSelect?.addEventListener("change", buildScript);
msgInput?.addEventListener("input", buildScript);
if (outputBox) buildScript();

speakBtn?.addEventListener("click", () => {
  if (!("speechSynthesis" in window)) {
    alert("Your browser does not support Web Speech synthesis.");
    return;
  }
  window.speechSynthesis.cancel();
  const { lang, text } = buildScript();
  const utt = new SpeechSynthesisUtterance(text);
  utt.lang = lang === "hi-Latn" ? "en-IN" : lang;
  const voices = window.speechSynthesis.getVoices();
  const match = voices.find((v) => v.lang.toLowerCase() === utt.lang.toLowerCase()) ||
                voices.find((v) => v.lang.toLowerCase().startsWith(utt.lang.slice(0, 2).toLowerCase()));
  if (match) utt.voice = match;
  utt.rate = 0.96;
  window.speechSynthesis.speak(utt);
});

stopBtn?.addEventListener("click", () => {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
});
