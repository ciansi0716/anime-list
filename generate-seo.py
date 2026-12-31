#!/usr/bin/env python3
"""Generate static SEO pages anime/<id>.html from data.json + sitemap.xml.

專屬頁完整還原主站詳細資料頁：封面漸層、標題、狀態（未看完/部分看完/
沒興趣/已觀看）、集數/日期標籤、網評、我的評分星星、備註、編輯表單
（名稱/編號/日期/集數/圖片/站長範圍/備註/狀態/評分/類型/刪除）、
動畫瘋/Bilibili/Google 按鈕、廣告位、看全部按鈕。不要相關動畫。
個人資料不寫入靜態頁，登入 Google 後由 seo.js 存 users/{uid}/items。
共用樣式/程式：seo.css、seo.js、firebase-config.js（repo 根目錄）。
"""
import json, os, html
from urllib.parse import quote

BASE = "https://ciansi0716.github.io/anime-list"
ROOT = os.path.dirname(os.path.abspath(__file__))
data = json.load(open(os.path.join(ROOT, "data.json"), encoding="utf-8"))
items = data["items"]

def esc(s): return html.escape(str(s), quote=True)

# 同系列分組：編號前段相同即同一系列，順序照目錄既有排列
# （同分支連續、分支內依日期），不憑標題相似度亂串。
from collections import OrderedDict
series = OrderedDict()
for _it in items:
    series.setdefault(str(_it["id"]).rsplit("-", 1)[0], []).append(_it)

def watch_order_html(it):
    members = series.get(str(it["id"]).rsplit("-", 1)[0], [it])
    fin = it.get("finished") or ""
    if len(members) == 1:
        body = (f"<p>《{esc(it['name'])}》目前在清單裡是單季作品，沒有其他季數、劇場版或外傳，"
                f"直接從這一季看就可以。")
        if fin == "已完結":
            body += "這一季已經完結，可以一次追完，不用等更新。</p>"
        elif fin == "未完結":
            body += "這一季還在播出中，完結狀態更新後這裡也會跟著改。</p>"
        else:
            body += "</p>"
        body += "<p>如果之後出了續作，我們會把它補進同一個系列，順序也會在這裡列出來。</p>"
    else:
        lis = []
        for m in members:
            meta = "・".join(x for x in [m.get("date") or "日期未定",
                                          f"{m['episodes']} 集" if m.get("episodes") else "集數未定",
                                          m.get("finished") or ""] if x)
            if m["id"] == it["id"]:
                lis.append(f'<li><span class="cur">{esc(m["name"])}（本頁）</span> <span class="meta">{esc(meta)}</span></li>')
            else:
                lis.append(f'<li><a href="{esc(m["id"])}.html">{esc(m["name"])}</a> <span class="meta">{esc(meta)}</span></li>')
        body = (f"<p>這個系列在清單裡共有 {len(members)} 部，包含季數、劇場版與外傳，"
                f"照下面順序看就不會搞混。點名稱可以跳到那一部的頁面。</p>"
                f'<ol class="watch-list">{"".join(lis)}</ol>')
    return f"""<div class="watch-card">
<h2>這個系列怎麼看</h2>
{body}
</div>
<div class="watch-card">
<h2>記錄你的進度</h2>
<p>登入 Google 後可以存觀看狀態、評分和備註，下次打開就知道看到哪。也可以用清單的已完結／未完結篩選，挑下一部想看的作品；分類和排序的用法寫在<a href="../guide.html">使用說明</a>裡。</p>
</div>"""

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
    desc = "，".join(desc_parts) + "。在動畫清單查看這個系列的觀看順序、封面與播出日期，登入後可加入個人清單記錄觀看狀態與評分。"
    url = f"{BASE}/anime/{it['id']}.html"
    img = it.get("image") or ""
    ld = {
        "@context": "https://schema.org", "@type": "TVSeries",
        "name": name, "url": url, "image": img, "description": desc,
        "inLanguage": "zh-TW",
    }
    if it.get("date"): ld["datePublished"] = it["date"]
    if it.get("episodes"): ld["numberOfEpisodes"] = it["episodes"]
    if it.get("webScore"):
        ld["aggregateRating"] = {"@type": "AggregateRating", "ratingValue": it["webScore"], "bestRating": 10, "ratingCount": 1}
    anime_json = json.dumps({
        "id": it["id"], "name": name, "date": it.get("date") or "",
        "episodes": it.get("episodes") or "", "image": img,
        "webScore": it.get("webScore"), "finished": fin,
        "type": it.get("type") or "single",
    }, ensure_ascii=False).replace("</", "<\\/")
    q = quote(name.split("(")[0].split("（")[0].strip())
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
<link rel="stylesheet" href="../seo.css">
</head>
<body>
<div class="wrap">
<header class="site-nav"><a class="brand" href="../">🎀 動畫清單</a><nav><a href="../">看全部</a><a href="../guide.html">使用說明</a></nav></header>
<div class="hero">
<img id="cover" src="{esc(img)}" alt="{esc(name)} 封面" referrerpolicy="no-referrer" onerror="imgRetry(this)">
<div id="finished" class="finished-badge {'finished' if fin=='已完結' else 'unfinished'}"{'' if fin else ' style="display:none"'}>{esc(fin)}</div>
<a class="close-btn" href="../" aria-label="回動畫清單">&times;</a>
<div class="score-overlay" id="score-overlay">{('⭐'+format(it['webScore'],'.1f')) if it.get('webScore') else ''}</div>
<div class="fade"></div>
</div>
<div class="body">
<h1 id="title" contenteditable="true" spellcheck="false" title="點一下直接改名稱">{esc(name)}</h1>
<div class="tags">
<select id="status-select" aria-label="狀態">
<option value="">狀態</option>
<option value="unwatched">⚪未看完</option>
<option value="partial_watched">🟣部分看完</option>
<option value="dropped">🟠沒興趣</option>
<option value="watched">🟢已觀看</option>
</select>
<span class="tag" id="eps">🎬 {esc(str(it['episodes'])+' 集' if it.get('episodes') else '-- 集')}</span>
<span class="tag" id="date">📅 {esc(it.get('date') or '--')}</span>
<span class="web-score" id="web-score">{('⭐ '+format(it['webScore'],'.1f')) if it.get('webScore') else ''}</span>
<button id="btn-edit" type="button" title="修改">✏️</button>
</div>
<div class="card">
<div class="lab">我的評分</div>
<div class="stars" id="stars"></div>
<div class="lab" style="margin-top:10px">備註</div>
<div id="note" contenteditable="true" spellcheck="false" data-placeholder="寫點什麼…" title="點一下直接打字"></div>
</div>
<div class="login-bar"><span id="login-hint">登入 Google 後可存你的狀態、評分、備註。</span><button id="btn-login" type="button">Google 登入</button></div>
<div class="modal-links">
<a id="link-bahamut" href="https://ani.gamer.com.tw/search.php?keyword={q}" target="_blank" rel="noopener" class="btn-link">動畫瘋</a>
<a id="link-bilibili" href="https://search.bilibili.com/all?keyword={q}" target="_blank" rel="noopener" class="btn-link">Bilibili</a>
<a id="link-google" href="https://www.google.com/search?q={q}" target="_blank" rel="noopener" class="btn-link">Google</a>
</div>
</div>
{watch_order_html(it)}
<div class="ad">廣告</div>
<a class="btn" href="../">看全部 {len(items):,} 部動畫清單</a>
<footer class="site-foot"><a href="../about.html">關於我們</a>・<a href="../guide.html">使用說明</a>・<a href="../contact.html">聯絡我們</a>・<a href="../privacy.html">隱私權政策</a></footer>
</div>
<script>window.ANIME={anime_json};</script>
<script src="../firebase-config.js"></script>
<script src="../seo.js"></script>
</body>
</html>
"""
    with open(os.path.join(ROOT, "anime", f"{it['id']}.html"), "w", encoding="utf-8") as f:
        f.write(page)

lines = ['<?xml version="1.0" encoding="UTF-8"?>',
         '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
         f'  <url><loc>{BASE}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>',
         f'  <url><loc>{BASE}/privacy.html</loc><changefreq>yearly</changefreq><priority>0.3</priority></url>',
         f'  <url><loc>{BASE}/about.html</loc><changefreq>yearly</changefreq><priority>0.3</priority></url>',
         f'  <url><loc>{BASE}/contact.html</loc><changefreq>yearly</changefreq><priority>0.3</priority></url>',
         f'  <url><loc>{BASE}/guide.html</loc><changefreq>monthly</changefreq><priority>0.5</priority></url>']
for it in items:
    lines.append(f'  <url><loc>{BASE}/anime/{it["id"]}.html</loc><changefreq>monthly</changefreq><priority>0.7</priority></url>')
lines.append('</urlset>')
with open(os.path.join(ROOT, "sitemap.xml"), "w", encoding="utf-8") as f:
    f.write("\n".join(lines) + "\n")

print(f"generated {len(items)} pages, sitemap urls {len(items)+5}")
