const STORAGE_KEY = "hyperlocal_os_offline_voice_queue";

export function readOfflineQueue() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineCommand(payload) {
  if (typeof window === "undefined") return [];
  const queue = readOfflineQueue();
  const next = [...queue, { ...payload, queued_at: new Date().toISOString() }];
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export async function flushOfflineQueue(apiBaseUrl) {
  const queue = readOfflineQueue();
  if (queue.length === 0) return { flushed: 0, remaining: 0, results: [] };

  const remaining = [];
  const results = [];
  for (const item of queue) {
    try {
      const res = await fetch(`${apiBaseUrl}/api/voice/command`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: item.transcript,
          shop_id: item.shop_id,
          region_code: item.region_code,
          language: item.language,
        }),
      });
      if (res.ok) {
        results.push(await res.json());
      } else {
        remaining.push(item);
      }
    } catch {
      remaining.push(item);
    }
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
  } catch {
    // Ignore
  }
  return { flushed: results.length, remaining: remaining.length, results };
}
