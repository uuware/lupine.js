#include <quickjs.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifdef _WIN32
#include <windows.h>
#include <psapi.h>
static double ms(void){LARGE_INTEGER a,b;QueryPerformanceCounter(&a);QueryPerformanceFrequency(&b);return a.QuadPart*1000.0/b.QuadPart;}
static double mb(void){PROCESS_MEMORY_COUNTERS_EX m={sizeof m};GetProcessMemoryInfo(GetCurrentProcess(),(void*)&m,sizeof m);return m.PrivateUsage/1048576.0;}
#else
#include <time.h>
#include <mach/mach.h>
static double ms(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec*1e3+t.tv_nsec/1e6;}
static double mb(void){task_vm_info_data_t i;mach_msg_type_number_t n=TASK_VM_INFO_COUNT;task_info(mach_task_self(),TASK_VM_INFO,(task_info_t)&i,&n);return i.phys_footprint/1048576.0;}
#endif
static JSValue print(JSContext*c,JSValueConst t,int n,JSValueConst*a){for(int i=0;i<n;i++){const char*s=JS_ToCString(c,a[i]);printf("%s ",s?s:"?");JS_FreeCString(c,s);}puts("");fflush(stdout);return JS_UNDEFINED;}
int main(int argc,char**argv){
  FILE*f=fopen(argv[1],"rb");fseek(f,0,SEEK_END);size_t n=ftell(f);rewind(f);char*b=calloc(n+1,1);fread(b,1,n,f);fclose(f);
  double m0=mb(),t0=ms();
  JSRuntime*rt=JS_NewRuntime();JS_SetGCThreshold(rt,16<<20);JS_SetMaxStackSize(rt,700<<10);JSContext*c=JS_NewContext(rt);
  JSValue g=JS_GetGlobalObject(c);JS_SetPropertyStr(c,g,"print",JS_NewCFunction(c,print,"print",1));
  double t1=ms(),m1=mb();JSValue v;
  if(strstr(argv[1],".qbc")){v=JS_ReadObject(c,(void*)b,n,JS_READ_OBJ_BYTECODE);}
  else v=JS_Eval(c,b,n,"x.js",JS_EVAL_FLAG_COMPILE_ONLY);
  double t2=ms();if(!JS_IsException(v))v=JS_EvalFunction(c,v);
  if(JS_IsException(v)){JSValue e=JS_GetException(c);printf("error %s\n",JS_ToCString(c,e));}
  double t3=ms(),m3=mb();
  printf("# runtime %.1f ms %.1f MB, load %.1f ms, run %.1f ms, +%.1f MB (file %.0f KB)\n",t1-t0,m1-m0,t2-t1,t3-t2,m3-m1,n/1024.0);return 0;}
