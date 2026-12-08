"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function NeonPreviewSignOut() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function signOut() {
    setLoading(true);
    setError(false);
    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw new Error();
      window.location.assign("/login");
    } catch {
      setError(true);
      setLoading(false);
    }
  }

  return (
    <div>
      <Button variant="outline" loading={loading} onClick={() => void signOut()}>Sair</Button>
      {error && <p role="alert" className="text-[var(--text-13)]">Não foi possível sair. Tente novamente.</p>}
    </div>
  );
}
