
const clean=s=>String(s??"").replace(/\s+/g," ").trim();
const displayText=s=>clean(s).replace(/[\u2018\u2019]/g,"\x27").replace(/[\u201c\u201d]/g,'"').replace(/[\u2013\u2014]/g,"-").replace(/\u2026/g,"...").replace(/\u00b0/g," deg").replace(/[\u2022\u00b7]/g," / ").replace(/\u2197/g,"").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const escape=s=>displayText(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const missions=[
{id:"perseverance",name:"Perseverance",site:"Jezero crater",lat:18.4447,lon:77.4508,landed:"18 February 2021",goal:"Investigate ancient habitability and collect rock samples for potential return to Earth.",color:"#00b5ff",map:"https://science.nasa.gov/mission/mars-2020-perseverance/location-map/",source:"https://science.nasa.gov/mission/mars-2020-perseverance/",gallery:"https://science.nasa.gov/mission/mars-2020-perseverance/multimedia/"},
{id:"curiosity",name:"Curiosity",site:"Gale crater",lat:-4.5895,lon:137.4417,landed:"6 August 2012",goal:"Study the geology, climate and ancient habitability of Gale crater and Mount Sharp.",color:"#ffc14d",map:"https://science.nasa.gov/mission/msl-curiosity/location-map/",source:"https://science.nasa.gov/mission/msl-curiosity/",gallery:"https://science.nasa.gov/mission/msl-curiosity/multimedia/"},
{id:"spirit",name:"Spirit",site:"Gusev crater",lat:-14.5684,lon:175.4726,landed:"4 January 2004",goal:"Investigate rocks and soils for evidence of past water.",color:"#85de91",source:"https://science.nasa.gov/mission/mars-exploration-rovers-spirit-and-opportunity/"},
{id:"opportunity",name:"Opportunity",site:"Meridiani Planum",lat:-1.9462,lon:-5.5264,landed:"25 January 2004",goal:"Investigate evidence of past water in the sedimentary rocks of Meridiani Planum.",color:"#ff91c0",source:"https://science.nasa.gov/mission/mars-exploration-rovers-spirit-and-opportunity/"},
{id:"sojourner",name:"Sojourner",site:"Ares Vallis",lat:19.33,lon:-33.55,landed:"4 July 1997",goal:"Demonstrate mobile robotic exploration and investigate Martian rocks and soil.",color:"#c8a9ff",source:"https://science.nasa.gov/mission/mars-pathfinder/"},
];
const science=[
{match:/olympus mons/i,kind:"Shield volcano",facts:[["Summit","21.2 km"],["Region","Tharsis"]],why:"Its enormous size records prolonged volcanic activity and offers a natural laboratory for studying the evolution of the Martian crust.",question:"How did magma supply and lithospheric strength allow such a large volcanic edifice to develop?"},
{match:/valles marineris/i,kind:"Canyon system",facts:[["Length","~4,000 km"],["Depth","Up to ~7 km"]],why:"Exposed layers and faults help researchers investigate tectonics, ancient water and the evolution of the Martian surface.",question:"What processes shaped the canyon and its sedimentary deposits?"},
{match:/jezero/i,kind:"Impact crater",facts:[["Diameter","~45 km"],["Mission","Perseverance"]],why:"An ancient lake and river delta preserved sediments that are promising targets for investigating past habitable environments.",question:"Could ancient lake sediments preserve signs of past microbial life?"},
{match:/\bgale\b/i,kind:"Impact crater",facts:[["Diameter","~154 km"],["Mission","Curiosity"]],why:"The layers of Mount Sharp record changes in ancient Martian environmental conditions.",question:"How did the environment transition from potentially habitable to the dry conditions observed today?"},
{match:/hellas/i,kind:"Impact basin",facts:[["Diameter","~2,300 km"],["Depth","~7 km"]],why:"Its exceptionally low elevation makes it useful for studying atmospheric circulation, dust and surface processes.",question:"How does the basin's topography influence the local climate?"},
{match:/nili fossae/i,kind:"Fractured terrain",facts:[["Interest","Carbonates"],["Region","Isidis"]],why:"Mineral exposures offer evidence of past water-rock interactions.",question:"What conditions produced and preserved the carbonate-bearing rocks?"}
];
export function initHopeExplorer({viewer,Cesium,marsEllipsoid,marsLabels,entityMap,switchImagery,toggleOverlay,terrain}){
const el=id=>document.getElementById(id);
const sheet=el("infoSheet"), content=el("sheetContent"), input=el("searchInput"), results=el("searchResults"), layers=el("hopeLayers"), layerButton=el("hopeLayerButton"), status=el("hopeRouteStatus");
const sites=new Map(marsLabels.map(s=>[s.name,s]));
const missionSource=new Cesium.CustomDataSource("Rover landing sites"),routeSource=new Cesium.CustomDataSource("Mission traverses");
viewer.dataSources.add(missionSource);viewer.dataSources.add(routeSource);
let active=null,selected=-1,rows=[],routeCount=0;
const routeInfo=new Map();
const routeByEntity=new Map();
const canClamp=Cesium.Entity.supportsPolylinesOnTerrain?.(viewer.scene)??false;
const fallbackLines=[];
const surfacePoint=(v,offset=0)=>Cesium.Cartesian3.fromDegrees(v[0],v[1],(terrain?.heightAt(v[0],v[1])??0)+offset,marsEllipsoid);
function cameraClearance(){const p=viewer.camera.positionCartographic;return Math.max(100,p.height-(terrain?.heightAt(Cesium.Math.toDegrees(p.longitude),Cesium.Math.toDegrees(p.latitude))??0));}
terrain?.onChange(()=>{for(const r of fallbackLines)r.entity.polyline.positions=r.line.map(v=>surfacePoint(v,50));});
const routeCamera=viewer.scene.screenSpaceCameraController;
function routeDetails(m){const r=routeInfo.get(m.id);if(!r)return '<p class="hope-note">Recorded route not available in the local catalogue.</p>';return factGrid([["Recorded coverage","Sol "+r.firstSol+" - "+r.lastSol],["Mapped length",(r.distance/1000).toFixed(2)+" km"]])+'<p class="hope-note">Partial archived route. Length is computed on the Mars sphere; gaps are not connected. Data: NASA/JPL-Caltech.</p><button class="hope-action hope-route-action" type="button" data-route="'+m.id+'">Explore recorded traverse</button>';}
function focusRoute(id){const r=routeInfo.get(id);if(!r||!r.positions.length)return;el("hopeRoutes").checked=true;routeSource.show=true;routeCamera.minimumZoomDistance=1500;const sphere=Cesium.BoundingSphere.fromPoints(r.coordinates.map(v=>surfacePoint(v)));viewer.camera.cancelFlight();viewer.camera.flyToBoundingSphere(sphere,{duration:1.6,offset:new Cesium.HeadingPitchRange(0,-Math.PI/2,Math.max(8000,sphere.radius*3.1))});}

function category(name){const n=clean(name);return science.find(s=>s.match.test(n))?.kind || (/crater/i.test(n)?"Impact crater":/mons|tholus|patera/i.test(n)?"Volcanic feature":/vallis|valles|chasma/i.test(n)?"Valley / canyon":/fossae/i.test(n)?"Tectonic troughs":/quadrangle/i.test(n)?"Quadrangle":"Martian landmark")}
function coord(n,p,nm){return Math.abs(n).toFixed(3)+" deg "+(n>=0?p:nm)}
function missionLinks(m){return '<a class="hope-action" href="'+escape(m.source)+'" target="_blank" rel="noopener">NASA mission overview </a>'+(m.map?'<a class="hope-action" href="'+escape(m.map)+'" target="_blank" rel="noopener">Official rover traverse map </a>':'')+(m.gallery?'<a class="hope-action" href="'+escape(m.gallery)+'" target="_blank" rel="noopener">Mission image gallery </a>':'')}
function factGrid(facts){if(!facts.length)return '';return '<div class="hope-facts">'+facts.map(([k,v])=>'<div class="hope-fact"><small>'+escape(k)+'</small><strong>'+escape(v)+'</strong></div>').join("")+'</div>'}
function hideSheet(){sheet.classList.remove("sheet--visible","sheet--expanded");sheet.setAttribute("aria-hidden","true");active=null}
function render(tab="overview"){
if(!active)return;
const {site,mission}=active;const name=mission?mission.name:clean(site.name), lat=mission?mission.lat:site.lat,lon=mission?mission.lon:site.lon;
const extra=mission?null:science.find(s=>s.match.test(name));
const related=mission?[mission]:missions.filter(m=>Math.hypot(m.lat-lat,((m.lon-lon+540)%360)-180)<6);
let image=site?.img||"";
let body="";
if(tab==="overview"){body=factGrid(mission?[["Landing",mission.landed],["Site",mission.site]]:extra?.facts||[])+'<p>'+escape(mission?mission.goal:site.blurb||"No additional description available.")+'</p>'+(mission?routeDetails(mission):'');}
if(tab==="science"){body=mission?'<h3>Mission objective</h3><p>'+escape(mission.goal)+'</p>':extra?'<h3>Scientific significance</h3><p>'+escape(extra.why)+'</p><h3>Research question</h3><p>'+escape(extra.question)+'</p>':'<p>Detailed scientific interpretation is not yet catalogued for this location.</p>';body+='<h3>Coordinates</h3><p>Planetocentric map location: '+escape(coord(lat,"N","S")+", "+coord(lon,"E","W"))+'</p>';}
if(tab==="missions"){body=related.length?related.map(m=>'<h3><span class="hope-route-key" style="background:'+m.color+'"></span>'+escape(m.name)+'</h3><p>'+escape(m.goal)+'</p>'+routeDetails(m)+missionLinks(m)).join(""):'<p>No nearby rover landing site in the current catalogue.</p>';body+='<p class="hope-note">Landing markers represent landing locations, not live rover positions. Consult the official traverse map for the recorded route.</p>'}
if(tab==="sources"){body=(mission?missionLinks(mission):'<h3>Primary atlas</h3><p>The Atlas of Mars, NYU Abu Dhabi Center for Space Science, based on Emirates Mars Mission observations.</p><a class="hope-action" href="https://www.emiratesmarsmission.ae/" target="_blank" rel="noopener">Emirates Mars Mission </a>')+'<p class="hope-note">Coordinates and catalogue imagery come from the existing atlas dataset; mission links are external.</p>'}
content.innerHTML=(image?'<figure class="hope-hero"><img src="'+escape(image)+'" alt="'+escape(name)+'" loading="lazy"><figcaption>Atlas of Mars / NYUAD / EMM</figcaption></figure>':'')+'<section class="hope-detail"><div class="hope-kicker">'+escape(mission?"Surface mission":category(name))+'</div><h2>'+escape(name)+'</h2><p class="hope-coords">'+escape(coord(lat,"N","S")+" / "+coord(lon,"E","W"))+'</p><div class="hope-tabs" role="tablist">'+["overview","science","missions","sources"].map(t=>'<button class="hope-tab" role="tab" data-tab="'+t+'" aria-selected="'+(t===tab)+'">'+t[0].toUpperCase()+t.slice(1)+'</button>').join("")+'</div><div class="hope-body" role="tabpanel">'+body+'</div></section>';
content.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>render(b.dataset.tab));
content.querySelectorAll("[data-route]").forEach(b=>b.onclick=()=>focusRoute(b.dataset.route));
const img=content.querySelector("img");if(img)img.onerror=()=>img.closest("figure").remove();
}
function showEntityInfo(entity){
if(!entity)return;
const mission=missions.find(m=>"hope-mission-"+m.id===entity.id);
const site=mission?marsLabels.find(s=>clean(s.name).toLowerCase().includes(mission.site.toLowerCase().replace(" crater",""))):sites.get(entity.id);
if(!mission&&!site)return;
active={site,mission};render();content.scrollTop=0;sheet.classList.remove("sheet--expanded");sheet.classList.add("sheet--visible");sheet.setAttribute("aria-hidden","false");viewer.camera.cancelFlight();
if(mission&&routeInfo.has(mission.id))focusRoute(mission.id);else if(terrain?.enabled&&viewer.scene.mode===Cesium.SceneMode.SCENE3D){const lon=mission?mission.lon:site.lon,lat=mission?mission.lat:site.lat;viewer.camera.flyToBoundingSphere(new Cesium.BoundingSphere(surfacePoint([lon,lat]),1),{duration:1.4,offset:new Cesium.HeadingPitchRange(0,-Math.PI/4,750000)});}else viewer.flyTo(entity,{offset:new Cesium.HeadingPitchRange(0,-Math.PI/2,900000),duration:1.4});
}
for(const m of missions){
const ent=missionSource.entities.add({id:"hope-mission-"+m.id,name:m.name,position:Cesium.Cartesian3.fromDegrees(m.lon,m.lat,0,marsEllipsoid),point:{heightReference:Cesium.HeightReference.CLAMP_TO_GROUND,pixelSize:9,color:Cesium.Color.fromCssColorString(m.color),outlineColor:Cesium.Color.BLACK,outlineWidth:2},label:{heightReference:Cesium.HeightReference.CLAMP_TO_GROUND,text:m.name+" / landing",font:"400 13px MarsFont",pixelOffset:new Cesium.Cartesian2(0,-16),fillColor:Cesium.Color.WHITE,outlineColor:Cesium.Color.BLACK,outlineWidth:3,style:Cesium.LabelStyle.FILL_AND_OUTLINE,distanceDisplayCondition:new Cesium.DistanceDisplayCondition(0,12000000)}});
entityMap[m.name]=ent;
}
function clearSearch(){input.value="";results.replaceChildren();selected=-1;rows=[];input.setAttribute("aria-expanded","false")}
function pickRow(row){input.value=displayText(row.name);results.replaceChildren();input.setAttribute("aria-expanded","false");selected=-1;rows=[];input.blur();showEntityInfo(row)}
function search(){
const q=displayText(input.value).toLowerCase();results.replaceChildren();selected=-1;rows=[];
if(!q){input.setAttribute("aria-expanded","false");return}
rows=Object.values(entityMap).filter(e=>displayText(e.name).toLowerCase().includes(q)).sort((a,b)=>Number(!displayText(a.name).toLowerCase().startsWith(q))-Number(!displayText(b.name).toLowerCase().startsWith(q))).slice(0,12);
input.setAttribute("aria-expanded","true");
if(!rows.length){const p=document.createElement("div");p.className="no-result";p.textContent="No matching Mars sites";results.append(p);return}
rows.forEach((ent,i)=>{const b=document.createElement("button");b.className="search-item";b.type="button";b.id="hope-result-"+i;b.setAttribute("role","option");b.setAttribute("aria-selected","false");b.textContent=displayText(ent.name);const small=document.createElement("small");small.textContent=missions.some(m=>m.name===ent.name)?"Rover landing site":category(ent.name);b.append(small);b.onclick=()=>pickRow(ent);results.append(b)});
}
input.addEventListener("input",search);input.addEventListener("focus",search);input.addEventListener("keydown",e=>{if(e.key==="ArrowDown"||e.key==="ArrowUp"){if(!rows.length)return;e.preventDefault();selected=(selected+(e.key==="ArrowDown"?1:-1)+rows.length)%rows.length;Array.from(results.children).forEach((b,i)=>b.setAttribute("aria-selected",String(i===selected)));input.setAttribute("aria-activedescendant","hope-result-"+selected);results.children[selected]?.scrollIntoView({block:"nearest"})}else if(e.key==="Enter"&&rows.length){e.preventDefault();pickRow(rows[Math.max(0,selected)])}else if(e.key==="Escape"){clearSearch();input.blur()}});
el("hopeClear").onclick=()=>{clearSearch();input.focus()};
el("hopeSearch").onclick=()=>{if(rows.length)pickRow(rows[Math.max(0,selected)]);else input.focus()};
el("hopeMenu").onclick=()=>window.openNav?.();
el("closeSheet").onclick=hideSheet;sheet.querySelector(".sheet__handle").onclick=()=>sheet.classList.toggle("sheet--expanded");
el("hopePlus").onclick=()=>{const h=cameraClearance();viewer.camera.zoomIn(Math.max(0,Math.min(h*.32,h-routeCamera.minimumZoomDistance)));};
el("hopeMinus").onclick=()=>{const h=cameraClearance();viewer.camera.zoomOut(Math.max(0,Math.min(20000000-h,h*.45)));};
el("hopeHome").onclick=()=>viewer.camera.flyTo({destination:Cesium.Cartesian3.fromDegrees(-60,20,10000000,marsEllipsoid),orientation:{heading:0,pitch:-Math.PI/2,roll:0},duration:1.2});
layerButton.onclick=()=>{layers.hidden=!layers.hidden;layerButton.setAttribute("aria-expanded",String(!layers.hidden))};
el("hopeBase").onchange=e=>switchImagery(e.target.value);
el("hopeOverlay").onchange=e=>toggleOverlay(e.target.value);
el("hopeLabels").onchange=e=>Object.values(entityMap).filter(x=>sites.has(x.id)).forEach(x=>x.show=e.target.checked);
el("hopeMissions").onchange=e=>missionSource.show=e.target.checked;
el("hopeRoutes").onchange=e=>{routeSource.show=e.target.checked;if(e.target.checked&&!routeCount)status.textContent="No archived traverse loaded. Open the NASA mission map for recorded paths."};
el("hopeMode").onclick=()=>viewer.scene.mode===Cesium.SceneMode.SCENE3D?viewer.scene.morphTo2D(0.7):viewer.scene.morphTo3D(0.7);
document.addEventListener("pointerdown",e=>{if(!el("search-container").contains(e.target)){results.replaceChildren();input.setAttribute("aria-expanded","false")}if(!layers.contains(e.target)&&!layerButton.contains(e.target)){layers.hidden=true;layerButton.setAttribute("aria-expanded","false")}});
document.addEventListener("keydown",e=>{if(e.key==="Escape"){hideSheet();layers.hidden=true;layerButton.setAttribute("aria-expanded","false")}});

const handler=new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
handler.setInputAction(e=>{
 const ent=viewer.scene.pick(e.position)?.id;
 if(!ent)return;
 const route=routeByEntity.get(ent.id);
 if(route){const m=missions.find(x=>x.id===route.mission);if(m){active={site:null,mission:m};render("missions");content.scrollTop=0;sheet.classList.add("sheet--visible");sheet.setAttribute("aria-hidden","false");const note=document.createElement("p");note.className="hope-note";note.textContent=route.label;content.querySelector(".hope-body")?.prepend(note);}return;}
 if(sites.has(ent.id)||missions.some(m=>"hope-mission-"+m.id===ent.id))showEntityInfo(ent);
},Cesium.ScreenSpaceEventType.LEFT_CLICK);
function segmentDistance(line){
 let total=0;const rad=Math.PI/180,R=marsEllipsoid.maximumRadius;
 for(let i=1;i<line.length;i++){
  const a=line[i-1],b=line[i],p=a[1]*rad,q=b[1]*rad;
  const h=Math.sin((q-p)/2)**2+Math.cos(p)*Math.cos(q)*Math.sin((b[0]-a[0])*rad/2)**2;
  total+=2*R*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
 }return total;
}
async function loadRoutes(){
 try{
  const response=await fetch("./assets/rover-traverses.geojson");if(!response.ok)throw Error("No local data");
  const data=await response.json();if(data.type!=="FeatureCollection"||!Array.isArray(data.features))throw Error("Invalid GeoJSON");
  for(const f of data.features){
   const p=f.properties||{},m=missions.find(m=>m.id===p.mission);
   if(!m||!p.source||!["LineString","MultiLineString"].includes(f.geometry?.type))continue;
   const lines=f.geometry.type==="LineString"?[f.geometry.coordinates]:f.geometry.coordinates;
   for(const line of lines){
    if(!Array.isArray(line)||line.length<2||!line.every(v=>Array.isArray(v)&&Number.isFinite(v[0])&&Number.isFinite(v[1])&&Math.abs(v[0])<=180&&Math.abs(v[1])<=90))continue;
    const positions=line.map(v=>canClamp?Cesium.Cartesian3.fromDegrees(v[0],v[1],0,marsEllipsoid):surfacePoint(v,50));
    const first=p.sol??p.sol_start,last=p.sol??p.sol_end;
    if(!routeInfo.has(m.id))routeInfo.set(m.id,{positions:[],coordinates:[],distance:0,firstSol:Infinity,lastSol:-Infinity,count:0});
    const info=routeInfo.get(m.id);
    for(const pos of positions)info.positions.push(pos);
    for(const v of line)info.coordinates.push(v.slice(0,2));
    info.distance+=segmentDistance(line);info.count++;
    if(Number.isFinite(first))info.firstSol=Math.min(info.firstSol,first);
    if(Number.isFinite(last))info.lastSol=Math.max(info.lastSol,last);
    const id="hope-traverse-"+m.id+"-"+routeCount++;
    routeByEntity.set(id,{mission:m.id,label:m.name+" / "+(first===last?"Sol "+first:"Sols "+first+" - "+last)});
    const routeEntity=routeSource.entities.add({id,name:m.name+" recorded traverse",polyline:{positions,width:3,material:new Cesium.PolylineOutlineMaterialProperty({color:Cesium.Color.fromCssColorString(m.color),outlineColor:Cesium.Color.BLACK.withAlpha(.75),outlineWidth:1}),arcType:Cesium.ArcType.GEODESIC,clampToGround:canClamp}});
    if(!canClamp)fallbackLines.push({entity:routeEntity,line});
   }
  }
  for(const [id,info] of routeInfo){
   const m=missions.find(x=>x.id===id);const last=info.coordinates[info.coordinates.length-1];const pos=Cesium.Cartesian3.fromDegrees(last[0],last[1],0,marsEllipsoid);const eid="hope-traverse-end-"+id;
   routeByEntity.set(eid,{mission:id,label:"Last position in archived data / Sol "+info.lastSol});
   routeSource.entities.add({id:eid,name:m.name+" archived endpoint",position:pos,point:{heightReference:Cesium.HeightReference.CLAMP_TO_GROUND,pixelSize:9,color:Cesium.Color.fromCssColorString(m.color),outlineColor:Cesium.Color.BLACK,outlineWidth:2},label:{heightReference:Cesium.HeightReference.CLAMP_TO_GROUND,text:m.name+" / archived endpoint",font:"400 13px MarsFont",pixelOffset:new Cesium.Cartesian2(0,-15),fillColor:Cesium.Color.WHITE,outlineColor:Cesium.Color.BLACK,outlineWidth:3,style:Cesium.LabelStyle.FILL_AND_OUTLINE,distanceDisplayCondition:new Cesium.DistanceDisplayCondition(0,100000)}});
  }
  status.replaceChildren();
  if(!routeInfo.size){status.textContent="No archived traverse loaded.";return;}
  for(const [id,r] of routeInfo){const m=missions.find(x=>x.id===id),b=document.createElement("button");b.type="button";b.className="hope-action hope-route-action";const swatch=document.createElement("span");swatch.className="hope-route-key";swatch.style.background=m.color;b.append(swatch,document.createTextNode(m.name+" / Sol "+r.firstSol+" - "+r.lastSol));b.onclick=()=>{layers.hidden=true;layerButton.setAttribute("aria-expanded","false");showEntityInfo(entityMap[m.name]);};status.append(b);}
  const note=document.createElement("span");note.textContent="Partial archives / NASA/JPL-Caltech. Zoom in to inspect. HOPE imagery has limited local resolution.";status.append(note);
  if(active?.mission)render();
 }catch(error){console.warn("Rover traverse archive:",error);status.textContent="Archived routes could not be loaded. Official NASA maps remain available.";}
}
loadRoutes();return {showEntityInfo,hideSheet};
}
