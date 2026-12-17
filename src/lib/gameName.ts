/** In-game name: the handle made Minecraft-safe (3–16 of A–Z a–z 0–9 _). Google usernames have
 *  spaces or are too long, and Minecraft crashes on them, single player too. The username is used
 *  only when the handle can't be a name. Same rule as the API's `game_name` (_player_stats.py),
 *  which links guild memberships to the offline UUID of this name. */
export function gameName(handle: string, username: string): string {
  for (const raw of [handle.replace(/^@/, ""), username]) {
    const name = raw.replace(/[^A-Za-z0-9_]/g, "").slice(0, 16);
    if (name.length >= 3) return name;
  }
  return "";
}
