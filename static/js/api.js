export const $ = id => document.getElementById(id);

const CLIENT_KEY = "blackbox_client_id_v1";

export function getClientId() {
  try {
    let cid = localStorage.getItem(CLIENT_KEY);
    if (!cid) {
      cid = "usr_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      localStorage.setItem(CLIENT_KEY, cid);
    }
    return cid;
  } catch {
    return "default";
  }
}

export function createSessionId() {
  return "sess_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export async function requestJson(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

export function post(url, body) {
  return requestJson(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function getJson(url) {
  return requestJson(url, { method: "GET" });
}

export function deleteJson(url) {
  return requestJson(url, { method: "DELETE" });
}
