/* eslint-disable no-console */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

// The seed runs standalone (no app config loaded), so mirror the pooled URL
// into DIRECT_URL here too — see src/config/env.js for the reasoning.
if (!process.env.DIRECT_URL && process.env.DATABASE_URL) {
  process.env.DIRECT_URL = process.env.DATABASE_URL;
}

/**
 * Seeding is a long bulk job — thousands of sequential writes. The runtime
 * connection string is tuned for the opposite case (serverless, one pooled
 * connection per invocation), and running the seed through it dies with
 * P2024 "Timed out fetching a new connection from the connection pool".
 *
 * So prefer the direct connection and give it room to breathe.
 */
function seedConnectionUrl() {
  const raw = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!raw) return undefined;

  try {
    const url = new URL(raw);
    url.searchParams.delete('pgbouncer');

    const limit = Number(url.searchParams.get('connection_limit'));
    if (!limit || limit < 5) url.searchParams.set('connection_limit', '5');

    url.searchParams.set('pool_timeout', '60');
    if (!url.searchParams.has('connect_timeout')) {
      url.searchParams.set('connect_timeout', '30');
    }
    return url.toString();
  } catch {
    return raw; // Unparseable — let Prisma report it.
  }
}

/**
 * Managed Postgres (Neon and friends) parks the compute when it goes quiet and
 * hangs up on connections it decides have been open long enough. Mid-seed that
 * surfaces as P1017 "Server has closed the connection" — the write never
 * landed, but nothing is wrong with it. Prisma opens a fresh connection on the
 * next attempt, so simply trying again works.
 *
 * The seed is not idempotent, so a drop here means starting the whole reset
 * over. Retrying the individual write is much cheaper.
 */
const RETRYABLE = new Set([
  'P1017', // server closed the connection
  'P1001', // can't reach the server (compute waking up)
  'P2024', // timed out waiting for a connection from the pool
]);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const retrying = new PrismaClient({
  datasources: { db: { url: seedConnectionUrl() } },
}).$extends({
  query: {
    async $allOperations({ args, query }) {
      let lastError;

      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          return await query(args);
        } catch (error) {
          if (!RETRYABLE.has(error?.code)) throw error;
          lastError = error;
          // Back off a little; a suspended compute needs a moment to wake.
          await wait(500 * 2 ** attempt);
          console.warn(`  … ${error.code}, retrying (${attempt + 1}/5)`);
        }
      }

      throw lastError;
    },
  },
});

const prisma = retrying;

/**
 * How many days of trading history to generate. Each day costs a handful of
 * round trips per branch, which is nothing locally but adds up against a
 * remote database — set SEED_DAYS=14 when seeding a cloud instance.
 */
const HISTORY_DAYS = Math.max(0, Number(process.env.SEED_DAYS ?? 60));

const OWNER_EMAIL = process.env.SEED_OWNER_EMAIL ?? 'owner@barber.local';
const OWNER_PASSWORD = process.env.SEED_OWNER_PASSWORD ?? 'Owner@1234';
const DEFAULT_PASSWORD = process.env.SEED_DEFAULT_PASSWORD ?? 'Pass@1234';

const BRANCHES = [
  {
    code: 'HELWAN', name: 'Helwan Branch', nameAr: 'فرع حلوان',
    city: 'Helwan', address: '22 Ragheb St, Helwan', addressAr: '٢٢ شارع راغب، حلوان',
    phone: '+20 100 111 2233',
  },
  {
    code: 'MAYO', name: 'Mayo Branch', nameAr: 'فرع مايو',
    city: 'Helwan', address: '7 Central St, Mayo', addressAr: '٧ الشارع المركزي، مايو',
    phone: '+20 100 444 5566',
  },
];

const CATEGORIES = [
  { name: 'Hair', nameAr: 'الشعر', sortOrder: 1 },
  { name: 'Beard', nameAr: 'اللحية', sortOrder: 2 },
  { name: 'Color', nameAr: 'الصبغة', sortOrder: 3 },
  { name: 'Care', nameAr: 'العناية', sortOrder: 4 },
];

const SERVICE_TEMPLATE = [
  { name: 'Classic Haircut', nameAr: 'قص شعر كلاسيك', price: 120, category: 'Hair' },
  { name: 'Fade Haircut', nameAr: 'قص فيد', price: 150, category: 'Hair' },
  { name: 'Kids Haircut', nameAr: 'قص أطفال', price: 80, category: 'Hair' },
  { name: 'Beard Trim', nameAr: 'تهذيب اللحية', price: 70, category: 'Beard' },
  { name: 'Royal Shave', nameAr: 'حلاقة ملكية', price: 130, category: 'Beard' },
  { name: 'Hair Color', nameAr: 'صبغة شعر', price: 300, category: 'Color' },
  { name: 'Highlights', nameAr: 'هاي لايت', price: 450, category: 'Color' },
  { name: 'Face Mask', nameAr: 'ماسك للوجه', price: 100, category: 'Care' },
  { name: 'Head Massage', nameAr: 'مساج للرأس', price: 90, category: 'Care' },
  { name: 'Hair Wash & Style', nameAr: 'غسيل وتصفيف', price: 60, category: 'Care' },
];

const STAFF_BY_BRANCH = {
  HELWAN: {
    cashier: {
      fullName: 'Nour Adel', fullNameAr: 'نور عادل',
      email: 'cashier.helwan@barber.local', phone: '+20 101 000 0003',
    },
    barbers: [
      { fullName: 'Mostafa Kamel', fullNameAr: 'مصطفى كامل', commission: 45 },
      { fullName: 'Youssef Ali', fullNameAr: 'يوسف علي', commission: 40 },
      { fullName: 'Karim Sabry', fullNameAr: 'كريم صبري', commission: 38 },
    ],
  },
  MAYO: {
    cashier: {
      fullName: 'Salma Ibrahim', fullNameAr: 'سلمى إبراهيم',
      email: 'cashier.mayo@barber.local', phone: '+20 102 000 0003',
    },
    barbers: [
      { fullName: 'Hassan Gamal', fullNameAr: 'حسن جمال', commission: 42 },
      { fullName: 'Tarek Nabil', fullNameAr: 'طارق نبيل', commission: 40 },
    ],
  },
};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

async function main() {
  console.log('\n=== Seeding Barber System ===\n');

  // Idempotency guard: if the owner exists we assume the DB is already seeded.
  const existingOwner = await prisma.user.findUnique({ where: { email: OWNER_EMAIL } });
  if (existingOwner) {
    console.log('Database already seeded — skipping.');
    console.log(`Owner login: ${OWNER_EMAIL} / ${OWNER_PASSWORD}\n`);
    return;
  }

  const ownerHash = await bcrypt.hash(OWNER_PASSWORD, 10);
  const defaultHash = await bcrypt.hash(DEFAULT_PASSWORD, 10);

  // ------------------------------------------------------------ owner
  const owner = await prisma.user.create({
    data: {
      email: OWNER_EMAIL,
      passwordHash: ownerHash,
      fullName: 'System Owner',
      fullNameAr: 'مالك النظام',
      phone: '+20 100 000 0000',
      role: 'OWNER',
      status: 'ACTIVE',
      language: 'ar',
      theme: 'dark',
    },
  });
  console.log(`✔ Owner created: ${owner.email}`);

  for (const branchData of BRANCHES) {
    const branch = await prisma.branch.create({ data: branchData });
    console.log(`\n── ${branch.name} (${branch.code})`);

    // ------------------------------------------------ categories + services
    const categoryMap = {};
    for (const cat of CATEGORIES) {
      const created = await prisma.serviceCategory.create({
        data: { ...cat, branchId: branch.id },
      });
      categoryMap[cat.name] = created.id;
    }

    const services = [];
    for (const tpl of SERVICE_TEMPLATE) {
      // Mayo prices run ~10% lower — makes the branch comparison report show
      // a real difference rather than two identical columns.
      const price = branch.code === 'MAYO' ? round2(tpl.price * 0.9) : tpl.price;
      services.push(
        await prisma.service.create({
          data: {
            branchId: branch.id,
            name: tpl.name,
            nameAr: tpl.nameAr,
            price,
            categoryId: categoryMap[tpl.category],
          },
        }),
      );
    }
    console.log(`  ✔ ${services.length} services`);

    const cfg = STAFF_BY_BRANCH[branch.code];

    // ------------------------------------------------------------ cashier
    await prisma.user.create({
      data: {
        ...cfg.cashier,
        passwordHash: defaultHash,
        role: 'CASHIER',
        status: 'ACTIVE',
        branchId: branch.id,
        language: 'ar',
      },
    });

    // ----------------------------------------- barbers (no login accounts)
    const barbers = [];
    for (const b of cfg.barbers) {
      const barber = await prisma.barber.create({
        data: {
          branchId: branch.id,
          fullName: b.fullName,
          fullNameAr: b.fullNameAr,
          phone: `+20 1${randInt(10, 55)} ${randInt(100, 999)} ${randInt(1000, 9999)}`,
          commissionPercent: b.commission,
          hiredAt: new Date(Date.now() - randInt(200, 1500) * 86_400_000),
          rateHistory: {
            create: [
              {
                percent: b.commission - 5,
                effectiveFrom: new Date(Date.now() - 180 * 86_400_000),
                effectiveTo: new Date(Date.now() - 60 * 86_400_000),
                changedByName: 'System Owner',
                note: 'Starting rate',
              },
              {
                percent: b.commission,
                effectiveFrom: new Date(Date.now() - 60 * 86_400_000),
                changedByName: 'System Owner',
                note: 'Performance raise',
              },
            ],
          },
        },
      });
      barbers.push({ ...barber, commission: b.commission });
    }
    console.log(`  ✔ ${barbers.length} barbers (with rate history) + 1 cashier`);

    // ------------------------------------------- days of trading history
    let invoiceSeq = 1;
    const year = new Date().getFullYear();

    for (let dayOffset = HISTORY_DAYS; dayOffset >= 0; dayOffset -= 1) {
      const day = new Date();
      day.setDate(day.getDate() - dayOffset);
      day.setHours(0, 0, 0, 0);

      if (day.getDay() === 5) continue; // Friday closed

      const isWeekend = [4, 6].includes(day.getDay());
      const sales = isWeekend ? randInt(6, 11) : randInt(3, 7);

      for (let i = 0; i < sales; i += 1) {
        const barber = pick(barbers);
        const chosen = [...services].sort(() => Math.random() - 0.5).slice(0, randInt(1, 3));

        const paidAt = new Date(day);
        paidAt.setHours(randInt(11, 21), pick([0, 15, 30, 45]), 0, 0);

        let subtotal = 0;
        let commissionTotal = 0;

        const items = chosen.map((s) => {
          const lineTotal = round2(Number(s.price));
          const commissionAmount = round2((lineTotal * barber.commission) / 100);
          subtotal = round2(subtotal + lineTotal);
          commissionTotal = round2(commissionTotal + commissionAmount);
          return {
            serviceId: s.id,
            barberId: barber.id,
            name: s.name,
            nameAr: s.nameAr,
            unitPrice: s.price,
            quantity: 1,
            lineTotal,
            commissionPercent: barber.commission,
            commissionAmount,
          };
        });


        await prisma.invoice.create({
          data: {
            branchId: branch.id,
            invoiceNumber: `${branch.code}-${year}-${String(invoiceSeq++).padStart(4, '0')}`,
            barberId: barber.id,
            subtotal,
            total: subtotal,
            commissionTotal,
            shopTotal: round2(subtotal - commissionTotal),
            paymentMethod: pick(['CASH', 'CASH', 'CARD', 'WALLET']),
            status: 'PAID',
            paidAt,
            createdById: owner.id,
            items: { create: items },
          },
        });
      }
    }
    console.log(`  ✔ ${invoiceSeq - 1} invoices across ${HISTORY_DAYS} days`);

    // ------- expenses
    await prisma.expense.createMany({
      data: [
        ['Monthly rent', 'إيجار الشهر', 'RENT', 15000],
        ['Electricity bill', 'فاتورة الكهرباء', 'UTILITIES', 2200],
        ['Hair products restock', 'شراء مستلزمات', 'SUPPLIES', 4800],
        ['Equipment maintenance', 'صيانة المعدات', 'MAINTENANCE', 1200],
      ].map(([title, titleAr, category, amount]) => ({
        branchId: branch.id,
        title,
        titleAr,
        category,
        amount,
        createdById: owner.id,
        spentAt: new Date(Date.now() - randInt(1, 25) * 86_400_000),
      })),
    });
    console.log('  ✔ expenses');

    // One waiting request per branch, so the approval screen isn't empty.
    await prisma.user.create({
      data: {
        email: `applicant.${branch.code.toLowerCase()}@barber.local`,
        passwordHash: defaultHash,
        fullName: `Applicant (${branch.code})`,
        fullNameAr: 'متقدم للوظيفة',
        phone: '+20 115 000 1111',
        requestNote: 'خبرة سنتين في الكاشير',
        role: 'CASHIER',
        status: 'PENDING',
        branchId: branch.id,
      },
    });
    console.log('  ✔ 1 pending cashier request');

    // A fortnight of attendance so the screen opens with something in it.
    const attendance = [];
    for (let back = Math.min(HISTORY_DAYS, 14); back >= 0; back -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - back);
      if (d.getDay() === 5) continue; // Friday closed

      for (const barber of barbers) {
        const roll = Math.random();
        const status = roll < 0.07 ? 'ABSENT' : roll < 0.2 ? 'LATE' : 'PRESENT';
        const away = status === 'ABSENT';
        attendance.push({
          branchId: branch.id,
          barberId: barber.id,
          workDate: new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())),
          status,
          checkIn: away
            ? null
            : `${status === 'LATE' ? 11 : 10}:${String(randInt(0, 55)).padStart(2, '0')}`,
          minutesLate: status === 'LATE' ? randInt(10, 75) : null,
          checkOut: away ? null : `2${randInt(0, 2)}:${String(randInt(0, 55)).padStart(2, '0')}`,
          recordedBy: 'System Owner',
        });
      }
    }
    await prisma.attendance.createMany({ data: attendance, skipDuplicates: true });
    console.log(`  ✔ ${attendance.length} attendance records`);
  }

  console.log('\n=== Seed complete ===\n');
  console.log('Login credentials');
  console.log('------------------------------------------------');
  console.log(`Owner (all branches) : ${OWNER_EMAIL} / ${OWNER_PASSWORD}`);
  console.log(`Cashier — Helwan     : cashier.helwan@barber.local / ${DEFAULT_PASSWORD}`);
  console.log(`Cashier — Mayo       : cashier.mayo@barber.local / ${DEFAULT_PASSWORD}`);
  console.log('------------------------------------------------');
  console.log('Barbers have no logins — they are records the owner manages.\n');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
