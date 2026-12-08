"""Dump the raw bytes of Lyzr's /v3/inference/stream/ endpoint so the stream format can be inspected.

Run this before implementing (or changing) the /api/stream proxy. It calls Lyzr directly with the
credentials from backend/.env (or the environment) and prints every chunk as it arrives, with timing
and response headers. The API key itself is never printed.

Usage:
    python tests/probe_stream.py ["message"]
Requires httpx (installed with backend/requirements.txt).
"""

import os
import sys
import time
import uuid
from pathlib import Path

import httpx
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / "backend" / ".env")

STREAM_URL = "https://agent-prod.studio.lyzr.ai/v3/inference/stream/"


def main() -> None:
    key, agent = os.getenv("LYZR_API_KEY"), os.getenv("LYZR_AGENT_ID")
    if not key or not agent:
        sys.exit("LYZR_API_KEY and LYZR_AGENT_ID must be set (backend/.env or environment)")
    message = sys.argv[1] if len(sys.argv) > 1 else "Which suppliers have the highest disruption risk right now?"
    payload = {"user_id": "stream-probe", "agent_id": agent, "session_id": f"probe-{uuid.uuid4()}", "message": message}

    started = time.monotonic()
    with httpx.stream(
        "POST", STREAM_URL, json=payload, headers={"x-api-key": key}, timeout=httpx.Timeout(120.0, connect=10.0)
    ) as resp:
        print(f"HTTP {resp.status_code}")
        for name in ("content-type", "transfer-encoding", "content-length", "cache-control"):
            print(f"{name}: {resp.headers.get(name)}")
        print("--- raw chunks (repr) ---")
        for i, chunk in enumerate(resp.iter_raw()):
            print(f"[{i:04d} +{time.monotonic() - started:6.2f}s] {chunk!r}")
    print(f"--- done in {time.monotonic() - started:.1f}s ---")


if __name__ == "__main__":
    main()
