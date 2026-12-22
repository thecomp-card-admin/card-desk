#!/usr/bin/env python3
"""Build the one-way comps feed for Card Desk and Guess the Comp from the Board's Cards tab.

Input:  the JSON of a readCells call on the Cards tab ({"rows": {"1": [...], ...}}).
Output: {"v":1,"kind":"card-feed","gen":...,"comps":[...],"drops":[...]}

A row becomes a comp only when all of this is true:
  - a median above $0 with n >= 1 sold listings
  - its notes hold a piece that states that same median, with a date (so the number has a basis)
  - that piece is not an estimate, a bulk rate, a proposal or [NEED COMP]
  - the card is identified (no "?", "unverified", "unconfirmed" in its name)
Everything else is left out and shows as [NEED COMP] in the apps. Nothing is ever filled in by hand.
A name that says "not visible" still counts when a note reads "VP DECISION ... #<card number> CONFIRMED" for that same number.

For the Grade tab a comp can also carry:
  graded: what the newest dated note says PSA 10s and PSA 9s sold for (median + n), or that none sold
  raw2:   a newer raw median from that same note
  hold:   the note says PSA BATCH HOLD
  status: Sold or Grading, so the app stops asking about it
and the feed carries the PSA fee table with the day it was checked on psacard.com (tools/psa-fees.json).

For the Score tab (--boxes) the feed carries every opened box: what was paid (Boxes tab, all-in cost) and each priced card's value.
  A box counts only when it has a final cost and the Cards tab has a TOTAL row that the priced cards add up to, to the cent.
  When Sales Desk's newer grade sweep found a different raw price, the box also says so (newer); the Board total itself is not changed.
  The rest go in as waiting, with the reason. Bulk lots are left out, as in the Board's own totals.

Usage: build_feed.py cards.json out.json [--episodes 1,2,3] [--min-n 1] [--products p.json] [--drops releases.json]
                     [--psa psa-fees.json] [--boxes board.xlsx] [--prev old-feed.json] [--report]
cards.json may be the saved tool result as it is; for a tab too big for one read, give several files: a.txt,b.txt. --prev keeps the old drops and fees when a new file is not given,
and refuses to replace the feed when more than a third of its comps would vanish.
"""
import argparse, datetime, json, re, sys

MON = {m: i + 1 for i, m in enumerate('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split())}
MRE = '(?:' + '|'.join(MON) + ')'
DATE = re.compile(r'(?:(\d{1,2}) (' + MRE + r')\b|\b(' + MRE + r') (\d{1,2})\b)')
NOT_A_COMP = re.compile(r'\bTIER: EST|\bEST \$|\bestimate|\bbulk rate|PROPOSAL|NOT a comp|not a firm comp|still \[NEED COMP\]|\[NEED COMP\]', re.I)
UNSURE = re.compile(r'\?|unverified|unconfirmed|not read|not visible|assumed|best match|by comparison', re.I)


def cell(c):
    if isinstance(c, dict):
        if 'value' in c:
            return cell(c['value'])
        for k in ('number', 'markdown', 'shown', 'date'):
            if k in c:
                return c[k]
        return None
    return c


def text(c):
    v = cell(c)
    return '' if v is None else str(v)


def num(c):
    v = cell(c)
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return float(v)
    try:
        return float(str(v).replace('$', '').replace(',', ''))
    except ValueError:
        return None


def parse_date(m, today):
    d, mo = (int(m.group(1)), MON[m.group(2)]) if m.group(1) else (int(m.group(4)), MON[m.group(3)])
    y = today.year if (mo, d) <= (today.month, today.day) else today.year - 1
    try:
        return datetime.date(y, mo, d)
    except ValueError:
        return None


WINDOW = re.compile(r'30d[^|$]{0,12}?(' + MRE + r' \d{1,2})\s*-\s*(?:(' + MRE + r') )?(\d{1,2})\b')


def basis(notes, median, n, today):
    """Date of the pull that states this exact median with this exact n. None if no note does.

    The median and its n must sit together ("median $1.99, n=4" / "n=1 ($0.99, 16 Nov"). The date is the end of
    the 30-day window if the note gives one, else the pull date written just before the number."""
    m2 = r'\$' + re.escape('%.2f' % median) + r'(?!\d)'
    if median == int(median):
        m2 = r'\$' + str(int(median)) + r'(?:\.00)?(?![\d.]\d)'
    n = int(n)
    forms = [r'median\s*' + m2 + r'[^|$]{0,12}?n\s*=\s*%d\b' % n, r'n\s*=\s*%d\b[^|$]{0,16}?median\s*' % n + m2]
    if n == 1:
        forms.append(r'n\s*=\s*1 \(' + m2)
    best = None
    for piece in notes.split('|'):
        for f in forms:
            for hit in re.finditer(f, piece, re.I):
                before = piece[:hit.start()]
                if re.search(r'90d[^|.;]{0,60}$', before) or NOT_A_COMP.search(piece[max(0, hit.start() - 80):hit.end() + 40]):
                    continue
                if re.search(r'(?:was|Earlier:?|exact-title)[^.;|]{0,40}$', before):
                    continue
                w = None
                for x in WINDOW.finditer(piece):
                    w = x
                d = None
                if w:
                    mo = w.group(2) or w.group(1).split()[0]
                    d = parse_date(re.match(DATE, '%s %s' % (mo, w.group(3))), today)
                if not d:
                    ds = [y for y in (parse_date(z, today) for z in DATE.finditer(re.sub(r'(?i)list[- ]by[^.;|]{0,16}', '', before))) if y]
                    d = max(ds) if ds else None      # sale dates are never later than the pull date
                if d and (best is None or d > best):
                    best = d
    return best


MONEY = r'\$([\d,]+(?:\.\d\d)?)'
GAP = r'(?:(?!PSA|CGC|SGC|BGS|TAG|\bRAW\b)[^|;]){0,90}?'
NONE_SOLD = r'(?:PSA 10/9 sold n\s*=\s*0|PSA 9/10 sold[^|.;]{0,30}: 0 results|0 PSA 10 \(or any graded\) sales)'


def graded(notes, today):
    """{10: {...}, 9: {...}, 'raw': {...}} from the newest dated grade note. Only "median $X, n=N" or an explicit zero counts."""
    out = {}

    def keep(k, v):
        if k not in out or v['asof'] > out[k]['asof']:
            out[k] = v
    for piece in notes.split('|'):
        # A piece can hold more than one call, so cut it at each one.
        for part in re.split(r'(?=GRADE (?:CALL|SWEEP) \d)', piece):
            head = re.match(r'GRADE (?:CALL|SWEEP) ', part)
            if not head and not re.search(NONE_SOLD, part):
                continue
            m = DATE.search(part); d = parse_date(m, today) if m else None
            if not d:
                continue
            day = d.isoformat()
            for g in (10, 9):
                a = re.search(r'PSA %d\b(?!/)%smedian\s*%s\s*,?\s*n\s*=\s*(\d+)' % (g, GAP, MONEY), part)
                b = re.search(r'PSA %d n\s*=\s*(\d+) median\s*%s' % (g, MONEY), part)
                med, n = (a.group(1), a.group(2)) if a else (b.group(2), b.group(1)) if b else (None, None)
                if med and int(n) > 0:
                    keep(g, {'median': float(med.replace(',', '')), 'n': int(n), 'asof': day, 'source': 'eBay sold, 90 days'})
                elif re.search(r'PSA %d n\s*=\s*0\b|%s' % (g, NONE_SOLD), part) or (g == 10 and re.search(r'\b0 PSA 10 sales', part)):
                    keep(g, {'median': None, 'n': 0, 'asof': day, 'source': 'eBay sold, 90 days'})
            r = re.search(r'\bRAW 30d ' + MRE + r' \d{1,2}\s*-\s*(?:(' + MRE + r') )?(\d{1,2}) median ' + MONEY + r', n\s*=\s*(\d+)', part)
            if r and int(r.group(4)) > 0:
                mo = r.group(1) or re.search(r'RAW 30d (' + MRE + ')', part).group(1)
                e = parse_date(DATE.match('%s %s' % (mo, r.group(2))), today)
                if e:
                    keep('raw', {'median': float(r.group(3).replace(',', '')), 'n': int(r.group(4)), 'asof': e.isoformat(), 'source': 'eBay sold, 30-day median'})
    return out


def confirmed(name, notes):
    """VP confirmed this exact card number after the footage left it open."""
    m = re.search(r'VP DECISION[^|]{0,60}?(#[A-Za-z0-9-]+) CONFIRMED', notes)
    return bool(m and re.search(re.escape(m.group(1)) + r'(?![A-Za-z0-9-])', name))


def clean_name(s):
    """Card name only: drop production notes, keep the parts a buyer would type."""
    s = re.sub(r'\*+', '', s)
    s = re.sub(r'\s*\([^()]*(?:Ep \d|IMG_|\bread\b|excl|copy|Editor|Requests|D2|name|front|frame|on-screen|footage|script|serial|look|Pro\b)[^()]*\)?', '', s)
    s = re.sub(r'\s+', ' ', s).strip(' ,;')
    return s


def ep_key(v):
    s = str(v)
    m = re.match(r'^(?:Ep )?(\d+)(?:\.0)?\b', s)
    return m.group(1) if m else s


def slug(s):
    return re.sub(r'-+', '-', re.sub(r'[^a-z0-9]+', '-', s.lower())).strip('-')[:70]


def build(rows, today, episodes=None, min_n=1, products=None):
    out, skipped, seen = [], [], set()
    for r in sorted(rows, key=int):
        row = rows[r] + [None] * 15
        if r == '1':
            continue
        name, ep = text(row[1]), ep_key(cell(row[0]))
        if not name or name.startswith('TOTAL') or name.startswith('Bulk') or name.startswith('Other notables'):
            continue
        if episodes and ep not in episodes:
            continue
        med, n = num(row[4]), num(row[5])
        notes = text(row[10]) + '|' + text(row[14])
        why = None
        if not med or med <= 0 or not n or n < 1:
            why = 'no sold comp'
        elif UNSURE.search(name) and not confirmed(name, notes):
            why = 'card not confirmed'
        elif n < min_n:
            why = 'n below %d' % min_n
        else:
            asof = basis(notes, med, n, today)
            if not asof:
                why = 'no dated basis for the median'
        if why:
            skipped.append((r, name[:60], why)); continue
        nm = clean_name(name)
        cid = slug(ep + '-' + nm)
        if cid in seen:
            continue
        seen.add(cid)
        # The id keeps the full Board name, so it still matches the roster. The label drops the footage remark once VP confirmed the card.
        label = re.sub(r'\s*[;,][^;()]*(?:%s)[^()]*(?=\)|$)' % UNSURE.pattern, '', nm, flags=re.I) if UNSURE.search(nm) else nm
        if label.count('(') > label.count(')'):
            label += ')'
        c = {'id': cid, 'card': label, 'ep': ep, 'median': round(med, 2), 'n': int(n), 'asof': asof.isoformat(), 'source': 'eBay sold, 30-day median'}
        g = graded(notes, today)
        if g.get('raw') and g['raw']['asof'] > c['asof']:
            c['raw2'] = g['raw']
        gr = {str(k): g[k] for k in (10, 9) if k in g}
        if gr:
            c['graded'] = gr
        if re.search(r'PSA BATCH HOLD', notes) and not re.search(r'PSA BATCH HOLD (?:ENDED|LIFTED|RELEASED)', notes):
            c['hold'] = True
        st = text(row[3])
        if st in ('Sold', 'Shipped', 'Grading'):
            c['status'] = 'grading' if st == 'Grading' else 'sold'
        if products and ep in products:
            c['product'] = products[ep]
        out.append(c)
    return out, skipped


def roster(rows, products=None):
    """Every named card on the Board, priced or not. No prices here: it tells the automatic pull lists which card a name can be."""
    out, seen = [], set()
    for r in sorted(rows, key=int):
        row = rows[r] + [None] * 15; name, ep = text(row[1]), ep_key(cell(row[0]))
        if r == '1' or not name or re.match(r'TOTAL|Bulk|Other notables', name):
            continue
        nm = clean_name(name); cid = slug(ep + '-' + nm)
        if cid in seen:
            continue
        # Production notes after the card number are not part of the name. The id keeps the full form, so it matches the comp's.
        short = re.sub(r'\s*\([^)]*$|\s*\([^)]{24,}\)', '', re.split(r'(?<!Jr)(?<!Sr)\. [A-Z]', nm)[0]).strip(' ,;')
        seen.add(cid); out.append({'id': cid, 'card': short, 'ep': ep})
        if products and ep in products:
            out[-1]['product'] = products[ep]
    return out


SPORT = {'FB': 'Football', 'BK': 'Basketball', 'BB': 'Baseball', 'HK': 'Hockey'}
FORMAT = re.compile(r'\b(?:hanger|value|mega|blaster|jumbo|calendar)\b', re.I)


def box_name(s):
    """The product as a buyer would say it: no notes in brackets, no "hobby box", sports spelled out."""
    s = re.sub(r'\s*\([^)]*\)?', '', s)
    s = re.sub(r'\s+hobby(?:\s+box)?\b', '', s, flags=re.I)
    return re.sub(r'\s+', ' ', re.sub(r'\b(%s)\b' % '|'.join(SPORT), lambda m: SPORT[m.group(1)], s)).strip()


def short_names(names, today):
    """Row labels: drop the brand, and the year too unless the box is two or more years old or two boxes would read the same."""
    def cut(n, year):
        n = re.sub(r'\b(?:Topps|Panini|Upper Deck)\s+', '', n)
        if not year:
            n = re.sub(r'^\d{4}(?:-\d\d)?\s+', '', n)
        n = re.sub(r'(?<=value|.mega) box\b', '', n)
        if FORMAT.search(n) or len(n) > 22:
            n = re.sub(r'\b(%s)\b' % '|'.join(SPORT.values()), lambda m: next(k for k, v in SPORT.items() if v == m.group(1)), n)
        return n
    plain = [re.sub(r' x\d+$', '', cut(n, False)) for n in names]
    out = []
    for n, p in zip(names, plain):
        y = re.match(r'(\d{4})', n)
        out.append(cut(n, plain.count(p) > 1 or bool(y and today.year - int(y.group(1)) >= 2)))
    return out


def load_boxes(path):
    """Rows of the Boxes tab as dicts. Reads the Board saved as .xlsx, or a readCells answer."""
    if path.lower().endswith('.xlsx'):
        import openpyxl
        w = openpyxl.load_workbook(path, data_only=True, read_only=True)
        if 'Boxes' not in w.sheetnames:
            raise SystemExit('No Boxes tab in %s.' % path)
        grid = [list(r) for r in w['Boxes'].iter_rows(values_only=True)]
    else:
        d = load_one(path); grid = [d[k] for k in sorted(d, key=int)]
    head = [text(x) for x in grid[0]] if grid else []
    if head[:2] != ['Ep', 'Product'] or 'All-in cost' not in head or 'Status' not in head:
        raise SystemExit('The Boxes tab has different columns now: %s' % head[:8])
    ix = {k: head.index(k) for k in ('Ep', 'Product', 'Status', 'All-in cost')}
    return [{k: (r[i] if i < len(r) else None) for k, i in ix.items()} for r in grid[1:] if len(r) > 1 and text(r[1])]


def words(s):
    return set(re.findall(r'[a-z0-9&]+', box_name(s).lower().replace('-', ' ')))


def boxes(rows, table, products, today):
    """[{...}] for the Score tab, plus notes for the weekly task. Prices are never filled in: a box that does not add up waits."""
    keys = {}
    for r in sorted((k for k in rows if k != '1'), key=int):
        row = rows[r] + [None] * 15; name = text(row[1]); g = keys.setdefault(ep_key(cell(row[0])), {'m': [], 'n': 0, 'gone': 0, 'total': None, 'said': '', 'best': None, 'newer': []})
        med, n = num(row[4]), num(row[5])
        if name.startswith('TOTAL'):
            g['total'], g['said'] = med, text(row[5])
        elif name and not name.startswith('Bulk') and med and med > 0:
            g['m'].append(round(med, 2)); g['n'] += bool(n and n >= 1); g['gone'] += text(row[3]) in ('Sold', 'Shipped') or bool(num(row[7]))
            notes_ = text(row[10]) + '|' + text(row[14]); raw = graded(notes_, today).get('raw'); was = basis(notes_, med, n, today) if raw and n and n >= 1 else None
            if raw and raw['median'] != round(med, 2) and (was is None or raw['asof'] > was.isoformat()):   # the Board keeps the aired price; say what newer sales are
                g['newer'].append({'card': re.sub(r'\s*\([^)]*$|\s*\([^)]{24,}\)', '', clean_name(name)).strip(' ,;'), 'was': round(med, 2), 'now': raw['median'], 'n': raw['n'], 'asof': raw['asof']})
            if n and n >= 1 and (g['best'] is None or med > g['best']['median']):
                label = re.sub(r'\s*\([^)]*$|\s*\([^)]{24,}\)', '', clean_name(name)).strip(' ,;')
                g['best'] = {'card': label, 'median': round(med, 2), 'n': int(n)}
    opened = [b for b in table if text(b['Status']) == 'Ripped']
    full = [box_name(text(b['Product'])) for b in opened]; short = short_names(full, today)
    mine = [set() for _ in opened]
    for i, b in enumerate(opened):          # the episode number decides; without one, the product name has to fit exactly one box
        if text(b['Ep']) and ep_key(cell(b['Ep'])) in keys:
            mine[i].add(ep_key(cell(b['Ep'])))
    taken = set().union(*mine) if mine else set(); notes = []
    for k in keys:
        if k in taken:
            continue
        want = words((products or {}).get(k, '')); fit = [i for i, b in enumerate(opened) if want and not text(b['Ep']) and want <= words(text(b['Product']))]
        if len(fit) == 1:
            mine[fit[0]].add(k)
        else:
            notes.append('Cards "%s": %s' % (k, 'no product name in feed_products.json' if not want else 'fits %d boxes' % len(fit)))
    out = []
    for i, b in enumerate(opened):
        gs = [keys[k] for k in sorted(mine[i])]; paid = num(b['All-in cost']); m = [v for g in gs for v in g['m']]
        x = {'id': slug(full[i]), 'product': full[i], 'short': short[i], 'paid': None if paid is None else round(paid, 2)}
        if len(mine[i]) == 1 and re.match(r'^\d+$', min(mine[i])):
            x['ep'] = min(mine[i])
        best = max((g['best'] for g in gs if g['best']), key=lambda c: c['median'], default=None)
        if best:
            x['best'] = best
        total = sum(g['total'] for g in gs) if gs and all(g['total'] is not None for g in gs) else None   # a box logged in parts needs every part's total
        if paid is None:
            x['wait'] = 'cost'
        elif total is None:
            x['wait'] = 'cards'
        elif abs(sum(m) - total) > 0.011:
            x['wait'] = 'total'; notes.append('%s: priced cards add up to $%.2f, the Board total says $%.2f' % (full[i], sum(m), total))
        else:
            def real(g):
                s = re.search(r'(\d+) sold', g['said'])
                return min(len(g['m']), int(s.group(1)) if s else g['n'] if 'EST' in g['said'] else len(g['m']))
            x['cards'] = sorted(m, reverse=True); x['sold'] = sum(real(g) for g in gs)
            if any(g['gone'] for g in gs):
                x['gone'] = sum(g['gone'] for g in gs)
            if any(g['newer'] for g in gs):
                x['newer'] = [c for g in gs for c in g['newer']]
        out.append(x)
    if len({x['id'] for x in out}) != len(out):
        raise SystemExit('Two boxes on the Board have the same product name.')
    return out, notes


def drops(path, today, days=60):
    """Release dates. Reads the release board's data.json ({"releases": [...]}) or a plain {"items": [...]} list."""
    d = json.load(open(path, encoding='utf-8-sig'))
    items = list(d.get('items') or [])
    for r in d.get('releases') or []:
        call = re.split(r'[^a-z]', str(r.get('decision') or '').lower())[0]
        for k, pre in (('release_date', ''), ('preorder_date', 'Pre-order: ')):
            if pre and str(r.get(k)) >= str(r.get('release_date')):
                continue
            items.append({'product': pre + str(r.get('product') or ''), 'date': r.get(k), 'call': call if call in ('rip', 'flip', 'watch', 'skip') else ''})
    res, seen, end = [], set(), (today + datetime.timedelta(days=days)).isoformat()
    for it in sorted(items, key=lambda x: (str(x.get('date')), str(x.get('product')))):
        k = slug(str(it.get('product') or ''))
        if k and k not in seen and re.match(r'^\d{4}-\d\d-\d\d$', str(it.get('date', ''))) and today.isoformat() <= it['date'] <= end:
            seen.add(k); res.append({'id': k, 'product': it['product'], 'date': it['date'], 'call': it.get('call', '')})
    return res


def load(paths):
    """The Cards rows from one saved read, or from several ("a.txt,b.txt") when the tab is too big for one. Overlaps are fine."""
    out = {}
    for p in paths.split(','):
        out.update(load_one(p))
    if text((out.get('1') or [None])[0]) != 'Ep':
        raise SystemExit('That is not a read of the Cards tab (row 1 must start with "Ep").')
    nums = sorted(map(int, out)); gap = [b for a, b in zip(nums, nums[1:]) if b - a > 5]
    if gap:
        raise SystemExit('Rows are missing before row %d: the reads do not meet.' % gap[0])
    return {'rows': out}


def load_one(path):
    """The rows object, also when the file is a saved tool result: [{"type": "text", "text": "<note>{json}"}]."""
    d = json.load(open(path, encoding='utf-8-sig'))
    if isinstance(d, list):
        for t in (x.get('text', '') for x in d if isinstance(x, dict)):
            i = t.find('{"')
            if i >= 0 and '"rows"' in t:
                d = json.JSONDecoder().raw_decode(t[i:])[0]; break
    d = d.get('value', d)
    if not isinstance(d.get('rows'), dict):
        raise SystemExit('No rows in %s.' % path)
    return d['rows']


def psa_table(path):
    p = json.load(open(path, encoding='utf-8-sig'))
    if not re.match(r'^\d{4}-\d\d-\d\d$', p.get('asof', '')) or not str(p.get('source', '')).startswith('https://www.psacard.com/'):
        raise SystemExit('PSA fees need a date and a psacard.com source.')
    t = [[str(n), float(f), int(m)] for n, f, m in p['tiers']]
    if len(t) < 3 or any(f <= 0 or m <= 0 for _, f, m in t) or [x[2] for x in t] != sorted(x[2] for x in t):
        raise SystemExit('PSA fee table looks wrong.')
    return {'asof': p['asof'], 'source': p['source'], 'tiers': t}


def main():
    a = argparse.ArgumentParser()
    a.add_argument('cards'); a.add_argument('out')
    a.add_argument('--episodes'); a.add_argument('--min-n', type=int, default=1)
    a.add_argument('--products'); a.add_argument('--drops'); a.add_argument('--psa'); a.add_argument('--boxes'); a.add_argument('--prev'); a.add_argument('--today'); a.add_argument('--report', action='store_true')
    o = a.parse_args()
    today = datetime.date.fromisoformat(o.today) if o.today else datetime.date.today()
    d = load(o.cards)
    prev = json.load(open(o.prev, encoding='utf-8-sig')) if o.prev else {}
    products = json.load(open(o.products, encoding='utf-8-sig')) if o.products else None
    comps, skipped = build(d['rows'], today, set(o.episodes.split(',')) if o.episodes else None, o.min_n, products)
    feed = {'v': 1, 'kind': 'card-feed', 'gen': today.isoformat(), 'comps': comps, 'roster': roster(d['rows'], products)}
    if prev and len(comps) < len(prev.get('comps') or []) * 2 / 3:
        raise SystemExit('Stopped: only %d comps, the last feed had %d. The Board read is probably incomplete.' % (len(comps), len(prev['comps'])))
    if o.drops:
        feed['drops'] = drops(o.drops, today)
    elif prev.get('drops'):
        feed['drops'] = prev['drops']
    if o.psa:
        feed['psa'] = psa_table(o.psa)
    elif prev.get('psa'):
        feed['psa'] = prev['psa']
    notes = []
    if o.boxes:
        feed['boxes'], notes = boxes(d['rows'], load_boxes(o.boxes), products, today)
        was, now = (sum(1 for x in (f.get('boxes') or []) if 'wait' not in x) for f in (prev, feed))
        if now < was:
            raise SystemExit('Stopped: only %d finished boxes, the last feed had %d. %s' % (now, was, '; '.join(notes)))
    elif prev.get('boxes'):
        feed['boxes'] = prev['boxes']
    with open(o.out, 'w', encoding='utf-8') as f:
        json.dump(feed, f, ensure_ascii=False, indent=1); f.write('\n')
    print('%d comps, %d rows left out%s' % (len(comps), len(skipped), (', %d drops' % len(feed['drops'])) if o.drops else ''))
    if o.report:
        for c in comps:
            print('  +', c['ep'], '|', c['card'], '|', c['median'], 'n', c['n'], c['asof'], *(['|', json.dumps({k: c[k] for k in ('raw2', 'graded', 'hold', 'status') if k in c})] if {'raw2', 'graded', 'hold', 'status'} & set(c) else []))
        for s in skipped:
            print('  -', *s, sep=' | ')
        for x in feed.get('boxes') or []:
            print('  box', x['short'], '| paid', x['paid'], '|', 'waiting: ' + x['wait'] if 'wait' in x else 'worth %.2f, %d cards, %d from sales' % (sum(x['cards']), len(x['cards']), x['sold']))
        for s in notes:
            print('  box note:', s)


if __name__ == '__main__':
    sys.exit(main())
