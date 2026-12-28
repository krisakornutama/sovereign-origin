// SEC-059: POST /api/infrastructure/detections accepts a caller-supplied
// image_path that the vision worker later opens with fs.readFileSync(path.resolve(...)).
// Without confinement a member with /infrastructure can point the worker at any
// server file (e.g. .env / /dev/zero -> OOM). Paths must stay inside the
// configured snapshot root, be regular image files, and be size-capped.
import './setup-env';
import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  isAllowedDetectionImagePath,
  toDataUri,
  visionSnapshotRoot,
  MAX_VISION_SNAPSHOT_BYTES,
} from '../src/services/vision-rule.service';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sovereign-vision-sec-'));
const snapshotRoot = path.join(tmpRoot, 'snapshots');
const outsideDir = path.join(tmpRoot, 'outside');
fs.mkdirSync(snapshotRoot, { recursive: true });
fs.mkdirSync(outsideDir, { recursive: true });
const goodImage = path.join(snapshotRoot, 'person-1.jpg');
fs.writeFileSync(goodImage, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
const insideText = path.join(snapshotRoot, 'secret.txt');
fs.writeFileSync(insideText, 'not an image');
const outsideImage = path.join(outsideDir, 'escape.jpg');
fs.writeFileSync(outsideImage, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
const hugeImage = path.join(snapshotRoot, 'huge.jpg');
fs.writeFileSync(hugeImage, Buffer.alloc(MAX_VISION_SNAPSHOT_BYTES + 1, 1));
process.env.VISION_SNAPSHOT_DIR = snapshotRoot;

after(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe('SEC-059 vision snapshot path confinement', () => {
  test('snapshot root honours VISION_SNAPSHOT_DIR override', () => {
    assert.equal(path.resolve(visionSnapshotRoot()), path.resolve(snapshotRoot));
  });

  test('allows a real image inside the snapshot root', () => {
    assert.equal(isAllowedDetectionImagePath(goodImage), true);
    assert.equal(isAllowedDetectionImagePath(goodImage.split(path.sep).join('/')), true);
  });

  test('rejects traversal and absolute paths outside the snapshot root', () => {
    for (const bad of [
      path.join(snapshotRoot, '..', 'outside', 'escape.jpg'),
      outsideImage,
      '/etc/passwd',
      path.join(snapshotRoot, '..', '..', '..', 'Windows', 'win.ini'),
      path.join(snapshotRoot, 'sub', '..', '..', 'outside', 'escape.jpg'),
      '',
    ]) {
      assert.equal(isAllowedDetectionImagePath(bad), false, `${JSON.stringify(bad)} must be rejected`);
    }
  });

  test('rejects non-image and oversized files inside the snapshot root', () => {
    assert.equal(isAllowedDetectionImagePath(insideText), false);
    assert.equal(isAllowedDetectionImagePath(hugeImage), false);
  });

  test('toDataUri refuses files outside root / non-images / oversized files, converts a valid image', () => {
    assert.equal(toDataUri(outsideImage), null);
    assert.equal(toDataUri(path.join(snapshotRoot, '..', 'outside', 'escape.jpg')), null);
    assert.equal(toDataUri(insideText), null);
    assert.equal(toDataUri(hugeImage), null);
    const uri = toDataUri(goodImage);
    assert.ok(uri && uri.startsWith('data:image/jpeg;base64,'), 'valid snapshot image must still be read');
  });

  test('existing data:image and http(s) inputs keep working', () => {
    assert.equal(toDataUri('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
    assert.equal(toDataUri('https://camera.local/snap.jpg'), 'https://camera.local/snap.jpg');
  });
});
