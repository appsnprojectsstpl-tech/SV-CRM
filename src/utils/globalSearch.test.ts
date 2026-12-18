import test from 'node:test';
import assert from 'node:assert/strict';
import { searchLeadsContactsOpportunities } from './globalSearch';
import { SEED_CONTACTS, SEED_LEADS, SEED_OPPORTUNITIES } from '../data/seedData';

const dataset = {
  leads: SEED_LEADS,
  contacts: SEED_CONTACTS,
  opportunities: SEED_OPPORTUNITIES,
};

test('searchLeadsContactsOpportunities returns grouped recent items when query is empty', () => {
  const result = searchLeadsContactsOpportunities('', 'All', dataset);
  assert.equal(result.isRecentMode, true);
  assert.ok(result.groups.Lead.length > 0);
  assert.ok(result.groups.Contact.length > 0);
  assert.ok(result.groups.Opportunity.length > 0);
  assert.equal(result.items.length, result.counts.All);
});

test('searchLeadsContactsOpportunities searches across Leads, Contacts, and Opportunities by name, city, or course', () => {
  const rohanResult = searchLeadsContactsOpportunities('Rohan', 'All', dataset);
  assert.equal(rohanResult.isRecentMode, false);
  assert.ok(rohanResult.groups.Lead.some(item => item.title.includes('Rohan')));

  const analyticsResult = searchLeadsContactsOpportunities('Data Analytics', 'All', dataset);
  assert.ok(analyticsResult.counts.All >= 1);
  assert.ok(
    analyticsResult.groups.Lead.length > 0 ||
      analyticsResult.groups.Contact.length > 0 ||
      analyticsResult.groups.Opportunity.length > 0
  );
});

test('searchLeadsContactsOpportunities respects scope filter while preserving per-object match counts', () => {
  const allResult = searchLeadsContactsOpportunities('a', 'All', dataset);
  const oppOnlyResult = searchLeadsContactsOpportunities('a', 'Opportunity', dataset);

  assert.equal(oppOnlyResult.counts.Lead, allResult.counts.Lead);
  assert.equal(oppOnlyResult.counts.Contact, allResult.counts.Contact);
  assert.equal(oppOnlyResult.counts.Opportunity, allResult.counts.Opportunity);
  assert.equal(oppOnlyResult.groups.Lead.length, 0);
  assert.equal(oppOnlyResult.groups.Contact.length, 0);
  assert.ok(oppOnlyResult.items.every(item => item.objectType === 'Opportunity'));
});

test('searchLeadsContactsOpportunities prioritizes title prefix matches over secondary field matches', () => {
  const res = searchLeadsContactsOpportunities('Aarav', 'Opportunity', dataset);
  assert.ok(res.groups.Opportunity.length > 0);
  assert.ok(res.groups.Opportunity[0].title.startsWith('Aarav'));
});

test('searchLeadsContactsOpportunities returns empty groups when no records match', () => {
  const res = searchLeadsContactsOpportunities('zzznomatch999', 'All', dataset);
  assert.equal(res.isRecentMode, false);
  assert.equal(res.counts.All, 0);
  assert.equal(res.items.length, 0);
});
