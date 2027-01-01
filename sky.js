// Independent, opaque background. All coordinates are measured in screen heights.
window.createSky = function(canvas, preference) {
  const gl = canvas.getContext("webgl2", {alpha:false, antialias:false, depth:false,
    powerPreference:preference, preserveDrawingBuffer:false});
  if (!gl) throw Error("WebGL2 unavailable");
  const program = gl.createProgram();
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  compile(gl.VERTEX_SHADER, `#version 300 es
  void main(){
    gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);
  }`);
  compile(gl.FRAGMENT_SHADER, `#version 300 es
  precision highp float;
  uniform sampler2D field;
  uniform vec2 size, pointer;
  uniform vec3 body;
  uniform vec3 base, ice, violet;
  uniform float t, phase, fade, glow;
  uniform int mode, detail;
  out vec4 color;
  const float TAU=6.2831853;
  float hash(vec2 p){
    vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
  }
  float n(vec2 p){return textureLod(field,p/256.,0.).r;}
  uniform sampler2D baked;
  float fb(vec2 p){
    if(detail<2)return textureLod(baked,p/16.,float(1-detail)).r;
    float v=0.,w=.51;
    for(int i=0;i<7;i++){
      v+=w*n(p);
      p=mat2(1.62,1.23,-1.23,1.62)*p+17.1;
      w*=.5;
      if(i>=detail+2)break;
    }
    return v;
  }
  float beam(float x,float width){return exp(-abs(x)/width);}
  mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
  vec3 stars(vec2 p,float count,float scale){
    vec2 g=p*count, cell=floor(g);
    float k=hash(cell);
    if(k<.81)return vec3(0);
    vec2 d=(fract(g)-.15-.7*vec2(hash(cell+3.),hash(cell-13.)))*size.y/count;
    float r=length(d), a=pow(k,24.);
    float core=exp(-r*r/(.32+scale*a*.72));
    float light=core+.09*beam(r,2.4)*glow;
    if(k>.994)light+=.32*beam(min(abs(d.x),abs(d.y)),.52)*beam(r,3.6)*glow;
    return mix(vec3(.58,.76,1),vec3(1,.83,.63),hash(cell+8.))*light*(.25+a)*(.82+.18*sin(t*(.4+k)+k*312.));
  }
  vec3 space(vec2 p){
    vec2 q=rot(.44)*p+vec2(t*.00055,.13);
    float mist=fb(q*vec2(3.,7.));
    float band=beam(q.y+.16*mist-.12,.19);
    float dust=fb(q*vec2(9.,23.)+mist*2.);
    vec3 c=base+mix(ice,violet,clamp(.5+q.x,0.,1.))*
      (.038*mist+band*(.018+smoothstep(.31,.78,dust)*.21)*smoothstep(.24,.57,mist));
    c+=stars(p+pointer*.008+t*.00022,61.,1.);
    if(detail>0)c+=stars(p+pointer*.003-t*.00011,137.,.42)*(.31+band*.46);
    if(detail>2)c+=stars(p,293.,.18)*band*.36;
    return c;
  }
  vec3 giant(vec2 p,vec3 back){
    vec2 q=rot(.26+.022*sin(t*.011))*p;
    float r=length(q*vec2(1.,1.094)), ring=length(q*vec2(1.,3.8));
    vec3 light=normalize(vec3(.76,-.48,.32));
    vec3 c=back+ice*.12*beam(r-1.,.082)*glow;
    if(r<1.){
      vec3 normal=vec3(q.x,q.y*1.094,sqrt(1.-r*r));
      float y=q.y-.27*normal.z;
      vec2 uv=vec2(atan(normal.x,normal.z)+t*.013,y);
      float curl=fb(uv*vec2(5.,19.));
      float bands=fb(vec2(curl*1.35,y*32.+curl*1.9));
      float fine=n(vec2(curl,y*288.+curl*6.));
      vec3 pigment=mix(vec3(.47,.34,.23),vec3(1.,.925,.743),.19+bands*.73+fine*.105);
      vec3 plane=normalize(vec3(0.,1.,-.27));
      float elevation=dot(normal,plane);
      float proj=length(normal-light*elevation/dot(light,plane));
      float shadow=elevation>0.?smoothstep(1.13,1.32,proj)*(1.-smoothstep(3.14,3.32,proj))*smoothstep(.004,.057,abs(proj-2.26)):0.;
      float lit=smoothstep(-.21,.75,dot(normal,light));
      c=pigment*(.055+lit*(.89-shadow*.32))+ice*pow(1.-normal.z,3.)*(.09+lit*.46);
    }
    if((q.y>0.||r>1.)&&ring>1.11&&ring<3.36){
      float stripe=n(vec2(ring*354.,2.))*.35+n(vec2(ring*37.,8.))*.65;
      float mask=smoothstep(1.11,1.37,ring)*(1.-smoothstep(3.21,3.36,ring))*
        smoothstep(.036,.057,abs(ring-2.26))*smoothstep(.006,.014,abs(ring-1.78))*
        smoothstep(.012,.022,abs(ring-2.85))*smoothstep(.045,.06,abs(ring-3.08));
      vec3 pos=vec3(q,q.y*3.66);
      float eclipse=dot(pos,light)<0.?smoothstep(.91,1.05,length(cross(pos,light))):1.;
      c=mix(c,mix(vec3(.59,.52,.46),vec3(1.,.93,.79),stripe)*(.08+eclipse*.87),mask*(.38+.62*stripe)*(1.-.23*smoothstep(2.2,2.32,ring)-.31*smoothstep(2.86,3.04,ring)));
    }
    return c;
  }
  vec3 vortex(vec2 p,vec3 sky){
    vec2 q=rot(.31)*p;
    float r=length(q),x=q.x,y=q.y;
    float edge=beam(r-1.,.014);
    vec3 gold=vec3(1.,.54,.22);
    vec3 c=sky*smoothstep(.98,1.02,r)+gold*(.15*beam(r-1.,.27)*glow+edge*.79);
    // A flared sheet of gas with long streaks moving at different speeds.
    float side=sqrt(x*x+.18);
    float spread=.12+.32*side;
    float mid=.09+.046*sin(1.7*x+.11*t)-.029*side*side;
    float v=(y-mid)/spread;
    float wave=fb(vec2(x*1.6-t*.125,v*3.8));
    v+=.16*(wave-.5)+.033*sin(x*5.+v*4.-.18*t);
    float d=abs(v);
    float flow=x*1.75-t*.24+.48*sin(t*.17+d*3.);
    float filaments=fb(vec2(flow,v*28.));
    float ribs=.5+.5*sin(v*73.+wave*6.+flow*.48);
    float gas=.13+1.72*filaments*filaments+.21*ribs;
    float heat=(beam(d,.16)*1.12+beam(d,.72)*.85)*gas;
    heat+=beam(d-.47,.068)*(.17+wave*.41)+beam(d-.91,.04)*.13;
    heat*=exp(-.043*x*x)*(.94-.19*tanh(x));

    // Fold a second band around the shadow, leaving the centre almost black.
    float arc=length(vec2(x*.96,y*(y<0.?.81:.93)));
    float a=atan(y,x);
    float fil=fb(vec2(a*3.-t*.18,arc*37.+wave*.49));
    float halo=beam(arc-1.,.14)*(.32+fil*1.3)+beam(arc-1.22,.045)*fil;
    halo*=smoothstep(.985,1.045,r)*smoothstep(.07,.64,abs(y))*(y<0.?1.2:.52);
    float flux=heat+halo;
    vec3 ember=mix(vec3(1.,.22,.075),vec3(1.,.69,.31),smoothstep(.04,.74,flux));
    vec3 plasma=mix(ember,vec3(1.,.96,.83),smoothstep(.69,1.67,flux));
    c+=plasma*flux;
    return c+gold*glow*(.16*beam(d,1.36)*exp(-.08*x*x)+.12*halo);
  }
  vec3 earth(vec2 p,vec3 sky){
    float R=max(1.15,.82*size.x/size.y);
    vec2 q=(p-vec2(-.13*size.x/size.y,.5+R*.52))/R;
    float r=length(q);
    vec3 blue=vec3(.16,.51,1.);
    vec3 sun=normalize(vec3(-.84,-.28,-.29));
    if(r>=1.)return sky+blue*(.48*beam(r-1.,.009)+glow*.15*beam(r-1.,.048))*(.64-.5*q.x);
    vec3 N=vec3(q,sqrt(1.-r*r));
    float day=dot(sun,N);
    vec2 uv=vec2(atan(q.x,N.z)+t*.003,asin(q.y))*3.7;
    float coast=fb(uv*1.7+.54*fb(uv*5.));
    float land=smoothstep(.504,.519,coast);
    float rock=fb(uv*17.);
    vec3 soil=mix(vec3(.065,.15,.12),vec3(.59,.48,.31),rock);
    vec3 sea=mix(vec3(.012,.058,.16),vec3(.03,.29,.39),smoothstep(.38,.52,coast));
    vec3 surface=mix(sea,soil,land);
    vec2 wind=uv+vec2(t*.0035,.013*t*.1);
    float vapor=fb(wind*2.7);
    float cloud=smoothstep(.46,.75,fb(wind*vec2(7.,16.)+vapor*3.)*.72+vapor*.38);
    float light=smoothstep(-.13,.37,day);
    vec3 c=mix(surface,vec3(.95,.97,1.),cloud)*(.042+.83*light);
    float cities=pow(n(uv*366.),5.)*smoothstep(.43,.78,rock)*land;
    c+=vec3(1.,.59,.21)*cities*(1.-light)*(1.-cloud)*2.1;
    c+=vec3(.94,.43,.17)*beam(day,.048)*(.07+.18*cloud);
    c+=blue*(.056+.54*pow(r,13.))*(.29+light);
    return c+vec3(.68,.91,1.)*beam(r-1.,.003)*(.48+.43*light);
  }
  vec3 eclipse(vec2 p,vec3 sky){
    vec2 q=(p-vec2(-.20*size.x/size.y,-.235))/.102;
    float off=1.9*sin(phase*TAU/54.);
    float day=smoothstep(.32,1.88,abs(off));
    float r=length(q), b=length(q-vec2(off,.025));
    float a=atan(q.y,q.x);
    float plume=fb(vec2(sin(a),cos(a))*(37.+.43*sin(r*4.+t*.07))+r*.64);
    float corona=beam(r-1.,.23+plume*plume*.94)*(.27+plume*.72);
    vec3 c=sky*(1.-day*.73)+vec3(1.,.84,.67)*glow*(corona+.1*beam(r,3.));
    if(r<1.)c=vec3(1.7,1.23,.72)*(.73+.42*sqrt(1.-r*r)+.21*n(q*146.));
    c=mix(base*.32,c,smoothstep(1.312,1.332,b));
    c+=vec3(1.,.39,.13)*beam(b-1.32,.025)*(.28+.72*beam(r-1.,.14));
    c+=vec3(1.,.88,.68)*beam(r-1.,.12)*beam(b-1.32,.14)*glow;
    for(int i=0;i<3;i++){
      float k=float(i),x=p.x*(3.+k)+k*32.;
      float h=.19+k*.087-(fb(vec2(x,12.))-.5)*.21;
      if(p.y>h){
        vec2 g=vec2(x*3.5,p.y*53.+.9*h);
        float grit=fb(g*6.),rock=fb(g+grit*.43);
        float slope=fb(g+vec2(.048,.013)+grit*.43)-rock;
        float shadow=clamp(.39+4.6*slope+grit*.31+(rock-.5)*.95,.03,1.);
        // A low grazing sun lights the opposing walls of shallow impact craters.
        vec2 grid=vec2(p.x*(4.+k),p.y*22.)+k+vec2(p.y*3.,.38*sin(7.*p.x));
        vec2 cell=floor(grid);
        vec2 pit=fract(grid)-.5+.29*(vec2(hash(cell+1.),hash(cell+5.))-.5);
        float radius=.053+.27*pow(hash(cell),2.);
        float rim=length(pit)/radius;
        shadow+=smoothstep(.36,.64,hash(cell+11.))*(beam(rim-1.,.14)*(.23+pit.x)-smoothstep(0.,.8,1.-rim)*(.31+pit.x));
        c=vec3(.72,.78,.88)*(.17+day*.49)*(.14+shadow*.87)*(.98-k*.23);
        c+=vec3(.86,.72,.58)*beam(p.y-h,.0015)*(.08+.23*day);
      }
    }
    return c;
  }
  void main(){
    vec2 p=(vec2(gl_FragCoord.x,size.y-gl_FragCoord.y)-.5*size)/size.y;
    vec2 q=(p-body.xy)/body.z;
    vec2 uv=p;
    if(mode==2)uv-=q*body.z*(.74*fade/max(.61,dot(q,q)));
    vec3 sky=space(uv),c=sky;
    if(mode==1)c=mix(sky,giant(q,sky),fade);
    if(mode==2)c=mix(sky,vortex(q,sky),fade);
    if(mode==3)c=earth(p,sky);
    if(mode==4)c=eclipse(p,sky);
    color=vec4(c+(hash(gl_FragCoord.xy)-.5)*.006,1.);
  }`);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const tex=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,tex);
  let seed=517;
  const pixels=Uint8Array.from({length:65536},()=> (seed=Math.imul(seed,1664525)+1013904223|0)>>>24);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,256,256,0,gl.RED,gl.UNSIGNED_BYTE,pixels);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  // Tileable fractal noise, precomputed locally for the two low-power presets.
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  const decoded=atob(window.skyNoise);
  const tile=Uint8Array.from(decoded,c=>c.charCodeAt(0));
  gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,512,512,0,gl.RED,gl.UNSIGNED_BYTE,tile);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.uniform1i(gl.getUniformLocation(program,"baked"),1);
  const uniforms={};
  for(const name of 'size pointer body base ice violet t phase fade glow mode detail'.split(' '))
    uniforms[name]=gl.getUniformLocation(program,name);
  const ext=gl.getExtension('WEBGL_debug_renderer_info');
  return {
    name:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'WebGL 2',
    draw(scene,mode,fade,level,glow,body){
      const u=uniforms;
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.uniform2f(u.size,canvas.width,canvas.height);
      gl.uniform3f(u.body,(body.x-scene.w*.5)/scene.h,body.y/scene.h-.5,body.radius/scene.h);
      gl.uniform2f(u.pointer,scene.pointer.x,scene.pointer.y);
      for(const [key,value] of [['base','bg'],['ice','accent'],['violet','secondary']])
        gl.uniform3fv(u[key],scene.palette[value].map(c=>c/255));
      gl.uniform1f(u.t,scene.time);
      gl.uniform1f(u.phase,scene.backdropPhase);
      gl.uniform1f(u.fade,fade);
      gl.uniform1f(u.glow,glow);
      gl.uniform1i(u.mode,mode);
      gl.uniform1i(u.detail,level);
      gl.drawArrays(gl.TRIANGLES,0,3);
    },
    release(){gl.getExtension('WEBGL_lose_context')?.loseContext();}
  };
};
