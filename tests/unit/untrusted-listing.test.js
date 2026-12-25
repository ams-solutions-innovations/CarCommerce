import test from 'node:test';
import assert from 'node:assert/strict';
import { imageUrls } from '../../src/lib/imageUrls.js';
import { showListingViews } from '../../src/utils/viewStats.js';
import { webUrl } from '../../src/utils/escHtml.js';

test('listing image addresses cannot leave an attribute or run code', () => {
  const [quoted] = imageUrls(['https://cdn.carcommerce.net/a.webp?x" onerror="alert(1)']);
  assert.doesNotMatch(quoted, /["'<>\s]/);
  assert.doesNotMatch(imageUrls(['data:image/svg+xml,<svg onload="x">'])[0], /["'<>\s]/);
  assert.deepEqual(imageUrls(['javascript:alert(1)', 'data:text/html,x', null, {}, '', 'https://']), []);
  assert.deepEqual(imageUrls('https://cdn.carcommerce.net/a.webp'), []);
  assert.deepEqual(imageUrls(['https://cdn.carcommerce.net/a%20b.webp']), ['https://cdn.carcommerce.net/a%20b.webp']);
  assert.deepEqual(imageUrls(['brand/a.jpg']), ['brand/a.jpg']);
});

test('the web page of a seller is linked only when it is a web address', () => {
  for (const address of ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///c:/x', 'https://', 'podjetje', null, undefined, {}, 0])
    assert.equal(webUrl(address), '', String(address));
  assert.equal(webUrl('vasepodjetje.si'), 'https://vasepodjetje.si/');
  assert.equal(webUrl('http://www.vasepodjetje.si/o-nas?x="1"'), 'http://www.vasepodjetje.si/o-nas?x=%221%22');
});

function card(id) {
  const cells = ['today', 'week', 'total'].map(views => ({ dataset: { views }, textContent: '' }));
  const removed = [];
  return { cells, removed, dataset: { viewStats: id }, querySelectorAll: () => cells, style: { removeProperty: name => removed.push(name) } };
}
test('view numbers appear only when the API returned recorded totals', () => {
  const shown = card('a'), other = card('b');
  const root = { querySelectorAll: () => [shown, other] };
  for (const missing of [null, undefined, {}, { today: 1, week: 2 }]) assert.equal(showListingViews('a', missing, root), false);
  assert.deepEqual(shown.removed, []);
  assert.equal(showListingViews('a', { today: 0, week: 3, total: 12 }, root), true);
  assert.deepEqual(shown.cells.map(cell => cell.textContent), ['0', '3', '12']);
  assert.deepEqual([shown.removed, other.removed], [['display'], []]);
});
