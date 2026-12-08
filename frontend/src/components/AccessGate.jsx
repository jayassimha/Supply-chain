import { useState } from "react";
import { checkAccess } from "../api.js";

export default function AccessGate({ onUnlock }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await checkAccess(code.trim());
      onUnlock(code.trim());
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="gate">
      <form className="gate-card" onSubmit={submit}>
        <h1>Supply Chain Assistant</h1>
        <p className="muted">This demo is protected. Enter the access code you were given.</p>
        <input
          type="password"
          autoFocus
          placeholder="Access code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          aria-label="Access code"
        />
        {error && <p className="error-text">{error}</p>}
        <button className="primary" disabled={busy || !code.trim()}>
          {busy ? "Checking…" : "Continue"}
        </button>
      </form>
    </main>
  );
}
