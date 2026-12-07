// Mode Sabotage (réglage « Sabotages », v1.9.0) à 3 joueurs sur le serveur : droit de saboter pour le dernier, pas de bouclier pour un
// jeu trouvé du premier coup (v1.12.0), encart « Saboter », phase de sabotage que l'hôte ne peut pas sauter (la manche part dès que
// tout le monde a choisi, ou à la fin du temps), effet chez la cible (brouillard), récapitulatif, pas de sabotage à la
// dernière manche. Depuis la racine du dépôt : node tests/e2e_sabotage.js [dossier des captures]
const { chromium } = require("./pw");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8884, URL = "http://localhost:" + PORT + "/";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (ok, msg) => { console.log((ok ? "OK   " : "ÉCHEC") + " " + msg); if (!ok) process.exitCode = 1; };
const shot = process.argv[2]; // dossier facultatif pour les captures d'écran
const good = async (p) => { await p.evaluate("QJ.submitGuess(QJ.A.R.game.t)"); await wait(150); await p.evaluate("(()=>{const R=QJ.A.R; R.pin={x:R.info.x,y:R.info.y}; QJ.validatePin();})()"); };
const meh = async (p) => { await p.evaluate("QJ.submitGuess(QJ.A.R.game.t === 'Minecraft' ? 'Terraria' : 'Minecraft')"); await wait(100); await p.evaluate("QJ.submitGuess(QJ.A.R.game.t)"); await wait(150); await p.evaluate("(()=>{const R=QJ.A.R; R.pin={x:(R.info.x+0.45)%1,y:(R.info.y+0.45)%1}; QJ.validatePin();})()"); };
const bad = async (p) => { for (let k = 0; k < 3; k++) { await p.evaluate("QJ.submitGuess(QJ.A.R.game.t === 'Minecraft' ? 'Terraria' : 'Minecraft')"); await wait(80); } };
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js")], { env: Object.assign({}, process.env, { PORT: String(PORT), QJ_JEUX: "gtav,botw,skyrim,rdr2" }), stdio: "ignore" });
  await wait(800);
  const b = await chromium.launch(); const errs = [];
  const open = async (n) => { const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.on("pageerror", (e) => errs.push(n + ": " + e)); await p.goto(URL); await p.fill("#pseudo", n); await wait(400); return p; };
  try {
    const H = await open("Hôte"), G1 = await open("Moyen"), G2 = await open("Dernier");
    await H.click("#bHost"); await wait(900);
    check(await H.isVisible("#sabSetting"), "réglage « Sabotages » visible à plusieurs");
    await H.click("#settings .seg[data-k='sab'] button[data-v='2']"); await wait(100);
    await H.click("#settings [data-step='-1']"); await wait(100); // 4 manches
    const code = (await H.innerText("#codeBox")).trim();
    for (const G of [G1, G2]) { await G.fill("#joinCode", code); await G.click("#bJoin"); await G.waitForFunction("QJ.A.screen === 'lobby'"); }
    await wait(800);
    for (const P of [G1, G2, H]) { await P.click("#bReady"); await wait(250); }
    for (const P of [H, G1, G2]) await P.waitForFunction("QJ.A.R && QJ.A.R.phase === 'name'", null, { timeout: 15000 });
    await wait(3500);
    // manche 1 : l'hôte trouve du premier coup (pas de bouclier pour autant), Moyen se trompe une fois, Dernier rate
    await good(H); await meh(G1); await bad(G2);
    for (const P of [H, G1, G2]) await P.waitForFunction("QJ.A.screen === 'reveal'", null, { timeout: 15000 });
    await wait(800);
    const st1 = await H.evaluate("QJ.A.st.sb");
    const u = {}; for (const [k, P] of [["H", H], ["G1", G1], ["G2", G2]]) u[k] = await P.evaluate("QJ.A.uid");
    check(st1 && JSON.stringify(st1.can) === JSON.stringify([u.G2]) && !("tok" in st1), "droit de saboter pour le dernier seulement, sans jeton (" + JSON.stringify(st1 && st1.can) + ")");
    check(!(st1.sh || []).length, "pas de bouclier pour le jeu trouvé du premier coup");
    check(!(await H.$("#rvTable .shi")) && !(await G1.$("#rvTable .shi")) && !(await G2.$("#rvTable .shi")), "pas d'icône de bouclier : personne n'est protégé");
    check(await G2.isVisible("#sabCard") && !(await H.isVisible("#sabCard")) && !(await G1.isVisible("#sabCard")), "encart « Saboter » chez le dernier seulement");
    if (shot) { await G2.evaluate("document.getElementById('sabCard').scrollIntoView()"); await G2.screenshot({ path: shot + "/sab-encart.png", fullPage: false }); }
    const diffs = await G2.evaluate(() => new Promise((res) => { const el = document.getElementById("sabCard"); const seen = [el.innerHTML]; const mo = new MutationObserver(() => seen.push(el.innerHTML)); mo.observe(el, { childList: true, subtree: true, characterData: true }); setTimeout(() => { mo.disconnect(); res(seen); }, 3000); }));
    check(diffs.length === 1, "encart stable (pas reconstruit sous le doigt à chaque signal de vie) : " + (diffs.length - 1) + " fois en 3 s");
    const hostBtn = await G2.$("#sabCard button[data-sab-t='" + u.H + "']");
    check(hostBtn && !(await hostBtn.isDisabled()), "l'hôte, premier avec un jeu trouvé du premier coup, peut être visé");
    // l'hôte lance la suite : phase de sabotage, pas de manche suivante tant que le dernier n'a pas choisi
    await H.click("#bNext"); await wait(700);
    check((await H.evaluate("QJ.A.st.ph")) === "sab" && await H.isVisible("#sabWait") && !(await H.isVisible("#bNext")), "phase de sabotage : « Manche 2 dans … s », l'hôte ne peut pas passer");
    check(/Choisit/.test(await G1.innerText("#sabPhase")), "les autres voient le détenteur qui choisit");
    if (shot) await H.screenshot({ path: shot + "/sab-phase.png" });
    const tapNoClick = (P, sel) => P.evaluate((sel) => {
      const b = document.querySelector(sel), r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      const t = new Touch({ identifier: 7, target: b, clientX: x, clientY: y, screenX: x, screenY: y });
      b.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, cancelable: true, touches: [t], targetTouches: [t], changedTouches: [t] }));
      b.dispatchEvent(new TouchEvent("touchend", { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t] }));
    }, sel);
    await tapNoClick(G2, "#sabCard button[data-sab-t='" + u.G1 + "']"); await wait(900); // le clic qui suit un toucher est ignoré 800 ms
    check(await G2.evaluate((u) => document.querySelector("#sabCard button[data-sab-t='" + u + "']").classList.contains("on"), u.G1), "cible choisie au toucher, sans clic (iPhone)");
    await G2.click("#sabCard button[data-sab-x='fog']"); await wait(100);
    await G2.click("#sabCard button[data-sab-act='go']");
    // tout le monde a choisi : la manche 2 part avant la fin des 15 s
    const t0 = Date.now();
    await G1.waitForFunction("QJ.A.R && QJ.A.R.i === 1 && QJ.A.screen === 'game'", null, { timeout: 8000 });
    check(Date.now() - t0 < 5000, "manche 2 lancée dès que le sabotage est choisi (" + (Date.now() - t0) + " ms)");
    await wait(600);
    check((await G1.evaluate("QJ.A.R.sab && QJ.A.R.sab.x")) === "fog" && await G1.evaluate("document.getElementById('game').classList.contains('fogged')"), "la cible a l'image floue");
    check(/Dernier t'a brouillé/.test(await G1.innerText("#sabAnn")), "annonce « Dernier t'a brouillé ! » chez la cible");
    if (shot) await G1.screenshot({ path: shot + "/sab-annonce.png" });
    check(!(await H.evaluate("document.getElementById('game').classList.contains('fogged')")), "les autres voient l'image nette");
    check((await H.evaluate("QJ.A.st.sb.can.length")) === 0, "droit de saboter éteint au départ de la manche (rien n'est gardé)");
    check(!!(await H.$("#hChips .sabi")), "icône du sabotage à côté de la cible dans le classement de la manche");
    await wait(10500);
    check(!(await G1.evaluate("document.getElementById('game').classList.contains('fogged')")), "image redevenue nette au bout de 10 s");
    // manche 2 : personne ne choisit pendant la phase → départ à la fin du temps
    await good(H); await good(G1); await bad(G2);
    for (const P of [H, G1, G2]) await P.waitForFunction("QJ.A.screen === 'reveal'", null, { timeout: 15000 });
    await wait(600);
    check(/Dernier.*a brouillé.*Moyen/s.test(await H.innerText("#sabFeed")), "récapitulatif « Dernier a brouillé Moyen » aux résultats");
    if (shot) await H.screenshot({ path: shot + "/sab-bilan.png" });
    const st2 = await H.evaluate("QJ.A.st.sb");
    check(st2.no.includes(u.G1), "la cible de cette manche est protégée à la suivante");
    check(JSON.stringify(st2.can) === JSON.stringify([u.G2]) && !(st2.sh || []).length, "droit recalculé sur le classement du moment (Dernier), pas de bouclier");
    check(!!(await G1.$("#rvTable .shi")) && !(await H.$("#rvTable .shi")), "icône de protection chez la cible de cette manche seulement");
    check(!/Bouclier|Protégé/.test(await G1.innerText("#rvTable")), "icône seule, sans texte visible");
    if (shot) await (await G1.$("#rvTable")).screenshot({ path: shot + "/sab-bouclier.png" });
    const hb2 = await G2.$("#sabCard button[data-sab-t='" + u.H + "']"), gb2 = await G2.$("#sabCard button[data-sab-t='" + u.G1 + "']");
    check(hb2 && !(await hb2.isDisabled()) && gb2 && await gb2.isDisabled(), "l'hôte (sans erreur) peut être visé, Moyen (sabotée à cette manche) non");
    // personne à viser (on protège aussi l'hôte, état de l'hôte publié) : le détenteur passe tout seul
    await H.evaluate((h) => { QJ.A.st = Object.assign({}, QJ.A.st, { sb: Object.assign({}, QJ.A.st.sb, { no: QJ.A.st.sb.no.concat([h]) }) }); QJ.publish(); }, u.H); await wait(900);
    check(/Personne devant toi ne peut être visé/.test(await G2.innerText("#sabCard")) && !(await G2.$("#sabCard button[data-sab-act='go']")), "sans cible possible : message, rien à choisir");
    check((await H.evaluate("QJ.A.st.ph")) === "rev" && (await H.evaluate("(()=>{const g=document.getElementById('bNext');return !g.classList.contains('hidden')})()")), "sans cible possible : pas d'attente, « Manche suivante » disponible");
    // on rend l'hôte ciblable pour tester le reste de la phase
    await H.evaluate((g) => { QJ.A.st = Object.assign({}, QJ.A.st, { sb: Object.assign({}, QJ.A.st.sb, { no: [g] }) }); QJ.publish(); }, u.G1); await wait(900);
    const holder = [[H, u.H], [G1, u.G1], [G2, u.G2]].find(([, id]) => st2.can.includes(id));
    if (holder) {
      await holder[0].click("#sabCard button[data-sab-act='pass']"); await wait(400);
      check(/ne sabotes personne/.test(await holder[0].innerText("#sabCard")), "« Passer » : personne n'est saboté");
      await holder[0].click("#sabCard button[data-sab-act='undo']"); await wait(900);
      check(!!(await holder[0].$("#sabCard button[data-sab-act='go']")), "« Annuler » : retour au choix");
    }
    await H.click("#bNext"); await wait(500);
    check((await H.evaluate("QJ.A.st.ph")) === "sab", "nouvelle phase de sabotage");
    await H.evaluate("(()=>{const e=document.querySelector('#sabPhase .spin'); if (e) e.dataset.k='1'; const b=document.querySelector('#sabPhase .sbar i'); if (b) b.dataset.k='1';})()");
    await wait(2300);
    check(await H.evaluate("!!document.querySelector('#sabPhase .spin[data-k]') && !!document.querySelector('#sabPhase .sbar i[data-k]')"), "phase : roue et barre gardées d'une seconde à l'autre (pas reconstruites)");
    check(/linear/.test(await H.evaluate("document.querySelector('#sabPhase .sbar i').style.transition")), "phase : barre en une seule transition linéaire");
    await H.waitForFunction("QJ.A.st.ph === 'play' && QJ.A.st.i === 2", null, { timeout: 20000 });
    check(true, "sans choix, la manche 3 part à la fin du temps");
    // manche 3 (avant-dernière) : plus de saboteurs ni de phase, mention « Dernière manche » ; l'hôte passe par
    // « Précise ! » (nom de la série) avant de trouver : l'aide est notée
    for (const P of [H, G1, G2]) await P.waitForFunction("QJ.A.R && QJ.A.R.i === 2 && QJ.A.R.phase === 'name'", null, { timeout: 15000 });
    await wait(400);
    await H.evaluate("(()=>{ const g = QJ.A.R.game, m = QJ.A.matcher; QJ.submitGuess(m.seriesById[g.s].t); })()"); await wait(150);
    check(await H.evaluate("QJ.A.R.phase === 'name' && QJ.A.R.errors === 0 && QJ.A.R.prec === 1"), "« Précise ! » (nom de la série) : ni erreur ni jeu trouvé, aide notée");
    await good(H); await good(G1); await bad(G2);
    for (const P of [H, G1, G2]) await P.waitForFunction("QJ.A.screen === 'reveal'", null, { timeout: 15000 });
    await wait(500);
    check(/Dernière manche/.test(await H.innerText("#sabNote")) && !(await G2.isVisible("#sabCard")), "avant la dernière manche : pas de sabotage, mention affichée");
    const st3 = await H.evaluate("QJ.A.st.sb");
    check(!(st3.sh || []).length, "toujours aucun bouclier");
    await H.click("#bNext"); await wait(600);
    check((await H.evaluate("QJ.A.st.ph")) === "play", "dernière manche lancée directement");
    // autres effets, appliqués à la main pendant la dernière manche (même code que pour un vrai sabotage)
    for (const P of [H, G1, G2]) await P.waitForFunction("QJ.A.R && QJ.A.R.i === 3 && QJ.A.R.phase === 'name'", null, { timeout: 15000 });
    await H.evaluate((f) => { QJ.A.R.sab = { f, t: QJ.A.uid, x: "tries" }; }, u.G2);
    await H.evaluate("QJ.submitGuess(QJ.A.R.game.t === 'Minecraft' ? 'Terraria' : 'Minecraft')"); await wait(100);
    check((await H.$$("#tries i")).length === 2, "un essai de moins : 2 pastilles au lieu de 3");
    await G1.evaluate((f) => { QJ.A.R.sab = { f, t: QJ.A.uid, x: "help" }; }, u.G2);
    await G1.fill("#gInput", "Grand"); await G1.dispatchEvent("#gInput", "input"); await wait(250);
    check(!(await G1.isVisible("#sugg")), "sans aide : pas de suggestions");
    await G2.evaluate((f) => { QJ.A.R.sab = { f, t: QJ.A.uid, x: "map" }; QJ.A.R.t0 = Date.now() - 20000; }, u.G1);
    await wait(1500);
    check(await G2.isVisible("#hSab") && !/\d+ s/.test(await G2.innerText("#hSab")), "carte cachée : pas de décompte tant que le jeu n'est pas trouvé (" + JSON.stringify(await G2.innerText("#hSab")) + ")");
    await G2.evaluate("QJ.submitGuess(QJ.A.R.game.t)"); await wait(500);
    check(await G2.isVisible("#mapVeil") && /Carte masquée/.test(await G2.innerText("#mapVeil")), "carte cachée : voile sur la carte");
    check(/1[45] s/.test(await G2.innerText("#mapVeil")), "carte cachée : les 15 s partent quand il faut placer le lieu (" + JSON.stringify(await G2.innerText("#mapVeil")) + ")");
    if (shot) await G2.screenshot({ path: shot + "/sab-carte.png" });
    await G2.evaluate("(()=>{const R=QJ.A.R; R.pin={x:R.info.x,y:R.info.y}; QJ.validatePin();})()"); await wait(200);
    check((await G2.evaluate("QJ.A.R.phase")) === "map", "carte cachée : impossible de valider une position tant que le voile est là");
    check(errs.length === 0, "erreurs JS : " + (errs.join(" | ") || "aucune"));
  } catch (e) { console.log("ÉCHEC", e); process.exitCode = 1; } finally { srv.kill(); await b.close(); process.exit(); }
})();
