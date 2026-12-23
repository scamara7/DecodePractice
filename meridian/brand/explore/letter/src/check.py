import re,os,xml.dom.minidom as m
for f in ['option1','option2','option3','best','option3_small']:
    s=open(f'../{f}.svg').read(); m.parseString(s); vb=[float(x) for x in re.search(r'viewBox="([^"]+)"',s)[1].split()]
    print(f,len(s),'bytes',vb[2:],'ratio',round(vb[2]/vb[3],2),'segs',len(re.findall('[LAM]',s)),'text' in s,'stroke' in s)
