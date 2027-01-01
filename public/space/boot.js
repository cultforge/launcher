/* The player's page inside the launcher: the same scene files as me.cultforge.com, with the settings of the editor. */
addEventListener("message", function start(e) {
  if (e.source !== parent || !e.data?.scene) return;
  removeEventListener("message", start);
  const { pet_skins, ...scene } = e.data.scene;
  window.CULT_PET_SKINS = pet_skins;
  document.getElementById("data").textContent = JSON.stringify({ ...scene, preview: true });
  (async () => { for (const src of ["three.min.js", "skins.js", "world.js", "pets.js", "space.js"]) await new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); }); })();
});
// The Family tab's buttons: { treat: which } | { ball: true } | { party: true }.
addEventListener("message", (e) => {
  const pet = e.source === parent && e.data?.pet, f = window.cultFamily;
  if (pet && f) pet.ball ? f.toss() : pet.party ? f.party() : f.treat(pet.treat);
});
parent.postMessage("space-ready", "*");
