#!/usr/bin/env python3
"""Build the site's pages from tools/site.html.

    python3 tools/make_pages.py           # usually run through tools/build_site.py

Writes one page per address, so search engines see each view as its own page:

    index.html                  home
    research/index.html         /research/
    visualizations/index.html   /visualizations/
    software/index.html         /software/   (next to the logo SVGs)
    cv/index.html               /cv/

In each page only that view is real content.  The other views are wrapped in
<template data-view="..."> (inert, not rendered or indexed); research.js mounts one the first
time it is opened, so moving between views keeps the animated transitions.  Each page gets its
own <title>, description, canonical address and Open Graph tags, and JSON-LD (see ld_json).
Relative links are written from the site root (see rootify).
Also writes sitemap.xml and robots.txt.
"""
import datetime
import html
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
SITE_SRC = os.path.join(HERE, "site.html")
BASE = "https://mishra-n.github.io"
VIEWS = ("research", "viz", "sw", "cv")

PAGES = [
    dict(view=None, path="/", out="index.html",
         title="Nishant Mishra | Astronomy, University of Michigan",
         description="Nishant Mishra is an astronomy Ph.D. student at the University of Michigan, working with Sean "
                     "Johnson on the circumgalactic medium and galaxy evolution."),
    dict(view="research", path="/research/", out="research/index.html",
         title="Research | Nishant Mishra",
         description="Gas and metals around dwarf galaxies, dwarf quenching in TNG50, the Lyman-α forest and "
                     "reionization, and CMB lensing foregrounds."),
    dict(view="viz", path="/visualizations/", out="visualizations/index.html",
         title="Visualizations | Nishant Mishra",
         description="Animations of a quasar's light crossing the gas around twenty galaxies, and of fitting Cloudy "
                     "photoionization models to Hubble spectra with MCMC."),
    dict(view="sw", path="/software/", out="software/index.html",
         title="Software | Nishant Mishra",
         description="tahr and markhor: Python packages for Voigt-profile and Cloudy fits to quasar absorption lines, "
                     "and a pipeline for dwarfs in MUSE quasar fields."),
    dict(view="cv", path="/cv/", out="cv/index.html",
         title="CV | Nishant Mishra",
         description="Education, publications, talks, observing, awards, teaching and service, with a PDF version."),
]

# the headshot (Aug 2023 department portrait): a 1200 px square for search results and link previews;
# image.jpg (545 px) stays for the small sidebar avatars
PHOTO = {"@type": "ImageObject", "@id": BASE + "/#photo", "contentUrl": BASE + "/nishant-mishra.jpg",
         "url": BASE + "/nishant-mishra.jpg", "width": 1200, "height": 1200, "caption": "Nishant Mishra"}
CRUMB = {"research": "Research", "viz": "Visualizations", "sw": "Software", "cv": "CV"}

PERSON = {
    "@context": "https://schema.org",
    "@graph": [
        {
            "@type": "Person",
            "@id": BASE + "/#person",
            "name": "Nishant Mishra",
            "givenName": "Nishant",
            "familyName": "Mishra",
            "description": "Astronomy Ph.D. student at the University of Michigan, working with Sean Johnson on the "
                           "circumgalactic medium and galaxy evolution.",
            "url": BASE + "/",
            "image": {"@id": BASE + "/#photo"},
            "jobTitle": "Ph.D. student in astronomy",
            "affiliation": {"@type": "Organization", "name": "Department of Astronomy, University of Michigan",
                            "url": "https://lsa.umich.edu/astro"},
            "alumniOf": {"@type": "CollegeOrUniversity", "name": "University of California, Berkeley"},
            "knowsAbout": ["circumgalactic medium", "dwarf galaxies", "quasar absorption lines",
                           "galaxy evolution", "observational cosmology"],
            "sameAs": [
                "https://orcid.org/0000-0002-9141-9792",
                "https://scholar.google.com/citations?user=917q2tIAAAAJ",
                "https://arxiv.org/a/mishra_n_2.html",
                "https://github.com/mishra-n",
                "https://www.linkedin.com/in/nishant-mishra-astro/",
                "https://inspirehep.net/authors/1988848",
                "https://www.semanticscholar.org/author/Nishant-Mishra/2237424287",
                "https://www.alphaxiv.org/@nishant-mishra-2",
                "https://bsky.app/profile/mishra-n.github.io",
                "https://lsa.umich.edu/astro/people/graduate-students/mishran.html",
            ],
        },
        {"@type": "WebSite", "@id": BASE + "/#website", "name": "Nishant Mishra",
         "alternateName": ["Nishant Mishra, astronomer", "mishra-n.github.io"], "url": BASE + "/",
         "publisher": {"@id": BASE + "/#person"}},
        PHOTO,
    ],
}

SITEMAP_EXTRA = ["/cgm-animation/", "/cloudy-mcmc-animation/", "/CV_2026.pdf"]
ABS = ("http:", "https:", "//", "/", "#", "mailto:", "tel:", "data:", "javascript:")


def ld_json(page):
    """structured data for search engines (not rendered): every page names the same Person and WebSite
    by @id, so Google ties all of them to one entity; the home page and the CV are ProfilePages (with the
    headshot as their main image); the other pages also get a breadcrumb (Nishant Mishra > Research)"""
    url = BASE + page["path"]
    me, site, photo = {"@id": BASE + "/#person"}, {"@id": BASE + "/#website"}, {"@id": BASE + "/#photo"}
    if page["view"] is None:
        node = {"@type": "ProfilePage", "@id": BASE + "/#profile", "url": url, "name": page["title"],
                "mainEntity": me, "primaryImageOfPage": photo, "isPartOf": site}
        return {**PERSON, "@graph": PERSON["@graph"] + [node]}
    node = {"@type": "ProfilePage" if page["view"] == "cv" else "WebPage", "@id": url + "#page",
            "url": url, "name": page["title"], "description": page["description"],
            "about": me, "author": me, "isPartOf": site, "breadcrumb": {"@id": url + "#breadcrumb"}}
    if page["view"] == "cv":
        node["mainEntity"] = me
        node["primaryImageOfPage"] = photo
    crumbs = {"@type": "BreadcrumbList", "@id": url + "#breadcrumb", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Nishant Mishra", "item": BASE + "/"},
        {"@type": "ListItem", "position": 2, "name": CRUMB[page["view"]], "item": url}]}
    return {**PERSON, "@graph": PERSON["@graph"] + [node, crumbs]}


def head_tags(page):
    url = BASE + page["path"]
    t, d = html.escape(page["title"], quote=True), html.escape(page["description"], quote=True)
    tags = [
        f'<meta name="description" content="{d}" />',
        # let search results show the headshot (and other images) at full size
        '<meta name="robots" content="max-image-preview:large" />',
        f'<link rel="canonical" href="{url}" />',
        '<meta property="og:type" content="website" />',
        '<meta property="og:site_name" content="Nishant Mishra" />',
        f'<meta property="og:title" content="{t}" />',
        f'<meta property="og:description" content="{d}" />',
        f'<meta property="og:url" content="{url}" />',
        f'<meta property="og:image" content="{PHOTO["contentUrl"]}" />',
        f'<meta property="og:image:width" content="{PHOTO["width"]}" />',
        f'<meta property="og:image:height" content="{PHOTO["height"]}" />',
        '<meta property="og:image:alt" content="Nishant Mishra" />',
        '<meta name="twitter:card" content="summary" />',
    ]
    tags.append('<script type="application/ld+json">' + json.dumps(ld_json(page), ensure_ascii=False) + "</script>")
    return "\n    ".join(tags)


def rootify(doc):
    """write relative URLs in src/href/srcset/poster/data-poster-dark attributes from the site root
    ("figures/x.png" -> "/figures/x.png", "./" -> "/").  Moving between views changes the address
    with history.pushState, and a relative URL in a view mounted after that would be read against
    the new address (/research/figures/x.png), so every page uses root URLs."""
    def one(v):
        v = v.strip()
        if not v or v.startswith(ABS):
            return v
        return "/" + (v[2:] if v.startswith("./") else v)
    def fix(m):
        attr, val = m.group(1), m.group(2)
        if attr == "srcset":
            val = ", ".join(one(v) for v in val.split(","))
        else:
            val = one(val)
        return f'{attr}="{val}"'
    return re.sub(r'\b(src|href|srcset|poster|data-poster-dark)="([^"]*)"', fix, doc)


# the views with a contents block: view -> (sidebar id, main element id, block id, title, lines
# under the byline).  The
# markup matches makeToc() in research.js, which reuses the block when the page has it.
HEROES = {
    "research": ("projects", "article", "toc-hero", "Research", ""),
    "viz": ("viz-nav", "viz", "viz-hero", "Visualizations", ""),
    "cv": ("cv-nav", "cv", "cv-hero", "CV",   # the CV's PDF button, under the byline (it flies onto the header's PDF icon)
           '        <p class="toc-pdf"><a class="cv-pdf" href="/CV_2026.pdf"><i class="fas fa-file-pdf" '
           'aria-hidden="true"></i><span class="lbl">Download the PDF</span></a></p>\n'),
}


def add_heroes(doc):
    """put each contents view's title block (title, byline, "Contents" and a copy of the sidebar's
    lists) just before its main element, so the page's first paint is already its final layout"""
    for view, (side, main, hero_id, title, extra) in HEROES.items():
        m = re.search(rf'<nav id="{side}"[^>]*>.*?<h2 class="nav-title">Contents</h2>\n(.*?)[ \t]*</nav>', doc, re.S)
        if not m:
            sys.exit(f"sidebar #{side} (with its Contents heading) not found in tools/site.html")
        lists = re.sub(r"(?m)^(?=.)", "    ", m.group(1))   # indented two levels deeper
        hero = (f'    <header id="{hero_id}">\n'
                '      <div class="toc-inner">\n'
                f'        <h1 class="toc-title">{title}</h1>\n'
                '        <p class="toc-byline"><a href="/" class="toc-home">Nishant Mishra</a></p>\n'
                f'{extra}'
                '        <h2 class="toc-heading">Contents</h2>\n'
                '        <div class="toc-lists">\n'
                f'{lists}'
                '        </div>\n'
                '      </div>\n'
                '    </header>\n')
        doc, n = re.subn(rf'(?m)^[ \t]*(?=<main id="{main}")', lambda _: hero + "    ", doc, count=1)
        if n != 1:
            sys.exit(f"main#{main} not found in tools/site.html")
    return doc


def build_page(src, page):
    doc = add_heroes(src)
    v = page["view"]
    if v:
        # the view's classes and current header link, as research.js sets them, so nothing moves
        # when the script arrives
        doc = doc.replace("<body>", f'<body class="away {v}">', 1)
        doc, n = re.subn(rf'(<a href="[^"]*" data-view="{v}")>', r'\1 aria-current="page">', doc, count=1)
        if n != 1:
            sys.exit(f"header link for {v} not found")
    doc = re.sub(r"\n[ \t]*<!-- SOURCE of the site:.*?-->", "", doc, count=1, flags=re.S)
    doc = doc.replace('    <meta name="robots" content="noindex" />\n', "", 1)
    doc = doc.replace("<!-- HEAD:BEGIN --><!-- HEAD:END -->", head_tags(page), 1)
    doc = re.sub(r"<title>.*?</title>", f"<title>{html.escape(page['title'])}</title>", doc, count=1)
    for v in VIEWS:
        pat = re.compile(rf"[ \t]*<!-- VIEW:{v}:BEGIN -->\n?(.*?)[ \t]*<!-- VIEW:{v}:END -->", re.S)
        if not pat.search(doc):
            sys.exit(f"view markers for {v} not found in tools/site.html")
        if v == page["view"]:
            doc = pat.sub(lambda m: m.group(1), doc, count=1)
        else:
            doc = pat.sub(lambda m: f'    <template data-view="{v}">\n{m.group(1)}    </template>\n', doc, count=1)
    return rootify(one_h1(doc, page["view"]))


def one_h1(doc, view):
    """keep a single <h1>, the page's own title (search engines also read the views in <template>s);
    the other views' titles become <div role="heading" aria-level="1"> with the same classes and look"""
    if view is None:
        keep = doc.index('<h1 class="home-name"')
    elif view in HEROES:
        keep = doc.index("<h1", doc.index(f'<header id="{HEROES[view][2]}">'))
    else:
        keep = doc.index("<h1", doc.index(f'<main id="{view}"'))

    def demote(m):
        if m.start() == keep:
            return m.group(0)
        return f'<div role="heading" aria-level="1"{m.group(1)}>{m.group(2)}</div>'
    doc = re.sub(r"<h1(\s[^>]*)?>(.*?)</h1>", demote, doc, flags=re.S)
    if doc.count("<h1") != 1:
        sys.exit(f"expected one <h1> on the {view or 'home'} page")
    return doc


def main():
    src = open(SITE_SRC, encoding="utf-8").read()
    for page in PAGES:
        out = os.path.join(REPO, page["out"])
        os.makedirs(os.path.dirname(out), exist_ok=True)
        open(out, "w", encoding="utf-8").write(build_page(src, page))
        print(f"  {page['out']:28s} {page['title']}")
    today = datetime.date.today().isoformat()
    urls = [p["path"] for p in PAGES] + SITEMAP_EXTRA
    sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    sm += [f"  <url><loc>{BASE}{u}</loc><lastmod>{today}</lastmod></url>" for u in urls]
    sm.append("</urlset>")
    open(os.path.join(REPO, "sitemap.xml"), "w").write("\n".join(sm) + "\n")
    open(os.path.join(REPO, "robots.txt"), "w").write(
        "User-agent: *\nAllow: /\n# the page source (tools/site.html) and build scripts are not pages\nDisallow: /tools/\n\n"
        f"Sitemap: {BASE}/sitemap.xml\n")
    print(f"  sitemap.xml ({len(urls)} addresses), robots.txt")


if __name__ == "__main__":
    main()
