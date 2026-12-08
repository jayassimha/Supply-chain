import { useCallback, useEffect, useState } from "react";

const CONVERSATIONS_KEY = "sc.conversations.v1";
const ACTIVE_KEY = "sc.activeConversation";
const USER_KEY = "sc.userId";

// crypto.randomUUID only exists in secure contexts (https / localhost); fall back for plain-http LAN access.
export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Stable anonymous id for this browser, sent to Lyzr as user_id. */
export function getUserId() {
  let id = localStorage.getItem(USER_KEY);
  if (!id) {
    id = uuid();
    localStorage.setItem(USER_KEY, id);
  }
  return id;
}

function loadConversations() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CONVERSATIONS_KEY));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function titleFrom(text) {
  const line = text.trim().split("\n")[0];
  return line.length > 48 ? `${line.slice(0, 48)}…` : line;
}

/**
 * Conversations persisted in localStorage.
 * Shape: { id, title, updatedAt, messages: [{ id, role: "user"|"assistant", content, error?, retryText? }] }
 * The conversation id doubles as the Lyzr session_id, so the agent keeps context per conversation.
 */
export function useConversations() {
  const [conversations, setConversations] = useState(loadConversations);
  const [activeId, setActiveId] = useState(() => localStorage.getItem(ACTIVE_KEY));

  useEffect(() => {
    localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(conversations));
  }, [conversations]);

  useEffect(() => {
    if (activeId) localStorage.setItem(ACTIVE_KEY, activeId);
    else localStorage.removeItem(ACTIVE_KEY);
  }, [activeId]);

  const createConversation = useCallback((firstMessage) => {
    const id = uuid();
    setConversations((list) => [{ id, title: titleFrom(firstMessage), updatedAt: Date.now(), messages: [] }, ...list]);
    return id;
  }, []);

  // Updates are no-ops if the conversation was deleted while a request was in flight.
  const updateMessages = useCallback((conversationId, update) => {
    setConversations((list) =>
      list.map((c) => (c.id === conversationId ? { ...c, messages: update(c.messages), updatedAt: Date.now() } : c)),
    );
  }, []);

  const appendMessage = useCallback(
    (conversationId, message) => updateMessages(conversationId, (msgs) => [...msgs, { id: uuid(), ...message }]),
    [updateMessages],
  );

  const removeMessage = useCallback(
    (conversationId, messageId) => updateMessages(conversationId, (msgs) => msgs.filter((m) => m.id !== messageId)),
    [updateMessages],
  );

  const deleteConversation = useCallback((conversationId) => {
    setConversations((list) => list.filter((c) => c.id !== conversationId));
    setActiveId((current) => (current === conversationId ? null : current));
  }, []);

  return {
    conversations,
    active: conversations.find((c) => c.id === activeId) ?? null,
    setActiveId,
    createConversation,
    appendMessage,
    removeMessage,
    deleteConversation,
  };
}
