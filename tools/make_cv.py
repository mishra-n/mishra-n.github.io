#!/usr/bin/env python3
"""Write the CV page's markup into tools/site.html from the LaTeX CV.

    python3 tools/make_cv.py            # TEX defaults to ../../CV/cv_4.tex (next to publications.bib)

Reads the CV's rSection blocks in order (Education & Experience, Publications, Presentations,
Observing, Software, Awards & Grants, Teaching, Service, Outreach) and writes, between the
<!-- CV:BEGIN --> and <!-- CV:END --> markers in tools/site.html:

  - nav#cv-nav: the section list (research.js turns it into the docking contents block);
  - main#cv:    a link to the PDF and the "last updated" date, then one <section> per rSection.

Publications and HST programs are written as <ul class="refs" data-keys="..."> lists, so
tools/make_refs.py fills them from publications.bib (same format as the research page).
Lines commented out with % are skipped.  The contact block in the PDF's header (phone, street
address, e-mail) is left out of the web page on purpose.
"""
import html
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
TEX = os.environ.get("TEX", os.path.join(os.path.dirname(os.path.dirname(REPO)), "CV", "cv_4.tex"))
SITE = os.path.join(HERE, "site.html")
PDF = "/CV_2026.pdf"

sys.path.insert(0, HERE)
from make_refs import ACCENTS  # noqa: E402

SECTION_IDS = {"Education & Experience": "c-education", "Publications": "c-publications",
               "Presentations": "c-presentations", "Observing": "c-observing", "Software": "c-software",
               "Awards & Grants": "c-awards",
               "Teaching": "c-teaching", "Service": "c-service", "Outreach": "c-outreach"}


# ---------- LaTeX -> HTML, for the short pieces of text a CV has ----------
def strip_comments(tex):
    out = []
    for line in tex.split("\n"):
        m = re.search(r"(?<!\\)%", line)
        out.append(line[:m.start()] if m else line)
    return "\n".join(out)


def group(s, i):
    """s[i] == '{': return (content, index after the matching '}')."""
    depth, j = 0, i
    while j < len(s):
        if s[j] == "{" and (j == 0 or s[j - 1] != "\\"):
            depth += 1
        elif s[j] == "}" and s[j - 1] != "\\":
            depth -= 1
            if depth == 0:
                return s[i + 1:j], j + 1
        j += 1
    raise ValueError("unbalanced braces: " + s[i:i + 60])


def inline(s):
    """inline LaTeX -> HTML (\\textit, \\textbf, {\\bf ..}, \\href, accents, ~, \\&, --, quotes)."""
    for k, v in ACCENTS.items():
        s = s.replace("{" + k + "}", v).replace(k, v)
    s = s.replace(r"\v{s}", "š").replace(r"\v s", "š")
    out, i = [], 0
    while i < len(s):
        if s.startswith(r"\href", i):
            url, j = group(s, s.index("{", i))
            txt, j = group(s, s.index("{", j))
            url = url.replace(r"\%", "%").replace(r"\#", "#").replace(r"\&", "&")
            out.append(f'<a href="{html.escape(url, quote=True)}">{inline(txt)}</a>')
            i = j
        elif s.startswith(r"\textit", i) or s.startswith(r"\emph", i):
            txt, i = group(s, s.index("{", i))
            out.append(f"<i>{inline(txt)}</i>")
        elif s.startswith(r"\swlogo", i):   # software logo: the Software page's icon, light/dark
            name, i = group(s, s.index("{", i))
            out.append(f'<picture class="cv-logo"><source media="(prefers-color-scheme: dark)" '
                       f'srcset="/software/{name}_icon_dark.svg" /><img src="/software/{name}_icon_light.svg" '
                       f'width="512" height="512" alt="" /></picture>')
        elif s.startswith(r"\texttt", i):   # package names, in the site's typewriter face
            txt, i = group(s, s.index("{", i))
            out.append(f'<span class="pkg">{inline(txt)}</span>')
        elif s.startswith(r"\textbf", i):
            txt, i = group(s, s.index("{", i))
            out.append(f"<b>{inline(txt)}</b>")
        elif s.startswith(r"{\bf", i):
            txt, i = group(s, i)
            out.append(f"<b>{inline(txt[3:].strip())}</b>")
        elif s.startswith(r"{\em", i):
            txt, i = group(s, i)
            out.append(f"<i>{inline(txt[3:].strip())}</i>")
        elif s.startswith(r"\\", i):
            out.append("<br>")
            i += 2
        elif s.startswith(r"\&", i):
            out.append("&amp;")
            i += 2
        elif s.startswith(r"\ ", i) or s.startswith(r"\,", i):
            out.append(" " if s[i + 1] == " " else "&thinsp;")
            i += 2
        elif s.startswith("``", i):
            out.append("“")
            i += 2
        elif s.startswith("''", i):
            out.append("”")
            i += 2
        elif s.startswith("---", i):
            out.append("—")
            i += 3
        elif s.startswith("--", i):
            out.append("–")
            i += 2
        elif s[i] == "~":
            out.append("&nbsp;")
            i += 1
        elif s[i] in "{}":
            i += 1
        elif s[i] == "&":
            out.append("&amp;")
            i += 1
        elif s[i] == "<":
            out.append("&lt;")
            i += 1
        else:
            out.append(s[i])
            i += 1
    return re.sub(r"\s+", " ", "".join(out)).strip()


def dated(text):
    """'what \\cvdate{when}' or 'what \\hfill when' -> (what, when)."""
    m = re.search(r"\\cvdate\{([^}]*)\}", text)
    if m:
        return text[:m.start()] + text[m.end():], m.group(1)
    m = re.search(r"\\hfill\s*\{?([^\\}{]*?)\}?\s*(\\\\|$)", text)
    if m and m.group(1).strip():
        return text[:m.start()] + text[m.end() - len(m.group(2)):], m.group(1).strip()
    return re.sub(r"\\hfill\s*(\{\s*\})?", "", text), ""   # an \hfill with nothing after it


def items(body):
    """the \\item entries of a list body."""
    return [x.strip() for x in re.split(r"\\item\b", body)[1:] if x.strip()]


def row(what, when, cls="cv-row"):
    when = f'<span class="cv-date">{inline(when)}</span>' if when else ""
    return f'<div class="{cls}"><span class="cv-what">{inline(what)}</span>{when}</div>'


# ---------- sections ----------
def education(body):
    """blocks separated by blank lines: {\\bf Place} \\hfill {} \\\\ Role \\hfill {dates} \\\\ \\textit{...}"""
    out = []
    for block in [b.strip() for b in re.split(r"\n\s*\n", body) if b.strip()]:
        parts, note = [], ""
        m = re.search(r"\\textit\{", block)
        if m:
            note, _ = group(block, m.end() - 1)
            block = block[:m.start()]
        for piece in [p.strip() for p in re.split(r"\\\\", block) if p.strip()]:
            what, when = dated(piece)
            parts.append((what, when))
        html_ = ['<div class="cv-entry">']
        if parts:
            place = parts[0][0]
            html_.append(f'<div class="cv-place">{inline(place)}</div>')
            html_ += [row(w, d) for w, d in parts[1:]]
        if note:
            html_.append(f'<div class="cv-note">{inline(note)}</div>')
        html_.append("</div>")
        out.append("\n".join(html_))
    return "\n".join(out)


def ref_list(keys, numbered=False):
    style = f' style="counter-reset: pub {len(keys) + 1}"' if numbered else ""
    cls = "cv-refs cv-numbered" if numbered else "cv-refs"
    return f'<div class="{cls}"{style}>\n<ul class="refs" data-keys="{" ".join(keys)}">\n</ul>\n</div>'


def publications(body):
    out = []
    for m in re.finditer(r"\{\\bf ([^}]*)\}.*?\\begin\{revpubs\}(.*?)\\end\{revpubs\}", body, re.S):
        keys = re.findall(r"\\bibentry\{([^}]+)\}", m.group(2))
        out.append(f'<h3 class="cv-sub">{inline(m.group(1))}</h3>\n' + ref_list(keys, numbered=True))
    return "\n".join(out)


def subsections(body):
    """rSubsection / rPlainSubsection blocks: a heading (may be empty) and \\item lines."""
    out = []
    pat = re.compile(r"\\begin\{(rSubsection|rPlainSubsection)\}\{([^}]*)\}\{[^}]*\}\{[^}]*\}\{[^}]*\}(.*?)\\end\{\1\}", re.S)
    for m in pat.finditer(body):
        title, entries = m.group(2).strip(), items(m.group(3))
        if title:
            out.append(f'<h3 class="cv-sub">{inline(title)}</h3>')
        keys = [re.search(r"\\bibentry\{([^}]+)\}", e).group(1) for e in entries if r"\bibentry" in e]
        if keys and len(keys) == len(entries):
            out.append(ref_list(keys))
            continue
        lis = []
        for e in entries:
            what, when = dated(e)
            note = ""
            if "\\\\" in what:  # a second line, e.g. an italic note under the entry
                what, note = what.split("\\\\", 1)
            li = row(what, when, "cv-row")
            if note.strip():
                li += f'<div class="cv-note">{inline(note)}</div>'
            lis.append(f"<li>{li}</li>")
        out.append('<ul class="cv-list">\n' + "\n".join(lis) + "\n</ul>")
    return "\n".join(out)


def build():
    tex = strip_comments(open(TEX, encoding="utf-8").read())
    updated = re.search(r"Last updated:\s*([^}]*)\}", tex)
    updated = updated.group(1).strip() if updated else ""
    doc = tex[tex.index(r"\begin{document}"):]
    secs = re.findall(r"\\begin\{rSection\}\{([^}]*)\}(.*?)\\end\{rSection\}", doc, re.S)
    nav, main = [], []
    for raw_title, body in secs:
        title = raw_title.replace(r"\&", "&")
        sid = SECTION_IDS.get(title, "c-" + re.sub(r"[^a-z]+", "-", title.lower()).strip("-"))
        if title.startswith("Education"):
            inner = education(body)
        elif title == "Publications":
            inner = publications(body)
        else:
            inner = subsections(body)
        h = html.escape(title)
        nav.append(f'        <li><a href="#{sid}">{h}</a></li>')
        main.append(f'      <section class="cv-sec" id="{sid}">\n        <h2 class="cv-h">{h}</h2>\n{inner}\n      </section>')
    block = f'''    <!-- CV:BEGIN -->
    <!-- written by tools/make_cv.py from {os.path.basename(TEX)}; edit the CV there and rebuild -->
    <nav id="cv-nav" aria-label="CV">
      <a class="home-link" href="/">
        <img src="image.jpg" alt="Nishant Mishra" class="avatar-small" />
        <span aria-hidden="true">Nishant Mishra</span>
      </a>
      <a class="cv-dl side-dl" href="{PDF}" title="Download the CV (PDF)" aria-label="CV (PDF)"><i class="fas fa-file-pdf" aria-hidden="true"></i></a>
      <h2 class="nav-title">Contents</h2>
      <ol class="nav-list nav-unnumbered">
{chr(10).join(nav)}
      </ol>
    </nav>

    <main id="cv" aria-label="CV">
      <header class="viz-head">
        <h1 class="toc-title">CV</h1>
        <p class="toc-byline"><a href="/" class="toc-home">Nishant Mishra</a></p>
        <p class="cv-top"><a class="cv-pdf" href="{PDF}"><i class="fas fa-file-pdf" aria-hidden="true"></i><span class="lbl">Download the PDF</span></a></p>
      </header>
{'      <p class="cv-meta">Last updated ' + html.escape(updated) + '</p>' if updated else ""}
{chr(10).join(main)}
    </main>
    <!-- CV:END -->'''
    site = open(SITE, encoding="utf-8").read()
    new, n = re.subn(r"[ \t]*<!-- CV:BEGIN -->.*?<!-- CV:END -->", lambda _: block, site, flags=re.S)
    if n != 1:
        sys.exit("CV markers not found in tools/site.html")
    open(SITE, "w", encoding="utf-8").write(new)
    print(f"CV: {len(secs)} sections from {TEX} -> tools/site.html (last updated {updated or '?'})")


if __name__ == "__main__":
    build()
