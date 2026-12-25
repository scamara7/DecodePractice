from linkmap import *
def own(D,H):
    """nine ideas: every one is {name:[legs]}, legs (rows,k)"""
    A,T,opp,day,gid,home=D; B=H[0]; p=T["p"]; c=lambda v:v[:,None]
    d=(p<.5)&(opp>=0); O=A[opp]; fav_cov=1-T["cover"]; w,cv,tt=T["win"],T["cover"],T["tt"]
    two=lambda v:np.repeat(v[:,None],2,1)
    I={"Favorite covers + underdog's best player UNDER on points":(d,[c(fav_cov),1-A[:,:1,0]]),
     "Underdog wins + its best player beats 130% of projected points":(d,[c(w),B[:,:1,0]]),
     "Underdog team total over + best player beats 130% of points":(d,[c(tt),B[:,:1,0]]),
     "Underdog wins + its best player over on points and assists":(d,[c(w),A[:,:1,0],A[:,:1,2]]),
     "Underdog wins + its best player over on points and rebounds":(d,[c(w),A[:,:1,0],A[:,:1,1]]),
     "Underdog team total + best and 2nd/3rd player points, all over":(d,[two(tt),two(A[:,0,0]),A[:,1:3,0]]),
     "Underdog covers + both teams' best players over on points":(d,[c(cv),A[:,:1,0],O[:,:1,0]]),
     "Big underdog (under 30%) wins + its best player points over":(d&(p<.3),[c(w),A[:,:1,0]]),
     "Small underdog (40-50%) wins + its best player points over":(d&(p>=.4),[c(w),A[:,:1,0]])}
    return I
def st(m,L,s):
    i=np.where(m&s)[0]; X=np.stack([l[i] for l in L]); ok=~np.isnan(X).any(0); X=X[:,ok]; mu=float(np.prod(X.mean(1))); both=X.prod(0).mean(); return len(X[0]),mu,both,both/mu-1
if __name__=="__main__":
    D=load(); H=load(1.3); e=D[3]<CUT
    for k,(m,L) in own(D,H).items(): print(k,"EARLY",st(m,L,e))
    # team-only references, for the 'one forces the other' note
    d=D[1]["p"]<.5; T=D[1]; c=lambda v:v[:,None]
    for n,L in {"dog wins+dog covers":[T["win"],T["cover"]],"fav wins+covers":[1-T["win"],1-T["cover"]],"dog tt+game over":[T["tt"],T["over"]],"dog win+over":[T["win"],T["over"]],"dog cover+tt":[T["cover"],T["tt"]]}.items():
        print(n,st(d,[c(x) for x in L],e),"P(2nd|1st)",np.nanmean(L[1][d&(L[0]==1)]),np.nanmean(L[0][d&(L[1]==1)]))
