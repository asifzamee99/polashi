// Keeps voice chat free. Cloudflare charges for traffic above a monthly allowance and has no
// switch that stops it there, so this asks Cloudflare how much has been used and says no long
// before that. The figure is Cloudflare's own, so it survives restarts of this server.
// When it cannot be read, the answer is also no: better no voice than a bill.

import { GameError } from './errors.js';

const API = 'https://api.cloudflare.com/client/v4/graphql';
const FREE_GB = 1000; // what Cloudflare gives away each month, for the whole account
const DAYS = 31; // counts back this far, so it covers any billing month whatever day that starts on
const FRESH_MS = 4 * 60_000; // a reading this new needs no asking again
const STALE_MS = 30 * 60_000; // how long the last good reading holds when Cloudflare does not answer

// Voice and relay traffic share one allowance, so both count, for every app in the account.
const QUERY = `query ($account: string!, $since: Time!) {
  viewer { accounts(filter: { accountTag: $account }) {
    voice: callsUsageAdaptiveGroups(limit: 1, filter: { datetime_geq: $since }) { sum { egressBytes } }
    relay: callsTurnUsageAdaptiveGroups(limit: 1, filter: { datetime_geq: $since }) { sum { egressBytes } }
  } }
}`;

export function createMeter({ accountId, token, limitGb = 500, api = API, freshMs = FRESH_MS, staleMs = STALE_MS } = {}) {
  // A limit that is missing, nonsense or above the free allowance must never mean "no limit".
  const limit = limitGb > 0 ? Math.min(limitGb, FREE_GB * 0.8) : 500;
  let usedGb = null;
  let readAt = -Infinity;
  let asking = null;

  async function read() {
    const since = `${new Date(Date.now() - DAYS * 86_400_000).toISOString().slice(0, 19)}Z`;
    const res = await fetch(api, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: QUERY, variables: { account: accountId, since } }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = await res.json().catch(() => null);
    const account = data?.data?.viewer?.accounts?.[0];
    if (!res.ok || data?.errors?.length || !Array.isArray(account?.voice) || !Array.isArray(account?.relay)) {
      throw new Error(`Cloudflare said ${res.status} ${data?.errors?.[0]?.message ?? ''}`);
    }
    const bytes = [...account.voice, ...account.relay].reduce((sum, group) => sum + group.sum.egressBytes, 0);
    if (!Number.isFinite(bytes)) throw new Error('Cloudflare sent no number');
    usedGb = bytes / 1e9;
    readAt = Date.now();
  }

  return {
    enabled: Boolean(accountId && token),
    status: () => ({ usedGb: usedGb === null ? null : Math.round(usedGb * 100) / 100, stopsAtGb: limit }),

    /** Returns quietly while there is free allowance left, and throws when voice must not run. */
    async check() {
      if (Date.now() - readAt > freshMs) {
        asking ??= read().finally(() => { asking = null; });
        try {
          await asking;
        } catch (err) {
          console.error(`Voice: could not read the usage: ${err.message}`);
          if (Date.now() - readAt > staleMs) {
            throw new GameError('VOICE_UNMETERED', 'Voice chat is off: its free allowance could not be checked. Try again later.');
          }
        }
      }
      if (usedGb >= limit) {
        throw new GameError('VOICE_SPENT', 'Voice chat is off: the free allowance for now is used up. The game goes on without it.');
      }
    },
  };
}
