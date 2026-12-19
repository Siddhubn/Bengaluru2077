import * as T from 'three';

export const modes=['real','neon','hologram','intel','metro','roads','density','green','blueprint','natural'];
// Dark blue and foliage palettes are display-space values, composed inside the shaders.
export const palettes=[
 [0x17271f,0xa19a7d,0xa5b2a2,0xdac5a4,0x9c6bbc,0x2c6043,0x2d6670],
 [0x070f1a,0x133049,0x386481,0x38cbdc,0xb67df8,0x174f48,0x16465f],
 [0x051218,0x135863,0x36a4aa,0x42e5ed,0x75bae7,0x175c56,0x1a5877],
 [0x111521,0x32476b,0x555d8a,0x819ec3,0x9f7cd8,0x3f7860,0x388197],
 [0x0e1320,0x202c42,0x44405a,0x485275,0xeb9bff,0x1c4546,0x244f63],
 [0x151a20,0x303243,0x4f5b6a,0xf4bd75,0x756daf,0x2c514d,0x265d73],
 [0x111620,0x544579,0xc75168,0x455471,0x8879b7,0x285047,0x2d546a],
 [0x10201f,0x213c35,0x577766,0x8b806e,0x8b8bab,0x78c16e,0x3b9cac],
 [0x091f3c,0x14375b,0x71b1df,0x61b2e4,0xacd0ff,0x26547a,0x275c93],
 [0x425744,0x7a7e65,0xa9a68a,0xd3bc96,0xb192bd,0x508142,0x497f75],
];
export const shared={
 uSignal:{value:0},uSignalPhase:{value:1},uSignalOrigin:{value:new T.Vector2()},
 uSignalRadius:{value:2200},uSignalXray:{value:0},uSignalGrain:{value:1},
 uTime:{value:0},uMode:{value:1},uDay:{value:0.1},uMotion:{value:1},uReveal:{value:1},
 uSurface:{value:null},uSurfaceBounds:{value:new T.Vector4()},uElevationOn:{value:0},uConfidence:{value:0},uSunOn:{value:0},uSunDir:{value:new T.Vector3(-.38,.89,.29)},
 uLand:{value:new T.Color()},uBase:{value:new T.Color()},uAccent:{value:new T.Color()},
 uRoad:{value:new T.Color()},uRail:{value:new T.Color()},uGreen:{value:new T.Color()},uWater:{value:new T.Color()},
 uFog:{value:new T.Color()},uCenter:{value:new T.Vector2()},uPulse:{value:-1},uSelected:{value:-1},
};
export function palette(i){
  const keys=['uLand','uBase','uAccent','uRoad','uRail','uGreen','uWater'];
  keys.forEach((k,n)=>shared[k].value.setHex(palettes[i][n],T.LinearSRGBColorSpace));
  shared.uFog.value.copy(shared.uLand.value).multiplyScalar(i===9||i===0?.58:.57);
  shared.uMode.value=i;
}
export function material(layer) {
  const id=['ground','buildings','roads','metro','green','water','density','edges'].indexOf(layer);
  return new T.ShaderMaterial({
    side:T.DoubleSide, uniforms:{...shared,uLayer:{value:id},uEconomy:{value:0},uActive:{value:0},uHideDetail:{value:-1}},
    transparent:false,
    vertexShader:`
    attribute vec4 details;
    uniform float uReveal,uSignal,uSignalPhase,uSignalRadius;
    uniform vec2 uSignalOrigin;
    uniform int uLayer,uMode;
    varying vec4 v;
    varying vec3 world;
    varying float dep;
    varying float buried;
    void main(){
      v=details; vec3 p=position;
      buried=(uLayer==2||uLayer==3)&&p.y<0.?1.:0.;
      // Film and technical maps show a plan projection of mapped buried
      // corridors, not surveyed tunnel depth. They stay underground in Reality.
      if(buried>.5&&(uSignal>.5||uMode==4||uMode==8))p.y=.21;
      if(uSignal>.5 && (uLayer==1||uLayer==7)){
        vec2 located=(modelMatrix*vec4(position,1.)).xz;
        float drift=min(1.,length(located-uSignalOrigin)/max(1.,uSignalRadius))*.13;
        float up=smoothstep(.46+drift,.79+drift,uSignalPhase);
        p.y*=up;
      } else if(uSignal<.5) p.y*=smoothstep(0.,.88,uReveal);
      world=(modelMatrix*vec4(p,1.)).xyz;
      vec4 view=modelViewMatrix*vec4(p,1.); dep=-view.z;
      gl_Position=projectionMatrix*view;
    }`,
    fragmentShader:`
    uniform float uTime,uDay,uMotion,uReveal,uPulse,uSelected,uActive,uHideDetail,uEconomy;
    uniform int uLayer,uMode;
    uniform vec3 uLand,uBase,uAccent,uRoad,uRail,uGreen,uWater,uFog;
    uniform vec2 uCenter;
    uniform vec4 uSurfaceBounds;
    uniform sampler2D uSurface;
    uniform float uElevationOn,uConfidence,uSunOn;
    uniform vec3 uSunDir;
    uniform float uSignal,uSignalPhase,uSignalRadius,uSignalXray,uSignalGrain;
    uniform vec2 uSignalOrigin;
    varying vec4 v;
    varying vec3 world;
    varying float dep;
    varying float buried;
    float grid(float spacing) {
      vec2 p=world.xz/spacing;
      vec2 a=abs(fract(p-.5)-.5)/max(fwidth(p),.0005);
      return 1.-min(min(a.x,a.y),1.);
    }
    vec3 fire(float x) {return mix(mix(vec3(.045,.09,.30),vec3(.82,.11,.35),smoothstep(0.,.66,x)),vec3(1.,.76,.23),smoothstep(.54,1.,x));}
    float filmNoise(vec2 xy) {
      vec3 h=fract(vec3(xy.xyx)*.1031);
      h+=dot(h,h.yzx+33.33);
      return fract((h.x+h.y)*h.z);
    }
    void signalView() {
      float r=length(world.xz-uSignalOrigin);
      float drift=min(1.,r/max(1.,uSignalRadius))*.13;
      float start=0.;
      if(uLayer==3) start=.04;
      if(uLayer==2) start=v.z>1.5?.17:v.z>.5?.28:.38;
      if(uLayer==1||uLayer==7) start=.46;
      if(uLayer==4||uLayer==5) start=.72;
      if(uLayer==6) start=.80;
      float p=uSignalPhase-(uLayer==0?0.:drift)-start;
      if(uLayer!=0 && p<=0.) discard;
      float fade=uLayer==0?1.:smoothstep(0.,.075,p);
      vec3 dark=vec3(.012,.014,.019);
      vec3 silver=vec3(.57,.61,.66);
      vec3 warm=vec3(.99,.39,.13);
      vec3 c=dark;
      float local=1.-smoothstep(320.,6200.,dep);
      if(uLayer==0){
        float suppressed=grid(250.) * (.009 + exp(-r*.002)*.010);
        c=vec3(.018,.021,.025)+vec3(suppressed)*smoothstep(.05,.40,uSignalPhase);
        c*=mix(.78,1.10,exp(-r*.0008));
      }
      if((uLayer==1||uLayer==7) && uSignalXray>.001) {
        // Move a vertical cut in world space; preserve OSM rail in both halves.
        float cut=uCenter.x + mix(-800.,800.,clamp(uSignalXray,0.,1.));
        if(world.x > cut) discard;
      }
      if(uLayer==1) {
        vec3 n=normalize(cross(dFdx(world),dFdy(world)));
        float sun=abs(dot(n,normalize(vec3(.48,.57,-.19))));
        float roof=v.y;
        float u=abs(n.x)>abs(n.z)?world.z:world.x;
        float floorY=world.y/3.1;
        float row=abs(fract(floorY-.025)-.5);
        float band=smoothstep(.452,.478,row);
        float paneX=abs(fract(u/4.2)-.5);
        float paneY=abs(fract(floorY+.12)-.5);
        float windows=(1.-smoothstep(.18,.29,paneX))*(1.-smoothstep(.15,.25,paneY));
        float windowSeen=filmNoise(vec2(floor(u/4.2)+v.x*1.7,floor(floorY)));
        windows*=step(.78,windowSeen)*step(3.2,world.y)*local;
        c=mix(vec3(.029,.032,.038),vec3(.097,.103,.115),sun*.86+roof*.13);
        c+=silver*(1.-roof)*local*(band*.105+windows*.12);
        c+=mix(vec3(.11,.12,.14),warm,step(.985,windowSeen))*(1.-roof)*windows*.16;
        if(uSignal>1.5)c+=silver*(.020+band*.075*(1.-roof));
      }
      if(uLayer==7){
        // This layer uses the OSM exterior and courtyard boundary rings; no roof triangulation.
        c=silver*mix(.43,.82,local)*mix(1.,.63,step(.5,v.y));
        if(uSignal>1.5)c*=1.25;
      }
      if(uLayer==2){
        float edge=smoothstep(.36,.49,abs(v.y-.5));
        float dash=step(.52,fract(v.w/9.));
        float center=1.-smoothstep(.024,.058,abs(v.y-.5));
        float rank=v.z/2.;
        c=mix(vec3(.054,.061,.074),vec3(.100,.112,.127),rank);
        c+=silver*(edge*(.095+rank*.20)+local*center*dash*.22);
      }
      if(uLayer==3) {
        if(v.z>.5 && v.z<2.5 && fract(v.w/21.)>.58) discard;
        // Warm timing signal is illustrative, never an assertion of route color or live service.
        float live=pow(1.-abs(fract(v.w/300.-uTime*.075*uMotion)*2.-1.),16.);
        c=silver*(v.z>2.5?.20:.49)+warm*live*(v.z>2.5?.18:.51);
        if(buried>.5)c*=.68;
      }
      if(uLayer==4){
        float texture=filmNoise(floor(world.xz/6.));
        c=mix(vec3(.026,.045,.035),vec3(.050,.069,.054),texture*.68);
        c+=silver*grid(18.)*.012;
      }
      if(uLayer==5) {
        float q=uTime*uMotion;
        float ripple=sin(world.x*.159+world.z*.056+q*.64+cos(world.z*.052-q*.42));
        float slow=cos(world.z*.227-q*.51+world.x*.018);
        float glint=pow(max(0.,ripple*slow),7.)*local;
        c=vec3(.042,.070,.088)+vec3(.038,.066,.083)*(.45+.55*ripple)*local;
        c+=silver*glint*.145;
      }
      if(uLayer==6)c=mix(dark,fire(v.z),.43)+silver*grid(150.)*.075;
      float shell=uPulse>=0.?exp(-abs(r-uPulse)*.024):0.;
      float born=uSignalPhase<.999&&uLayer!=0?exp(-max(0.,p)*18.)*.75:0.;
      c+=warm*(shell*.48+born*.36);
      if(uSelected>=0. && uActive>.5 && abs(v.x-uSelected)<.2)c=mix(c,warm,.72);
      c=mix(dark,c,fade);
      float fog=smoothstep(1900.,15500.,dep);
      c=mix(c,vec3(.049,.053,.061),fog*.63);
      if(uSignalGrain>.001){
        float n=filmNoise(gl_FragCoord.xy+floor(uTime*uMotion*12.));
        c+=vec3((n-.5)*.011*uSignalGrain);
      }
      gl_FragColor=vec4(max(c,0.),1.);
    }
    void main(){
      if(buried>.5&&(uSignal>.5||uMode==4||uMode==8)&&fract(v.w/25.)>.67)discard;
      if(uSignal>.5){
        if(uHideDetail>=0.0&&(uLayer==1||uLayer==7)&&abs(v.x-uHideDetail)<.25)discard;
        signalView();return;
      }
      if(uLayer==7)discard;
      vec3 c=uLand;
      float alpha=1.;
      float dist=length(world.xz-uCenter);
      float sweep=uPulse>=0.?exp(-abs(dist-uPulse)*.016):0.;
      float night=1.-uDay;
      if(uLayer==0){
        float large=grid(250.);float small=grid(50.);
        c=uLand*(.83+.11*sin(world.x*.001+cos(world.z*.0011)));
        float lines=uMode==8?.34:uMode==9?.04:.13;
        c+=uAccent*(large*lines+small*lines*.25)*exp(-dist*.00024);
        c*=.76+.24*exp(-dist*.00025);
        c*=.83 + uDay*.20;
        if(uElevationOn>.5 && (uMode==8 || uMode==9)) {
          vec2 uv=(world.xz-uSurfaceBounds.xy)/(uSurfaceBounds.zw-uSurfaceBounds.xy);
          if(min(uv.x,uv.y)>0. && max(uv.x,uv.y)<1.){
            float h=texture2D(uSurface,uv).r;
            if(uMode==9)c=mix(c,mix(vec3(.19,.30,.25),vec3(.51,.53,.37),h),.80);
            if(uMode==8)c+=uAccent*(1.-smoothstep(.07,.18,abs(fract(h*12.)-.5)))*.24;
          }
        }
      }
      if(uLayer==1){
        if(uReveal<.12)discard;
        vec3 n=normalize(cross(dFdx(world),dFdy(world)));
        float light=.57+.35*abs(dot(n,normalize(vec3(-.38,.89,.29))));
        if(uSunOn>.5){
          // Screen-space derivatives produce a view-facing normal. Use its vertical component
          // for roofs and two-sided sides for mesh rings, without implying cast shadows.
          float direct=abs(dot(n,uSunDir));
          light=.43+max(0.,uSunDir.y)*(.12+.38*direct);
        }
        float roof=v.y;
        float height=clamp(v.w/65.,0.,1.);
        float lip=1.-smoothstep(.4,1.8,v.w-world.y);
        c=mix(uBase*.60,uAccent,roof*.48+height*.18)*light;
        if(uMode==1) {
          c*=.66+uDay*.35;
          float windows=0.;
          // Windows are only visible on nearby neon facades; skipping the
          // sub-pixel patterns at distance also removes temporal shimmer.
          if(uEconomy<.5&&roof<.99&&world.y>=5.5&&dep<1900.){
            float row=world.y/3.1,col=(world.x+world.z*.73)/4.4;
            float horizontal=1.-smoothstep(.08,.25,abs(fract(row)-.5));
            float vertical=1.-smoothstep(.10,.26,abs(fract(col)-.5));
            windows=horizontal*vertical*step(.25,fract(sin(floor(col)*12.9898+floor(row)*.7)*43758.5))*(1.-smoothstep(900.,1900.,dep));
          }
          c+=uAccent*(windows*(1.-roof)*(.12+.33*night)+lip*(1.-roof)*.68);
          c+=vec3(.15,.31,.38)*roof*.18;
        }
        if(uMode==2) {
          float horizontal=1.-smoothstep(.08,.25,abs(fract(world.y/3.1)-.5));
          c+=uAccent*(lip*.85+horizontal*.24+exp(-abs(mod(world.y-uTime*8.*uMotion,34.)-17.)*.30)*.38);
          alpha=mix(.58,.83,lip);
        }
        if(uMode==3) c=mix(c,fire(height),.56)*light;
        if(uMode==4||uMode==5||uMode==7) c*=.62;
        if(uMode==6) c=fire(fract(v.z)/.99)*(.55+roof*.30);
        if(uMode==8) c+=uAccent*lip*.69;
        if(uMode==0||uMode==9) c*=.73+uDay*.42;
        if(uConfidence>.5){
          vec3 source=v.z>1.999?vec3(.30,.83,.68):v.z>.999?vec3(.38,.64,1.):vec3(.91,.61,.28);
          c=source*(light*.79+roof*.18);
        }
      }
      if(uLayer==2){
        if(uReveal<.045)discard;
        float line=1.-smoothstep(.27,.5,abs(v.y-.5));
        c=uRoad*(.28+v.z*.23)*(.7+.3*line);
        if(uMode==1||uMode==5) c+=uRoad*(.33+v.z*.13)*pow(1.-abs(fract(v.w/(55.+v.z*40.)-uTime*.48*uMotion)*2.-1.),11.)*line;
        if(uMode==4||uMode==7) c*=.49;
        if(buried>.5)c*=.7;
      }
      if(uLayer==3) {
        if(uReveal<.62)discard;
        if(v.z>.5 && v.z<2.5 && fract(v.w/21.)>.55) discard;
        float pulse=pow(1.-abs(fract(v.w/170.-uTime*.23*uMotion)*2.-1.),18.);
        c=uRail*(uMode==4?.92:.55)+uRail*pulse*(uMode==4?.7:.30);
        if(v.z>2.5)c=mix(c,uRoad*.52,.67);
        if(buried>.5)c*=.68;
      }
      if(uLayer==4){
        c=uGreen*(.62+.38*sin(world.x*.021+cos(world.z*.03))*sin(world.z*.024));
        if(uMode==7)c=uGreen*(.84+.17*grid(18.));
      }
      if(uLayer==5){
        float rip=sin(world.x*.07+uTime*.7*uMotion)*sin(world.z*.048-uTime*.33*uMotion);
        c=uWater*(.84+rip*.20)+uAccent*pow(rip*.5+.5,7.)*.21;
      }
      if(uLayer==6) {
        c=mix(uLand,fire(v.z),.37)+fire(v.z)*grid(150.)*.16;
      }
      if(uSelected>=0. && uActive>.5 && abs(v.x-uSelected)<.2)c=mix(c,vec3(1.,.75,.25),.75);
      c+=sweep*vec3(.039,.31,.43)*(uLayer==0?.45:1.);
      c=mix(c,uFog,smoothstep(2200.,25000.,dep)*.79);
      gl_FragColor=vec4(max(c,0.),alpha);
    }`,
  });
}
