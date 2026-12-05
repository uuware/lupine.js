#include "slices.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#ifndef SMALL
#define SMALL 6
#endif

static double now(){struct timespec t;clock_gettime(CLOCK_THREAD_CPUTIME_ID,&t);return t.tv_sec*1e3+t.tv_nsec/1e6;}
static JSContext*ctx;static JSRuntime*rt;
static void ev(const char*s){JSValue v=JS_Eval(ctx,s,strlen(s),"t",0);if(JS_IsException(v)){JSValue e=JS_GetException(ctx);printf("EXC %s\n",JS_ToCString(ctx,e));exit(1);}JS_FreeValue(ctx,v);}
static double num(const char*s){JSValue v=JS_Eval(ctx,s,strlen(s),"t",0);double d=0;JS_ToFloat64(ctx,&d,v);JS_FreeValue(ctx,v);return d;}
static void jobs(){JSContext*c;while(JS_ExecutePendingJob(rt,&c)>0);}
int main(int argc,char**argv){
 int mode=atoi(argv[1]);int slice=atoi(argv[2]);int live=atoi(argv[3]);int frames=atoi(argv[4]);
 rt=JS_NewRuntime();JS_SetGCThreshold(rt,(size_t)-1);ctx=JS_NewContext(rt);
 char b[300];sprintf(b,"globalThis.LIVE=%d",live);ev(b);
 ev("globalThis.keep=[];for(let i=0;i<LIVE/4;i++){const a={i,n:'x'+i},b2={a,l:[i]};a.b=b2;keep.push(a);}"
  "globalThis.finalized=0;globalThis.fr=new FinalizationRegistry(()=>finalized++);globalThis.wm=new WeakMap();globalThis.ws=[];globalThis.err=0;let seed=1;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;"
  "class Node1{constructor(p){this.p=p;this.c=[];this.f=()=>this;this.m=new Map([[this,p]]);}get up(){return this.p}}"
  "function Old(){this.x=1} Old.prototype.y=function(){return this.x};"
  "globalThis.frame=n=>{"
  "for(let k=0;k<40;k++){const root=new Node1(null);let t=root;for(let d=0;d<8;d++){const c=new Node1(t);t.c.push(c);t=c;if(rnd()<.3)c.ext=keep[(rnd()*keep.length)|0];}"
  " const o=new Old();o.self=o;o.fn=function(){return root};o.fn.prototype.q=o;const s=Symbol('s');o[s]=o;"
  " wm.set(root,{root,t});fr.register(root,n);if(rnd()<.05)ws.push(new WeakRef(t));"
  " function*g(){yield root;yield t}const it=g();it.next();root.it=it;"
  " (async()=>{const l=root;await null;await new Promise(r=>{l.r=r});l.x=1})();"
  " root.proxy=new Proxy(root,{get:(a,b)=>a[b]});root.re=/a(b)/g;root.ab=new Uint8Array(16);root.bound=t.up&&root.f.bind(t);"
  " Object.defineProperty(root,'acc',{get(){return t},set(v){t=v}});"
  " const pr=Object.create(root);pr.z=pr;root.child=pr;"
  " if(rnd()<.02){const i=(rnd()*keep.length)|0;keep[i].extra=root;}"
  "}"
  // live ones have to be intact
  "for(let k=0;k<200;k++){const a=keep[(rnd()*keep.length)|0];if(a.b.a!==a||a.b.l[0]!==a.i||a.n!=='x'+a.i)err++;if(a.extra){const e=a.extra;if(e.child.z!==e.child||e.f()!==e||wm.get(e).root!==e||e.c[0].up!==e||e.proxy.c!==e.c||e.acc===undefined||e.it.next().value===null)err++;if(rnd()<.3)delete a.extra;}}"
  "ws=ws.filter(w=>{const t=w.deref();if(t&&t.f()!==t)err++;return t});};");
 JS_RunGC(rt);double base=JS_GetMallocSize(rt)/1048576.0,mx=0,tot=0,fm=0;long cnt=0;double peak=0;double per=0;
 static double ts[100000];static size_t size_,base_,slice_=8000,round_,bad_;
 for(int f=0;f<frames;f++){double t0=now();ev("frame(1)");jobs();double t1=now();
  if(mode==1){cnt+=JS_RunGCSlice(rt,slice);}
  else if(mode==2&&JS_GetMallocSize(rt)>peak){JS_RunGC(rt);peak=JS_GetMallocSize(rt)*1.5;}
  else if(mode==3){/* time budget of 2 ms */double s=now();do cnt+=JS_RunGCSlice(rt,slice);while(now()-s<2);}
  else if(mode==4){ // as in engine_quickjs.cpp
   const size_t G=1<<20;size_t used=JS_GetMallocSize(rt);
   size_t all=JS_GetMallocCount(rt);
   if(used<size_)size_=used;
   if(all<=slice_*SMALL){ // all at once takes a few ms only
     if(used>base_+(base_/2>2*G?base_/2:2*G)){double s=now();size_t n=JS_RunGCSlice(rt,(size_t)-1);double ms=now()-s;cnt+=n;
       if(n>=1000){double k=n*1.5/(ms>.01?ms:.01);slice_=slice_*.7+k*.3;if(slice_<2000)slice_=2000;if(slice_>50000)slice_=50000;}
       size_=base_=JS_GetMallocSize(rt);round_=0;}
   }else if(used>=size_+G||round_){
     if(!round_&&used>base_+(base_/2>8*G?base_/2:8*G)){round_=all;}
     double over=base_?(double)used/base_:1;double want=over<2?1.5:over<3?3:5;
     double s=now();size_t n=JS_RunGCSlice(rt,(size_t)(slice_*want/1.5));double ms=now()-s;cnt+=n;
     if(n>=slice_){double k=n*1.5/(ms>.01?ms:.01);slice_=slice_*.8+k*.2;if(slice_<2000)slice_=2000;if(slice_>50000)slice_=50000;}
     size_=JS_GetMallocSize(rt);
     if(round_){round_-=n<round_?n:round_;if(!round_){if(size_<base_*2||!base_||++bad_>=2){base_=size_;bad_=0;}}}
   }}
  double t2=now();ts[f]=t2-t1;if(t2-t1>mx)mx=t2-t1;tot+=t2-t1;jobs();double m=JS_GetMallocSize(rt)/1048576.0;if(m>fm)fm=m;}
 double fin=num("finalized");
 {for(int a=1;a<frames;a++){double v=ts[a];int k=a;while(k&&ts[k-1]>v){ts[k]=ts[k-1];k--;}ts[k]=v;}}
 printf("p50 %.2f p99 %.2f p99.8 %.2f | ",ts[frames/2],ts[frames*99/100],ts[frames*998/1000]);printf("mode %d slice %d live %d: longest %.2f ms, per frame %.2f ms, peak %.0f MB (live %.0f), finalized %.0f, errors %.0f\n",mode,slice,live,mx,tot/frames,fm,base,fin,num("err"));
 double t=now();JS_RunGC(rt);jobs();printf("  a full one: %.1f ms -> %.0f MB, finalized %.0f of %d, refs left %.0f\n",now()-t,JS_GetMallocSize(rt)/1048576.0,num("finalized"),frames*40,num("ws.length"));
 ev("keep=null;ws=null;wm=null;fr=null;frame=null");JS_RunGC(rt);
 JS_FreeContext(ctx);JS_FreeRuntime(rt);return 0;}
