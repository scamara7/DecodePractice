// Kalshi's public daily trade report on stdin -> trades of the 15-minute altcoin and commodity markets, with milliseconds:
// uint8 market, uint32 key (New York close time as in pub_filter.c), uint32 UTC second, uint16 millisecond, uint32 price in 1/10000 dollars, float contracts
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include <stdint.h>
#include <time.h>
#define N 17
static const char *C[N]={"BTC","ETH","SOL","XRP","DOGE","BNB","HYPE","ZEC","NEAR","GOLD","SILVER","WTI","NATGAS","COPPER","BRENT","PLATINUM","PALLADIUM"};
static const char *M[12]={"JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"};
#pragma pack(push,1)
typedef struct { uint8_t coin; uint32_t key; uint32_t sec; uint16_t ms; uint32_t px; float n; } R;
#pragma pack(pop)
static int two(const char*p){return (p[0]-'0')*10+(p[1]-'0');}
int main(void){
  static char buf[1<<22]; setvbuf(stdin,buf,_IOFBF,sizeof buf); static char ob[1<<20]; setvbuf(stdout,ob,_IOFBF,sizeof ob);
  char *l=NULL; size_t cap=0; ssize_t k; int on=0; R r; long all=0,ours=0; char day[11]=""; time_t base=0;
  while((k=getline(&l,&cap,stdin))>0){
    if(k<12||l[0]!=' ') continue; const char*p=l+3;
    if(!strncmp(p,"ticker_name",11)){ all++; on=0; const char*q=p+15; if(q[0]!='K'||q[1]!='X') continue; q+=2;
      for(int c=1;c<N;c++){ size_t m=strlen(C[c]); if(!strncmp(q,C[c],m)&&!strncmp(q+m,"15M-",4)){ q+=m+4; int mo=0; for(;mo<12;mo++) if(!strncmp(q+2,M[mo],3)) break; r.coin=c; r.key=(uint32_t)(((((two(q)*12+mo)*31+two(q+5)-1)*24)+two(q+7))*60+two(q+9)); on=1; break; } }
    } else if(on){
      if(!strncmp(p,"create_ts",9)){ const char*q=p+13; if(strncmp(day,q,10)){ struct tm t={0}; t.tm_year=atoi(q)-1900; t.tm_mon=two(q+5)-1; t.tm_mday=two(q+8); base=timegm(&t); memcpy(day,q,10); } r.sec=(uint32_t)(base+two(q+11)*3600+two(q+14)*60+two(q+17)); r.ms=0; if(q[19]=='.'){ int v=0,w=100; for(int i=20;i<23&&q[i]>='0'&&q[i]<='9';i++){ v+=(q[i]-'0')*w; w/=10; } r.ms=v; } }
      else if(!strncmp(p,"contracts_traded",16)) r.n=(float)atof(p+20);
      else if(!strncmp(p,"price",5)){ r.px=(uint32_t)(atof(p+8)*10000+.5); fwrite(&r,sizeof r,1,stdout); ours++; on=0; }
    }
  }
  fprintf(stderr,"%ld trades, %ld ours\n",all,ours); return fflush(stdout)||ferror(stdout)||ferror(stdin);
}
