import { $ } from "./api.js";

const MAX_RECORD_SECONDS = 28;

let activeAudio = null;
let lastAudio = null;
let recorder = null;
let recordTimer = null;
let recordTarget = null;

export function speakerName() {
  const s = ($("speaker").value || "ishita_enhi_companion").split("_")[0];
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function stopAudio() {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }
  $("wave").classList.remove("speaking");
}

export function resetAudioState() {
  lastAudio = null;
  $("replay").hidden = true;
}

export function replayLastAudio() {
  if (lastAudio) playAudio(lastAudio);
}

export function playAudio(b64) {
  stopAudio();
  if (!b64) return;
  lastAudio = b64;
  $("replay").hidden = false;
  activeAudio = new Audio("data:audio/wav;base64," + b64);
  activeAudio.onplay = () => $("wave").classList.add("speaking");
  activeAudio.onended = () => $("wave").classList.remove("speaking");
  activeAudio.onpause = () => $("wave").classList.remove("speaking");
  activeAudio.play().catch(() => $("wave").classList.remove("speaking"));
}

export function addMessage(role, label, text, audioB64 = null, kind = "", autoplay = true) {
  const item = document.createElement("div");
  item.className = `msg ${role} ${kind}`.trim();
  const meta = document.createElement("div");
  meta.className = "msg-meta";
  const who = document.createElement("span");
  who.textContent = label;
  meta.appendChild(who);
  if (audioB64) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Play";
    btn.onclick = () => playAudio(audioB64);
    meta.appendChild(btn);
  }
  const body = document.createElement("div");
  body.textContent = text;
  item.append(meta, body);
  $("feed").appendChild(item);
  $("feed").scrollTop = $("feed").scrollHeight;
  if (audioB64 && autoplay) playAudio(audioB64);
}

function stopRecordTimer() {
  if (recordTimer) {
    clearInterval(recordTimer);
    recordTimer = null;
  }
}

function resetRecLabels() {
  $("recReason").textContent = "Speak";
  $("recDefense").textContent = "Speak Defense";
  $("recAsk").textContent = "Mic";
  [$("recReason"), $("recDefense"), $("recAsk")].forEach(b => {
    b.classList.remove("recording");
    b.disabled = false;
  });
}

export async function toggleMic(target, { getLevel, onResult, onAskTranscript }) {
  if (recorder?.state === "recording") {
    stopRecordTimer();
    recorder.stop();
    return;
  }
  recordTarget = target;
  const map = { ask: $("recAsk"), reason: $("recReason"), defense: $("recDefense") };
  const btn = map[target];
  Object.values(map).forEach(el => { if (el !== btn) el.disabled = true; });
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const parts = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e => { if (e.data && e.data.size > 0) parts.push(e.data); };
    recorder.onstop = async () => {
      stopRecordTimer();
      stream.getTracks().forEach(t => t.stop());
      const mime = recorder.mimeType || "audio/webm";
      const blob = new Blob(parts, { type: mime });
      if (!blob.size) {
        resetRecLabels();
        return onResult("No audio captured.", "err");
      }
      btn.disabled = true;
      btn.classList.remove("recording");
      btn.textContent = "...";
      try {
        const lang = encodeURIComponent($("autoMic").checked ? "unknown" : $("lang").value);
        const levelRef = encodeURIComponent(getLevel());
        const res = await fetch(`/transcribe?lang=${lang}&level=${levelRef}`, {
          method: "POST",
          headers: { "Content-Type": mime },
          body: blob,
        });
        const r = await res.json().catch(() => ({}));
        if (!res.ok || !r.text) {
          onResult(r.error || "Could not transcribe audio.", "err");
        } else if (recordTarget === "ask") {
          $("askInput").value = r.text;
          resetRecLabels();
          await onAskTranscript(r.text, r.detected_lang || null);
          return;
        } else if (recordTarget === "defense") {
          $("defenseInput").value = r.text;
          onResult(r.detected_name ? `Detected ${r.detected_name} speech.` : "");
        } else {
          $("reason").value = r.text;
          onResult(r.detected_name ? `Detected ${r.detected_name} speech.` : "");
        }
      } catch {
        onResult("Transcription failed.", "err");
      } finally {
        resetRecLabels();
      }
    };
    let secs = 0;
    recorder.start();
    btn.classList.add("recording");
    btn.textContent = target === "ask" ? "Stop 0s" : `Stop (${secs}/${MAX_RECORD_SECONDS}s)`;
    recordTimer = setInterval(() => {
      secs++;
      btn.textContent = target === "ask" ? `Stop ${secs}s` : `Stop (${secs}/${MAX_RECORD_SECONDS}s)`;
      if (secs >= MAX_RECORD_SECONDS && recorder?.state === "recording") recorder.stop();
    }, 1000);
  } catch {
    resetRecLabels();
    onResult("Microphone unavailable.", "err");
  }
}
