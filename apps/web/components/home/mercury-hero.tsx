"use client";

import { useEffect, useRef } from "react";

/**
 * Liquid mercury, drawn live: a few metal droplets that merge, split and lean toward the pointer. One fragment
 * shader marches rays through a smooth union of spheres and lights the surface with an invented studio.
 * It rests when off screen, holds one still frame for people who ask for less motion, and leaves a plain black
 * hero where WebGL is missing.
 */
const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const FRAG = `precision highp float;
uniform vec2 R;uniform float T;uniform vec2 M;uniform float N;
const int B=7;
vec4 ball[B];
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*h*k/6.;}
float map(vec3 p){
  float d=1e3;
  for(int i=0;i<B;i++)d=smin(d,length(p-ball[i].xyz)-ball[i].w,.40);
  // A slow swell keeps the surface alive without reading as noise.
  d+=.028*sin(p.x*3.1+T*.55)*sin(p.y*2.7-T*.43)*sin(p.z*3.3+T*.37);
  return d;
}
vec3 nor(vec3 p){vec2 e=vec2(.0018,-.0018);return normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));}
float box(vec2 q,vec2 c,vec2 s,float f){vec2 d=abs(q-c)-s;return 1.-smoothstep(0.,f,max(d.x,d.y));}
// The room it reflects: a pale ceiling fading to a dark horizon, a floor bounce, softboxes, a trace of mint.
vec3 room(vec3 d){
  vec2 q=vec2(atan(d.x,d.z),d.y);
  float w=d.y+.10*sin(q.x*2.+.6)+.05*sin(q.x*5.-1.);
  vec3 c=mix(vec3(.035,.038,.042),vec3(.62,.65,.68),smoothstep(.02,.85,w));
  c=mix(c,vec3(.47,.50,.51),smoothstep(-.10,-.80,w));
  c*=1.-.82*exp(-55.*(w-.03)*(w-.03));
  c+=vec3(1.)*1.25*box(q,vec2(-.7,.58),vec2(.7,.12),.14);
  c+=vec3(.97,.99,1.)*.9*box(q,vec2(1.5,.12),vec2(.1,.5),.1);
  c+=vec3(.95,.98,1.)*.75*box(q,vec2(-2.2,.05),vec2(.16,.6),.14);
  c-=vec3(.42)*box(q,vec2(.75,.4),vec2(.26,.34),.2);
  c+=vec3(.55,.86,.62)*.20*smoothstep(.55,1.,d.x)*smoothstep(.5,-.4,d.y);
  return max(c,0.);
}
void main(){
  vec2 uv=(gl_FragCoord.xy*2.-R)/R.y;
  bool wide=R.x>R.y*1.15;
  vec2 off=wide?vec2(R.x/R.y*.44,.02):vec2(0.,.40);
  float zoom=wide?1.04:2.05;
  uv=(uv-off)*zoom;
  vec2 m=(M-off)*zoom;
  float t=T*.33;
  ball[0]=vec4(.10*sin(t*.9),.06+.10*cos(t*.7),0.,.52);
  ball[1]=vec4(.70*cos(t*.8+.5),.46*sin(t*1.1),.22*sin(t),.31);
  ball[2]=vec4(-.80*cos(t*.6),.56*sin(t*.8+2.),-.12*cos(t),.24);
  ball[3]=vec4(.50*sin(t*1.2+4.),-.84*cos(t*.55+.4),.2*cos(t*.8),.21);
  ball[4]=vec4(-1.02*sin(t*.5+1.),-.60*sin(t*.9+.6),.1,.13);
  ball[5]=vec4(1.12*cos(t*.45+2.2),.90*sin(t*.6+1.),-.1,.10);
  ball[6]=vec4(mix(vec2(-.35,1.*cos(t*.4)),m,N),.32,mix(.075,.18,N));
  vec3 ro=vec3(0.,0.,4.6),rd=normalize(vec3(uv,-4.1));
  float z=2.6,d=1.,near=1e3;bool hit=false;
  for(int i=0;i<64;i++){
    d=map(ro+rd*z);near=min(near,d);
    if(d<.0015){hit=true;break;}
    z+=d*.92;if(z>7.)break;
  }
  float px=2.*zoom/R.y*1.15;
  bool rim=!hit&&near<px*1.2;
  if(rim){z=2.6;for(int i=0;i<48;i++){d=map(ro+rd*z);if(d<px*1.3)break;z+=d*.92;}}
  vec3 c=vec3(0.);
  if(hit||rim){
    vec3 p=ro+rd*z,n=nor(p),r=reflect(rd,n);
    float f=pow(1.-max(dot(n,-rd),0.),4.);
    // Droplets darken where they face each other. A soft measure, so there is no hard second reflection to alias.
    float zz=.10,o=1.;
    for(int i=0;i<9;i++){o=min(o,5.*map(p+r*zz)/zz);zz+=.13;}
    vec3 e=room(r)*mix(.22,1.,smoothstep(0.,1.,o));
    c=e*mix(.92,1.05,f);
    c*=.62+.38*smoothstep(-1.2,.5,p.y);
    c=c/(1.+c*.18);
    c=mix(c,c*c*(3.-2.*min(c,1.)),.45);
    c*=1.-smoothstep(5.2,6.6,z);
    if(rim)c*=1.-clamp(near/(px*1.2),0.,1.);
  }
  c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
  gl_FragColor=vec4(c,1.);
}`;

export function MercuryHero({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!canvas || !gl) return;
    const make = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const [uR, uT, uM, uN] = [u("R"), u("T"), u("M"), u("N")];

    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const to = { x: 0, y: 0, on: 0 };
    const at = { x: 0, y: 0, on: 0 };
    let clock = 19.4; // a composed first frame
    let last = 0;
    let frame = 0;
    let visible = true;
    // Start sharp and step down when a device cannot hold the frame rate.
    let scale = Math.min(window.devicePixelRatio || 1, 1.5);
    let slow = 0;

    const size = () => {
      const w = Math.max(1, Math.round(canvas.clientWidth * scale));
      const h = Math.max(1, Math.round(canvas.clientHeight * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };
    const draw = () => {
      size();
      gl.uniform2f(uR, canvas.width, canvas.height);
      gl.uniform1f(uT, clock);
      gl.uniform2f(uM, at.x, at.y);
      gl.uniform1f(uN, at.on);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const tick = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      if (last && now - last > 34) slow++;
      else slow = Math.max(0, slow - 1);
      if (slow > 20 && scale > 0.5) {
        scale = Math.max(0.5, scale * 0.75);
        slow = 0;
      }
      last = now;
      clock += dt;
      const k = 1 - Math.exp(-dt * 3.2);
      at.x += (to.x - at.x) * k;
      at.y += (to.y - at.y) * k;
      at.on += (to.on - at.on) * k;
      draw();
      frame = requestAnimationFrame(tick);
    };
    const run = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (still.matches || !visible || document.hidden) draw();
      else frame = requestAnimationFrame(tick);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const r = canvas.getBoundingClientRect();
      to.x = ((e.clientX - r.left) * 2 - r.width) / r.height;
      to.y = -((e.clientY - r.top) * 2 - r.height) / r.height;
      to.on = e.clientY < r.bottom ? 1 : 0;
    };
    const leave = () => (to.on = 0);
    const seen = new IntersectionObserver(([x]) => {
      visible = x.isIntersecting;
      run();
    });
    const resized = new ResizeObserver(() => draw());
    seen.observe(canvas);
    resized.observe(canvas);
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    document.addEventListener("visibilitychange", run);
    still.addEventListener("change", run);
    run();
    return () => {
      cancelAnimationFrame(frame);
      seen.disconnect();
      resized.disconnect();
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", run);
      still.removeEventListener("change", run);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className={`h-full w-full ${className}`} />;
}
