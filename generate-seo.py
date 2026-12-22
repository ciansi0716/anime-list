#!/usr/bin/env python3
"""Generate static SEO pages anime/<id>.html from data.json + sitemap.xml."""
import json, os, html, re
from collections import defaultdict

BASE = "https://ciansi0716.github.io/anime-list"
ROOT = os.path.dirname(os.path.abspath(__file__))
data = json.load(open(os.path.join(ROOT, "data.json"), encoding="utf-8"))
items = data["items"]
by_id = {i["id"]: i for i in items}

# related: same series (id prefix) first, then same year by webScore
series = defaultdict(list)
years = defaultdict(list)
for i in items:
    series[i["id"].rsplit("-", 1)[0]].append(i)
    if i.get("date"):
        years[i["date"][:4]].append(i)
for y in years:
    years[y].sort(key=lambda x: -(x.get("webScore") or 0))

def related(it):
    out, seen = [], {it["id"]}
    for m in sorted(series[it["id"].rsplit("-", 1)[0]], key=lambda x: x["id"]):
        if m["id"] not in seen:
            out.append(m); seen.add(m["id"])
    year = (it.get("date") or "")[:4]
    for m in years.get(year, []):
        if len(out) >= 6: break
        if m["id"] not in seen:
            out.append(m); seen.add(m["id"])
    if len(out) < 6:  # no date: fill with top scored overall
        for m in sorted(items, key=lambda x: -(x.get("webScore") or 0)):
            if len(out) >= 6: break
            if m["id"] not in seen:
                out.append(m); seen.add(m["id"])
    return out[:6]

CSS = """*{box-sizing:border-box}html,body{touch-action:manipulation}body{font-family:'Microsoft JhengHei',sans-serif;background:linear-gradient(180deg,#fff5f7,#ffeef3);color:#4a2c3a;min-height:100vh;margin:0;padding:10px 16px}
.detail-content{background:#fff;padding:0;border-radius:20px;overflow:hidden;max-width:min(520px,calc(100vw - 16px));width:min(520px,calc(100vw - 16px));margin:16px auto;box-shadow:0 6px 18px rgba(255,122,162,.25)}
.detail-hero{position:relative;aspect-ratio:1/1;max-height:62vh}
.detail-hero img{width:100%;height:100%;object-fit:cover;display:block}
.detail-hero h1{position:absolute;left:14px;right:14px;bottom:10px;margin:0;color:#fff;font-size:1.3rem;line-height:1.35;text-shadow:0 2px 8px rgba(0,0,0,.55)}
.close-btn{position:absolute;top:10px;right:10px;width:30px;height:30px;background:rgba(255,255,255,.92);border-radius:999px;display:flex;align-items:center;justify-content:center;font-size:20px;color:#4a2c3a;z-index:2;text-decoration:none}
.finished-badge{position:absolute;left:10px;top:10px;z-index:2;color:#fff;border-radius:999px;padding:4px 11px;font-size:.8rem;font-weight:700;line-height:1.2;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.25)}
.finished-badge.finished{background:#16a34a}.finished-badge.unfinished{background:#f59e0b}
.score-overlay{position:absolute;right:0;bottom:0;z-index:2;padding:18px 10px 8px 36px;font-size:.9rem;font-weight:600;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.6);background:linear-gradient(to top left,rgba(0,0,0,.65),rgba(0,0,0,0));line-height:1.2;white-space:nowrap}
.detail-body{padding:14px;box-sizing:border-box;max-width:100%;overflow-x:hidden}
.detail-tags{display:flex;align-items:center;gap:5px;flex-wrap:nowrap;max-width:100%}
.detail-tag{background:#ffeef3;color:#e75480;border-radius:999px;padding:5px 11px;font-size:.85rem;font-weight:700;white-space:nowrap}
.modal-links{display:flex;gap:6px;margin-top:14px}
.btn-link{flex:1;text-align:center;border-radius:999px;padding:10px 2px;font-size:.9rem;white-space:nowrap;text-decoration:none;color:#fff;font-weight:bold}
.btn-link.baha{background:#ff7aa2}.btn-link.bili{background:#00a1d6}
.btn-link.google{background:#fff;color:#e75480;border:1.5px solid #ffd6e2}
.ad{border:2px dashed #ffb7d1;border-radius:12px;padding:22px;text-align:center;color:#c24b78;margin:16px auto;background:#fff;font-size:13px;max-width:min(520px,calc(100vw - 16px))}
.btn{display:block;background:#ff7fab;color:#fff;text-align:center;border-radius:999px;padding:13px;margin:10px auto 22px;font-weight:700;text-decoration:none;max-width:min(520px,calc(100vw - 16px))}"""

RETRY_JS = """<script>function imgRetry(img){var t=Number(img.dataset.tries||0);if(t>=3){img.onerror=null;return}img.dataset.tries=t+1;var b=img.dataset.orig||img.src;img.dataset.orig=b;setTimeout(function(){img.src=b+(b.indexOf('?')>-1?'&':'?')+'retry='+(t+1)},800*(t+1))}</script>"""

def esc(s): return html.escape(str(s), quote=True)

os.makedirs(os.path.join(ROOT, "anime"), exist_ok=True)
for it in items:
    name = it["name"]; year = (it.get("date") or "")[:4]
    eps = f"共 {it['episodes']} 集" if it.get("episodes") else "集數未定"
    fin = it.get("finished") or ""
    score = f"網評 {it['webScore']}" if it.get("webScore") else ""
    title = f"{name} 集數／{fin} | 動畫清單"
    desc_parts = [f"《{name}》"]
    if year: desc_parts.append(f"{year} 年動畫")
    desc_parts.append(eps)
    if fin: desc_parts.append(fin)
    if score: desc_parts.append(score)
    desc = "，".join(desc_parts) + "。在動畫清單查看封面與播出日期，登入後可加入個人清單記錄觀看狀態與評分。"
    url = f"{BASE}/anime/{it['id']}.html"
    img = it.get("image") or ""
    type_label = "多季系列" if it.get("type") == "multi" else "單季"
    ld = {
        "@context": "https://schema.org", "@type": "TVSeries",
        "name": name, "url": url, "image": img, "description": desc,
        "inLanguage": "zh-TW",
    }
    if it.get("date"): ld["datePublished"] = it["date"]
    if it.get("episodes"): ld["numberOfEpisodes"] = it["episodes"]
    if it.get("webScore"):
        ld["aggregateRating"] = {"@type": "AggregateRating", "ratingValue": it["webScore"], "bestRating": 10, "ratingCount": 1}
    page = f"""<!DOCTYPE html>
<html lang="zh-TW">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="video.tv_show">
<meta property="og:site_name" content="動畫清單">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{esc(img)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="google-adsense-account" content="ca-pub-5406477985601815">
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5406477985601815" crossorigin="anonymous"></script>
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
<style>{CSS}</style>
</head>
<body>
<div class="detail-content">
<div class="detail-hero">
<img src="{esc(img)}" alt="{esc(name)} 封面" referrerpolicy="no-referrer" onerror="imgRetry(this)">
<div class="finished-badge {'finished' if fin=='已完結' else 'unfinished'}">{esc(fin)}</div>
<a class="close-btn" href="../" aria-label="回動畫清單">&times;</a>
<h1>{esc(name)}</h1>
{('<div class="score-overlay">⭐' + format(it['webScore'],'.1f') + '</div>') if it.get('webScore') else ''}
</div>
<div class="detail-body">
<div class="detail-tags">
<span class="detail-tag">{esc(str(it['episodes'])+'集' if it.get('episodes') else '--集')}</span>
<span class="detail-tag">{esc(it.get('date') or '--')}</span>
</div>
<div class="modal-links">
<a href="https://ani.gamer.com.tw/search.php?keyword={esc(__import__('urllib.parse',fromlist=['quote']).quote(name))}" target="_blank" rel="noopener" class="btn-link baha">動畫瘋</a>
<a href="https://search.bilibili.com/all?keyword={esc(__import__('urllib.parse',fromlist=['quote']).quote(name))}" target="_blank" rel="noopener" class="btn-link bili">Bilibili</a>
<a href="https://www.google.com/search?q={esc(__import__('urllib.parse',fromlist=['quote']).quote(name))}" target="_blank" rel="noopener" class="btn-link google">Google</a>
</div>
</div>
</div>
<div class="ad">廣告</div>
<a class="btn" href="../">看全部 {len(items):,} 部動畫清單</a>
{RETRY_JS}
</body>
</html>
"""
    with open(os.path.join(ROOT, "anime", f"{it['id']}.html"), "w", encoding="utf-8") as f:
        f.write(page)

# sitemap (split not needed: 3142 urls < 50000 limit)
lines = ['<?xml version="1.0" encoding="UTF-8"?>',
         '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
         f'  <url><loc>{BASE}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>',
         f'  <url><loc>{BASE}/privacy.html</loc><changefreq>yearly</changefreq><priority>0.3</priority></url>']
for it in items:
    lines.append(f'  <url><loc>{BASE}/anime/{it["id"]}.html</loc><changefreq>monthly</changefreq><priority>0.7</priority></url>')
lines.append('</urlset>')
with open(os.path.join(ROOT, "sitemap.xml"), "w", encoding="utf-8") as f:
    f.write("\n".join(lines) + "\n")

print(f"generated {len(items)} pages, sitemap urls {len(items)+2}")
