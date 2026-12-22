"""tools/build_feed.py on made-up Board rows. Run: python3 tests/feed_test.py"""
import datetime, json, os, subprocess, sys, tempfile
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools'))
import build_feed as B
T = datetime.date(2026, 12, 22); bad = 0


def check(name, ok, d=''):
    global bad
    print(('PASS ' if ok else 'FAIL ') + name + (' (%s)' % (d,) if d and not ok else '')); bad += not ok


SWEEP = ('GRADE SWEEP 19 Dec (test): RAW 30d Nov 19-Dec 19 median $460, n=10 ($403-$500). PSA 10 90d: $811, $831, $999, $1,299.99, median $915, n=4 (CGC 10 $795 excluded); '
         'PSA 9 median $524.50, n=4 unchanged. PSA 10 at $915 nets ~$729.|GRADE SWEEP 12 Dec (test): PSA 10 n=3 median $900 ($811); PSA 9 n=3 median $500 ($500).')
g = B.graded(SWEEP, T)
check('sweep: newest PSA 10, PSA 9 and raw', g[10]['median'] == 915 and g[10]['n'] == 4 and g[10]['asof'] == '2026-12-19' and g[9]['median'] == 524.5 and g['raw'] == {'median': 460.0, 'n': 10, 'asof': '2026-12-19', 'source': 'eBay sold, 30-day median'}, g)
g = B.graded('GRADE SWEEP 12 Dec (test): PSA 10 n=3 median $900 ($811); PSA 9 n=3 median $1,500 ($500)', T)
check('sweep: "n=3 median $900" order', g[10] == {'median': 900.0, 'n': 3, 'asof': '2026-12-12', 'source': 'eBay sold, 90 days'} and g[9]['median'] == 1500, g)
g = B.graded('GRADE CALL 6 Dec (test; 90d): PSA 10 n=0, PSA 9 n=0 for the card; exact searches empty. Not the same card: PSA 10 $222.50 (24 bids, 3 Dec)', T)
check('none sold is a dated zero, and other cards\' sales are ignored', g[10]['n'] == 0 and g[10]['median'] is None and g[10]['asof'] == '2026-12-06' and g[9]['n'] == 0, g)
g = B.graded('Comp 7 Dec (test, 30d Nov 7-Dec 7). PSA: exact-card PSA 10/9 sold n=0; do NOT grade', T)
check('"PSA 10/9 sold n=0"', g[10]['n'] == 0 and g[9]['asof'] == '2026-12-07', g)
check('a plain mention of PSA is not a price', B.graded('Re-pull 4 Dec: 0 sales. PSA 9 excluded. PSA 10 $13.50.|Median $9, n=4 (3 Dec)', T) == {})
check('a grade note with no date is not used', B.graded('GRADE CALL (test): PSA 10 median $50, n=3', T) == {})
nm = 'Test Player Boom! #26 (Team, 2025 Set; number/parallel not visible on footage)'
check('VP confirmed this number', B.confirmed(nm, 'x|VP DECISION 10 Dec (row 1): Boom! #26 CONFIRMED, GRADE'))
check('a different number is not confirmed', not B.confirmed(nm, 'VP DECISION 10 Dec: Boom! #2 CONFIRMED') and not B.confirmed(nm, 'Base #26 CONFIRMED'))
H = ['Ep', 'Card', 'Disposition', 'Status', 'Comp median', 'Comps (n)']
row = lambda ep, name, med, n, notes, st='Inventoried': [ep, name, '', st, med, n, None, None, None, None, notes, None, None, None, None]
rows = {'1': H, '2': row(1, nm, 460, 15, 'Re-pull 11 Dec (30d Nov 11-Dec 10): median $460, n=15|VP DECISION 10 Dec: Boom! #26 CONFIRMED|' + SWEEP), '3': row(1, 'Hold Guy auto #1', 238.88, 53, 'Re-pull 23 Nov: median $238.88, n=53|PSA BATCH HOLD (VP 27 Nov)'),
        '4': row(1, 'Sold Guy #2', 5, 4, 'Comp 7 Dec: median $5, n=4', 'Sold'), '5': row(1, 'Unsure Guy #3 (not visible)', 5, 4, 'Comp 7 Dec: median $5, n=4')}
out, _ = B.build(rows, T); by = {c['id']: c for c in out}
k = by.get('1-test-player-boom-26-team-2025-set-number-parallel-not-visible-on-foo') or next((c for c in out if 'Boom' in c['card']), {})
check('confirmed card is in, label has no footage remark', k.get('card') == 'Test Player Boom! #26 (Team, 2025 Set)' or k.get('card') == 'Test Player Boom! #26', k)
check('its id is the roster id', k.get('id') in {r['id'] for r in B.roster(rows)}, k.get('id'))
check('newer raw rides along', k.get('raw2', {}).get('n') == 10 and k.get('n') == 15, k)
check('hold and sold are passed on, unsure is left out', any(c.get('hold') for c in out) and [c.get('status') for c in out if 'Sold' in c['card']] == ['sold'] and not any('Unsure' in c['card'] for c in out), out)
with tempfile.TemporaryDirectory() as t:
    w = lambda n, o: (json.dump(o, open(os.path.join(t, n), 'w')), os.path.join(t, n))[1]
    run = lambda *a: subprocess.run([sys.executable, B.__file__, *a, '--today', '2026-12-22'], capture_output=True, text=True)
    cards = w('c.txt', [{'type': 'text', 'text': '<note/>'}, {'type': 'text', 'text': json.dumps({'verdict': 'allow', 'value': {'rows': rows}})}]); o = os.path.join(t, 'o.json')
    rel = w('r.json', {'releases': [{'product': 'Box A', 'release_date': '2026-12-30', 'preorder_date': '2026-12-23', 'decision': 'RIP+FLIP'}, {'product': 'Old', 'release_date': '2026-12-01', 'decision': 'SKIP'}]})
    r = run(cards, o, '--drops', rel, '--psa', os.path.join(os.path.dirname(B.__file__), 'psa-fees.json')); f = json.load(open(o)) if r.returncode == 0 else {}
    check('a saved tool result is read as it is; drops come from the release board', len(f.get('comps', [])) == 3 and [(d['product'], d['date'], d['call']) for d in f['drops']] == [('Pre-order: Box A', '2026-12-23', 'rip'), ('Box A', '2026-12-30', 'rip')] and f['psa']['asof'], r.stderr or f.get('drops'))
    o2 = os.path.join(t, 'o2.json'); r = run(cards, o2, '--prev', o); f2 = json.load(open(o2))
    check('--prev keeps drops and fees', f2['drops'] == f['drops'] and f2['psa'] == f['psa'])
    short = w('s.json', {'rows': {'1': H, '2': rows['2']}}); r = run(short, o2, '--prev', o)
    check('a half-read Board never replaces the feed', r.returncode != 0 and 'Stopped' in r.stderr and json.load(open(o2)) == f2, r.stderr)
    p1, p2 = w('p1.json', {'rows': {k: rows[k] for k in ('1', '2', '3')}}), w('p2.json', {'rows': {k: rows[k] for k in ('3', '4', '5')}}); o3 = os.path.join(t, 'o3.json'); r = run(p1 + ',' + p2, o3)
    check('two overlapping reads give the same comps as one', r.returncode == 0 and json.load(open(o3))['comps'] == f['comps'], r.stderr)
    check('reads that do not meet are refused', run(p1 + ',' + w('p3.json', {'rows': {'40': rows['4']}}), o3).returncode != 0)
    check('something that is not the Cards tab is refused', run(w('x.json', {'rows': {'1': ['Date']}}), o2).returncode != 0)
# Boxes for the Score tab, on a made-up Board.
C = lambda ep, name, med, n, notes='', st='Inventoried', sold=None: [ep, name, '', st, med, n, None, sold, None, None, notes] + [None] * 4
cr = {'1': H, '2': C(1, 'Guy A #1 Gold', 30.5, 4), '3': C(1, 'Guy B #2', 1.25, 2, st='Sold', sold=2.0), '4': C(1, 'Guy C', None, 0), '5': C(1, 'TOTAL', 31.75, '2 priced'), '6': C(1, 'Bulk base (~90 cards)', 3, 8),
      '7': C('XY box', 'Guy D #4', 9, 3), '8': C('Ep 7 XY', 'Guy E', 0.5, 0), '9': C('XY box', 'TOTAL', 9, '2 cards: 1 sold + 0 bulk + 1 EST'), '10': C('Cal D5', 'Big Card #26', 460, 15), '11': C(8, 'Guy F', 5, 1), '12': C(8, 'TOTAL', 6, '1 priced')}
BX = lambda ep, name, paid, st='Ripped': {'Ep': ep, 'Product': name, 'Status': st, 'All-in cost': paid}
tb = [BX(1.0, '2026 Topps Test BB hobby', 100), BX(None, '2025 Panini XY FB Hobby Box (standard, 2 auto)', 50), BX(None, '2025 Panini Absolute FB Countdown Calendar', 60), BX(None, '2026 Topps Test Chrome FB hanger x2', None), BX(None, '2026 Topps Sealed BB', 80, 'Sealed'), BX(8, '2026 Topps Off BK', 20)]
bx, notes = B.boxes(cr, tb, {'XY box': '2025 Panini XY Football', 'Cal D5': '2025 Panini Absolute Football'}, T); bb = {x['id']: x for x in bx}
a = bb['2026-topps-test-baseball']
check('box: cost, cards and best card; bulk and unpriced left out', a['paid'] == 100 and a['cards'] == [30.5, 1.25] and a['sold'] == 2 and a['gone'] == 1 and a['best'] == {'card': 'Guy A #1 Gold', 'median': 30.5, 'n': 4} and a['ep'] == '1', a)
check('box: with no episode number the product name finds it', bb['2025-panini-xy-football']['cards'] == [9] and bb['2025-panini-xy-football']['short'] == 'XY Football', bb['2025-panini-xy-football'])
check('box: no TOTAL row, no cost, or a total that does not match = waiting', [bb[k].get('wait') for k in ('2025-panini-absolute-football-countdown-calendar', '2026-topps-test-chrome-football-hanger-x2', '2026-topps-off-basketball')] == ['cards', 'cost', 'total'] and any('Off' in n for n in notes), (bx, notes))
check('box: a sealed box is not opened yet', len(bx) == 5)
check('box: cards with no box are reported', any('7' in n for n in notes), notes)
cr2 = dict(cr, **{'2': C(1, 'Guy A #1 Gold', 30.5, 4, 'GRADE SWEEP 22 Dec (t): RAW 30d Nov 22-Dec 22 median $12.25, n=9. PSA 10 n=0, PSA 9 n=0|Re-pull 23 Nov: median $30.50, n=4'), '20': C('Cal D6', 'Guy G', 2, 1), '21': C('Cal D5', 'TOTAL', 460, '1 priced'), '22': C('Cal D6', 'TOTAL', 2, '1 priced')})
b2 = {x['id']: x for x in B.boxes(cr2, tb, {'XY box': '2025 Panini XY Football', 'Cal D5': '2025 Panini Absolute Football', 'Cal D6': '2025 Panini Absolute Football'}, T)[0]}; a = b2['2026-topps-test-baseball']
check('box: a newer raw price is noted, the Board total stays', a['cards'] == [30.5, 1.25] and a['newer'] == [{'card': 'Guy A #1 Gold', 'was': 30.5, 'now': 12.25, 'n': 9, 'asof': '2026-12-22'}], a)
check('box: logged in parts, it counts once every part has a total', b2['2025-panini-absolute-football-countdown-calendar'].get('cards') == [460, 2], b2)
check('names: old boxes and look-alikes keep the year', B.short_names(['2022 Topps Chrome Baseball', '2026 Topps Chrome Football hanger x2', '2025 Topps Chrome Football hanger', '2026-27 Topps Flagship Basketball'], T) == ['2022 Chrome Baseball', '2026 Chrome FB hanger x2', '2025 Chrome FB hanger', 'Flagship Basketball'])
with tempfile.TemporaryDirectory() as t:
    w = lambda n, o: (json.dump(o, open(os.path.join(t, n), 'w')), os.path.join(t, n))[1]; hd = ['Ep', 'Product', 'Type', 'Status', 'All-in cost']
    good = {'rows': {'1': hd, '2': [1, '2026 Topps Test BB hobby', None, 'Ripped', {'number': 100, 'shown': '$100.00'}]}}; o = os.path.join(t, 'o.json')
    base = {k: list(v) for k, v in cr.items()}; base['2'][10] = 'Comp 7 Dec: median $30.50, n=4'
    run = lambda *x: subprocess.run([sys.executable, B.__file__, *x, '--today', '2026-12-22'], capture_output=True, text=True); cards = w('c.json', {'rows': base})
    r = run(cards, o, '--boxes', w('b.json', good)); f = json.load(open(o)); check('--boxes puts the box in the feed', r.returncode == 0 and f['boxes'][0]['cards'] == [30.5, 1.25], r.stderr)
    o2 = os.path.join(t, 'o2.json'); run(cards, o2, '--prev', o); check('--prev keeps the boxes when the Boxes tab was not read', json.load(open(o2))['boxes'] == f['boxes'])
    bad2 = {'rows': {'1': hd, '2': [1, '2026 Topps Test BB hobby', None, 'Ripped', None]}}; r = run(cards, o2, '--prev', o, '--boxes', w('b2.json', bad2)); check('a finished box that vanishes stops the build', r.returncode != 0 and 'finished boxes' in r.stderr, r.stderr)
    check('changed columns are refused', run(cards, o2, '--boxes', w('b3.json', {'rows': {'1': ['Ep', 'Name']}})).returncode != 0)
print('all feed checks passed' if not bad else '%d failed' % bad); sys.exit(1 if bad else 0)
