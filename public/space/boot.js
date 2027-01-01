/* The player's page inside the launcher: the same scene files as me.cultforge.com, with the settings of the editor. */
addEventListener("message", function start(e) {
  if (e.source !== parent || !e.data?.scene) return;
  removeEventListener("message", start);
  document.getElementById("data").textContent = JSON.stringify({ ...e.data.scene, preview: true });
  (async () => { for (const src of ["three.min.js", "skins.js", "world.js", "space.js"]) await new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); }); })();
});
parent.postMessage("space-ready", "*");
