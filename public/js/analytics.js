/* Evolve Console: local-only save importer and schema-aware analytics. */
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
    if (!unpacked) throw new Error("This does not look like a valid Evolve Base64 export. Use the game's Export Game function and paste the complete result.");
    let parsed;
    try { parsed = JSON.parse(unpacked); } catch { throw new Error("The text was decompressed, but it was not valid JSON."); }
    if (!isObj(parsed)) throw new Error("The decoded save is not an Evolve game-state object.");
    return parsed;
  }

  function analyze(g) {
    const resources = entries(g.resource).map(([name, r]) => ({
      name, amount: num(r && (r.amount ?? r.value)), value: num(r && r.value),
      rate: num(r && (r.rate ?? r.diff ?? r.delta)), max: num(r && r.max)
    })).filter(x => x.amount !== null || x.value !== null || x.rate !== null);
    const sectors = ["city","space","interstellar","portal","eden","tauceti","civic"];
    const buildings = [];
    for (const sector of sectors) for (const [name, item] of entries(g[sector])) {
      if (!isObj(item)) continue;
      const count = num(item.count ?? item.on ?? item.level);
      if (count !== null && count > 0) buildings.push({sector,name,count});
    }
    const technologies = entries(g.tech).map(([name,level]) => ({name,level:num(level)})).filter(x => x.level !== null);
    const stats = entries(g.stats).filter(([,v]) => ["string","number","boolean"].includes(typeof v));
    const achievements = entries(g.stats && g.stats.achieve).length;
    const resourceTotal = sum(resources.map(x => x.amount ?? x.value ?? 0));
    const population = resources.find(x => /^(population|citizen|people)$/i.test(x.name));
    return {resources,buildings,technologies,stats,achievements,resourceTotal,population};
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
    const statsTime = g.stats && (g.stats.start || g.stats.days || g.stats.tdays);
    $("save-meta").innerHTML = [
      metric("Game version", version, "Version stored in save"),
      metric("Species", species, "Current race"),
      metric("Resource types", fmt(a.resources.length), "Entries with numeric values"),
      metric("Building entries", fmt(a.buildings.length), "Across recognized game sectors")
    ].join("");
    $("resource-summary").innerHTML = renderTable(["Resource","Amount / value","Rate","Maximum"],
      a.resources.sort((x,y)=>(y.amount??y.value??0)-(x.amount??x.value??0)).map(x=>[x.name,(x.amount ?? x.value) === null ? "—" : fmt(x.amount ?? x.value),x.rate===null?"—":fmt(x.rate),x.max===null?"—":fmt(x.max)]),
      "No numeric resource entries were found.");
    $("building-summary").innerHTML = renderTable(["Sector","Building / entry","Count / level"],
      a.buildings.sort((x,y)=>y.count-x.count).map(x=>[x.sector,x.name,fmt(x.count)]),
      "No positive building counts were found in the recognized sectors.");
    $("tech-summary").innerHTML = renderTable(["Technology","Level"],
      a.technologies.sort((x,y)=>y.level-x.level).map(x=>[x.name,fmt(x.level)]),
      "No numeric technology levels were found.");
    $("stats-summary").innerHTML = renderTable(["Statistic","Value"],
      a.stats.map(([k,v])=>[k,typeof v==="object"?JSON.stringify(v):String(v)]),
      "No simple statistics were found.");
    $("save-title").textContent = filename || "Pasted save";
    $("save-status").textContent = "Decoded locally. Nothing has been uploaded.";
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
    link.href=url; link.download="evolve-save-decoded.json"; link.click();
    URL.revokeObjectURL(url);
  });
})();
