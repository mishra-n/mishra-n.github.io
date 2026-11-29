#!/usr/bin/env python3
"""Rebuild the site from its sources, in order:

    python3 tools/build_site.py

  1. tools/make_cv.py     the CV page's markup in tools/site.html, from ../CV/cv_4.tex
  2. tools/make_refs.py   every paper list in tools/site.html, from ../CV/publications.bib
  3. tools/make_pages.py  index.html, research/, visualizations/, software/, cv/, sitemap.xml, robots.txt

Edit tools/site.html (the page source) or the CV, then run this.  Figures are rebuilt separately
with tools/make_figures.py (it also updates image sizes in tools/site.html; rerun this after it).
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import make_cv  # noqa: E402
import make_pages  # noqa: E402
import make_refs  # noqa: E402

if __name__ == "__main__":
    make_cv.build()
    make_refs.main()
    print("pages:")
    make_pages.main()
