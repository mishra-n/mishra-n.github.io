#!/usr/bin/env python3
"""Fill the reference lists in tools/site.html (the page source) from the CV's publications.bib.

    python3 tools/make_refs.py            # BIB defaults to ../../CV/publications.bib

Every <ul class="refs" data-keys="key1 key2 ..."> in index.html is refilled with one <li>
per bib key, formatted like the CV (CV/cv-aas.bst):

  - more than 5 authors: the first 3 + "et al."; if N. Mishra is not among them,
    "(incl. Mishra, N.)" is appended (also for "and others" lists when incl = {yes});
  - Mishra, N. is in bold wherever it appears;
  - Author, A., Author, B., & Author, C. YEAR, Title, Journal, vol, page
  - arXiv e-prints / @unpublished print their note ("ApJ, submitted", "ApJ, in prep.").
Links: SciX (adsurl) and arXiv (eprint) when the entry has them.  EXTRA adds per-key notes.
"""
import html
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
BIB = os.environ.get("BIB", os.path.join(os.path.dirname(os.path.dirname(REPO)), "CV", "publications.bib"))

JOURNALS = {r"\apj": "ApJ", r"\apjl": "ApJL", r"\apjs": "ApJS", r"\mnras": "MNRAS", r"\prd": "PhRvD",
            r"\aj": "AJ", r"\aap": "A&A", r"\nat": "Nature"}

# per-key additions (plain HTML, appended after the links)
EXTRA = {
    "2021PhRvD.104c2010R": 'Dark matter detection with SuperCDMS; '
                           '<a href="https://drive.google.com/file/d/1nKGlg7HyUcKixctRa59Tt69s8TmLjG-P/view?usp=sharing">poster</a> (Fermilab, 2020).',
}


# ---------- a small BibTeX reader ----------
def read_bib(path):
    text = open(path, encoding="utf-8").read()
    entries = {}
    for m in re.finditer(r"@(\w+)\s*\{\s*([^,\s]+)\s*,", text):
        kind, key = m.group(1).lower(), m.group(2)
        i, depth, start = m.end(), 1, m.end()
        while depth and i < len(text):
            depth += {"{": 1, "}": -1}.get(text[i], 0)
            i += 1
        body = text[start:i - 1]
        fields = {"_type": kind}
        j = 0
        while True:
            fm = re.compile(r"\s*(\w+)\s*=\s*").match(body, j)
            if not fm:
                break
            name, j = fm.group(1).lower(), fm.end()
            if body[j] == "{":
                depth, k = 1, j + 1
                while depth:
                    depth += {"{": 1, "}": -1}.get(body[k], 0)
                    k += 1
                val, j = body[j + 1:k - 1], k
            elif body[j] == '"':
                k = body.index('"', j + 1)
                val, j = body[j + 1:k], k + 1
            else:
                k = re.compile(r"[,\n]").search(body, j).start()
                val, j = body[j:k].strip(), k
            fields[name] = re.sub(r"\s+", " ", val).strip()
            cm = re.compile(r"\s*,").match(body, j)
            if not cm:
                break
            j = cm.end()
        entries[key] = fields
    return entries


# ---------- LaTeX -> HTML for titles and names ----------
ACCENTS = {r"\`e": "è", r"\'e": "é", r"\'E": "É", r"\^\i": "î", r"\^i": "î", r'\"o': "ö", r'\"u': "ü",
           r"\'a": "á", r"\'i": "í", r"\'o": "ó", r"\~n": "ñ", r"\v{c}": "č"}
IONS = {"i": "I", "ii": "II", "iii": "III", "iv": "IV", "v": "V", "vi": "VI", "vii": "VII", "viii": "VIII"}


def math_html(s):
    s = s.replace(r"\log", "log").replace(r"\approx", "≈").replace(r"\sim", "∼")
    s = s.replace(r"\star", "⋆").replace(r"\odot", "⊙").replace(r"\alpha", "α")
    s = s.replace("<=", "≤").replace(">=", "≥").replace(r"\leq", "≤").replace(r"\geq", "≥")
    s = re.sub(r"M_\{?⋆\}?", "<i>M</i><sub>⋆</sub>", s)
    s = re.sub(r"L_\{?⋆\}?", "<i>L</i><sub>⋆</sub>", s)
    s = re.sub(r"∼ (?=L\^)", "∼", s)
    s = re.sub(r"L\^\{?⋆\}?", "<i>L</i><sup>⋆</sup>", s)
    s = re.sub(r"M_\{?⊙\}?", "M<sub>⊙</sub>", s)
    s = re.sub(r"\bz\b", "<i>z</i>", s)
    s = re.sub(r"(?<=\d)-(?=\d)", "–", s)
    s = re.sub(r"\s*=\s*", "&nbsp;=&nbsp;", s)
    s = re.sub(r"\s*≈\s*", "&nbsp;≈&nbsp;", s)
    s = re.sub(r"\s*<\s*(?!/?[a-z])", "&nbsp;&lt;&nbsp;", s)
    s = s.replace(r"\,", "&thinsp;").replace("{", "").replace("}", "")
    return s


def tex_html(s):
    for k, v in ACCENTS.items():
        s = s.replace("{" + k + "}", v).replace(k, v)
    # O\,\textup{\textsc{vi}}  and  \ion{O}{6}
    s = re.sub(r"\\,?\s*\\textup\{\\textsc\{(\w+)\}\}",
               lambda m: '&#8239;<span class="num">' + m.group(1).upper() + "</span>", s)
    s = re.sub(r"\\ion\{(\w+)\}\{(\w+)\}",
               lambda m: m.group(1) + '&#8239;<span class="num">' + IONS.get(m.group(2).lower(), m.group(2)) + "</span>", s)
    parts = re.split(r"(\$[^$]*\$)", s)
    out = []
    for p in parts:
        if p.startswith("$") and p.endswith("$"):
            out.append(math_html(p[1:-1]))
        else:
            p = p.replace(r"\&", "&amp;").replace("~", "&nbsp;").replace("--", "–")
            p = re.sub(r"\\textit\{([^}]*)\}", r"<i>\1</i>", p)
            out.append(p.replace("{", "").replace("}", ""))
    return "".join(out).strip()


# ---------- authors, CV style ----------
def split_authors(a):
    return [x.strip() for x in re.split(r"\s+and\s+", a)]


def fmt_name(n):
    if n.lower() == "others":
        return None
    n = tex_html(n)
    if "," in n:
        last, first = [x.strip() for x in n.split(",", 1)]
    else:
        bits = n.split()
        last, first = bits[-1], " ".join(bits[:-1])
    inits = []
    for w in re.split(r"\s+", first):
        if not w:
            continue
        inits.append("-".join(x[0] + "." for x in w.split("-") if x) if not w.endswith(".") else w)
    s = last + (", " + "&nbsp;".join(inits) if inits else "")
    return s


def is_me(n):
    return re.sub(r"[{}]", "", n).lower().startswith("mishra")


def authors_html(entry):
    names = split_authors(entry.get("author", ""))
    others = any(n.lower() == "others" for n in names)
    real = [n for n in names if n.lower() != "others"]
    me = next((i for i, n in enumerate(real) if is_me(n)), None)
    shown = real[:3] if len(real) > 5 else real
    fm = [("<b>" + fmt_name(n) + "</b>") if is_me(n) else fmt_name(n) for n in shown]
    if len(real) > 5 or others:
        s = ", ".join(fm) + ", et&nbsp;al."
    elif len(fm) == 1:
        s = fm[0]
    elif len(fm) == 2:
        s = fm[0] + ", &amp; " + fm[1]
    else:
        s = ", ".join(fm[:-1]) + ", &amp; " + fm[-1]
    if (len(real) > 5 and me is not None and me >= len(shown)) or (me is None and entry.get("incl")):
        s += " (incl.&nbsp;<b>Mishra,&nbsp;N.</b>)"
    return s


def entry_html(key, e):
    parts = [authors_html(e)]
    year = e.get("year", "")
    head = parts[0] + (" " + year if year else "")
    title = "<i>" + tex_html(e.get("title", "")) + "</i>"
    j = e.get("journal", "")
    pub = []
    if j and j != "arXiv e-prints":
        pub.append(JOURNALS.get(j, tex_html(j)))
        if e.get("volume"):
            pub.append(e["volume"])
        if e.get("pages") or e.get("eid"):
            pub.append((e.get("pages") or e.get("eid")).split("-")[0])  # first page, as in AAS style
    if e.get("note") and (not pub or j == "arXiv e-prints"):
        pub.append(tex_html(e["note"]))
    elif e.get("note") and "Erratum" in e["note"]:
        pass
    links = []
    if e.get("adsurl"):
        links.append(f'<a href="{html.escape(e["adsurl"])}">SciX</a>')
    if e.get("eprint"):
        links.append(f'<a href="https://arxiv.org/abs/{e["eprint"]}">arXiv</a>')
    s = f"{head}, {title}" + (", " + ", ".join(pub) if pub else "")
    s += "" if s.endswith(".") else "."
    if links:
        s += "\n              " + " · ".join(links)
    if key in EXTRA:
        s += ("<br>" if not links else " · ") + EXTRA[key]
    return f"<li>{s}</li>"


def main():
    bib = read_bib(BIB)
    path = os.path.join(HERE, "site.html")   # the page source; tools/make_pages.py builds the pages from it
    page = open(path, encoding="utf-8").read()

    def fill(m):
        indent = m.group(1)
        keys = m.group(2).split()
        missing = [k for k in keys if k not in bib]
        if missing:
            sys.exit(f"not in {BIB}: {missing}")
        items = "\n".join(indent + "  " + entry_html(k, bib[k]) for k in keys)
        return f'{indent}<ul class="refs" data-keys="{m.group(2)}">\n{items}\n{indent}</ul>'

    new, n = re.subn(r'([ \t]*)<ul class="refs" data-keys="([^"]+)">.*?</ul>', fill, page, flags=re.S)
    open(path, "w", encoding="utf-8").write(new)
    print(f"filled {n} reference lists from {BIB}")


if __name__ == "__main__":
    main()
