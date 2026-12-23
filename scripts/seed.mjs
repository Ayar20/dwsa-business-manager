import { neon } from '@neondatabase/serverless';
import { scrypt, randomBytes } from 'crypto';
import { promisify } from 'util';

const scryptAsync = promisify(scrypt);
const SCRYPT_KEYLEN = 64;

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  return `${salt}:${hash.toString('hex')}`;
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('ERROR: DATABASE_URL is not set.');
  process.exit(1);
}

const sql = neon(databaseUrl);

async function seed() {
  console.log('Seeding Neon DB...');

  // 1. Seed Store
  const storeId = '00000000-0000-0000-0000-000000000001';
  await sql`
    INSERT INTO public.stores (id, name, business_type, currency, address, phone, email, logo_url)
    VALUES (
      ${storeId},
      'Mama Chidinma Provisions',
      'provision',
      'NGN',
      'Plot 12 Commercial Avenue, Yaba, Lagos, Nigeria',
      '+234 802 345 6789',
      'chidinma@store.com',
      '/logo.png'
    )
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      address = EXCLUDED.address,
      phone = EXCLUDED.phone,
      email = EXCLUDED.email,
      logo_url = EXCLUDED.logo_url;
  `;
  console.log('[OK] Store seeded.');

  // 2. Seed Owner User with password: 'password123'
  const passwordHash = await hashPassword('password123');
  await sql`
    INSERT INTO public.users (id, store_id, email, password_hash, full_name, role)
    VALUES (
      '00000000-0000-0000-0000-000000000002',
      ${storeId},
      'chidinma@store.com',
      ${passwordHash},
      'Chidinma Okafor',
      'owner'
    )
    ON CONFLICT (email) DO UPDATE SET
      password_hash = EXCLUDED.password_hash,
      full_name = EXCLUDED.full_name;
  `;
  console.log('[OK] User seeded (chidinma@store.com / password123).');

  // 3. Seed Initial Inventory Products
  const products = [
    { name: 'Golden Penny Semovita 2kg', category: 'Food Staples', quantity: 35, unit_cost: 2100, unit_price: 2600 },
    { name: 'Peak Milk Powder Tin 400g', category: 'Beverages', quantity: 24, unit_cost: 3200, unit_price: 3900 },
    { name: 'Indomie Super Pack Carton (40 pcs)', category: 'Noodles & Pasta', quantity: 8, unit_cost: 9200, unit_price: 11000 },
    { name: 'Milo Choc Malt Tin 500g', category: 'Beverages', quantity: 18, unit_cost: 2800, unit_price: 3400 },
    { name: 'Devon King Vegetable Oil 5L', category: 'Cooking Oils', quantity: 4, unit_cost: 14500, unit_price: 17000 },
    { name: 'Dangote Sugar Refined 1kg', category: 'Food Staples', quantity: 50, unit_cost: 1200, unit_price: 1500 },
    { name: 'Sunlight Detergent Powder 900g', category: 'Household', quantity: 3, unit_cost: 1800, unit_price: 2200 },
    { name: 'Eva Table Water (12 x 75cl Pack)', category: 'Beverages', quantity: 20, unit_cost: 2400, unit_price: 3000 }
  ];

  for (const p of products) {
    await sql`
      INSERT INTO public.products (store_id, name, category, quantity, unit_cost, unit_price)
      VALUES (${storeId}, ${p.name}, ${p.category}, ${p.quantity}, ${p.unit_cost}, ${p.unit_price})
      ON CONFLICT DO NOTHING;
    `;
  }
  console.log(`[OK] Seeded ${products.length} products.`);

  // 4. Seed Initial Transactions
  const transactions = [
    { type: 'income', amount: 35200, category: 'sales', description: 'Morning retail sales' },
    { type: 'income', amount: 54000, category: 'sales', description: 'Afternoon bulk grocery orders' },
    { type: 'expense', amount: 15000, category: 'utilities', description: 'Generator fuel (PMS 15L)' },
    { type: 'expense', amount: 5000, category: 'logistics', description: 'Shop goods delivery transport' }
  ];

  for (const t of transactions) {
    await sql`
      INSERT INTO public.transactions (store_id, type, amount, category, description)
      VALUES (${storeId}, ${t.type}, ${t.amount}, ${t.category}, ${t.description});
    `;
  }
  console.log(`[OK] Seeded ${transactions.length} initial transactions.`);

  // Verify
  const storeCount = await sql`SELECT count(*) FROM public.stores`;
  const productCount = await sql`SELECT count(*) FROM public.products`;
  const txCount = await sql`SELECT count(*) FROM public.transactions`;
  console.log(`\nFinal DB Counts: Stores: ${storeCount[0].count}, Products: ${productCount[0].count}, Transactions: ${txCount[0].count}`);
}

seed().catch(err => {
  console.error('Seed failed:', err);
  process.exit(1);
});
