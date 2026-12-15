import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readTeamDirectory, submitInvitationToken } from '../src/modules/team/directory.ts';
import { validateInvoiceFields } from '../src/modules/finance/invoiceValidation.ts';
import { validCustomerProfile } from '../src/modules/crm/profile.ts';

const nexus = JSON.parse(readFileSync(new URL('../review/nexus.json', import.meta.url)));
const customerProfile = Object.entries(nexus.routes).find(([path]) => path.startsWith('/api/customers/'))[1].data;
const ws = customerProfile.customer.workspace_id;
const customerId = customerProfile.customer.id;
const profile = { authenticated: true, workspace_id: ws, auth_user_id: 'fixture-user' };
const token = 'test-invitation';
const fakeApi = () => {
  const calls = [];
  return {
    calls,
    acceptAuthInvitation: async (value) => { calls.push(['auth', value]); return profile; },
    acceptTeamInvitation: async (input) => { calls.push(['legacy', input]); return { member: { full_name: 'Fixture Member', role: 'Member' }, invitation: {} }; },
  };
};

test('Team directory preserves independent successful reads when members fail', async () => {
  const value = await readTeamDirectory({
    members: async () => { throw new Error('Directory unavailable'); },
    invitations: async () => ({ data: ['valid-invitation'] }),
    overview: async () => ({ persistence_ready: true }),
  });
  assert.deepEqual(value.members, { ok: false, message: 'Directory unavailable' });
  assert.deepEqual(value.invitations, { ok: true, value: { data: ['valid-invitation'] } });
  assert.deepEqual(value.overview, { ok: true, value: { persistence_ready: true } });
});
test('All six rejected reads are explicit failures rather than empty successful records', async () => {
  const names = ['members', 'invitations', 'overview', 'teams', 'permissions', 'activity'];
  const result = await readTeamDirectory(Object.fromEntries(names.map(key => [key, async () => { throw new Error(key); }])));
  for (const key of names) assert.deepEqual(result[key], { ok: false, message: key });
});
test('A completed directory failure cannot block the authenticated acceptance command', async () => {
  const api = fakeApi();
  await readTeamDirectory({ members: async () => { throw Error('HTTP 503'); } });
  assert.deepEqual(await submitInvitationToken('  '+token+'  ', 'authenticated', api), { kind: 'authenticated', profile });
  assert.deepEqual(api.calls, [['auth', token]]);
});
test('A pending directory request cannot block authenticated token acceptance', async () => {
  let finish;
  const loading = readTeamDirectory({ members: () => new Promise(resolve => { finish = resolve; }) });
  const api = fakeApi();
  const result = await submitInvitationToken(token, 'authenticated', api);
  assert.equal(result.profile.workspace_id, ws);
  finish({ data: [] });
  assert.equal((await loading).members.ok, true);
});
test('Authenticated rejection is propagated; never attempt legacy acceptance', async () => {
  const api = fakeApi();
  api.acceptAuthInvitation = async value => { api.calls.push(['auth', value]); throw Error('Invalid token'); };
  await assert.rejects(submitInvitationToken(token, 'authenticated', api), /Invalid token/);
  assert.deepEqual(api.calls, [['auth', token]]);
});
test('Configured signed-out and blank-token paths issue no mutation', async () => {
  const api = fakeApi();
  await assert.rejects(submitInvitationToken(token, 'signed-out', api), /Sign in/);
  await assert.rejects(submitInvitationToken('  ', 'authenticated', api), /Enter an invitation/);
  assert.deepEqual(api.calls, []);
});
test('Unverified invitation response does not switch the workspace', async () => {
  const api = fakeApi();
  api.acceptAuthInvitation = async () => ({ authenticated: false, workspace_id: ws });
  await assert.rejects(submitInvitationToken(token, 'authenticated', api), /verified workspace/);
});
test('Legacy unconfigured development path retains existing API input', async () => {
  const api = fakeApi();
  const result = await submitInvitationToken(' '+token, 'legacy', api);
  assert.equal(result.kind, 'legacy');
  assert.deepEqual(api.calls, [['legacy', { token }]]);
});
const line = { description: 'Consulting', quantity: '1.25', unit_price: '250.00' };
const valid = (items = [line], tax = '10', issue = '2026-12-01', due = '2026-12-15', customer = customerId) => validateInvoiceFields(customer, issue, due, tax, items);
test('Valid decimal invoice, zero-price line and blank optional tax are accepted', () => {
  assert.equal(valid(), null);
  assert.equal(valid([{ ...line, unit_price: '0' }], ''), null);
  assert.equal(valid([{ ...line, quantity: '999999.99', unit_price: '99999999.99' }], '100'), null);
});
test('Invoice requires selected customer, dates and ordered dates', () => {
  assert.match(valid([line], '0', '2026-12-01', '2026-12-15', ''), /customer/);
  assert.match(valid([line], '0', '', '2026-12-15'), /dates/);
  assert.match(valid([line], '0', '2026-12-15', '2026-12-01'), /earlier/);
});
test('Invoice rejects invalid, non-finite or out-of-range tax', () => {
  for (const rate of ['-1', '101', 'Infinity', 'NaN', 'bad']) assert.match(valid([line], rate), /Tax rate/);
});
test('Invoice never silently drops incomplete line items', () => {
  assert.match(valid([]), /at least one/);
  assert.match(valid([line, { ...line, description: '  ' }]), /Line item 2/);
  assert.match(valid([{ ...line, description: 'x'.repeat(301) }]), /description/);
});
test('Invoice rejects missing, invalid, out-of-range quantity and price', () => {
  for (const quantity of ['', '0', '0.001', '-1', 'Infinity', 'NaN', '1000000']) assert.match(valid([{ ...line, quantity }]), /quantity/);
  for (const unit_price of ['', '-1', 'Infinity', 'NaN', '100000000']) assert.match(valid([{ ...line, unit_price }]), /unit price/);
});
test('Existing Nexus customer profile matches the real source contract', () => {
  assert.equal(validCustomerProfile(customerProfile, customerId, ws), true);
  assert.equal(validCustomerProfile({ ...customerProfile, leads: [], follow_ups: [], interactions: [] }, customerId, ws), true);
});
test('Customer profile rejects stale record, foreign workspace, malformed or mismatched linked data', () => {
  assert.equal(validCustomerProfile(customerProfile, 'another-record', ws), false);
  assert.equal(validCustomerProfile(customerProfile, customerId, 'another-workspace'), false);
  assert.equal(validCustomerProfile({ ...customerProfile, follow_ups: null }, customerId, ws), false);
  for (const key of ['leads', 'interactions', 'follow_ups']) {
    assert.equal(validCustomerProfile({ ...customerProfile, [key]: [{ id: 'foreign', customer_id: customerId, workspace_id: 'foreign' }] }, customerId, ws), false);
    assert.equal(validCustomerProfile({ ...customerProfile, [key]: [{ id: 'foreign', customer_id: 'different', workspace_id: ws }] }, customerId, ws), false);
  }
});
