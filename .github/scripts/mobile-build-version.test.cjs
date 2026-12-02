const assert = require("node:assert/strict");
const { test } = require("node:test");

const { mobileBuildVersion } = require("./mobile-build-version.cjs");

test("a stable version is the iOS version as is", () => {
  const now = Date.UTC(2026, 11, 2, 9, 30);
  assert.deepEqual(mobileBuildVersion("0.0.42", now), {
    version: "0.0.42",
    marketingVersion: "0.0.42",
    buildNumber: "482970",
  });
});

test("a nightly keeps its full version for Android and its base version for iOS", () => {
  const result = mobileBuildVersion("0.0.42-nightly.20261202.781", Date.UTC(2026, 11, 2));
  assert.equal(result.version, "0.0.42-nightly.20261202.781");
  assert.equal(result.marketingVersion, "0.0.42");
});

test("later builds get larger build numbers", () => {
  const first = Number(mobileBuildVersion("1.0.0", Date.UTC(2026, 11, 2, 9, 30)).buildNumber);
  const next = Number(mobileBuildVersion("1.0.0", Date.UTC(2026, 11, 2, 9, 31)).buildNumber);
  assert.ok(next > first);
  assert.ok(Number(mobileBuildVersion("1.0.0", Date.UTC(6000, 0, 1)).buildNumber) < 2_100_000_000);
});

test("versions iOS cannot express are refused", () => {
  for (const version of ["", "1.2", "v1.2.3", "1.2.x"]) {
    assert.throws(() => mobileBuildVersion(version, Date.UTC(2026, 11, 2)), /Invalid/);
  }
});
