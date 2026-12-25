// Small BVH ray tracer used offline by the asset pipeline:
//  - bvh_raycast : fits armour plates / straps onto the body surface
//  - bvh_ao      : bakes per-vertex ambient occlusion
// Build: gcc -O3 -march=native -ffast-math -fopenmp -shared -fPIC bvh.c -o bvh.so -lm
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <float.h>
typedef struct { float mn[3], mx[3]; int left, count, start; } Node;
typedef struct { Node* nodes; int nn; int* idx; float* tv; int nf; } BVH;
static float* gc; static int gaxis;
static int cmp(const void* a, const void* b){ float x=gc[3*(*(int*)a)+gaxis], y=gc[3*(*(int*)b)+gaxis]; return (x>y)-(x<y); }
static int build(BVH* b, float* c, int start, int count){
  int id=b->nn++; Node* n=&b->nodes[id];
  float cmn[3]={FLT_MAX,FLT_MAX,FLT_MAX}, cmx[3]={-FLT_MAX,-FLT_MAX,-FLT_MAX};
  for(int k=0;k<3;k++){ n->mn[k]=FLT_MAX; n->mx[k]=-FLT_MAX; }
  for(int i=start;i<start+count;i++){ int t=b->idx[i]; float* tv=b->tv+9*t;
    for(int v=0;v<3;v++) for(int k=0;k<3;k++){ float x=tv[3*v+k]; if(x<n->mn[k]) n->mn[k]=x; if(x>n->mx[k]) n->mx[k]=x; }
    for(int k=0;k<3;k++){ float x=c[3*t+k]; if(x<cmn[k]) cmn[k]=x; if(x>cmx[k]) cmx[k]=x; } }
  n->start=start; n->count=count; n->left=-1;
  if(count<=4) return id;
  int ax=0; float e=-1; for(int k=0;k<3;k++) if(cmx[k]-cmn[k]>e){ e=cmx[k]-cmn[k]; ax=k; }
  if(e<=0) return id;
  gc=c; gaxis=ax; qsort(b->idx+start,count,sizeof(int),cmp);
  int half=count/2; n->count=0;
  int l=build(b,c,start,half); int r=build(b,c,start+half,count-half);
  b->nodes[id].left=l; b->nodes[id].start=r; return id;
}
void* bvh_build(const float* v, const int* f, int nf){
  BVH* b=malloc(sizeof(BVH)); b->nf=nf; b->nn=0; b->nodes=malloc(sizeof(Node)*(2*nf+2)); b->idx=malloc(sizeof(int)*nf); b->tv=malloc(sizeof(float)*9*nf);
  float* c=malloc(sizeof(float)*3*nf);
  for(int i=0;i<nf;i++){ b->idx[i]=i; for(int k=0;k<3;k++){ float s=0; for(int j=0;j<3;j++){ float x=v[3*f[3*i+j]+k]; b->tv[9*i+3*j+k]=x; s+=x; } c[3*i+k]=s/3; } }
  build(b,c,0,nf); free(c); return b;
}
void bvh_free(void* p){ BVH* b=p; free(b->nodes); free(b->idx); free(b->tv); free(b); }
static inline int tri(const float* tv,const float* o,const float* d,float* t,float* uu,float* vv){
  float e1[3],e2[3],p[3],s[3],q[3];
  for(int k=0;k<3;k++){ e1[k]=tv[3+k]-tv[k]; e2[k]=tv[6+k]-tv[k]; }
  p[0]=d[1]*e2[2]-d[2]*e2[1]; p[1]=d[2]*e2[0]-d[0]*e2[2]; p[2]=d[0]*e2[1]-d[1]*e2[0];
  float det=e1[0]*p[0]+e1[1]*p[1]+e1[2]*p[2]; if(fabsf(det)<1e-14f) return 0; float inv=1/det;
  for(int k=0;k<3;k++) s[k]=o[k]-tv[k];
  float u=(s[0]*p[0]+s[1]*p[1]+s[2]*p[2])*inv; if(u<-1e-6f||u>1+1e-6f) return 0;
  q[0]=s[1]*e1[2]-s[2]*e1[1]; q[1]=s[2]*e1[0]-s[0]*e1[2]; q[2]=s[0]*e1[1]-s[1]*e1[0];
  float v=(d[0]*q[0]+d[1]*q[1]+d[2]*q[2])*inv; if(v<-1e-6f||u+v>1+1e-6f) return 0;
  float tt=(e2[0]*q[0]+e2[1]*q[1]+e2[2]*q[2])*inv; if(tt<=1e-7f||tt>=*t) return 0;
  *t=tt; *uu=u; *vv=v; return 1;
}
static inline int box(const Node* n,const float* o,const float* id,float tmax){
  float t0=0,t1=tmax; for(int k=0;k<3;k++){ float a=(n->mn[k]-o[k])*id[k], b=(n->mx[k]-o[k])*id[k]; if(a>b){float x=a;a=b;b=x;} if(a>t0)t0=a; if(b<t1)t1=b; } return t0<=t1*1.00001f+1e-7f;
}
static int trace(const BVH* b,const float* o,const float* d,float* t,float* uu,float* vv,int farthest){
  float id[3]; for(int k=0;k<3;k++) id[k]=1.0f/(fabsf(d[k])<1e-12f?(d[k]<0?-1e-12f:1e-12f):d[k]);
  int st[128],sp=0,hit=-1; st[sp++]=0; float tm=*t; float ft=-1,fu=0,fv=0;
  while(sp){ const Node* n=&b->nodes[st[--sp]]; if(!box(n,o,id,farthest?tm:*t)) continue;
    if(n->left<0){ for(int i=n->start;i<n->start+n->count;i++){ int k=b->idx[i];
        if(farthest){ float q=tm,u,v; if(tri(b->tv+9*k,o,d,&q,&u,&v)&&q>ft){ ft=q; fu=u; fv=v; hit=k; } }
        else if(tri(b->tv+9*k,o,d,t,uu,vv)) hit=k; } }
    else { st[sp++]=n->left; st[sp++]=n->start; } }
  if(farthest&&hit>=0){ *t=ft; *uu=fu; *vv=fv; }
  return hit;
}
void bvh_raycast(void* p,const float* o,const float* d,int n,float tmax,int farthest,float* t,int* tri_,float* uv){
  BVH* b=p;
  #pragma omp parallel for schedule(dynamic,256)
  for(int i=0;i<n;i++){ float tt=tmax,u=0,v=0; int h=trace(b,o+3*i,d+3*i,&tt,&u,&v,farthest); t[i]=h>=0?tt:-1; tri_[i]=h; uv[2*i]=u; uv[2*i+1]=v; }
}
static inline float rnd(unsigned* s){ *s^=*s<<13; *s^=*s>>17; *s^=*s<<5; return (*s&0xffffff)/16777216.0f; }
void bvh_ao(void* p,const float* pos,const float* nor,int n,int rays,float maxd,float bias,float* out){
  BVH* b=p;
  #pragma omp parallel for schedule(dynamic,128)
  for(int i=0;i<n;i++){ unsigned s=(unsigned)(i*2654435761u)|1u; const float* N=nor+3*i; float T[3],B[3];
    float a[3]={fabsf(N[0])>0.9f?0.f:1.f,fabsf(N[0])>0.9f?1.f:0.f,0.f};
    T[0]=a[1]*N[2]-a[2]*N[1]; T[1]=a[2]*N[0]-a[0]*N[2]; T[2]=a[0]*N[1]-a[1]*N[0];
    float l=1/sqrtf(T[0]*T[0]+T[1]*T[1]+T[2]*T[2]+1e-20f); for(int k=0;k<3;k++) T[k]*=l;
    B[0]=N[1]*T[2]-N[2]*T[1]; B[1]=N[2]*T[0]-N[0]*T[2]; B[2]=N[0]*T[1]-N[1]*T[0];
    float o[3]; for(int k=0;k<3;k++) o[k]=pos[3*i+k]+N[k]*bias; float occ=0;
    for(int r=0;r<rays;r++){ float u1=(r+rnd(&s))/rays,u2=rnd(&s); float R=sqrtf(u1),ph=6.2831853f*u2,x=R*cosf(ph),y=R*sinf(ph),z=sqrtf(1-u1); float d[3]; for(int k=0;k<3;k++) d[k]=x*T[k]+y*B[k]+z*N[k];
      float t=maxd,u,v; if(trace(b,o,d,&t,&u,&v,0)>=0) occ+=1-t/maxd; }
    out[i]=1-occ/rays; }
}
