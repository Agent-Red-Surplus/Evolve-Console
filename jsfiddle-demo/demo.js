const sample={prestige:1250000,population:84200,research:32750,gameTime:"12h 30m"};
function fmt(v){if(typeof v==="number")return new Intl.NumberFormat().format(v);if(typeof v==="string")return v;return "—"}
function show(data,label){
 document.getElementById("prestige").textContent=fmt(data.prestige);
 document.getElementById("population").textContent=fmt(data.population);
 document.getElementById("research").textContent=fmt(data.research);
 document.getElementById("time").textContent=fmt(data.gameTime ?? data.time);
 document.getElementById("mode").textContent=label;
 document.getElementById("data-mode").textContent=label==="DEMO DATA"?"Sample":"Local import";
 document.getElementById("chart-caption").textContent=label==="DEMO DATA"?"Illustrative sample series":"History chart awaits timestamped data";
}
show(sample,"DEMO DATA");
document.getElementById("file").addEventListener("change",async e=>{
 const f=e.target.files?.[0];if(!f)return;
 try{const data=JSON.parse(await f.text());if(!data||typeof data!=="object"||Array.isArray(data))throw new Error("The file must contain a JSON object.");
 show(data,"IMPORTED");document.getElementById("file-status").textContent="Loaded "+f.name+" in this browser only.";
 }catch(err){document.getElementById("file-status").textContent="Could not import: "+err.message;}
});
document.getElementById("reset").addEventListener("click",()=>{show(sample,"DEMO DATA");document.getElementById("file-status").textContent="Preview data restored.";document.getElementById("file").value="";});