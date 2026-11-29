import { connection } from 'next/server';
import { healthResponseSchema, type HealthResponse } from '@jobhunt/shared';

type ApiState = { reachable: true; health: HealthResponse } | { reachable: false };

async function fetchHealth(): Promise<ApiState> {
  // Server-side only: inside Docker the api is reachable as http://api:3001, not localhost.
  const apiUrl = process.env.API_URL ?? 'http://localhost:3001';
  try {
    const res = await fetch(`${apiUrl}/api/health`, { cache: 'no-store' });
    // A 503 still carries a valid body ({ status: 'error', db: 'down' }), so parse either way.
    const parsed = healthResponseSchema.safeParse(await res.json());
    return parsed.success ? { reachable: true, health: parsed.data } : { reachable: false };
  } catch {
    return { reachable: false };
  }
}

function Row({ label, ok, text }: { label: string; ok: boolean; text: string }) {
  return (
    <li className="flex items-center justify-between py-1">
      <span>{label}</span>
      <span className={ok ? 'text-emerald-600' : 'text-red-600'}>
        {ok ? '●' : '○'} {text}
      </span>
    </li>
  );
}

export async function ApiStatus() {
  await connection(); // live status: render at request time, never at build time
  const state = await fetchHealth();

  if (!state.reachable) {
    return (
      <ul>
        <Row label="API" ok={false} text="unreachable" />
      </ul>
    );
  }

  return (
    <ul>
      <Row label="API" ok text="running" />
      <Row label="Database" ok={state.health.db === 'up'} text={state.health.db} />
    </ul>
  );
}
