import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesPath = path.resolve(process.cwd(), 'firestore.rules');

const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));
const rulesText = fs.readFileSync(rulesPath, 'utf8');

describe('Firestore Security Rules & Blueprint Invariants (Phase 0 / Phase 5)', () => {
  it('enforces rules_version 2 and global default-deny safety net', () => {
    assert.match(rulesText, /rules_version\s*=\s*'2';/);
    assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  });

  it('covers every single collection declared in firebase-blueprint.json', () => {
    const collectionPaths = Object.keys(blueprint.firestore);
    assert.equal(collectionPaths.length, 27);
    for (const colPath of collectionPaths) {
      const colName = colPath.split('/')[1];
      assert.ok(
        rulesText.includes(`match /${colName}/{docId}`) || rulesText.includes(`match /${colName}/{uid}`),
        `Missing security rule match block for collection /${colName}`
      );
    }
  });

  it('requires verified email for all CRM access and bootstrapped admin check', () => {
    assert.match(rulesText, /request\.auth\.token\.email == 'suriraja@gmail\.com'/);
    assert.match(rulesText, /suriraja2@gmail\.com/);
    assert.doesNotMatch(rulesText, /allow\s+(read|list|write|create|update|delete):\s*if\s+true;/);
    assert.doesNotMatch(rulesText, /allow\s+list:\s*if\s+isSignedIn\(\);/);
  });

  it('enforces immutable envelope fields and server timestamp integrity', () => {
    assert.match(rulesText, /data\.firebaseOwnerUid == request\.auth\.uid/);
    assert.match(rulesText, /data\.createdAt is timestamp/);
    assert.match(rulesText, /data\.updatedAt is timestamp/);
    assert.match(rulesText, /data\.firebaseOwnerUid == existing\(\)\.firebaseOwnerUid/);
    assert.match(rulesText, /data\.createdAt == existing\(\)\.createdAt/);
  });

  it('enforces terminal state locking on Leads, Opportunities, Campaigns, and Referrals', () => {
    assert.match(rulesText, /existing\(\)\.Status != 'Converted'/);
    assert.match(rulesText, /existing\(\)\.StageName != 'Closed Won'/);
    assert.match(rulesText, /existing\(\)\.Status != 'Completed'/);
    assert.match(rulesText, /existing\(\)\.Status__c != 'Paid'/);
  });

  it('guards array lengths and prevents unbounded list injection', () => {
    assert.match(rulesText, /PermissionSetIds\.size\(\) <= 50/);
    assert.match(rulesText, /members\.size\(\) <= 50/);
  });

  it('enforces the 4-stage SV Professionals Opportunity StageName allowlist in both blueprint and rules', () => {
    const expectedStages = ['Joined Demo', 'Fee Quote & EMI', 'Closed Won', 'Closed Lost'];
    assert.deepEqual(blueprint.entities.Opportunity.properties.StageName.enum, expectedStages);
    assert.match(
      rulesText,
      /data\.StageName in \['Joined Demo', 'Fee Quote & EMI', 'Closed Won', 'Closed Lost'\]/
    );
  });
});
