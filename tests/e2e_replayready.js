// Fin de partie à deux, « Rejouer » chez l'hôte et chez l'invité (dans les deux ordres), puis « Je suis prêt » des
// deux côtés : chacun doit voir son état (bouton, étiquette « Prêt », compteur) et la partie doit repartir ; deux pages
// qui se croient hôtes (relève en fin de partie) : celle que le serveur refuse redevient invitée (v1.10.1).
// Depuis la racine du dépôt : node tests/e2e_replayready.js
const { chromium } = require("./pw");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8886, URL = "http://localhost:" + PORT + "/";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (ok, msg) => { console.log((ok ? "OK   " : "ÉCHEC") + " " + msg); if (!ok) process.exitCode = 1; };
const good = async (p) => { await p.evaluate("QJ.submitGuess(QJ.A.R.game.t)"); await wait(150); await p.evaluate("(()=>{const R=QJ.A.R; R.pin={x:R.info.x,y:R.info.y}; QJ.validatePin();})()"); };
const state = (P) => P.evaluate(() => ({ btn: document.getElementById("bReady").textContent, vis: !document.getElementById("bReady").classList.contains("hidden"), info: document.getElementById("readyInfo").textContent, tags: [...document.querySelectorAll("#playersList .pl")].map((e) => e.textContent.replace(/\s+/g, " ").trim()), ph: QJ.A.st && QJ.A.st.ph, scr: QJ.A.screen, ready: QJ.A.ready }));
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js")], { env: Object.assign({}, process.env, { PORT: String(PORT), QJ_JEUX: "gtav,botw,skyrim,rdr2" }), stdio: "ignore" });
  await wait(800);
  const b = await chromium.launch(); const errs = [];
  const open = async (n) => { const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.on("pageerror", (e) => errs.push(n + ": " + e)); await p.goto(URL); await p.fill("#pseudo", n); await wait(400); return p; };
  const playToEnd = async (H, G) => {
    for (const P of [H, G]) await P.waitForFunction("QJ.A.R && QJ.A.R.phase === 'name'", null, { timeout: 15000 });
    await wait(3500);
    const n = await H.evaluate("QJ.A.st.seq.length");
    for (let i = 0; i < n; i++) {
      for (const P of [H, G]) await P.waitForFunction((i) => QJ.A.R && QJ.A.R.i === i && QJ.A.R.phase === "name", i, { timeout: 15000 });
      await good(H); await good(G);
      for (const P of [H, G]) await P.waitForFunction("QJ.A.screen === 'reveal'", null, { timeout: 15000 });
      await wait(400);
      await H.click("#bNext"); await wait(400);
    }
    for (const P of [H, G]) await P.waitForFunction("QJ.A.screen === 'final'", null, { timeout: 15000 });
    await wait(800);
  };
  try {
    const H = await open("Hôte"), G = await open("Invité");
    await H.click("#bHost"); await wait(900);
    for (let k = 0; k < 4; k++) { await H.click("#settings [data-step='-1']"); await wait(60); }
    const code = (await H.innerText("#codeBox")).trim();
    await G.fill("#joinCode", code); await G.click("#bJoin"); await G.waitForFunction("QJ.A.screen === 'lobby'");
    await wait(800);
    for (const P of [G, H]) { await P.click("#bReady"); await wait(300); }
    for (const [label, first, second] of [["l'invité d'abord", "G", "H"], ["l'hôte d'abord", "H", "G"]]) {
      await playToEnd(H, G);
      const P = { H, G };
      await P[first].click("#bAgain"); await wait(700);
      if (await P[second].isVisible("#bAgain")) await P[second].click("#bAgain");
      await wait(900);
      for (const X of [H, G]) await X.waitForFunction("QJ.A.screen === 'lobby' && QJ.A.st && QJ.A.st.ph === 'lobby'", null, { timeout: 8000 }).catch(() => {});
      await H.click("#bReady"); await wait(700);
      const sH = await state(H), sG = await state(G);
      check(/Prêt !/.test(sH.btn) && /1\/2/.test(sH.info), label + " : l'hôte voit son état après « Je suis prêt » (" + JSON.stringify(sH) + ")");
      check(/1\/2/.test(sG.info) && sG.tags.some((t) => /Hôte/.test(t) && /Prêt/.test(t)), label + " : l'invité voit l'hôte prêt (" + JSON.stringify(sG) + ")");
      await G.click("#bReady"); await wait(300);
      const sG2 = await state(G);
      check(/Prêt !/.test(sG2.btn) || sG2.scr === "game", label + " : l'invité voit son état (" + JSON.stringify(sG2) + ")");
      await H.waitForFunction("QJ.A.st && QJ.A.st.ph === 'play'", null, { timeout: 6000 }).then(() => check(true, label + " : la partie repart quand les deux sont prêts"), () => check(false, label + " : la partie repart quand les deux sont prêts"));
    }
    // deux pages qui se croient hôtes du salon (relève en fin de partie) : celle que le serveur refuse redevient invitée
    await playToEnd(H, G);
    await H.click("#bAgain"); await wait(1200);
    await G.waitForFunction("QJ.A.screen === 'lobby' && QJ.A.st && QJ.A.st.ph === 'lobby'", null, { timeout: 8000 });
    await G.evaluate("(()=>{ const A = QJ.A; A.mode = 'host'; A.gen = 'zzzz1234'; A.myPeer = '0'; A.ready = true; A.st = Object.assign({}, A.st, { gen: 'zzzz1234', term: (A.st.term || 0) + 1 }); QJ.publish(); })()");
    await wait(2500);
    const g2 = await G.evaluate("({ mode: QJ.A.mode, gen: QJ.A.gen, ready: QJ.A.ready })"), hgen = await H.evaluate("QJ.A.gen");
    check(g2.mode === "guest" && g2.gen === hgen, "second hôte refusé par le serveur : redevient invité du salon de l'hôte (" + JSON.stringify(g2) + ")");
    check(g2.ready === true, "son « Prêt » est gardé");
    await H.click("#bReady");
    await H.waitForFunction("QJ.A.st && QJ.A.st.ph === 'play'", null, { timeout: 6000 }).then(() => check(true, "la partie repart"), () => check(false, "la partie repart"));
    check(!errs.length, "erreurs JS : " + (errs.join(" | ") || "aucune"));
  } catch (e) { console.log("ÉCHEC", e); process.exitCode = 1; }
  finally { await b.close(); srv.kill(); }
})();
