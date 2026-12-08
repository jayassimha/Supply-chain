import { useEffect, useRef, useState } from "react";

const MAX_CHARS = 2000; // mirrors the backend limit

export default function Composer({ disabled, onSend }) {
  const [text, setText] = useState("");
  const ref = useRef(null);

  // Grow with content up to the CSS max-height; empty input falls back to the single-row default.
  useEffect(() => {
    const el = ref.current;
    el.style.height = "auto";
    if (text) el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  const canSend = !disabled && text.trim().length > 0;

  const submit = (e) => {
    e?.preventDefault();
    if (!canSend) return;
    onSend(text.trim());
    setText("");
  };

  return (
    <form className="composer" onSubmit={submit}>
      <div className="composer-box">
        <textarea
          ref={ref}
          rows={1}
          value={text}
          maxLength={MAX_CHARS}
          placeholder="Message the supply chain assistant…"
          aria-label="Message"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends, Shift+Enter inserts a newline; ignore Enter while an IME is composing.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
          }}
        />
        <button className="send" disabled={!canSend} aria-label="Send message" title="Send">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
            <path fill="currentColor" d="M12 4l7 7-1.4 1.4L13 7.8V20h-2V7.8l-4.6 4.6L5 11l7-7Z" />
          </svg>
        </button>
      </div>
      <p className="composer-hint muted small">
        {text.length > MAX_CHARS * 0.8 ? `${text.length}/${MAX_CHARS} characters` : "Shift+Enter for a new line"}
      </p>
    </form>
  );
}
