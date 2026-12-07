import { vi } from "vitest";

/** A fetch stand-in that answers every request with the given JSON body. */
export function fakeFetch(body: unknown, init: { ok?: boolean; status?: number } = {}) {
  return vi.fn(async (_url: string) => ({
    ok: init.ok ?? true,
    status: init.status ?? 200,
    json: async () => body,
  })) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}
