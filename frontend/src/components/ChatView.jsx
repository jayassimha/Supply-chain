import { useEffect, useRef, useState } from "react";
import Composer from "./Composer.jsx";
import Message from "./Message.jsx";

// Two starter questions per specialist agent, shown on the empty "new chat" screen.
const AGENT_PROMPTS = [
  {
    agent: "Predictive Asset Flow Optimization",
    icon: "📈",
    prompts: ["Which lanes are likely to congest next week?", "How should we rebalance asset flow between two warehouses?"],
  },
  {
    agent: "Supplier Risk & Resilience Monitoring",
    icon: "🛡️",
    prompts: ["Which suppliers have the highest disruption risk right now?", "What is our backup plan if a key supplier misses delivery?"],
  },
  {
    agent: "Sustainability & Social Responsibility",
    icon: "🌱",
    prompts: ["Which suppliers have the worst carbon footprint?", "Summarise ESG compliance gaps across our vendors."],
  },
  {
    agent: "Omnichannel Inventory Intelligence",
    icon: "📦",
    prompts: ["Where do we have excess stock that could fulfil online orders?", "Which SKUs are at risk of stocking out across channels?"],
  },
];

function Thinking({ since }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));

  return (
    <div className="message assistant" aria-live="polite">
      <div className="thinking">
        <span className="dots" aria-hidden>
          <i />
          <i />
          <i />
        </span>
        Thinking… <span className="muted">{seconds}s</span>
        {seconds >= 15 && (
          <p className="muted small">The manager agent may be consulting several specialist agents. This can take up to two minutes.</p>
        )}
      </div>
    </div>
  );
}

export default function ChatView({ conversation, pendingSince, onSend, onRetry, onOpenSidebar }) {
  const bottomRef = useRef(null);
  const messages = conversation?.messages ?? [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, pendingSince, conversation?.id]);

  return (
    <main className="chat">
      <header className="chat-header">
        <button className="icon-button menu" onClick={onOpenSidebar} aria-label="Open conversations">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
            <path fill="currentColor" d="M3 6h18v2H3V6Zm0 5h18v2H3v-2Zm0 5h18v2H3v-2Z" />
          </svg>
        </button>
        <h1>{conversation?.title ?? "Supply Chain Assistant"}</h1>
      </header>

      <section className="messages">
        {messages.length === 0 && !pendingSince ? (
          <div className="empty">
            <h2>How can I help today?</h2>
            <p className="muted">Pick a question to get started, or type your own below.</p>
            <div className="agent-grid">
              {AGENT_PROMPTS.map(({ agent, icon, prompts }) => (
                <div key={agent} className="agent-card">
                  <div className="agent-head">
                    <span className="agent-icon" aria-hidden>
                      {icon}
                    </span>
                    <h3>{agent}</h3>
                  </div>
                  {prompts.map((p) => (
                    <button key={p} className="prompt" onClick={() => onSend(p)}>
                      <span>{p}</span>
                      <span className="prompt-arrow" aria-hidden>
                        →
                      </span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="message-list">
            {messages.map((m) => (
              <Message key={m.id} message={m} onRetry={onRetry} />
            ))}
            {pendingSince && <Thinking since={pendingSince} />}
            <div ref={bottomRef} />
          </div>
        )}
      </section>

      <Composer disabled={Boolean(pendingSince)} onSend={onSend} />
    </main>
  );
}
