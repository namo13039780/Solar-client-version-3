# Draws the pixel-art Clawd launcher icon and the white notification icon.
from PIL import Image, ImageDraw
def clawd(d, s, ox, oy, body, shade, hi, eye, legs=True):
    R=lambda x,y,w,h,c: d.rectangle([ox+x*s, oy+y*s, ox+(x+w)*s-1, oy+(y+h)*s-1], fill=c)
    if legs:
        for lx in (-6,-3,2,5): R(lx,-4,1,4,shade)
    R(-7,-12,14,8,body); R(-7,-12,14,1,hi); R(-7,-5,14,1,shade)
    R(-9,-9,2,2,body); R(7,-9,2,2,body)
    if eye: R(-4,-10,1,2,eye); R(3,-10,1,2,eye)
n=144; im=Image.new('RGBA',(n,n),(0,0,0,0)); d=ImageDraw.Draw(im)
d.rounded_rectangle([0,0,n-1,n-1],radius=32,fill=(23,48,47,255))
d.rectangle([0,104,n-1,n-1],fill=(184,122,75,255)); d.rectangle([0,104,n-1,107],fill=(201,141,90,255))
clawd(d,6,72,110,(217,119,87,255),(184,95,66,255),(236,154,125,255),(29,18,16,255))
m=Image.new('L',(n,n),0); ImageDraw.Draw(m).rounded_rectangle([0,0,n-1,n-1],radius=32,fill=255); im.putalpha(m)
im.save('res/mipmap-xxhdpi/ic_launcher.png')
s=72; st=Image.new('RGBA',(s,s),(0,0,0,0)); d=ImageDraw.Draw(st)
w=(255,255,255,255); clawd(d,3,36,60,w,w,w,(0,0,0,0))
d.rectangle([36-4*3,60-10*3,36-3*3-1,60-8*3-1],fill=(0,0,0,0)); d.rectangle([36+3*3,60-10*3,36+4*3-1,60-8*3-1],fill=(0,0,0,0))
st.save('res/drawable/ic_stat.png')
