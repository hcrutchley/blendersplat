import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../api";

export function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/api/login", { password });
      nav("/", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <form onSubmit={onSubmit} className="card w-full max-w-sm p-8 space-y-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-accent-400 shadow-[0_0_12px] shadow-accent-400/60" />
            <h1 className="text-xl font-semibold tracking-tight">BlenderSplat</h1>
          </div>
          <p className="text-sm text-zinc-500">Enter your password to continue.</p>
        </div>
        <input
          type="password"
          autoFocus
          autoComplete="current-password"
          className="input"
          placeholder="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button type="submit" className="btn-primary w-full" disabled={busy || !password}>
          {busy ? "signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
