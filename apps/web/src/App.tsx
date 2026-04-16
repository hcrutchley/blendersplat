import { Link, Outlet, useNavigate } from "react-router-dom";
import { api } from "./api";

export function App() {
  const nav = useNavigate();
  async function logout() {
    await api.post("/api/logout");
    nav("/login", { replace: true });
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-900 bg-zinc-950/80 backdrop-blur sticky top-0 z-10">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-accent-400 shadow-[0_0_12px] shadow-accent-400/60" />
            BlenderSplat
          </Link>
          <nav className="flex items-center gap-2">
            <Link to="/new" className="btn-primary">New splat</Link>
            <button onClick={logout} className="btn-ghost">Sign out</button>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-8">
        <Outlet />
      </main>
      <footer className="mx-auto max-w-5xl px-6 py-10 text-xs text-zinc-600">
        Frontend + API on Cloudflare. GPU compute on Modal. Splatting via gsplat / Nerfstudio.
      </footer>
    </div>
  );
}
