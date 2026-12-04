import re
import html

file_path = "/Users/aritrapaul/Documents/StudioProjects/myBillBook/dashboard.html"
with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Remove script, style, svg, path, iframe, noscript tags
content = re.sub(r'<(script|style|svg|path|iframe|noscript).*?>.*?</\1>', '', content, flags=re.DOTALL | re.IGNORECASE)

# Extract inputs placeholders and names
inputs = re.findall(r'<input[^>]*>', content, flags=re.IGNORECASE)
input_fields = set()
for inp in inputs:
    placeholder = re.search(r'placeholder=["\'](.*?)["\']', inp, flags=re.IGNORECASE)
    name = re.search(r'name=["\'](.*?)["\']', inp, flags=re.IGNORECASE)
    if placeholder:
        input_fields.add(placeholder.group(1))
    elif name:
        input_fields.add(name.group(1))

# Extract buttons and links (a tags) text
buttons = re.findall(r'<(button|a)[^>]*>(.*?)</\1>', content, flags=re.DOTALL | re.IGNORECASE)
action_texts = set()
for _, text in buttons:
    clean_text = re.sub(r'<[^>]+>', ' ', text)
    clean_text = html.unescape(clean_text).strip()
    clean_text = re.sub(r'\s+', ' ', clean_text)
    if clean_text and len(clean_text) > 1:
        action_texts.add(clean_text)

# Extract headings
headings = re.findall(r'<(h[1-6])[^>]*>(.*?)</\1>', content, flags=re.DOTALL | re.IGNORECASE)
heading_texts = set()
for tag, text in headings:
    clean_text = re.sub(r'<[^>]+>', ' ', text)
    clean_text = html.unescape(clean_text).strip()
    clean_text = re.sub(r'\s+', ' ', clean_text)
    if clean_text:
        heading_texts.add(f"[{tag.upper()}] {clean_text}")

# Extract spans or divs that look like menu items or labels
# Since it's too broad, we'll try to extract all text that isn't inside a tag
text_blocks = re.split(r'<[^>]+>', content)
clean_texts = []
for block in text_blocks:
    clean_block = html.unescape(block).strip()
    if clean_block and len(clean_block) > 2 and "{" not in clean_block and "}" not in clean_block:
        clean_texts.append(clean_block)

# Let's count occurrences to find common UI words
from collections import Counter
text_counts = Counter(clean_texts)
common_texts = [k for k, v in text_counts.items() if v > 0]

output = []
output.append("=== HEADINGS / PAGES ===")
output.extend(sorted(heading_texts))
output.append("\n=== BUTTONS / ACTIONS ===")
output.extend(sorted(action_texts))
output.append("\n=== INPUT FIELDS ===")
output.extend(sorted(input_fields))
output.append("\n=== ALL VISIBLE TEXT (DEDUPLICATED) ===")
output.extend(sorted(common_texts))

with open("/Users/aritrapaul/Documents/StudioProjects/myBillBook/parsed_features.txt", "w", encoding="utf-8") as f:
    f.write('\n'.join(output))

print("Extraction done. Wrote to parsed_features.txt")
