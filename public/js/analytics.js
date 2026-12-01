/* Evolve Console: live telemetry and local save analytics. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  let currentSave = null;
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const num = (v) => typeof v === "number" && Number.isFinite(v) ? v : (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
  const fmt = (v) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(v);
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const entries = (o) => isObj(o) ? Object.entries(o) : [];
  const sum = (arr) => arr.reduce((a,b) => a + b, 0);

  function decode(raw) {
    const text = raw.trim().replace(/^["']|["']$/g, "");
    if (!text) throw new Error("The file is empty.");
    try {
      const parsed = JSON.parse(text);
      if (isObj(parsed)) return parsed;
      if (typeof parsed === "string") return decode(parsed);
      throw new Error("JSON must contain an Evolve save object.");
    } catch (jsonError) {
      if (jsonError.message.includes("Evolve save object")) throw jsonError;
    }
    if (!window.LZString) throw new Error("The compression decoder did not load.");
    const unpacked = LZString.decompressFromBase64(text);
    if (!unpacked) throw new Error("This does not look like a valid Evolve Base64 export.");
    let parsed;
    try { parsed = JSON.parse(unpacked); } catch { throw new Error("The text was decompressed, but it was not valid JSON."); }
    if (!isObj(parsed)) throw new Error("The decoded save is not an Evolve game-state object.");
    return parsed;
  }

  function flattenScalars(value, prefix="", out=[], depth=0) {
    if (depth > 7 || out.length >= 800 || value == null) return out;
    if (Array.isArray(value)) {
      value.forEach((v,i) => flattenScalars(v, prefix ? prefix+"["+i+"]" : "["+i+"]", out, depth+1));
    } else if (isObj(value)) {
      for (const [key,v] of Object.entries(value)) {
        if (key === "graphs" || key === "graph" || key === "history" || key === "logs") continue;
        flattenScalars(v, prefix ? prefix+"."+key : key, out, depth+1);
      }
    } else if (["number","string","boolean"].includes(typeof value)) {
      out.push([prefix || "value", value]);
    }
    return out;
  }

  function analyze(g) {
    const resources = entries(g.resource).map(([name,r]) => ({
      name,
      amount: num(r && (r.amount ?? r.value)),
      rate: num(r && (r.diff ?? r.delta ?? r.rate)),
      max: num(r && r.max),
      crates: num(r && r.crates),
      display: r && r.display
    })).filter(x => x.amount !== null || x.rate !== null || x.max !== null);
    const sectors = ["city","space","interstellar","portal","eden","tauceti","civic"];
    const buildings = [];
    for (const sector of sectors) {
      for (const [name,item] of entries(g[sector])) {
        if (!isObj(item)) continue;
        const count = num(item.count ?? item.level ?? item.on);
        if (count !== null && count > 0) buildings.push({sector,name,count});
      }
    }
    const technologies = flattenScalars(g.tech).map(([name,level]) => ({name,level:num(level)}))
      .filter(x => x.level !== null);
    const stats = flattenScalars(g.stats);
    const extraSections = ["evolution","race","genes","blood","prestige","arpa","power"];
    const progress = [];
    for (const section of extraSections) {
      if (g[section] !== undefined) {
        for (const [key,value] of flattenScalars(g[section], section)) progress.push([key,value]);
      }
    }
    const resourceTotal = sum(resources.map(x => x.amount ?? 0));
    const population = resources.find(x => /^(population|citizen|people)$/i.test(x.name));
    return {resources,buildings,technologies,stats,progress,resourceTotal,population};
  }

  const GAME_ORIGIN = "https://evolve-modded-d6d9e.web.app";
  let liveConnected = false;
  function setLiveStatus(connected, sentAt) {
    liveConnected = connected;
    $("mode").textContent = connected ? "LIVE CONNECTED" : "WAITING FOR GAME";
    $("mode").style.borderColor = connected ? "#315e50" : "#705c32";
    $("mode").style.color = connected ? "var(--accent)" : "var(--warn)";
    $("connection-heading").textContent = connected ? "Live connection active." : "Waiting for Evolve…";
    $("demo-banner").hidden = connected;
    $("save-status").textContent = connected
      ? "Live game state · Updated " + new Date(sentAt || Date.now()).toLocaleTimeString() + " · Data remains local"
      : "No live game connection.";
  }
  window.addEventListener("message", (event) => {
    if (event.origin !== GAME_ORIGIN || !event.data || event.data.type !== "EVOLVE_LIVE_STATE") return;
    if (!event.data.state || typeof event.data.state !== "object") return;
    setLiveStatus(true, event.data.sentAt);
    render(event.data.state, "Live Evolve game");
    $("mode").textContent = "LIVE CONNECTED";
    $("save-title").textContent = "Live game state";
    $("import-status").textContent = "Receiving live stats directly from Evolve.";
  });
  if (window.opener && !window.opener.closed) {
    window.opener.postMessage({ type: "EVOLVE_CONSOLE_READY" }, GAME_ORIGIN);
  }

  function metric(label,value,sub="") {
    return '<article class="metric-card"><div class="muted">'+esc(label)+'</div><div class="metric-value">'+esc(value)+'</div><div class="muted metric-sub">'+esc(sub)+'</div></article>';
  }
  function renderTable(headers, rows, empty) {
    if (!rows.length) return '<p class="muted">'+esc(empty)+'</p>';
    return '<div class="table-scroll"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(row=>'<tr>'+row.map(cell=>'<td>'+esc(cell == null ? "—" : cell)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  }
  function render(g, filename) {
    currentSave = g;
    const a = analyze(g);
    const species = g.race && (g.race.species || g.race.name) || "Unknown";
    const version = g.version ?? "Not present";
    const gameDays = g.stats && (g.stats.days ?? g.stats.tdays);
    const meta = [
      metric("Game version", version, "Version stored in game state"),
      metric("Species", species, "Current race"),
      metric("Resource types", fmt(a.resources.length), "Resource entries with numeric values"),
      metric("Built structures", fmt(a.buildings.length), "Positive counts across game sectors"),
      metric("Game days", gameDays == null ? "—" : fmt(gameDays), "Recorded in game statistics"),
      metric("Technologies", fmt(a.technologies.length), "Numeric technology entries"),
      metric("Resource total", fmt(a.resourceTotal), "Sum of stored resource amounts"),
      metric("Tracked stat fields", fmt(a.stats.length), "Includes nested statistics")
    ];
    $("save-meta").innerHTML = meta.join("");
    $("resource-summary").innerHTML = renderTable(["Resource","Amount","Change / tick","Maximum","Crates"],
      a.resources.sort((x,y)=>(y.amount??0)-(x.amount??0)).map(x=>[x.name,x.amount===null?"—":fmt(x.amount),x.rate===null?"—":fmt(x.rate),x.max===null?"—":fmt(x.max),x.crates===null?"—":fmt(x.crates)]),
      "No numeric resource entries were found in global.resource.");
    $("building-summary").innerHTML = renderTable(["Sector","Building / entry","Count / level"],
      a.buildings.sort((x,y)=>y.count-x.count).map(x=>[x.sector,x.name,fmt(x.count)]),
      "No positive building counts were found in the recognized sectors.");
    $("tech-summary").innerHTML = renderTable(["Technology","Level"],
      a.technologies.sort((x,y)=>y.level-x.level).map(x=>[x.name,fmt(x.level)]),
      "No numeric technology levels were found.");
    $("stats-summary").innerHTML = renderTable(["Statistic path","Value"],
      a.stats.map(([k,v])=>[k,typeof v==="object"?JSON.stringify(v):String(v)]),
      "No statistics were found in global.stats.");
    $("progress-summary").innerHTML = renderTable(["Game section / field","Value"],
      a.progress.map(([k,v])=>[k,String(v)]),
      "No additional progression fields were found.");
    $("save-title").textContent = filename || "Pasted save";
    if (!liveConnected) $("save-status").textContent = "Decoded locally. Nothing has been uploaded.";
    $("save-results").hidden = false;
    $("demo-banner").hidden = true;
    $("import-status").textContent = "Successfully decoded an Evolve save.";
  }

  function importText(text, name) {
    try { render(decode(text), name); }
    catch (e) { $("import-status").textContent = e.message || "Could not decode this save."; }
  }
  $("save-file").addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    importText(await file.text(), file.name);
  });
  $("decode-button").addEventListener("click", () => importText($("save-text").value, "Pasted Evolve export"));
  $("reset-button").addEventListener("click", () => {
    if (liveConnected) return;
    currentSave = null;
    $("save-results").hidden = true;
    $("demo-banner").hidden = false;
    $("import-status").textContent = "No save imported.";
    $("save-file").value = "";
    $("save-text").value = "";
  });
  $("download-json").addEventListener("click", () => {
    if (!currentSave) return;
    const blob = new Blob([JSON.stringify(currentSave,null,2)],{type:"application/json"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href=url; link.download="evolve-live-state.json"; link.click();
    URL.revokeObjectURL(url);
  });
})();