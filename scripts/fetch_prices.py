"""Get daily average pump prices (taxes in) from Natural Resources Canada and write prices.json.

Run: python scripts/fetch_prices.py   (reads config.json, needs only the standard library)
"""
import json
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = 'https://www2.nrcan.gc.ca/eneene/sources/pripri/prices_bycity_e.cfm'
PRODUCTS = {'regular': 1, 'diesel': 5}  # NRCan productID


class PriceTable(HTMLParser):
    """Collects the city names and the rows of the table with id pricesTable."""
    def __init__(self):
        super().__init__()
        self.depth = 0  # >0 while inside the table
        self.cities, self.rows = [], []
        self.cell = None
        self.row = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'table' and a.get('id') == 'pricesTable':
            self.depth = 1
        elif self.depth:
            if tag == 'table':
                self.depth += 1
            elif tag == 'tr':
                self.row = []
            elif tag in ('td', 'th'):
                self.cell = {'tag': tag, 'id': a.get('id') or '', 'text': ''}

    def handle_data(self, data):
        if self.cell is not None:
            self.cell['text'] += data

    def handle_endtag(self, tag):
        if not self.depth:
            return
        if tag in ('td', 'th') and self.cell is not None:
            self.cell['text'] = ' '.join(self.cell['text'].split())
            self.row.append(self.cell)
            self.cell = None
        elif tag == 'tr' and self.row is not None:
            if any(c['id'].startswith('header3_') for c in self.row):
                self.cities = [c['text'] for c in self.row if c['id'].startswith('header3_')]
            elif self.row and self.row[0]['tag'] == 'td':
                self.rows.append([c['text'] for c in self.row])
            self.row = None
        elif tag == 'table':
            self.depth -= 1


def number(text):
    try:
        return float(text)
    except ValueError:
        return None


def fetch(product_id, location_ids, year):
    query = urllib.parse.urlencode({'productID': product_id, 'locationID': ','.join(map(str, location_ids)),
                                    'frequency': 'D', 'priceYear': year, 'Redisplay': ''})
    request = urllib.request.Request(f'{PAGE}?{query}', headers={'User-Agent': 'BAC-Fuel/1.0 (daily price page)'})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return response.read().decode('utf-8', 'replace')
        except OSError as err:
            if attempt == 2:
                raise
            print(f'Retrying after: {err}', file=sys.stderr)
            time.sleep(10)


def series(html):
    """{city: [[date, price], ...]} from one NRCan page. Each city has 4 columns; price is the first."""
    table = PriceTable()
    table.feed(html)
    if not table.cities or not table.rows:
        raise ValueError('No price table found on the NRCan page')
    out = {city: [] for city in table.cities}
    for row in table.rows:
        date = row[0]
        for i, city in enumerate(table.cities):
            price = number(row[1 + 4 * i]) if len(row) > 1 + 4 * i else None
            if price is not None and 50 < price < 400:
                out[city].append([date, price])
    return out


def main():
    config = json.loads((ROOT / 'config.json').read_text(encoding='utf-8'))
    ids = config['nrcanLocations']
    now = datetime.now(timezone.utc)
    result = {'source': 'Natural Resources Canada, daily average retail prices (taxes included)',
              'fetched': now.isoformat(timespec='minutes'), 'fuels': {}}
    for fuel, product in PRODUCTS.items():
        merged = {}
        # Early January the current year has only a few days, so take last year's too.
        for year in ([now.year - 1] if now.month == 1 else []) + [now.year]:
            for city, points in series(fetch(product, ids, year)).items():
                merged.setdefault(city, []).extend(points)
        result['fuels'][fuel] = {city: sorted(points)[-60:] for city, points in merged.items()}
        if not any(result['fuels'][fuel].values()):
            raise ValueError(f'No {fuel} prices in the NRCan reply')
    try:  # Same prices as last time: leave the file alone, so nothing new is committed.
        if json.loads((ROOT / 'prices.json').read_text(encoding='utf-8'))['fuels'] == result['fuels']:
            print('Prices unchanged')
            return
    except (OSError, ValueError, KeyError):
        pass
    (ROOT / 'prices.json').write_text(json.dumps(result, separators=(',', ':')) + '\n', encoding='utf-8')
    for fuel, cities in result['fuels'].items():
        print(fuel, {c: p[-1] if p else None for c, p in cities.items()})


if __name__ == '__main__':
    main()
