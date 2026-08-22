import urllib.request
import re

url = "https://www.leadnest.ai/documentation/api-reference"
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
try:
    html = urllib.request.urlopen(req).read().decode('utf-8')
    # Find all h2, h3 and .docs-code-block
    blocks = re.findall(r'<h[23][^>]*>(.*?)</h[23]>|<div class="docs-code-block[^"]*">\s*(.*?)\s*</div>', html, re.DOTALL | re.IGNORECASE)
    for b in blocks:
        if b[0]:
            print(f"## {b[0].strip()}")
        elif b[1]:
            print(b[1].strip())
except Exception as e:
    print("Error:", e)
