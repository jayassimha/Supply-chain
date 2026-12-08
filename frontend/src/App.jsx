import { useCallback, useEffect, useState } from "react";
import { checkAccess, getHealth, sendChat } from "./api.js";
import { getUserId, useConversations } from "./useConversations.js";
import AccessGate from "./components/AccessGate.jsx";
import ChatView from "./components/ChatView.jsx";
import Sidebar from "./components/Sidebar.jsx";

const ACCESS_KEY = "sc.accessCode";
const userId = getUserId();

export default function App() {
  const store = useConversations();
  const { active, setActiveId, createConversation, appendMessage, removeMessage } = store;

  // "checking" until /health answers; "locked" shows the access-code screen.
  const [gate, setGate] = useState("checking");
  const [accessCode, setAccessCode] = useState(() => localStorage.getItem(ACCESS_KEY));
  const [pending, setPending] = useState({}); // conversationId -> request start time
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { access_code_required } = await getHealth();
        if (access_code_required) {
          const stored = localStorage.getItem(ACCESS_KEY);
          if (!stored || !(await checkAccess(stored).then(() => true, () => false))) {
            localStorage.removeItem(ACCESS_KEY);
            setGate("locked");
            return;
          }
        }
      } catch {
        // Backend unreachable: show the chat anyway; sending will surface the error with a Retry button.
      }
      setGate("open");
    })();
  }, []);

  const unlock = (code) => {
    localStorage.setItem(ACCESS_KEY, code);
    setAccessCode(code);
    setGate("open");
  };

  const requestReply = useCallback(
    async (conversationId, text) => {
      setPending((p) => ({ ...p, [conversationId]: Date.now() }));
      try {
        const reply = await sendChat({ message: text, sessionId: conversationId, userId, accessCode });
        appendMessage(conversationId, { role: "assistant", content: reply });
      } catch (err) {
        appendMessage(conversationId, { role: "assistant", content: err.message, error: true, retryText: text });
        if (err.code === "access_denied") {
          localStorage.removeItem(ACCESS_KEY);
          setGate("locked");
        }
      } finally {
        setPending(({ [conversationId]: _, ...rest }) => rest);
      }
    },
    [accessCode, appendMessage],
  );

  const send = (text) => {
    let conversationId = active?.id;
    if (!conversationId) {
      conversationId = createConversation(text);
      setActiveId(conversationId);
    }
    appendMessage(conversationId, { role: "user", content: text });
    requestReply(conversationId, text);
  };

  const retry = (message) => {
    removeMessage(active.id, message.id);
    requestReply(active.id, message.retryText);
  };

  if (gate === "checking") return null;
  if (gate === "locked") return <AccessGate onUnlock={unlock} />;

  return (
    <div className="app">
      <Sidebar
        conversations={store.conversations}
        activeId={active?.id}
        pending={pending}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onSelect={(id) => {
          setActiveId(id);
          setSidebarOpen(false);
        }}
        onNew={() => {
          setActiveId(null);
          setSidebarOpen(false);
        }}
        onDelete={store.deleteConversation}
      />
      <ChatView
        conversation={active}
        pendingSince={active ? pending[active.id] : undefined}
        onSend={send}
        onRetry={retry}
        onOpenSidebar={() => setSidebarOpen(true)}
      />
    </div>
  );
}
