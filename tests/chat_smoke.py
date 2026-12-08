"""Send three sample messages to the running backend's /api/chat and print the replies.

All three share one session_id, so the last question also checks that the agent keeps context.

Usage:
    python tests/chat_smoke.py [--base-url http://127.0.0.1:8000]
Set APP_ACCESS_CODE in the environment if the backend requires one. Standard library only.
"""

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
import uuid

MESSAGES = [
    "Which suppliers have the highest disruption risk right now?",
    "Where do we have excess stock that could fulfil online orders?",
    "Summarise in one sentence what I asked you about in my first message.",
]


def post_chat(base_url: str, payload: dict) -> tuple[int, dict]:
    headers = {"Content-Type": "application/json"}
    if code := os.getenv("APP_ACCESS_CODE"):
        headers["X-Access-Code"] = code
    req = urllib.request.Request(
        f"{base_url.rstrip('/')}/api/chat", data=json.dumps(payload).encode(), headers=headers, method="POST"
    )
    try:
        with urllib.request.urlopen(req, timeout=150) as resp:
            return resp.status, json.load(resp)
    except urllib.error.HTTPError as err:
        return err.code, json.load(err)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    args = parser.parse_args()

    session_id = f"smoke-{uuid.uuid4()}"
    print(f"session_id: {session_id}\n")
    failures = 0
    for i, message in enumerate(MESSAGES, 1):
        started = time.monotonic()
        status, body = post_chat(args.base_url, {"message": message, "session_id": session_id, "user_id": "smoke-test"})
        elapsed = time.monotonic() - started
        print(f"[{i}] > {message}")
        print(f"    HTTP {status} in {elapsed:.1f}s")
        if status == 200:
            print(body["response"], "\n")
        else:
            failures += 1
            print(f"    error: {body}\n")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
