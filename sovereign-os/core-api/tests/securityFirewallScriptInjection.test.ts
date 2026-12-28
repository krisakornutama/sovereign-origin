// SEC-059: firewall rule fields are rendered into a downloadable .bat that an
// admin runs elevated. Rule fields must never be able to break out into new
// batch commands (stored command injection NODE_ADMIN -> host admin).
import './setup-env';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHostScript,
  isValidFirewallRemoteIp,
  isValidFirewallPort,
  type FirewallRule,
} from '../src/services/firewall-engine.service';

function baseRule(over: Partial<FirewallRule> = {}): FirewallRule {
  return {
    id: 'r1',
    name: 'block-bad',
    action: 'DENY',
    direction: 'IN',
    protocol: 'TCP',
    remote_ip: '10.12.55.5',
    remote_port: null,
    local_port: null,
    priority: 1,
    ...over,
  };
}

describe('SEC-059 firewall host script injection', () => {
  test('newline in remote_ip cannot inject a command line into the .bat', () => {
    const script = buildHostScript(
      [baseRule({ remote_ip: '10.0.0.1\r\nnet user evil P@ssw0rd /add' })],
      'DENY',
    );
    assert.ok(!script.includes('net user evil'), 'injected command must not appear in script');
  });

  test('newline in description cannot escape the REM comment line', () => {
    const script = buildHostScript(
      [baseRule({ description: 'legit\r\necho PWNED_MARKER' })],
      'DENY',
    );
    assert.ok(!script.includes('\r\necho PWNED_MARKER'), 'newline must not break out of REM comment');
    assert.ok(!script.split('\r\n').some((l) => l.trim().toLowerCase() === 'echo pwned_marker'),
      'injected text must stay inside the REM line, not become its own batch command');
  });

  test('newline in remote_port / local_port cannot inject a command line', () => {
    const script = buildHostScript(
      [baseRule({ remote_port: '443\r\ncalc.exe', local_port: '80\nwhoami' })],
      'DENY',
    );
    assert.ok(!script.includes('calc.exe'));
    assert.ok(!script.includes('whoami'));
  });

  test('a valid rule still renders its netsh line and comment', () => {
    const script = buildHostScript(
      [baseRule({ remote_ip: '192.168.1.0/24', remote_port: '443', description: 'allow lan https' })],
      'DENY',
    );
    assert.ok(script.includes('netsh advfirewall firewall add rule'));
    assert.ok(script.includes('remoteip=192.168.1.0/24'));
    assert.ok(script.includes('remoteport=443'));
    assert.ok(script.includes('allow lan https'));
  });

  test('validators accept real IP/CIDR/port values and reject metacharacters/newlines', () => {
    for (const ok of ['10.12.55.5', '192.168.1.0/24', '10.0.0.1-10.0.0.9', '10.0.0.1,10.0.0.2', '::1', 'fe80::1']) {
      assert.equal(isValidFirewallRemoteIp(ok), true, `${ok} should be accepted`);
    }
    for (const bad of ['10.0.0.1\r\ncalc', '10.0.0.1 & calc', '1.2.3.4 | whoami', '10.0.0.1;x', '"quoted"', '']) {
      assert.equal(isValidFirewallRemoteIp(bad), false, `${JSON.stringify(bad)} should be rejected`);
    }
    for (const ok of ['443', '80,443', '8000-8100', '1-65535']) {
      assert.equal(isValidFirewallPort(ok), true, `${ok} should be accepted`);
    }
    for (const bad of ['443\r\ncalc', '80 & calc', '80|calc', 'abc', '']) {
      assert.equal(isValidFirewallPort(bad), false, `${JSON.stringify(bad)} should be rejected`);
    }
  });
});
