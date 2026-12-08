export default function Sidebar({ conversations, activeId, pending, open, onClose, onSelect, onNew, onDelete }) {
  const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);

  return (
    <>
      {open && <div className="backdrop" onClick={onClose} />}
      <aside className={`sidebar${open ? " open" : ""}`}>
        <button className="new-chat" onClick={onNew}>
          <span aria-hidden>＋</span> New chat
        </button>
        <nav className="conversation-list" aria-label="Conversations">
          {sorted.length === 0 && <p className="muted small">No conversations yet.</p>}
          {sorted.map((c) => (
            <div key={c.id} className={`conversation${c.id === activeId ? " active" : ""}`}>
              <button className="conversation-title" onClick={() => onSelect(c.id)} title={c.title}>
                {pending[c.id] && <span className="dot-pulse" aria-label="waiting for reply" />}
                {c.title}
              </button>
              <button
                className="icon-button delete"
                aria-label={`Delete conversation "${c.title}"`}
                title="Delete conversation"
                onClick={() => window.confirm("Delete this conversation?") && onDelete(c.id)}
              >
                <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
                  <path
                    fill="currentColor"
                    d="M9 3h6l1 2h4v2H4V5h4l1-2Zm-3 6h12l-1 12H7L6 9Zm4 2v8h2v-8h-2Zm4 0v8h2v-8h-2Z"
                  />
                </svg>
              </button>
            </div>
          ))}
        </nav>
        <p className="sidebar-footer muted small">Supply Chain Orchestrator · powered by Lyzr</p>
      </aside>
    </>
  );
}
