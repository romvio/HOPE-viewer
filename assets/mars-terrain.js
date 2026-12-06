/* MOLA-derived 3D terrain for the original spherical HOPE globe.
 * Heights are measured above the Martian areoid and used as a radial
 * visualization offset on the existing sphere, not a geodetic conversion.
 * CesiumJS 1.112 compatible; no ion token required.
 */
const PDS="https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg004/megt90n000cb.img";
const LOCAL_GRID=new URL("./mola-global-1deg.json",import.meta.url);
const LOCAL_FINE=new URL("./megt90n000cb.img",import.meta.url);
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const wrap=v=>((v%360)+360)%360;
const rad=Math.PI/180;

function sampler(grid){
  const {width:w,height:h,step,west,north,values}=grid;
  if(w*step!==360||h*step!==180||values.length!==w*h)throw Error("Invalid global MOLA grid");
  const idx=(x,y)=>clamp(y,0,h-1)*w+((x%w+w)%w);
  let northPole=0,southPole=0;
  for(let x=0;x<w;x++){northPole+=values[x]/w;southPole+=values[(h-1)*w+x]/w;}
  return (lon,lat)=>{
    const x=wrap(lon-west)/step-.5;
    const y=(north-clamp(lat,-90,90))/step-.5;
    const x0=Math.floor(x),y0=Math.floor(y),fx=x-x0,fy=y-y0;
    const row=iy=>values[idx(x0,iy)]*(1-fx)+values[idx(x0+1,iy)]*fx;
    if(y<0)return northPole*(-2*y)+row(0)*(1+2*y);
    if(y>h-1){const f=2*(y-h+1);return row(h-1)*(1-f)+southPole*f;}
    return row(y0)*(1-fy)+row(y0+1)*fy;
  };
}

function readPds(buffer){
  if(buffer.byteLength!==1440*720*2)throw Error("The official MEGT90N000CB.IMG file must be 2073600 bytes.");
  const view=new DataView(buffer),values=new Int16Array(1440*720);
  let min=Infinity,max=-Infinity;
  for(let i=0;i<values.length;i++){const n=view.getInt16(i*2,false);values[i]=n;min=Math.min(min,n);max=Math.max(max,n);}
  if(min < -12000||max>30000||max<18000)throw Error("Unexpected MOLA elevations or byte order");
  const grid={width:1440,height:720,step:.25,west:0,north:90,values,name:"MOLA PDS / 0.25 deg"};
  const sample=sampler(grid);
  if(sample(-134.5,18.65)<10000||sample(70.5,-42.5)>-4000)throw Error("MOLA coordinate validation failed");
  return grid;
}

async function fetchFile(url,timeout=10000){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeout);
  try{
    const response=await fetch(url,{signal:controller.signal});
    if(!response.ok)throw Error("HTTP "+response.status);
    return await response.arrayBuffer();
  }finally{clearTimeout(timer);}
}

export function initMarsTerrain({viewer,Cesium,marsEllipsoid}){
  const el=id=>document.getElementById(id);
  const control=el("hopeTerrainScale"),status=el("hopeTerrainStatus");
  const shadeControl=el("hopeTerrainShade"),fineButton=el("hopeFineTerrain");
  const fileInput=el("hopeDemFile"),fileButton=el("hopeDemUpload");
  const tiltButton=el("hopeTilt");
  const flat=new Cesium.EllipsoidTerrainProvider({ellipsoid:marsEllipsoid});
  const scheme=new Cesium.GeographicTilingScheme({ellipsoid:marsEllipsoid});
  const listeners=new Set();
  let grid=null,sample=null,scale=Number(control?.value||4),provider=flat;
  let shadeLayer=null,shadeSerial=0,busy=false;
  const scene=viewer.scene;
  // Keep the original photographic basemap visible. A DEM-derived hillshade
  // is used because the 1.112 CustomHeightmapTerrainProvider has no normals.
  scene.globe.maximumScreenSpaceError=2;
  scene.globe.tileCacheSize=180;
  scene.globe.depthTestAgainstTerrain=true;

  function setStatus(message){if(status)status.textContent=message;}
  function heightAt(lon,lat){return sample&&scale>0?sample(lon,lat)*scale:0;}
  function notify(){listeners.forEach(fn=>{try{fn();}catch(e){console.warn("Terrain observer",e);}});scene.requestRender();}
  function raiseShade(){if(shadeLayer&&viewer.imageryLayers.contains(shadeLayer))viewer.imageryLayers.raiseToTop(shadeLayer);}
  function removeShade(){if(shadeLayer){viewer.imageryLayers.remove(shadeLayer,true);shadeLayer=null;}}
  async function rebuildShade(){
    const serial=++shadeSerial;
    removeShade();
    if(!sample||scale===0||!shadeControl?.checked)return;
    try{
      // Fixed NW illumination, explicitly a cartographic hillshade,
      // not a simulation of current Martian sunlight.
      const canvas=document.createElement("canvas");
      canvas.width=grid.width;canvas.height=grid.height;
      const ctx=canvas.getContext("2d");if(!ctx)return;
      const image=ctx.createImageData(canvas.width,canvas.height),pixels=image.data;
      const step=grid.step,R=marsEllipsoid.maximumRadius;
      const az=315*rad,alt=38*rad;
      const lx=Math.sin(az)*Math.cos(alt),ly=Math.cos(az)*Math.cos(alt),lz=Math.sin(alt);
      for(let y=0;y<canvas.height;y++){
        const lat=90-(y+.5)*step;
        const dy=2*step*rad*R;
        const dx=dy*Math.max(.06,Math.cos(lat*rad));
        for(let x=0;x<canvas.width;x++){
          const lon=-180+(x+.5)*step;
          const east=(sample(lon+step,lat)-sample(lon-step,lat))*scale/dx;
          const north=(sample(lon,lat+step)-sample(lon,lat-step))*scale/dy;
          const light=(-east*lx-north*ly+lz)/Math.hypot(east,north,1);
          const contrast=clamp((light-lz)*1.25,-.60,.28);
          const i=4*(y*canvas.width+x),c=contrast>=0?255:0;
          pixels[i]=pixels[i+1]=pixels[i+2]=c;pixels[i+3]=Math.round(255*Math.abs(contrast));
        }
      }
      ctx.putImageData(image,0,0);
      const opts={rectangle:Cesium.Rectangle.fromDegrees(-180,-90,180,90),ellipsoid:marsEllipsoid};
      const url=canvas.toDataURL("image/png");
      const imagery=typeof Cesium.SingleTileImageryProvider.fromUrl==="function"
        ?await Cesium.SingleTileImageryProvider.fromUrl(url,opts)
        :new Cesium.SingleTileImageryProvider({...opts,url});
      if(serial!==shadeSerial||scale===0||!shadeControl.checked)return;
      shadeLayer=viewer.imageryLayers.addImageryProvider(imagery);
      shadeLayer.alpha=.85;raiseShade();scene.requestRender();
    }catch(error){console.warn("MOLA hillshade unavailable",error);}
  }

  function applyTerrain(){
    if(!grid){viewer.terrainProvider=flat;return;}
    if(scale===0){
      provider=flat;viewer.terrainProvider=flat;
      setStatus("Flat globe / 3D terrain disabled");
    }else{
      const width=65,height=65,maximumLevel=grid.step<1?5:4;
      // Heights are exaggerated in the actual mesh for compatibility with
      // the project's existing Cesium version. No unsupported Scene API.
      const exaggeration=scale,read=sample;
      provider=new Cesium.CustomHeightmapTerrainProvider({
        width,height,tilingScheme:scheme,
        credit:"NASA MGS / MOLA / PDS Geosciences Node",
        callback:(x,y,level)=>{
          const rectangle=scheme.tileXYToRectangle(x,y,level);
          const heights=new Float32Array(width*height);
          for(let row=0;row<height;row++){
            const lat=Cesium.Math.toDegrees(rectangle.north-(rectangle.north-rectangle.south)*row/(height-1));
            for(let col=0;col<width;col++){
              const lon=Cesium.Math.toDegrees(rectangle.west+(rectangle.east-rectangle.west)*col/(width-1));
              heights[row*width+col]=read(lon,lat)*exaggeration;
            }
          }
          return heights;
        }
      });
      // Explicitly stop requesting child geometry when data resolution is
      // exhausted; Cesium may upsample the parent for imagery at closer zoom.
      provider.getTileDataAvailable=(x,y,level)=>level<=maximumLevel;
      viewer.terrainProvider=provider;
      setStatus(grid.name+" / "+scale+"x vertical scale"+(scale===1?"":" (exaggerated)"));
    }
    // Prevent an exaggerated summit from overtaking a close camera.
    if(scene.mode===Cesium.SceneMode.SCENE3D){
      const camera=viewer.camera,position=camera.positionCartographic;
      const floor=heightAt(Cesium.Math.toDegrees(position.longitude),Cesium.Math.toDegrees(position.latitude));
      if(position.height<floor+2000){
        camera.cancelFlight();
        camera.setView({destination:Cesium.Cartesian3.fromRadians(position.longitude,position.latitude,floor+3000,marsEllipsoid),orientation:{heading:camera.heading,pitch:camera.pitch,roll:camera.roll}});
      }
    }
    rebuildShade();notify();
  }
  function installGrid(next){
    const read=sampler(next);
    if(read(-134.5,18.65)<10000||read(70.5,-42.5)>-4000)throw Error("Global DEM registration check failed");
    grid=next;sample=read;applyTerrain();
  }
  async function loadArchive(){
    try{
      const response=await fetch(LOCAL_GRID);
      if(!response.ok)throw Error("MOLA archive not found");
      const local=await response.json();
      if(local.width!==360||local.height!==180||!Array.isArray(local.values)||!local.values.every(Number.isFinite))throw Error("Invalid archive");
      if(!grid)installGrid({...local,name:"MOLA archive / 1 deg"});
      // If the original PDS file has already been uploaded into assets,
      // use it automatically. This avoids third-party CORS dependencies.
      try{const response=await fetch(LOCAL_FINE,{method:"HEAD"});if(response.ok&&Number(response.headers.get("content-length"))===2073600&&!busy){const data=await fetchFile(LOCAL_FINE);if(!busy)installGrid(readPds(data));}}catch{}
    }catch(error){setStatus("Terrain unavailable; photographic globe remains active.");console.warn("MOLA archive",error);}
  }
  async function loadFine(){
    if(busy)return;
    busy=true;fineButton.disabled=true;setStatus("Loading MOLA PDS / 0.25 deg...");
    try{
      let data;
      try{data=readPds(await fetchFile(LOCAL_FINE,4000));}
      catch{data=readPds(await fetchFile(PDS,15000));}
      installGrid(data);
    }catch(error){
      console.warn("Fine MOLA data",error);
      setStatus((grid?grid.name+" active. ":"")+"Direct download unavailable. Use Load DEM file.");
    }finally{busy=false;fineButton.disabled=false;}
  }
  function tilt(){
    if(scene.mode!==Cesium.SceneMode.SCENE3D){scene.morphTo3D(.6);return;}
    const c=viewer.camera,canvas=scene.canvas;
    const center=new Cesium.Cartesian2(canvas.clientWidth/2,canvas.clientHeight/2);
    const ray=c.getPickRay(center);
    let target=ray&&scene.globe.pick(ray,scene);
    if(!target)target=c.pickEllipsoid(center,marsEllipsoid);
    if(!target){const pos=c.positionCartographic;target=Cesium.Cartesian3.fromRadians(pos.longitude,pos.latitude,heightAt(Cesium.Math.toDegrees(pos.longitude),Cesium.Math.toDegrees(pos.latitude)),marsEllipsoid);}
    const range=Math.max(3000,Cesium.Cartesian3.distance(c.positionWC,target));
    const pitch=c.pitch < -Math.PI*.40 ? -Math.PI/5 : -Math.PI/2;
    c.cancelFlight();
    c.flyToBoundingSphere(new Cesium.BoundingSphere(target,1),{duration:1.0,offset:new Cesium.HeadingPitchRange(c.heading,pitch,range)});
  }
  control?.addEventListener("change",()=>{scale=Number(control.value);applyTerrain();});
  shadeControl?.addEventListener("change",rebuildShade);
  fineButton?.addEventListener("click",loadFine);
  fileButton?.addEventListener("click",()=>fileInput?.click());
  fileInput?.addEventListener("change",async()=>{
    const file=fileInput.files?.[0];if(!file)return;
    try{installGrid(readPds(await file.arrayBuffer()));}
    catch(error){setStatus(error.message);}
    fileInput.value="";
  });
  tiltButton?.addEventListener("click",tilt);
  setStatus("Loading local MOLA elevations...");
  loadArchive();
  return {heightAt,raiseShade,onChange:fn=>{listeners.add(fn);return ()=>listeners.delete(fn);},get enabled(){return !!grid&&scale>0;},get exaggeration(){return scale;}};
}
