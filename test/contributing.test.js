const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert');

test('CONTRIBUTING.md exists and has required sections', () => {
  const filePath = path.join(process.cwd(), 'CONTRIBUTING.md');
  assert.ok(fs.existsSync(filePath), 'CONTRIBUTING.md should exist');

  const content = fs.readFileSync(filePath, 'utf8');
  const requiredSections = [
    'Prerequisites',
    'Local Setup',
    'Running Locally',
    'Running Tests',
    'Data Model Organization',
    'Contribution Flow',
    'Good First Contributions',
    'Reporting Bugs',
    'Payouts and Bounties'
  ];

  requiredSections.forEach(section => {
    assert.ok(content.includes(section), `CONTRIBUTING.md should contain section: ${section}`);
  });
});