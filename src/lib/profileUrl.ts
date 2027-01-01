/** A player's public page: by handle, or by user id when there is none. */
export const profileUrl = (handle: string, id = "") => `https://me.cultforge.com/${encodeURIComponent(handle.replace(/^@/, "") || id)}`;
