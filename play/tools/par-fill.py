"""Works out the "par" for Bridge Quest boards and sends it to the results server.

Par = the best score the declaring pair (North/South) could get if all four hands were face up and everyone played perfectly.
The trick counts come from a real double-dummy solver (the `endplay` package, which bundles Bo Haglund's DDS).  The server turns
them into "par = 4S making 10 = 420" using the app's own MiniBridge scoring.

    pip install endplay
    ADMIN_KEY=...  python par-fill.py [server-url]

It asks the server for every board that has no par yet, solves them (a few milliseconds each) and uploads the answers.
It is safe to run as often as you like.  The daily-bots GitHub Action runs it every few hours.
"""
import json, os, subprocess, sys

SERVER = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get('BQ_SERVER', 'https://bridgequest-server-production.up.railway.app')).rstrip('/')
KEY = os.environ.get('ADMIN_KEY', '')
if not KEY:
    sys.exit('Set the ADMIN_KEY environment variable (the same word that is in Railway).')

from endplay.types import Deal, Denom, Player
from endplay.dds import calc_dd_table

STRAINS = (('S', Denom.spades), ('H', Denom.hearts), ('N', Denom.nt), ('D', Denom.diamonds), ('C', Denom.clubs))


def call(path, body=None):
    cmd = ['curl', '-sS', '-m', '60', '-H', 'X-Admin-Key: ' + KEY, '-H', 'Content-Type: application/json']
    if body is not None:
        cmd += ['-X', 'POST', '--data-binary', '@-']
    out = subprocess.run(cmd + [SERVER + path], input=json.dumps(body) if body is not None else None,
                         capture_output=True, text=True, check=True).stdout
    data = json.loads(out)
    if isinstance(data, dict) and data.get('error'):
        raise SystemExit('server said: ' + data['error'])
    return data


def pbn(cards):                     # ['SA','SK','HT',...] -> 'AK.T..' (spades.hearts.diamonds.clubs)
    return '.'.join(''.join(c[1] for c in cards if c[0] == s) for s in 'SHDC')


def solve(hands):
    table = calc_dd_table(Deal('N:' + ' '.join(pbn(hands[s]) for s in 'NESW')))
    return {seat: {k: int(table[d, p]) for k, d in STRAINS} for seat, p in (('N', Player.north), ('E', Player.east), ('S', Player.south), ('W', Player.west))}


missing = call('/api/admin/par/missing?limit=500')['boards']
items = []
for b in missing:
    try:
        items.append({'boardId': b['id'], 'dd': solve(b['hands'])})
    except Exception as e:           # a damaged board must not stop the others
        print('board', b.get('id'), 'skipped:', e)
for i in range(0, len(items), 50):
    r = call('/api/admin/par', {'items': items[i:i + 50]})
    print('uploaded', r)
print(f'{len(items)} of {len(missing)} boards solved')
