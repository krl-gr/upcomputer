const fs = require("node:fs");

// Build numbers count minutes since this instant, so every build, rerun and
// platform gets a larger one without a stored counter. Android caps
// versionCode at 2100000000, which this reaches in about 4000 years.
const BUILD_NUMBER_EPOCH_MS = Date.UTC(2026, 0, 1);

function mobileBuildVersion(version, now = Date.now()) {
  const match = /^(\d+\.\d+\.\d+)(?:[-.][0-9A-Za-z.-]+)?$/.exec(version);
  if (!match) throw new Error(`Invalid release version: '${version}'.`);
  const buildNumber = Math.floor((now - BUILD_NUMBER_EPOCH_MS) / 60_000);
  if (buildNumber < 1) throw new Error("The clock is before the build number epoch.");
  // iOS accepts only three integers; Android shows the full version.
  return { version, marketingVersion: match[1], buildNumber: String(buildNumber) };
}

if (require.main === module) {
  const version =
    process.argv[2] || JSON.parse(fs.readFileSync("apps/desktop/package.json", "utf8")).version;
  const result = mobileBuildVersion(version);
  const lines = [
    `version=${result.version}`,
    `marketing_version=${result.marketingVersion}`,
    `build_number=${result.buildNumber}`,
  ];
  if (process.env.GITHUB_OUTPUT)
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join("\n")}\n`);
  console.log(lines.join("\n"));
}

module.exports = { mobileBuildVersion };
