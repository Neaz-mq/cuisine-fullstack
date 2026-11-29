// scripts/create-demo-accounts.mjs
// Creates (or resets) the demo logins for client testing.
// Safe to run again: it updates existing demo accounts instead of duplicating.
//
// Run from the project root:
//   node --env-file=.env scripts/create-demo-accounts.mjs

import pg from "pg";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";

const DEMO_PASSWORD = "Demo@12345"; // change this if you like
const DOMAIN = "demo.cuisinefood.app";

const ACCOUNTS = [
  { local: "owner", name: "Demo Owner", role: "OWNER", dept: "Management" },
  { local: "manager", name: "Demo Manager", role: "MANAGER", dept: "Management" },
  { local: "kitchen", name: "Demo Kitchen", role: "KITCHEN", dept: "Kitchen" },
  { local: "rider", name: "Demo Rider", role: "DELIVERY", dept: "Delivery" },
];

const cuid = () => "c" + randomBytes(12).toString("hex");

const url = process.env.DIRECT_URL;
if (!url) {
  console.error("DIRECT_URL is missing. Run with: node --env-file=.env scripts/create-demo-accounts.mjs");
  process.exit(1);
}

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();

try {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

  for (const a of ACCOUNTS) {
    const email = `${a.local}@${DOMAIN}`;

    const { rows } = await client.query(
      `INSERT INTO "User" (id, email, name, password, role, "twoFactorEnabled", "updatedAt")
       VALUES ($1, $2, $3, $4, $5::"Role", false, now())
       ON CONFLICT (email) DO UPDATE
         SET name = EXCLUDED.name,
             password = EXCLUDED.password,
             role = EXCLUDED.role,
             "twoFactorEnabled" = false,
             "updatedAt" = now()
       RETURNING id`,
      [cuid(), email, a.name, hash, a.role],
    );
    const userId = rows[0].id;

    await client.query(
      `INSERT INTO "StaffProfile" (id, "userId", "employeeId", department, "isActive", "updatedAt")
       VALUES ($1, $2, $3, $4, true, now())
       ON CONFLICT ("userId") DO UPDATE
         SET "isActive" = true, "updatedAt" = now()`,
      [cuid(), userId, `DEMO-${a.local.toUpperCase()}`, a.dept],
    );

    console.log(`OK  ${email}  (${a.role})`);
  }

  console.log(`\nPassword for all demo accounts: ${DEMO_PASSWORD}`);
} finally {
  await client.end();
}