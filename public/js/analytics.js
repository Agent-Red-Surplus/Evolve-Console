/* Evolve Console: complete live telemetry and local save analytics. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  let currentSave = null;
  let liveConnected = false;
  let allDataRows = [];
  const GAME_ORIGIN = "https://evolve-modded-d6d9e.web.app";
  const isObj = (v) => v !== null && typeof v === "object";
  const isRecord = (v) => isObj(v) && !Array.isArray(v);
  const num = (v) => typeof v === "number" && Number.isFinite(v) ? v : (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
  const fmt = (v) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(v);
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const entries = (o) => isRecord(o) ? Object.entries(o) : [];
  const displayValue = (v) => {
    if (v === null) return "null";
    if (typeof v === "object") {
      try { return JSON.stringify(v); } catch { return "[object]"; }
    }
    return String(v);
  };

  function decode(raw) {
    const text = raw.trim().replace(/^["']|["']$/g, "");
    if (!text) throw new Error("The file is empty.");
    try {
      const parsed = JSON.parse(text);
      if (isRecord(parsed)) return parsed;
      if (typeof parsed === "string") return decode(parsed);
      throw new Error("JSON must contain an Evolve save object.");
    } catch (jsonError) {
      if (jsonError.message.includes("Evolve save object")) throw jsonError;
    }
    if (!window.LZString) throw new Error("The compression decoder did not load.");
    const unpacked = LZString.decompressFromBase64(text);
    if (!unpacked) throw new Error("This does not look like a valid Evolve Base64 export.");
    const parsed = JSON.parse(unpacked);
    if (!isRecord(parsed)) throw new Error("The decoded save is not an Evolve game-state object.");
    return parsed;
  }

  // Evolve stores resources in global.resource. Keep the game's separate
  // diff/delta/rate fields separate instead of guessing which one is "rate".
  function analyzeResources(g) {
    return entries(g.resource).map(([name,r]) => ({
      name, current:num(r.amount), max:num(r.max), diff:num(r.diff), delta:num(r.delta),
      rate:num(r.rate), value:num(r.value), gen:num(r.gen), gen_d:num(r.gen_d),
      display:r.display, bar:r.bar, raw:r
    }));
  }

  // Prestige currencies are stored separately from ordinary resources.
  // Evolve's current prestige balance is global.prestige[name].count.
  function analyzePrestige(g) {
    return entries(g.prestige).map(([name,p]) => ({
      name, count:num(p && p.count), raw:p
    })).filter(p => p.count !== null || isRecord(p.raw));
  }

  // Evolve building state is initialized by initStruct() from struct().d and
  // saved under global[sector][building], with count inside the d object.
  // Detect that real schema across all game sectors, including nested additions.
  function analyzeBuildings(g) {
    const sectorNames = ["city","space","interstellar","portal","eden","tauceti","civic"];
    const found = [];
    const seen = new WeakSet();
    function walk(value, sector, path) {
      if (!isRecord(value) || seen.has(value)) return;
      seen.add(value);
      const data = isRecord(value.d) ? value.d : value;
      const count = num(data.count);
      const hasBuildingShape = isRecord(value.d) && count !== null;
      if (hasBuildingShape || (!isRecord(value.d) && Object.prototype.hasOwnProperty.call(value,"count") && count !== null)) {
        found.push({
          sector, name:path, count:count ?? 0, on:num(data.on),
          details:Object.fromEntries(Object.entries(data).filter(([k])=>!["count","on"].includes(k)))
        });
      }
      for (const [key,child] of Object.entries(value)) {
        if (key === "d" || key === "p") continue;
        if (isRecord(child)) walk(child,sector,path ? path+"."+key : key);
      }
    }
    for (const sector of sectorNames) walk(g[sector],sector,"");
    return found;
  }

  // Exhaustive scalar/object-leaf index of the received game state.
  // No arbitrary depth, item-count, or section exclusions: every saved field
  // can be found here, including settings, history and nested systems.
  function flattenAll(root) {
    const rows = [];
    const seen = new WeakSet();
    function walk(value,path) {
      if (value !== null && typeof value === "object") {
        if (seen.has(value)) { rows.push([path,"[Repeated reference]"]); return; }
        seen.add(value);
        const keys = Array.isArray(value) ? value.map((_,i)=>String(i)) : Object.keys(value);
        if (!keys.length) rows.push([path || "(root)",Array.isArray(value) ? "[]" : "{}"]);
        for (const key of keys) walk(value[key],Array.isArray(value) ? path+"["+key+"]" : (path ? path+"."+key : key));
      } else {
        rows.push([path || "(root)",displayValue(value)]);
      }
    }
    walk(root,"");
    return rows;
  }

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
    setLiveStatus(true,event.data.sentAt);
    render(event.data.state,"Live Evolve game");
    $("mode").textContent = "LIVE CONNECTED";
    $("save-title").textContent = "Live game state";
    $("import-status").textContent = "Receiving live stats directly from Evolve.";
  });
  if (window.opener && !window.opener.closed) {
    window.opener.postMessage({type:"EVOLVE_CONSOLE_READY"},GAME_ORIGIN);
  }

  function metric(label,value,sub="") {
    return '<article class="metric-card"><div class="muted">'+esc(label)+'</div><div class="metric-value">'+esc(value)+'</div><div class="muted metric-sub">'+esc(sub)+'</div></article>';
  }
  function renderTable(headers,rows,empty) {
    if (!rows.length) return '<p class="muted">'+esc(empty)+'</p>';
    return '<div class="table-scroll"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(row=>'<tr>'+row.map(cell=>'<td>'+esc(cell == null ? "—" : cell)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  }
  function drawAllData(filter="") {
    const q=filter.trim().toLowerCase();
    const rows=q ? allDataRows.filter(([p,v])=>p.toLowerCase().includes(q)||v.toLowerCase().includes(q)) : allDataRows;
    $("all-data-summary").innerHTML = renderTable(["Full game-state path","Value"],rows,"No fields were found in the received game state.");
    $("all-data-count").textContent = rows.length.toLocaleString()+" / "+allDataRows.length.toLocaleString()+" fields";
  }

  function render(g,filename) {
    currentSave=g;
    const resources=analyzeResources(g);
    const prestige=analyzePrestige(g);
    const buildings=analyzeBuildings(g);
    const technologies=entries(g.tech).map(([name,level])=>({name,level:num(level),raw:level}));
    const stats=flattenAll(g.stats || {});
    const allFields=flattenAll(g);
    allDataRows=allFields;
    const species=g.race && (g.race.species || g.race.name) || "Unknown";
    const resourceTotal=resources.reduce((a,r)=>a+(r.amount ?? 0),0);
    const built=buildings.filter(b=>b.count>0).length;
    const meta=[
      metric("Game version",g.version ?? "Not present","Version stored in game state"),
      metric("Species",species,"Current race"),
      metric("Resource types",fmt(resources.length),"Every entry in global.resource"),
      metric("Building types",fmt(buildings.length),"Every initialized structure detected"),
      metric("Built structures",fmt(built),"Structures with count above zero"),
      metric("Technologies",fmt(technologies.length),"Every entry in global.tech"),
      metric("Indexed fields",fmt(allFields.length),"Complete recursive game-state index"),
      metric("Game days",fmt(num(g.stats?.days) ?? 0),"Recorded in game statistics")
    ];
    $("save-meta").innerHTML=meta.join("");

    $("resource-summary").innerHTML=renderTable(
      ["Resource","Current amount","Capacity (max)","Diff","Delta","Rate","Base value","Generation","Gen delta","Visible","Details"],
      resources.sort((a,b)=>(b.current??0)-(a.current??0)).map(r=>[
        r.name,r.current===null?"Not provided":fmt(r.current),r.max===null?"—":fmt(r.max),
        r.diff===null?"—":fmt(r.diff),r.delta===null?"—":fmt(r.delta),r.rate===null?"—":fmt(r.rate),
        r.value===null?"—":fmt(r.value),r.gen===null?"—":fmt(r.gen),r.gen_d===null?"—":fmt(r.gen_d),
        r.display===undefined?"—":String(r.display),displayValue(r.raw)
      ]),"No resources found in global.resource.");

    $("prestige-summary").innerHTML=renderTable(
      ["Prestige currency","Current count","Other saved fields"],
      prestige.sort((a,b)=>a.name.localeCompare(b.name)).map(p=>[
        p.name,p.count===null?"Not provided":fmt(p.count),
        displayValue(Object.fromEntries(entries(p.raw).filter(([k])=>k!=="count")))
      ]),
      "No prestige currencies found in global.prestige.");

    $("building-summary").innerHTML=renderTable(
      ["Sector","Building path","Count","Active / on","Other saved fields"],
      buildings.sort((a,b)=>a.sector.localeCompare(b.sector)||a.name.localeCompare(b.name)).map(b=>[
        b.sector,b.name,b.count,b.on===null?"—":fmt(b.on),displayValue(b.details)
      ]),"No initialized building structures were detected. The full data explorer below still lists every sector field.");

    $("tech-summary").innerHTML=renderTable(
      ["Technology","Level / saved value"],
      technologies.map(t=>[t.name,t.level===null?displayValue(t.raw):fmt(t.level)]),
      "No technology entries found in global.tech.");

    $("stats-summary").innerHTML=renderTable(["Statistic path","Value"],stats,
      "No statistics found in global.stats.");

    $("all-data-count").textContent=allFields.length.toLocaleString()+" fields";
    drawAllData($("data-filter").value);
    $("save-title").textContent=filename || "Evolve game state";
    if(!liveConnected) $("save-status").textContent="Decoded locally. Nothing has been uploaded.";
    $("save-results").hidden=false;
    $("demo-banner").hidden=true;
    $("import-status").textContent="Successfully decoded an Evolve save.";
  }

  $("data-filter").addEventListener("input",()=>drawAllData($("data-filter").value));
  $("save-file").addEventListener("change",async(event)=>{
    const file=event.target.files && event.target.files[0];
    if(file) importText(await file.text(),file.name);
  });
  function importText(text,name) {
    try { render(decode(text),name); }
    catch(e) { $("import-status").textContent=e.message || "Could not decode this save."; }
  }
  $("decode-button").addEventListener("click",()=>importText($("save-text").value,"Pasted Evolve export"));
  $("reset-button").addEventListener("click",()=>{
    if(liveConnected) return;
    currentSave=null; allDataRows=[];
    $("save-results").hidden=true; $("demo-banner").hidden=false;
    $("import-status").textContent="No save imported.";
    $("save-file").value=""; $("save-text").value="";
  });
  $("download-json").addEventListener("click",()=>{
    if(!currentSave) return;
    const blob=new Blob([JSON.stringify(currentSave,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a"); link.href=url; link.download="evolve-complete-state.json"; link.click();
    URL.revokeObjectURL(url);
  });
})();