# Supply Chain Orchestrator — Chat UI

A ChatGPT-style web app for chatting with a Lyzr **manager agent**. The manager runs supply chain, logistics & procurement operations and sends each request to one or more of four specialist agents:

| Specialist agent | Example question |
|---|---|
| Predictive Asset Flow Optimization | "Which lanes are likely to congest next week?" |
| Supplier Risk & Resilience Monitoring | "Which suppliers have the highest disruption risk right now?" |
| Sustainability & Social Responsibility | "Which suppliers have the worst carbon footprint?" |
| Omnichannel Inventory Intelligence | "Where do we have excess stock that could fulfil online orders?" |

This repo is only a thin UI and proxy. All agent logic, routing and memory live in Lyzr Studio. Nothing here reimplements them.

> This is Domain 1 (Supply Chain, Logistics & Procurement) of the Lyzr use cases. It reuses the code of the sibling `retail-orchestrator` chat app with new branding and prompts.

## Architecture

```
┌────────────────────────────┐        ┌──────────────────────────────┐        ┌──────────────────────────────┐
│ Browser (React + Vite)     │        │ FastAPI backend              │        │ Lyzr Agent API               │
│                            │  HTTPS │                              │  HTTPS │                              │
│ • conversations + history  │───────▶│ POST /api/chat               │───────▶│ POST /v3/inference/chat/     │
│   in localStorage          │        │ GET  /api/access             │        │   x-api-key: LYZR_API_KEY    │
│ • session_id = conv. uuid  │◀───────│ GET  /health                 │◀───────│                              │
│ • markdown rendering       │  JSON  │                              │  JSON  │ Manager agent                │
│ • X-Access-Code header     │        │ • key stays server-side      │        │  ├─ Predictive Asset Flow    │
└────────────────────────────┘        │ • rate limit per IP          │        │  ├─ Supplier Risk            │
                                      │ • 2000-char message limit    │        │  ├─ Sustainability           │
                                      │ • optional access code       │        │  └─ Omnichannel Inventory    │
                                      │ • errors → {error, message}  │        └──────────────────────────────┘
                                      └──────────────────────────────┘
```

Each conversation gets its own UUID, and that UUID is sent as the Lyzr `session_id`. Lyzr therefore keeps context separately for each conversation. A per-browser UUID is sent as `user_id`.

## Repository layout

```
supply-chain-orchestrator/
  backend/
    main.py            FastAPI app (proxy, validation, rate limit, access code, static hosting)
    requirements.txt
    .env.example
  frontend/            Vite + React app
    src/App.jsx        app state, send/retry, access gate
    src/api.js         fetch wrapper → {error, message} handling
    src/useConversations.js   localStorage-backed conversations
    src/components/    Sidebar, ChatView, Message, Composer, AccessGate
    .env.example
  tests/
    chat_smoke.py      sends 3 messages (same session) to /api/chat and prints replies
    probe_stream.py    dumps raw bytes from Lyzr's stream endpoint (see "Streaming")
```

## Local setup

Requirements: Python 3.10+ (tested on 3.14) and Node 20+ (tested on 26).

```bash
# 1. Backend
cd supply-chain-orchestrator/backend
python -m venv .venv
.venv/Scripts/activate          # Windows;  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # then fill in LYZR_API_KEY and LYZR_AGENT_ID
uvicorn main:app --reload --port 8000

# 2. Frontend (second terminal)
cd supply-chain-orchestrator/frontend
npm install
npm run dev                     # http://localhost:5173, proxies /api and /health to :8000
```

To run everything from a single process, build the frontend once with `npm run build`. FastAPI serves `frontend/dist` from `/` automatically, so you can open http://localhost:8000.

Smoke test, with the backend running:

```bash
python tests/chat_smoke.py                       # default base URL http://127.0.0.1:8000
APP_ACCESS_CODE=... python tests/chat_smoke.py --base-url https://your-api.onrender.com
```

## Environment variables

### Backend (`backend/.env` locally, dashboard env vars when deployed)

| Variable | Required | Default | Description |
|---|---|---|---|
| `LYZR_API_KEY` | yes | — | Lyzr API key. Used only server-side and never logged or returned. |
| `LYZR_AGENT_ID` | yes | — | ID of the manager agent. |
| `APP_ACCESS_CODE` | no | empty (off) | If set, every `/api/*` call must send this value in an `X-Access-Code` header. The UI shows an access-code screen. |
| `ALLOWED_ORIGINS` | no | empty (CORS off) | Comma-separated origins allowed by CORS, e.g. `https://sc-chat.vercel.app`. Not needed when FastAPI serves the frontend itself. |
| `RATE_LIMIT` | no | `20/minute` | Per-IP limit on `/api/chat`, in [slowapi syntax](https://limits.readthedocs.io/en/stable/quickstart.html#rate-limit-string-notation). |
| `FRONTEND_DIST` | no | `../frontend/dist` | Folder of the built frontend to serve from `/`. Nothing is served if the folder doesn't exist. |

### Frontend (build-time, public)

| Variable | Required | Description |
|---|---|---|
| `VITE_API_BASE_URL` | only for split hosting | Backend URL, e.g. `https://supply-chain-orchestrator-api.onrender.com`. Leave it empty for local dev and for single-service hosting. **Never put secrets in `VITE_*` variables**, because they are bundled into the JS. |

## API

| Method | Path | Body / headers | Response |
|---|---|---|---|
| GET | `/health` | — | `{"status":"ok","access_code_required":bool}` |
| GET | `/api/access` | `X-Access-Code` | `{"ok":true}` or 401. Checks an access code without spending credits. |
| POST | `/api/chat` | `{message, session_id, user_id?}` (+ `X-Access-Code`) | `{"response": "..."}` |

Every error is returned as `{"error": "<code>", "message": "<user-friendly text>"}`:

| Situation | HTTP | `error` |
|---|---|---|
| Missing/wrong access code | 401 | `access_denied` |
| Empty message, >2000 chars, missing `session_id` | 422 | `invalid_request` |
| Rate limit hit | 429 | `rate_limited` |
| Lyzr 401/403 (bad key or agent; Lyzr actually sends **403** `{"detail":"Invalid API Key"}`) | 502 | `upstream_auth` |
| Lyzr 400/422 | 400 | `upstream_rejected` |
| Lyzr 429 | 429 | `upstream_busy` |
| Lyzr 5xx / unexpected body | 502 | `upstream_error` |
| Lyzr unreachable | 502 | `upstream_unreachable` |
| No answer within 300 s | 504 | `timeout` |

## Streaming

**Status: not used.** The UI calls `/api/chat` and shows a "Thinking… Ns" indicator while it waits.

Streaming was probed on 2026-11-10 against the retail-operations manager agent (the sibling `retail-orchestrator` app). It has not been re-measured for this agent. Findings from that probe:

- The response is `text/event-stream`. Each event is `data: <about 15 characters of text>`, and the stream ends with `data: [DONE]`.
- Newlines and quotes in the text come through escaped as `\n` and `\"`, so a client has to unescape them.
- Nothing arrives until the manager agent has finished its work (12–24 s in tests). After that, the whole answer comes through in about 2 s.

So streaming would only animate the last ~2 s of the reply, and it would add an unescaping step. To check this agent, run:

```bash
python tests/probe_stream.py "Which suppliers have the highest disruption risk right now?"
```

## Deploy

### Backend on Render

1. Push the repo to GitHub. In Render, create a **New → Web Service** from the repo.
2. Settings:
   - **Root Directory:** `supply-chain-orchestrator/backend`
   - **Runtime:** Python 3. Set env var `PYTHON_VERSION=3.12.7` or newer. Locally the app was only tested on 3.14.
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips="*"`
   - **Health Check Path:** `/health`
3. Environment: set `LYZR_API_KEY`, `LYZR_AGENT_ID`, `APP_ACCESS_CODE` (recommended for a public demo) and `ALLOWED_ORIGINS=https://<your-app>.vercel.app`. Fill in `ALLOWED_ORIGINS` after step 2 of the Vercel deploy.
4. Check that `https://<service>.onrender.com/health` returns `{"status":"ok",...}`.

Notes:
- `--proxy-headers` makes rate limiting use the client IP from `X-Forwarded-For` instead of Render's proxy IP. With `--forwarded-allow-ips="*"`, a client that can spoof that header can get around the per-IP limit. Whether Render overwrites or appends a client-supplied `X-Forwarded-For` was not verified. Use `APP_ACCESS_CODE` as the real guard on credit spend.
- On Render's free plan, services spin down when idle. The first request after a pause can take about 30–60 s on top of the agent time.
- Railway works the same way: same root directory and start command, and Railway also provides `$PORT`.

### Frontend on Vercel

1. **Add New → Project** and pick the repo.
   - **Root Directory:** `supply-chain-orchestrator/frontend`
   - **Framework Preset:** Vite (build `npm run build`, output `dist`)
   - **Environment Variable:** `VITE_API_BASE_URL=https://<service>.onrender.com`
2. Deploy, then copy the Vercel URL into the backend's `ALLOWED_ORIGINS` (no trailing slash) and redeploy the backend.

Netlify uses the same idea: base directory `supply-chain-orchestrator/frontend`, build `npm run build`, publish `dist`, and the same env var.

### Alternative: single Render service (no CORS)

Build the frontend in the same service so FastAPI serves it from `/`:

- **Root Directory:** `supply-chain-orchestrator`
- **Build Command:** `pip install -r backend/requirements.txt && cd frontend && npm ci && npm run build`
- **Start Command:** `cd backend && uvicorn main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips="*"`
- Leave `ALLOWED_ORIGINS` and `VITE_API_BASE_URL` unset.

This needs Node to be available in Render's Python build environment. That wasn't verified. If it isn't available, use the split Render + Vercel setup.

## Security notes

- The Lyzr key exists only in backend env vars. It is attached to the outgoing request inside the backend and never appears in responses or the frontend bundle. Logs record only upstream status codes and short upstream error bodies.
- `.env` files are git-ignored. Only `.env.example` files are committed.
- The access code is compared in constant time. The browser stores it in `localStorage` so users don't have to retype it.
