import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile, mkdir, open, rename, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(await readFile(path.join(root, "deploy-media/manifest.json"), "utf8"));
const sha256 = content => createHash("sha256").update(content).digest("hex");

function projectPath(relative) {
  assert(typeof relative === "string" && relative && !path.isAbsolute(relative), "Expected a project-relative media path");
  const absolute = path.resolve(root, relative);
  assert(absolute.startsWith(root), `Media path escapes the project: ${relative}`);
  return absolute;
}

function verifyBytes(content, expected, label) {
  assert.equal(content.length, expected.bytes, `${label}: byte count mismatch`);
  assert.equal(sha256(content), expected.sha256, `${label}: SHA-256 mismatch`);
}

async function existingTargetIsValid(file, target) {
  let content;
  try {
    content = await readFile(target);
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
  // Refuse to overwrite an existing modified or corrupt video.
  verifyBytes(content, file, file.target);
  return true;
}

assert.equal(manifest.schemaVersion, 1, "Unsupported media storage manifest version");
assert(Array.isArray(manifest.files), "Missing media storage entries");
for (const file of manifest.files) {
  assert(file.target.startsWith("site/media/"), "Restored videos must be under site/media/");
  assert(Number.isSafeInteger(file.bytes) && file.bytes > 0, "Invalid video size");
  assert(/^[a-f0-9]{64}$/.test(file.sha256), "Invalid video digest");
  assert(Array.isArray(file.parts) && file.parts.length > 0, "Missing media parts");
  assert.equal(file.parts.reduce((total, part) => total + part.bytes, 0), file.bytes, "Parts do not add up to the original video size");
  const target = projectPath(file.target);
  if (await existingTargetIsValid(file, target)) {
    console.log(`Verified existing media: ${file.target} (${file.bytes} bytes).`);
    continue;
  }

  await mkdir(path.dirname(target), { recursive: true });
  const temporary = path.join(path.dirname(target), `.${path.basename(target)}.${randomUUID()}.tmp`);
  let handle;
  try {
    handle = await open(temporary, "wx");
    const combined = createHash("sha256");
    let total = 0;
    for (const part of file.parts) {
      assert(part.path.startsWith("deploy-media/"), "Media parts must be under deploy-media/");
      assert(Number.isSafeInteger(part.bytes) && part.bytes > 0 && part.bytes <= 10_000_000, "Invalid media part size");
      assert(/^[a-f0-9]{64}$/.test(part.sha256), "Invalid media part digest");
      const content = await readFile(projectPath(part.path));
      verifyBytes(content, part, part.path);
      combined.update(content);
      total += content.length;
      await handle.writeFile(content);
    }
    assert.equal(total, file.bytes, `${file.target}: combined byte count mismatch`);
    assert.equal(combined.digest("hex"), file.sha256, `${file.target}: combined SHA-256 mismatch`);
    await handle.sync();
    await handle.close();
    handle = undefined;
    // Another build may have completed while this file was being assembled.
    // Verify that result rather than replacing it.
    if (await existingTargetIsValid(file, target)) {
      console.log(`Verified concurrently restored media: ${file.target}.`);
    } else {
      await rename(temporary, target);
      console.log(`Restored unchanged V14 media: ${file.target} (${file.bytes} bytes).`);
    }
  } finally {
    if (handle) await handle.close();
    await rm(temporary, { force: true });
  }
}
