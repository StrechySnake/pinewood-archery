import fs from 'node:fs';
export async function vr(page,base,{w=640}={}){await page.addInitScript(fs.readFileSync(new URL('../node_modules/iwer/build/iwer.js', import.meta.url),'utf8')+`;{const X=window.IWER||IWER;window.dev=new X.XRDevice(X.metaQuest3);dev.installRuntime({forceInstall:true});dev.stereoEnabled=false;}`);
await page.goto(base+'?unlock');await page.waitForFunction(()=>!document.getElementById('start').hidden);await page.waitForTimeout(500);
await page.evaluate(()=>{game.save.res=1;dev.position.set(0,1.65,0);document.getElementById('vr').click()});await page.waitForFunction(()=>game.inXR&&game.head,null,{timeout:30000});
await page.evaluate(()=>{window.L=dev.controllers.left;window.R=dev.controllers.right;window.swap=()=>{[L,R]=[R,L];window.offb=null};window.setC=(c,p)=>c.position.set(p.x,p.y,p.z);
 window.fc=0;const fr=game.frame.bind(game);game.frame=(a,b)=>{fr(a,b);fc++};window.frames=n=>new Promise(r=>{const t0=fc,k=()=>fc-t0>=n?r():setTimeout(k,4);k()});
 const rr=game.r.render.bind(game.r);window.fast=f=>{game.r.render=f?()=>{}:rr};
 const raw=setC;window.setG=async(c,k,p)=>{raw(c,toLocal(p).sub(window['off'+k]))};window.calib=async()=>{raw(L,{x:-.1,y:1.3,z:-.5});raw(R,{x:.1,y:1.3,z:-.3});await frames(4);window.offb=toLocal(game.xs.gp.b).sub(L.position);window.offs=toLocal(game.xs.gp.s).sub(R.position)};
 // archer: places both hands so that the sight line through the pin meets the target (world coords -> player local)
 window.toLocal=p=>game.player.worldToLocal(p.clone());
 window.archer=async(o={})=>{const {ex=-.008,ey=.112,draw=.68,off=[0,0]}=o;await frames(3);if(!window.offb)await calib();const V3=game.player.position.constructor,T=game.target.centre.clone();T.x+=off[0];T.y+=off[1];
  const qp=game.quiver.position.clone();setG(R,'s',new V3(qp.x,qp.y+.16,qp.z));setC(L,{x:-.05,y:1.35,z:-.55});await frames(3);R.updateButtonValue('trigger',1);await frames(3);R.updateButtonValue('trigger',0);await frames(2);if(!game.xs.carry)return'no arrow taken';
  const nk=()=>game.bow.g.position.clone().add(new V3(0,0,.22).applyQuaternion(game.bow.g.quaternion));const n=nk();setG(R,'s',n.clone().add(new V3(0,0,.05)));await frames(3);if(!game.xs.nocked)return'not nocked '+n.toArray();
  R.updateButtonValue('trigger',1);await frames(3);if(!game.xs.drawing)return'not drawing';
  const place=(k)=>{const e=game.eye,hand=new V3(e.x-ex,e.y-ey,e.z-.0);const pin=game.pin;
    // solve arrow direction so the pin lies on eye->target
    let dir=T.clone().sub(e).normalize();for(let i=0;i<12;i++){const z=dir.clone().negate(),x=new V3().crossVectors(new V3(0,1,0),z).normalize(),y=new V3().crossVectors(z,x),rest=hand.clone().addScaledVector(dir,k);const p=rest.clone().addScaledVector(x,pin[0]).addScaledVector(y,pin[1]).addScaledVector(z,pin[2]);const want=T.clone().sub(e).normalize(),have=p.sub(e).normalize();dir.add(want.sub(have)).normalize();}
    const z=dir.clone().negate(),x=new V3().crossVectors(new V3(0,1,0),z).normalize(),y=new V3().crossVectors(z,x);const rest=hand.clone().addScaledVector(dir,k),bp=rest.clone().addScaledVector(y,-.055);
    const off2=window.gripOff||new V3();setG(L,'b',bp);setG(R,'s',hand);};
  for(const k of[.35,.5,.62,draw])
   {place(k);await frames(2)} for(let i=0;i<14;i++){place(draw);await frames(1)}
  if(o.hold)return'holding';R.updateButtonValue('trigger',0);const c=game.round.landed;await frames(2);const t=Date.now();while(game.flying.length&&Date.now()-t<30000)await frames(1);return JSON.stringify(game.round.last)+' '+JSON.stringify(game.round.arrows.at(-1));};
});}
