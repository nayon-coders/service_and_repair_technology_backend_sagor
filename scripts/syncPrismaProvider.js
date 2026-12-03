const fs = require('fs');
const path = require('path');

const schemaPath = path.resolve(__dirname, '../prisma/schema.prisma');
const dbUrl = (process.env.DATABASE_URL || '').trim().toLowerCase();

if (!dbUrl) {
  console.log('ℹ️ DATABASE_URL not set; keeping current Prisma provider.');
  process.exit(0);
}

let targetProvider = null;
if (dbUrl.startsWith('postgres://') || dbUrl.startsWith('postgresql://') || dbUrl.startsWith('prisma+postgres://')) {
  targetProvider = 'postgresql';
} else if (dbUrl.startsWith('mysql://')) {
  targetProvider = 'mysql';
}

if (!targetProvider) {
  console.log('ℹ️ Unrecognized DATABASE_URL protocol; keeping current Prisma provider.');
  process.exit(0);
}

const current = fs.readFileSync(schemaPath, 'utf8');
const updated = current.replace(
  /provider\s*=\s*"(mysql|postgresql)"/,
  `provider = "${targetProvider}"`
);

if (updated !== current) {
  fs.writeFileSync(schemaPath, updated, 'utf8');
  console.log(`✅ Switched Prisma datasource provider to "${targetProvider}" to match DATABASE_URL.`);
} else {
  console.log(`✅ Prisma datasource provider already matches "${targetProvider}".`);
}
