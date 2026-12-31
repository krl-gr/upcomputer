// App Store Connect API steps of mobile-ios-testflight.yml: `check`, `certificate` and `profiles`.
// Reads ASC_KEY_ID, ASC_ISSUER_ID and ASC_KEY_PATH (the .p8 file); prints no secrets.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const API = "https://api.appstoreconnect.apple.com/v1";
// The app, its share extension and its widget (apps/mobile/app.config.ts).
const TARGET_SUFFIXES = ["", ".sharing", ".widgets"];
const PROFILE_PREFIX = "UpComputer CI";

function token() {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "ES256", kid: process.env.ASC_KEY_ID, typ: "JWT" })}.${encode({
    iss: process.env.ASC_ISSUER_ID,
    iat: now,
    exp: now + 15 * 60,
    aud: "appstoreconnect-v1",
  })}`;
  const signature = crypto.sign("sha256", Buffer.from(unsigned), {
    key: fs.readFileSync(process.env.ASC_KEY_PATH, "utf8"),
    dsaEncoding: "ieee-p1363",
  });
  return `${unsigned}.${signature.toString("base64url")}`;
}

class ApiError extends Error {
  constructor(method, route, status, body) {
    const detail = body?.errors?.map((error) => error.detail ?? error.title).join("; ");
    super(`${method} ${route} returned ${status}${detail ? `: ${detail}` : ""}`);
    this.status = status;
  }
}

async function api(method, route, body) {
  const response = await fetch(`${API}${route}`, {
    method,
    headers: {
      authorization: `Bearer ${token()}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  const json = text ? JSON.parse(text) : undefined;
  if (!response.ok) throw new ApiError(method, route.split("?")[0], response.status, json);
  return json;
}

const query = (params) => new URLSearchParams(params).toString();

async function findBundleId(identifier) {
  const { data } = await api(
    "GET",
    `/bundleIds?${query({ "filter[identifier]": identifier, limit: "200" })}`,
  );
  return data.find((item) => item.attributes.identifier === identifier);
}

function output(name, value) {
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

function summary(lines) {
  const text = `${lines.join("\n")}\n`;
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  console.log(text);
}

// Signing needs the provisioning API and the three App IDs; upload also needs the app record.
async function check(bundleId) {
  const lines = ["### App Store Connect"];
  const missing = [];
  let canSign = true;
  try {
    await api("GET", `/certificates?${query({ limit: "1" })}`);
    lines.push("- API key can manage certificates and profiles");
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    canSign = false;
    missing.push(
      error.status === 401
        ? `The API key was refused (${error.message}). Check the key, its ID and the issuer ID.`
        : `The API key cannot manage certificates and profiles (${error.message}). It needs the Admin role.`,
    );
  }
  if (canSign) {
    for (const suffix of TARGET_SUFFIXES) {
      const identifier = `${bundleId}${suffix}`;
      const found = await findBundleId(identifier);
      if (!found) {
        canSign = false;
        missing.push(`App ID \`${identifier}\` is not registered.`);
        continue;
      }
      const { data } = await api("GET", `/bundleIds/${found.id}/bundleIdCapabilities`);
      const capabilities = new Set(data.map((item) => item.attributes.capabilityType));
      const needed =
        suffix === "" ? ["APP_GROUPS", "ASSOCIATED_DOMAINS", "PUSH_NOTIFICATIONS"] : ["APP_GROUPS"];
      const absent = needed.filter((capability) => !capabilities.has(capability));
      if (absent.length > 0) {
        canSign = false;
        missing.push(`App ID \`${identifier}\` lacks ${absent.join(" and ")}.`);
      } else {
        lines.push(`- App ID \`${identifier}\` with ${needed.join(", ")}`);
      }
    }
  }
  let canUpload = canSign;
  try {
    const { data } = await api("GET", `/apps?${query({ "filter[bundleId]": bundleId })}`);
    const app = data.find((item) => item.attributes.bundleId === bundleId);
    if (app) lines.push(`- App record "${app.attributes.name}" (${app.id})`);
    else {
      canUpload = false;
      missing.push(`No App Store Connect app uses \`${bundleId}\`.`);
    }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    canUpload = false;
    missing.push(`Could not read apps (${error.message}).`);
  }
  if (missing.length > 0) lines.push("", "**Missing:**", ...missing.map((line) => `- ${line}`));
  summary(lines);
  output("can_sign", String(canSign));
  output("can_upload", String(canUpload));
}

// Reuses the newest valid certificate of our private key, so runs do not pile up certificates.
async function certificate(keyPath, csrPath, outPath) {
  const ours = crypto
    .createPublicKey(fs.readFileSync(keyPath, "utf8"))
    .export({ type: "spki", format: "der" });
  const { data } = await api(
    "GET",
    `/certificates?${query({ "filter[certificateType]": "DISTRIBUTION", limit: "200" })}`,
  );
  const dayFromNow = Date.now() + 24 * 60 * 60 * 1000;
  const match = data
    .map((item) => ({
      id: item.id,
      der: Buffer.from(item.attributes.certificateContent, "base64"),
    }))
    .map((item) => ({ ...item, x509: new crypto.X509Certificate(item.der) }))
    .filter((item) => item.x509.publicKey.export({ type: "spki", format: "der" }).equals(ours))
    .filter((item) => Date.parse(item.x509.validTo) > dayFromNow)
    .toSorted((a, b) => Date.parse(b.x509.validTo) - Date.parse(a.x509.validTo))[0];
  let result = match;
  if (!result) {
    const created = await api("POST", "/certificates", {
      data: {
        type: "certificates",
        attributes: {
          certificateType: "DISTRIBUTION",
          csrContent: fs.readFileSync(csrPath, "utf8"),
        },
      },
    });
    result = {
      id: created.data.id,
      der: Buffer.from(created.data.attributes.certificateContent, "base64"),
    };
    console.error(`Created Apple Distribution certificate ${result.id}.`);
  } else {
    console.error(
      `Using Apple Distribution certificate ${result.id} (valid to ${result.x509.validTo}).`,
    );
  }
  fs.writeFileSync(outPath, result.der);
  console.log(result.id);
}

const plistString = (value) =>
  `<string>${value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</string>`;

// Profiles are recreated each run: one that predates a capability change is invalid.
async function profiles(bundleId, certificateId, teamId, directory) {
  fs.mkdirSync(directory, { recursive: true });
  const names = {};
  for (const suffix of TARGET_SUFFIXES) {
    const identifier = `${bundleId}${suffix}`;
    const found = await findBundleId(identifier);
    if (!found) throw new Error(`App ID ${identifier} is not registered.`);
    const name = `${PROFILE_PREFIX} ${identifier}`;
    const existing = await api("GET", `/profiles?${query({ "filter[name]": name, limit: "200" })}`);
    for (const profile of existing.data) await api("DELETE", `/profiles/${profile.id}`);
    const created = await api("POST", "/profiles", {
      data: {
        type: "profiles",
        attributes: { name, profileType: "IOS_APP_STORE" },
        relationships: {
          bundleId: { data: { type: "bundleIds", id: found.id } },
          certificates: { data: [{ type: "certificates", id: certificateId }] },
        },
      },
    });
    fs.writeFileSync(
      path.join(directory, `${identifier}.mobileprovision`),
      Buffer.from(created.data.attributes.profileContent, "base64"),
    );
    names[identifier] = name;
    console.log(`Created profile "${name}".`);
  }
  fs.writeFileSync(path.join(directory, "profiles.json"), JSON.stringify(names));
  fs.writeFileSync(
    path.join(directory, "ExportOptions.plist"),
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key>
  <string>app-store-connect</string>
  <key>destination</key>
  <string>export</string>
  <key>teamID</key>
  ${plistString(teamId)}
  <key>signingStyle</key>
  <string>manual</string>
  <key>signingCertificate</key>
  <string>Apple Distribution</string>
  <key>provisioningProfiles</key>
  <dict>
${Object.entries(names)
  .map(([identifier, name]) => `    <key>${identifier}</key>\n    ${plistString(name)}`)
  .join("\n")}
  </dict>
  <key>manageAppVersionAndBuildNumber</key>
  <false/>
  <key>uploadSymbols</key>
  <true/>
</dict>
</plist>
`,
  );
}

const commands = { check, certificate, profiles };

if (require.main === module) {
  const [command, ...args] = process.argv.slice(2);
  if (!commands[command]) {
    console.error(`Unknown command '${command}'. Use ${Object.keys(commands).join(", ")}.`);
    process.exit(2);
  }
  commands[command](...args).catch((error) => {
    console.error(`::error::${error.message}`);
    process.exit(1);
  });
}
