# usage: python set-password.py YOUR_NEW_PASSWORD
import sys,re,hashlib
h=hashlib.sha256(("wimo-s1"+sys.argv[1]).encode()).hexdigest()
s=open("index.html",encoding="utf-8").read()
s=re.sub(r"[0-9a-f]{64}",h,s)
open("index.html","w",encoding="utf-8").write(s)
print("password updated")
