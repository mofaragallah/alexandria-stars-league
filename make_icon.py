import zlib,struct,math,os
W=1024
def chunk(t,d):
 return struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
def inside(x,y,pts):
 c=False;j=len(pts)-1
 for i in range(len(pts)):
  xi,yi=pts[i];xj,yj=pts[j]
  if ((yi>y)!=(yj>y)) and x<(xj-xi)*(y-yi)/(yj-yi)+xi:c=not c
  j=i
 return c
shield=[(512,70),(830,180),(830,500),(512,950),(194,500),(194,180)]
inner=[(512,130),(770,225),(770,490),(512,875),(254,490),(254,225)]
rows=[]
for y in range(W):
 row=bytearray([0])
 for x in range(W):
  r,g,b=8,32,64
  if inside(x,y,shield):r,g,b=212,160,32
  if inside(x,y,inner):r,g,b=10,74,140
  d=math.hypot(x-512,y-470)
  if d<210:r,g,b=245,245,245
  if 200<d<210:r,g,b=20,20,20
  for a in range(5):
   cx=512+120*math.cos(a*2*math.pi/5-math.pi/2);cy=470+120*math.sin(a*2*math.pi/5-math.pi/2)
   if math.hypot(x-cx,y-cy)<52:r,g,b=20,20,20
  if math.hypot(x-512,y-470)<70:r,g,b=20,20,20
  row+=bytes((r,g,b))
 rows.append(bytes(row))
os.makedirs('public',exist_ok=True)
data=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',W,W,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(rows),9))+chunk(b'IEND',b'')
open('public/icon.png','wb').write(data)
