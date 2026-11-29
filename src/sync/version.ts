/**
 * The sync protocol this build speaks. Raise it when an older build could
 * damage shared data (or misread it), then set the database's minimum to it
 * (see supabase/migrations/20261130000000_min_client_version.sql): older
 * builds are then refused when they try to save, and tell their owner to
 * reload. Builds from before this check send no version at all (0).
 */
export const APP_PROTOCOL = 1;

/** The header every request carries, so the database can tell how old a build is. */
export const PROTOCOL_HEADER = 'x-aisle-wise-protocol';

/** The error code the database refuses an out-of-date build with. */
export const OUTDATED_CODE = 'AW426';

/** Drops the cached app files and reloads, so the newest build is fetched. */
export async function reloadForUpdate(): Promise<void> {
  try {
    const regs = await navigator.serviceWorker?.getRegistrations();
    await Promise.all((regs ?? []).map((r) => r.unregister()));
    if (typeof caches !== 'undefined') await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  } catch {
    // Reload anyway.
  }
  location.reload();
}
