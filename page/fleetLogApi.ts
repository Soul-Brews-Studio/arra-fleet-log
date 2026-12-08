// Live reads for the Fleet Log page: GET /api/fleet-log/search and /api/fleet-log/thread/:key (served by this plugin's
// own routes). `api` is host.api: it prefixes the server this Studio is connected to. The error text is the Studio's
// old one (`<path> returned <status>: <error>`), so a failed read says what it said when the page lived in core.
import type { FleetLogFilters, FleetMessage } from './fleetLogMock';
import { fleetSearchParams } from './fleetLogModel';

export type ApiUrl = (path: string) => string;

export interface FleetSearchResult {
  messages: FleetMessage[];
  total: number;
}

function asMessages(value: unknown): FleetMessage[] {
  return Array.isArray(value) ? value as FleetMessage[] : [];
}

/** The `{ success, data }` envelope's data; anything else as it is. */
function unwrap<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'success' in body && 'data' in body) {
    const data = (body as { data: unknown }).data;
    if (data !== undefined && data !== null) return data as T;
  }
  return body as T;
}

async function readApiJson<T>(response: Response, path: string): Promise<T> {
  const text = await response.text();
  let body: unknown = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`${path} returned ${response.status}: not JSON`);
  }
  if (!response.ok) {
    const error = body && typeof body === 'object' && 'error' in body ? String((body as { error: unknown }).error) : response.statusText;
    throw new Error(`${path} returned ${response.status}: ${error}`);
  }
  return unwrap<T>(body);
}

export async function searchFleetLog(api: ApiUrl, filters: FleetLogFilters, signal?: AbortSignal): Promise<FleetSearchResult> {
  const path = `/api/fleet-log/search?${fleetSearchParams(filters)}`;
  const response = await fetch(api(path), { headers: { accept: 'application/json' }, signal });
  const data = await readApiJson<{ messages?: unknown; total?: number }>(response, path);
  const messages = asMessages(data.messages);
  return { messages, total: typeof data.total === 'number' ? data.total : messages.length };
}

export async function fetchFleetThread(api: ApiUrl, threadKey: string, signal?: AbortSignal): Promise<FleetMessage[]> {
  const path = `/api/fleet-log/thread/${encodeURIComponent(threadKey)}`;
  const response = await fetch(api(path), { headers: { accept: 'application/json' }, signal });
  const data = await readApiJson<{ messages?: unknown }>(response, path);
  return asMessages(data.messages);
}
