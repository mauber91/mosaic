const SpeechEngine = window.SpeechRecognition || window.webkitSpeechRecognition;
type SpeechSession = {
  recognition: SpeechRecognition;
  hold: string | number;
  restart: number;
  prefix: string;
  draft: string;
  revision: number;
  finalText: string;
  stopping: boolean;
};
let speechSession: SpeechSession = null;
if (SpeechEngine) {
  $("speak").hidden = false;
  $("voiceOptions").hidden = false;
  try {
    $("voiceSubmit").checked = localStorage.mosaicVoiceSubmit !== "off";
  } catch {}
  $("voiceSubmit").onchange = () => {
    try {
      localStorage.mosaicVoiceSubmit = $("voiceSubmit").checked ? "on" : "off";
    } catch {}
  };
  const button = $("speak");
  button.oncontextmenu = (e) => e.preventDefault();
  button.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary || speechSession || controller) return;
    button.setPointerCapture(e.pointerId);
    startSpeech(e.pointerId);
  };
  button.onpointerup = (e) => releaseSpeech(e.pointerId);
  button.onpointercancel = button.onlostpointercapture = (e) =>
    cancelSpeech(e.pointerId);
  button.onkeydown = (e) => {
    if (![" ", "Enter"].includes(e.key)) return;
    e.preventDefault();
    if (!e.repeat && !speechSession && !controller) startSpeech(e.key);
  };
  button.onkeyup = (e) => releaseSpeech(e.key);
  button.onblur = () => {
    if (typeof speechSession?.hold === "string") cancelSpeech();
  };
  window.addEventListener("pagehide", () => cancelSpeech());
  window.addEventListener("blur", () => cancelSpeech());
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancelSpeech();
  });
}

function cancelSpeech(hold?: string | number) {
  const session = speechSession;
  if (
    !session ||
    session.stopping ||
    (hold !== undefined && session.hold !== hold)
  )
    return;
  finishSpeech(session, "Voice input cancelled.");
  session.recognition.abort();
}

function finishSpeech(session: SpeechSession, error?: string) {
  if (speechSession !== session) return;
  speechSession = null;
  clearTimeout(session.restart);
  const prompt = $("promptBox");
  const transcript = session.finalText;
  prompt.readOnly = false;
  $("speak").setAttribute("aria-pressed", "false");
  $("speak").textContent = "Hold to speak";
  $("send").disabled = false;
  if (error || !transcript || transcript.length > prompt.maxLength) {
    prompt.value = session.draft;
    $("voiceStatus").textContent =
      error ||
      (transcript
        ? "The spoken prompt is too long. Try a shorter request."
        : "No speech was recognized. Try again.");
    return;
  }
  prompt.value = transcript;
  const send =
    $("voiceSubmit").checked &&
    session.revision === revision &&
    !$("edit").open;
  $("voiceStatus").textContent = send ? "" : "Transcript ready to review.";
  if (send) $("ask").requestSubmit();
  else prompt.focus();
}

function releaseSpeech(hold: string | number) {
  const session = speechSession;
  if (!session || session.stopping || session.hold !== hold) return;
  session.stopping = true;
  $("speak").textContent = "Finishing…";
  $("voiceStatus").textContent = "Finishing transcription…";
  if (session.restart) return finishSpeech(session);
  try {
    session.recognition.stop();
  } catch {
    finishSpeech(session, "Voice input stopped. Try again.");
  }
}

function startSpeech(hold: string | number) {
  const prompt = $("promptBox");
  const recognition = new SpeechEngine();
  const session = {
    restart: 0,
    recognition,
    hold,
    prefix: "",
    draft: prompt.value,
    revision,
    finalText: "",
    stopping: false,
  };
  speechSession = session;
  recognition.lang =
    navigator.language || document.documentElement.lang || "en-US";
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.onstart = () => {
    if (speechSession === session && !session.stopping)
      $("voiceStatus").textContent = "Listening…";
  };
  recognition.onresult = (event) => {
    if (speechSession !== session) return;
    const final = [],
      interim = [];
    for (const result of Array.from(event.results)) {
      (result.isFinal ? final : interim).push(result[0].transcript);
    }
    session.finalText = [session.prefix, ...final].join(" ").trim();
    const preview = [session.finalText, ...interim].join(" ").trim();
    if (preview) prompt.value = preview.slice(0, prompt.maxLength);
  };
  recognition.onerror = (event) => {
    if (event.error === "no-speech") return; // onend resumes while held
    const messages = {
      "not-allowed":
        "Microphone access was blocked. Allow it in your browser’s site controls and try again.",
      "service-not-allowed":
        "Your browser’s speech recognition service is unavailable.",
      "audio-capture": "Your browser couldn’t access a microphone.",
      "no-speech": "No speech was detected. Try again.",
      network: "Your browser couldn’t reach the speech recognition service.",
      "language-not-supported":
        "Speech recognition isn’t available for your browser language.",
      aborted: "Voice input stopped.",
    };
    finishSpeech(
      session,
      messages[event.error] || "Speech recognition failed. Try again.",
    );
  };
  recognition.onend = () => {
    if (speechSession !== session || session.restart) return;
    if (session.stopping) return finishSpeech(session);
    // Some browsers end a continuous session during a pause.
    session.prefix = session.finalText;
    session.restart = setTimeout(() => {
      session.restart = null;
      if (speechSession !== session || session.stopping) return;
      try {
        recognition.start();
      } catch {
        finishSpeech(session, "Couldn’t resume the microphone. Try again.");
      }
    }, 200);
  };
  prompt.readOnly = true;
  $("send").disabled = true;
  $("speak").setAttribute("aria-pressed", "true");
  $("speak").textContent = "Listening…";
  $("voiceStatus").textContent = "Starting microphone…";
  try {
    recognition.start();
  } catch {
    finishSpeech(session, "Couldn’t start the microphone. Try again.");
  }
}
