// Empty base = same origin (dev proxy or FastAPI serving the build).
const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(message, { status, code }) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request(path, { method = "GET", body, accessCode } = {}) {
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  if (accessCode) headers["X-Access-Code"] = accessCode;

  let res;
  try {
    res = await fetch(API_BASE + path, { method, headers, body: body && JSON.stringify(body) });
  } catch {
    throw new ApiError("Could not reach the server. Check your connection and try again.", {
      status: 0,
      code: "network",
    });
  }

  // The backend always answers errors as {error, message}; proxies in front of it may not.
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(data?.message || `Request failed (HTTP ${res.status}).`, {
      status: res.status,
      code: data?.error,
    });
  }
  return data;
}

export const getHealth = () => request("/health");

export const checkAccess = (accessCode) => request("/api/access", { accessCode });

export async function sendChat({ message, sessionId, userId, accessCode }) {
  const data = await request("/api/chat", {
    method: "POST",
    body: { message, session_id: sessionId, user_id: userId },
    accessCode,
  });
  return data.response;
}
