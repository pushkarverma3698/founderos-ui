import { useEffect, useState } from "react";
import { HealthSchema } from "@founderos/contract";

type Status = "checking" | "ok" | "down";

export function App() {
  const [status, setStatus] = useState<Status>("checking");

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((body) => {
        setStatus(HealthSchema.safeParse(body).success ? "ok" : "down");
      })
      .catch(() => setStatus("down"));
  }, []);

  return (
    <main style={{ fontFamily: "system-ui", padding: 24 }}>
      <h1>FounderOS</h1>
      <p data-testid="bff-status">
        {status === "ok" ? "BFF ok" : status === "down" ? "BFF down" : "Checking BFF"}
      </p>
    </main>
  );
}
