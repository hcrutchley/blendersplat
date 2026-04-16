import { useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { api } from "./api";

type AuthState = "checking" | "in" | "out";

export function RequireAuth({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>("checking");
  const location = useLocation();

  useEffect(() => {
    let cancelled = false;
    api
      .get("/api/me")
      .then(() => !cancelled && setState("in"))
      .catch(() => !cancelled && setState("out"));
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === "checking") {
    return (
      <div className="flex h-screen items-center justify-center text-zinc-500">
        <div className="animate-pulse">loading…</div>
      </div>
    );
  }
  if (state === "out") {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return <>{children}</>;
}
