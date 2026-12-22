import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auMobileIntl, whatsappUrl, smsUrl } from './share.js';

test('auMobileIntl turns Australian mobiles into 61 numbers', () => {
  assert.equal(auMobileIntl('0412 345 678'), '61412345678');
  assert.equal(auMobileIntl('+61 412 345 678'), '61412345678');
  assert.equal(auMobileIntl('02 9999 9999'), null);
  assert.equal(auMobileIntl(''), null);
});

test('whatsappUrl and smsUrl encode the message', () => {
  assert.equal(whatsappUrl('Hi there', '0412345678'), 'https://wa.me/61412345678?text=Hi%20there');
  assert.equal(whatsappUrl('Hi'), 'https://wa.me/?text=Hi');
  assert.equal(smsUrl('Hi', '0412345678'), 'sms:+61412345678?&body=Hi');
});
