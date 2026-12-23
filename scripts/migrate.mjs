import { neon, Pool } from '@neondatabase/serverless';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error('ERROR: DATABASE_URL is not set.');
  process.exit(1);
}

const pool = new Pool({ connectionString: databaseUrl });
const sql = neon(databaseUrl);

async function runMigrationFile(fileName) {
  const filePath = path.join(projectRoot, 'neon', 'migrations', fileName);
  console.log(`\n--- Running migration: ${fileName} ---`);
  const content = fs.readFileSync(filePath, 'utf8');

  const client = await pool.connect();
  try {
    await client.query(content);
    console.log(`[SUCCESS] Migration ${fileName} applied completely.`);
  } finally {
    client.release();
  }
}

async function verifyTables() {
  console.log('\n--- Verifying Tables in Database ---');
  const tables = await sql`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    ORDER BY table_name;
  `;
  console.log('Tables in public schema:');
  console.table(tables);

  const stores = await sql`SELECT id, name, business_type, address, phone FROM public.stores;`;
  console.log('\nStores:');
  console.table(stores);

  const users = await sql`SELECT id, email, full_name, role FROM public.users;`;
  console.log('\nUsers:');
  console.table(users);
}

async function main() {
  try {
    console.log('Connecting to Neon PostgreSQL...');
    await runMigrationFile('01_initial_schema.sql');
    await runMigrationFile('02_client_branding.sql');
    await runMigrationFile('03_pos_and_credit_book.sql');
    await runMigrationFile('04_force_rls_security.sql');
    await runMigrationFile('05_rate_limiting.sql');
    await runMigrationFile('06_service_business_support.sql');
    await runMigrationFile('07_hybrid_and_custom_business_type.sql');
    await runMigrationFile('08_superadmin_role.sql');
    await runMigrationFile('09_paystack_subscriptions.sql');
    await runMigrationFile('10_force_rls_subscriptions.sql');
    await runMigrationFile('11_update_trial_to_7_days.sql');
    await runMigrationFile('12_add_barcode_support.sql');
    await verifyTables();
    console.log('\n All migrations applied successfully!');
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
