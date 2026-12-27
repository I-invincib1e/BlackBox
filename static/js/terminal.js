import { $ } from "./api.js";

export function fmtTime(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export function renderLinesInto(container, text, kind) {
  container.replaceChildren();
  String(text || "").split("\n").forEach((line, idx) => {
    const row = document.createElement("div");
    row.className = "line-row";
    row.style.animationDelay = `${Math.min(idx * 22, 220)}ms`;
    const num = document.createElement("span");
    num.className = "line-num";
    num.textContent = String(idx + 1).padStart(2, "0");
    const span = document.createElement("span");
    span.className = "line-txt";
    if (line.startsWith("$ ")) span.classList.add("cmd");
    else if (kind === "logs" || kind === "shell") {
      if (line.includes("ERROR") || line.includes("FATAL") || line.includes("503") || line.includes("CRIT")) span.classList.add("err");
      else if (line.includes("WARN")) span.classList.add("warn");
      else if (line.includes("INFO") || line.includes("200")) span.classList.add("info");
    }
    span.textContent = line;
    row.append(num, span);
    container.appendChild(row);
  });
  container.scrollTop = container.scrollHeight;
}

export function shellText(shellLog) {
  return shellLog.map(item => `$ ${item.command}\n${item.output}`).join("\n\n");
}

export function renderFixes(fixes, onSelect) {
  const labels = ["A", "B", "C", "D"];
  $("fixList").replaceChildren(
    ...fixes.map((text, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "fix-card";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", idx === 0 ? "true" : "false");
      const k = document.createElement("span");
      k.className = "fix-key";
      k.textContent = labels[idx] || String(idx + 1);
      const t = document.createElement("span");
      t.textContent = text;
      btn.append(k, t);
      btn.onclick = () => {
        onSelect(idx);
        [...$("fixList").children].forEach((el, j) => el.setAttribute("aria-checked", j === idx ? "true" : "false"));
      };
      return btn;
    })
  );
}
