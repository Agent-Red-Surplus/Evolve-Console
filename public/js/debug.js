(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  if (!$("analytics-pane-debug")) return;
  const events = [], delays = [], senderSequences = new Map();
  let connection = "Waiting", stale = 0, missing = 0, lastReceive = null, longestGap = 0;
  const fmt = ms => ms == null || !Number.isFinite(ms) ? "—" : ms < 1000 ? Math.round(ms) + " ms" : (ms / 1000).toFixed(2) + " s";
  const esc = value => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function render() {
    const now = Date.now();
    const minute = events.filter(e => e.event === "snapshot" && now - e.at <= 60000);
    const recent = delays.filter(d => now - d.at <= 60000).map(d => d.delay).sort((a,b) => a-b);
    const avg = recent.length ? recent.reduce((a,b) => a+b,0) / recent.length : null;
    const p95 = recent.length ? recent[Math.min(recent.length-1,Math.ceil(recent.length*0.95)-1)] : null;
    const last = [...events].reverse().find(e => e.event === "snapshot");
    $("debug-session").textContent = events.length ? "Measuring since " + new Date(events[0].at).toLocaleTimeString() : "Waiting for telemetry";
    $("debug-status").textContent = connection;
    $("debug-age").textContent = last ? fmt(last.delay) : "—";
    $("debug-supa-rate").textContent = minute.filter(e => e.transport === "Supabase").length;
    $("debug-firebase-rate").textContent = minute.filter(e => e.transport === "Firebase").length;
    $("debug-average").textContent = fmt(avg);
    $("debug-p95").textContent = fmt(p95);
    $("debug-gap").textContent = fmt(longestGap || null);
    $("debug-stale").textContent = stale.toLocaleString();
    $("debug-missing").textContent = missing.toLocaleString();
    $("debug-count").textContent = events.length.toLocaleString() + " events recorded";
    $("debug-log").innerHTML = events.slice(-100).reverse().map(e => "<div class='analytics-note'>" + new Date(e.at).toLocaleTimeString() + " · " + esc(e.transport) + " · " + esc(e.event) + (e.sequence ? " · #" + e.sequence : "") + (e.gap ? " · gap +" + e.gap : "") + " · " + fmt(e.delay) + "</div>").join("") || "Waiting for transport events.";
  }
  window.addEventListener("EVOLVE_TRANSPORT_DEBUG", event => {
    const d = event.detail || {};
    const at = Number(d.at) || Date.now(), receivedAt = Number(d.receivedAt) || at;
    const sentAt = Number(d.sentAt) || 0, delay = sentAt ? Math.max(0, receivedAt - sentAt) : null;
    if (d.transport === "Supabase" && d.event === "subscribed") connection = "Subscribed";
    if (d.transport === "Supabase" && ["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(d.event)) connection = d.event;
    if (d.event === "stale") stale++;
    let gap = 0;
    if (d.event === "snapshot" && d.transport === "Supabase" && d.senderId && Number.isSafeInteger(Number(d.sequence)) && Number(d.sequence) > 0) {
      const seq = Number(d.sequence), previous = senderSequences.get(d.senderId);
      if (previous !== undefined && seq > previous + 1) { gap = seq - previous - 1; missing += gap; }
      if (previous === undefined || seq > previous) senderSequences.set(d.senderId, seq);
    }
    if (d.event === "snapshot") {
      if (lastReceive !== null) longestGap = Math.max(longestGap, receivedAt - lastReceive);
      lastReceive = receivedAt;
      if (delay !== null) delays.push({at:receivedAt,delay});
    }
    events.push({at,transport:d.transport||"Console",event:d.event||"event",delay,sequence:Number(d.sequence)||null,gap});
    if (events.length > 10000) events.shift();
    render();
  });
  $("debug-reset").addEventListener("click", () => { events.length=0;delays.length=0;senderSequences.clear();stale=0;missing=0;lastReceive=null;longestGap=0;render(); });
  $("debug-export").addEventListener("click", () => {
    const now=Date.now(), recent=delays.filter(d=>now-d.at<=60000).map(d=>d.delay).sort((a,b)=>a-b);
    const report={generatedAt:new Date().toISOString(),note:"Console-side receive telemetry. Missing sequence IDs are observed gaps within a sender session; they do not identify the cause of a missing message.",summary:{connection,receivedSupabasePerMinute:events.filter(e=>e.transport==="Supabase"&&e.event==="snapshot"&&now-e.at<=60000).length,receivedFirebasePerMinute:events.filter(e=>e.transport==="Firebase"&&e.event==="snapshot"&&now-e.at<=60000).length,averageDelayMs:recent.length?recent.reduce((a,b)=>a+b,0)/recent.length:null,p95DelayMs:recent.length?recent[Math.min(recent.length-1,Math.ceil(recent.length*.95)-1)]:null,longestGapMs:longestGap,staleSnapshots:stale,missingSequenceIds:missing},events};
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="evolve-transport-diagnostics.json";a.click();URL.revokeObjectURL(url);
  });
  setInterval(render,1000); render();
})();