import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCloudError, parseFirebaseConfigInput, validateFirebaseConfigObject } from './validation';

const VALID_JSON = JSON.stringify({
  apiKey: 'AIzaSyTestPublicWebKey1234567890abcd',
  authDomain: 'demo-portfolio-107.firebaseapp.com',
  projectId: 'demo-portfolio-107',
  storageBucket: 'demo-portfolio-107.firebasestorage.app',
  messagingSenderId: '123456789012',
  appId: '1:123456789012:web:abcdef0123456789',
});

test('accepts valid Firebase Web SDK JSON config', () => {
  const res = parseFirebaseConfigInput(VALID_JSON);
  assert.equal(res.valid, true);
  assert.equal(res.errors.length, 0);
  assert.equal(res.config?.projectId, 'demo-portfolio-107');
});

test('accepts JavaScript snippet copied from Firebase Console', () => {
  const snippet = `
    // Your web app's Firebase configuration
    const firebaseConfig = {
      apiKey: "AIzaSyTestPublicWebKey1234567890abcd",
      authDomain: 'my-test-project.firebaseapp.com',
      projectId: "my-test-project",
      appId: "1:987654321:web:112233445566",
    };
  `;
  const res = parseFirebaseConfigInput(snippet);
  assert.equal(res.valid, true);
  assert.equal(res.config?.projectId, 'my-test-project');
  assert.ok(res.warnings.some((w) => w.includes('storageBucket')));
});

test('rejects service-account JSON and private keys', () => {
  const serviceAccount = JSON.stringify({
    type: 'service_account',
    project_id: 'secret-proj',
    private_key: '-----BEGIN PRIVATE KEY-----\nMIIE...\n-----END PRIVATE KEY-----',
    client_email: 'admin@secret-proj.iam.gserviceaccount.com',
  });
  const res = parseFirebaseConfigInput(serviceAccount);
  assert.equal(res.valid, false);
  assert.ok(res.errors[0].includes('Security rejection'));
});

test('rejects placeholder or malformed fields', () => {
  const res = validateFirebaseConfigObject({
    apiKey: 'MY_API_KEY_HERE',
    projectId: 'INVALID_UPPERCASE',
    authDomain: 'notadomain',
    appId: '',
  });
  assert.equal(res.valid, false);
  assert.ok(res.errors.length >= 3);
});

test('classifies Firebase quota, permission, and auth errors clearly', () => {
  assert.equal(classifyCloudError({ code: 'resource-exhausted', message: 'Quota' }).category, 'quota');
  assert.equal(classifyCloudError({ code: 'permission-denied', message: 'Denied' }).category, 'permission');
  assert.equal(classifyCloudError({ code: 'auth/operation-not-allowed', message: 'Off' }).category, 'auth');
  assert.equal(classifyCloudError({ code: 'unavailable', message: 'Offline' }).category, 'network');
});
