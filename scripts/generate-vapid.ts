import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { generateVAPIDKeys } from "web-push";

const writeToEnv = process.argv.includes("--write");
const keys = generateVAPIDKeys();
const cronSecret = crypto.randomBytes(24).toString("hex");
const defaultSubject = "mailto:alerts@fortnite-shop-watch.local";

const envPath = path.join(process.cwd(), ".env.local");

function upsertEnvValue(content: string, key: string, value: string): string {
  const re = new RegExp(`^${key}=.*$`, "m");
  if (re.test(content)) {
    return content.replace(re, `${key}=${value}`);
  }
  const sep = content.length > 0 && !content.endsWith("\n") ? "\n" : "";
  return `${content}${sep}${key}=${value}\n`;
}

if (writeToEnv) {
  let content = fs.existsSync(envPath)
    ? fs.readFileSync(envPath, "utf8")
    : "";

  content = upsertEnvValue(content, "NEXT_PUBLIC_VAPID_PUBLIC_KEY", keys.publicKey);
  content = upsertEnvValue(content, "VAPID_PRIVATE_KEY", keys.privateKey);
  if (!/^VAPID_SUBJECT=.+$/m.test(content)) {
    content = upsertEnvValue(content, "VAPID_SUBJECT", defaultSubject);
  }
  if (!/^CRON_SECRET=.+$/m.test(content)) {
    content = upsertEnvValue(content, "CRON_SECRET", cronSecret);
  }

  fs.writeFileSync(envPath, content, "utf8");
  console.log(`Updated ${envPath} with VAPID keys and CRON_SECRET (if missing).`);
} else {
  console.log("# Add these to .env.local (or re-run with --write):");
  console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${keys.publicKey}`);
  console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
  console.log(`VAPID_SUBJECT=${defaultSubject}`);
  console.log(`CRON_SECRET=${cronSecret}`);
}
