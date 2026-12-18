import test from 'node:test';
import assert from 'node:assert/strict';
import {localPolicy} from '../bridge/alexa-loopback.mjs';

test('local login keeps other CSP directives and policy boundaries',()=>{
  assert.deepEqual(localPolicy(["frame-ancestors 'none';", "upgrade-insecure-requests;report-uri https://example.com/"]),["frame-ancestors 'none';","report-uri https://example.com/"]);
  assert.deepEqual(localPolicy("default-src 'self'; upgrade-insecure-requests ; form-action 'self'"),["default-src 'self'; form-action 'self'"]);
  assert.deepEqual(localPolicy("upgrade-insecure-requests"),[]);
});
