import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OBJECT_WORKFLOW_BLUEPRINTS,
  getObjectWorkflowBlueprint,
  getObjectStageSpec,
  getNextRecommendedObjectStage,
  getOpportunityStageDefaultNextStep,
  generateWorkflowDocumentationMarkdown,
  generateWorkflowDocumentationWordDoc,
} from './objectWorkflows';

test('OBJECT_WORKFLOW_BLUEPRINTS defines complete workflow specifications for all 8 CRM objects', () => {
  const expectedObjects = [
    'Lead',
    'Opportunity',
    'Account',
    'Contact',
    'Campaign',
    'Referrer',
    'Course',
    'Task',
  ];
  assert.deepEqual(Object.keys(OBJECT_WORKFLOW_BLUEPRINTS), expectedObjects);

  for (const key of expectedObjects) {
    const bp = getObjectWorkflowBlueprint(key);
    assert.ok(bp, `Expected blueprint for ${key}`);
    assert.ok(bp.stages.length >= 3, `Expected at least 3 stages for ${key}`);
  }
});

test('getNextRecommendedObjectStage returns standard progression across Lead (Demo Confirmed), Opportunity (On Hold), Campaign, Task, and Account', () => {
  assert.equal(getNextRecommendedObjectStage('Lead', 'New Enquiry'), 'Counselling In Progress');
  assert.equal(getNextRecommendedObjectStage('Lead', 'Counselling In Progress'), 'Demo Confirmed');
  assert.equal(getNextRecommendedObjectStage('Lead', 'Demo Confirmed'), 'Converted');
  assert.equal(getNextRecommendedObjectStage('Lead', 'Converted'), null);

  assert.equal(getNextRecommendedObjectStage('Opportunity', 'Joined Demo'), 'Fee Quote Shared');
  assert.equal(getNextRecommendedObjectStage('Opportunity', 'Fee Quote Shared'), 'Fee Negotiation / EMI Review');
  assert.equal(getNextRecommendedObjectStage('Opportunity', 'Fee Negotiation / EMI Review'), 'Closed Won');
  assert.equal(getNextRecommendedObjectStage('Opportunity', 'On Hold / Next Batch'), 'Fee Negotiation / EMI Review');
  assert.equal(getNextRecommendedObjectStage('Opportunity', 'Closed Won'), null);

  assert.equal(getNextRecommendedObjectStage('Campaign', 'Planned'), 'In Progress');
  assert.equal(getNextRecommendedObjectStage('Campaign', 'In Progress'), 'Completed');
  assert.equal(getNextRecommendedObjectStage('Campaign', 'Completed'), null);

  assert.equal(getNextRecommendedObjectStage('Task', 'Not Started'), 'In Progress');
  assert.equal(getNextRecommendedObjectStage('Task', 'In Progress'), 'Completed');
  assert.equal(getNextRecommendedObjectStage('Task', 'Completed'), null);

  assert.equal(getNextRecommendedObjectStage('Account', 'Prospect'), 'Customer - Direct');
});

test('getObjectStageSpec and getOpportunityStageDefaultNextStep provide stage guidance and automated next steps', () => {
  const oppQuote = getObjectStageSpec('Opportunity', 'Fee Quote Shared');
  assert.ok(oppQuote);
  assert.equal(oppQuote.stepOrder, 2);
  assert.equal(
    getOpportunityStageDefaultNextStep('Fee Quote Shared'),
    'Finalize Scholarship / EMI & Seat Reservation'
  );
  assert.equal(
    getOpportunityStageDefaultNextStep('On Hold / Next Batch'),
    'Follow up for next batch intake & clear enrollment blocker'
  );
});

test('generateWorkflowDocumentationMarkdown exports platform architecture, RBAC, queues, Firestore, and all 8 object workflows', () => {
  const md = generateWorkflowDocumentationMarkdown();
  assert.ok(md.includes('## Part A — End-to-End Lifecycle'));
  assert.ok(md.includes('## Part B — 4-Role Access Control (RBAC) Matrix'));
  assert.ok(md.includes('Sales Executive'));
  assert.ok(md.includes('Vikram Malhotra'));
  assert.ok(md.includes('## Part C — Dynamic Allocation Queues'));
  assert.ok(md.includes('Analytics & Tech Social Queue'));
  assert.ok(md.includes('## Part D — Cloud Firestore Persistence'));
  assert.ok(md.includes('crm_allocation_queues'));
  assert.ok(md.includes('### 1. Lead (Lead) Workflow'));
  assert.ok(md.includes('Demo Confirmed'));
  assert.ok(md.includes('### 2. Opportunity (Opportunity) Workflow'));
  assert.ok(md.includes('### 5. Campaign (Campaign) Workflow'));
  assert.ok(md.includes('### 8. Task (Task) Workflow'));
  assert.ok(md.includes('## Part F — External Third-Party Integration Boundaries'));
});

test('generateWorkflowDocumentationWordDoc produces valid Word HTML document containing RBAC, queues, Firestore, and all 8 object tables', () => {
  const doc = generateWorkflowDocumentationWordDoc();
  assert.ok(doc.includes('xmlns:w="urn:schemas-microsoft-com:office:word"'));
  assert.ok(doc.includes('Part A — End-to-End Lifecycle'));
  assert.ok(doc.includes('Part B — 4-Role Access Control (RBAC) Matrix'));
  assert.ok(doc.includes('Part C — Dynamic Allocation Queues'));
  assert.ok(doc.includes('Part D — Cloud Firestore Persistence'));
  assert.ok(doc.includes('1. Lead (Lead) Workflow'));
  assert.ok(doc.includes('Demo Confirmed'));
  assert.ok(doc.includes('2. Opportunity (Opportunity) Workflow'));
  assert.ok(doc.includes('8. Task (Task) Workflow'));
  assert.ok(doc.includes('Part F — External Third-Party Integration Boundaries'));
});


