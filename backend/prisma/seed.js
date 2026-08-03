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

const prisma = new PrismaClient({
  datasources: { db: { url: seedConnectionUrl() } },
});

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

const SERVICE_TEMPLATE = [
  { name: 'Classic Haircut', nameAr: 'قص شعر كلاسيك', price: 120, durationMin: 30, category: 'Hair', color: '#C9A227' },
  { name: 'Fade Haircut', nameAr: 'قص فيد', price: 150, durationMin: 40, category: 'Hair', color: '#D4AF37' },
  { name: 'Kids Haircut', nameAr: 'قص أطفال', price: 80, durationMin: 25, category: 'Hair', color: '#E8C766' },
  { name: 'Beard Trim', nameAr: 'تهذيب اللحية', price: 70, durationMin: 20, category: 'Beard', color: '#8B7355' },
  { name: 'Royal Shave', nameAr: 'حلاقة ملكية', price: 130, durationMin: 35, category: 'Beard', color: '#A0522D' },
  { name: 'Hair Color', nameAr: 'صبغة شعر', price: 300, durationMin: 75, category: 'Color', color: '#7C3AED' },
  { name: 'Highlights', nameAr: 'هاي لايت', price: 450, durationMin: 90, category: 'Color', color: '#9333EA' },
  { name: 'Face Mask', nameAr: 'ماسك للوجه', price: 100, durationMin: 25, category: 'Care', color: '#0EA5E9' },
  { name: 'Head Massage', nameAr: 'مساج للرأس', price: 90, durationMin: 20, category: 'Care', color: '#14B8A6' },
  { name: 'Hair Wash & Style', nameAr: 'غسيل وتصفيف', price: 60, durationMin: 20, category: 'Care', color: '#22C55E' },
];

const CATEGORIES = [
  { name: 'Hair', nameAr: 'الشعر', sortOrder: 1 },
  { name: 'Beard', nameAr: 'اللحية', sortOrder: 2 },
  { name: 'Color', nameAr: 'الصبغة', sortOrder: 3 },
  { name: 'Care', nameAr: 'العناية', sortOrder: 4 },
];

const STAFF_BY_BRANCH = {
  HELWAN: {
    manager: { fullName: 'Ahmed Hassan', fullNameAr: 'أحمد حسن', email: 'manager.helwan@barber.local', phone: '+20 101 000 0001' },
    deputy: { fullName: 'Omar Fathy', fullNameAr: 'عمر فتحي', email: 'deputy.helwan@barber.local', phone: '+20 101 000 0002' },
    reception: { fullName: 'Nour Adel', fullNameAr: 'نور عادل', email: 'reception.helwan@barber.local', phone: '+20 101 000 0003' },
    barbers: [
      { fullName: 'Mostafa Kamel', fullNameAr: 'مصطفى كامل', email: 'mostafa@barber.local', commission: 45 },
      { fullName: 'Youssef Ali', fullNameAr: 'يوسف علي', email: 'youssef@barber.local', commission: 40 },
      { fullName: 'Karim Sabry', fullNameAr: 'كريم صبري', email: 'karim@barber.local', commission: 38 },
    ],
  },
  MAYO: {
    manager: { fullName: 'Mahmoud Zaki', fullNameAr: 'محمود زكي', email: 'manager.mayo@barber.local', phone: '+20 102 000 0001' },
    deputy: null,
    reception: { fullName: 'Salma Ibrahim', fullNameAr: 'سلمى إبراهيم', email: 'reception.mayo@barber.local', phone: '+20 102 000 0003' },
    barbers: [
      { fullName: 'Hassan Gamal', fullNameAr: 'حسن جمال', email: 'hassan@barber.local', commission: 42 },
      { fullName: 'Tarek Nabil', fullNameAr: 'طارق نبيل', email: 'tarek@barber.local', commission: 40 },
    ],
  },
};

const CUSTOMER_NAMES = [
  ['Mohamed Adel', '+20 111 222 3301'], ['Ali Mostafa', '+20 111 222 3302'],
  ['Khaled Samir', '+20 111 222 3303'], ['Hany Ashraf', '+20 111 222 3304'],
  ['Mina George', '+20 111 222 3305'], ['Ibrahim Saad', '+20 111 222 3306'],
  ['Waleed Tarek', '+20 111 222 3307'], ['Ramy Nader', '+20 111 222 3308'],
  ['Sameh Fouad', '+20 111 222 3309'], ['Bassem Wagdy', '+20 111 222 3310'],
];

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
      role: 'SUPER_ADMIN',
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
      const service = await prisma.service.create({
        data: {
          branchId: branch.id,
          name: tpl.name,
          nameAr: tpl.nameAr,
          price,
          durationMin: tpl.durationMin,
          color: tpl.color,
          categoryId: categoryMap[tpl.category],
        },
      });
      services.push(service);
    }
    console.log(`  ✔ ${services.length} services`);

    const cfg = STAFF_BY_BRANCH[branch.code];

    // ------------------------------------------------------------ manager
    const manager = await prisma.user.create({
      data: {
        ...cfg.manager,
        passwordHash: defaultHash,
        role: 'BRANCH_MANAGER',
        status: 'ACTIVE',
        primaryBranchId: branch.id,
        language: 'ar',
        memberships: { create: { branchId: branch.id, role: 'BRANCH_MANAGER', isPrimary: true } },
      },
    });
    await prisma.branch.update({ where: { id: branch.id }, data: { managerId: manager.id } });

    if (cfg.deputy) {
      await prisma.user.create({
        data: {
          ...cfg.deputy,
          passwordHash: defaultHash,
          role: 'DEPUTY_MANAGER',
          status: 'ACTIVE',
          primaryBranchId: branch.id,
          memberships: { create: { branchId: branch.id, role: 'DEPUTY_MANAGER', isPrimary: true } },
        },
      });
    }

    if (cfg.reception) {
      await prisma.user.create({
        data: {
          ...cfg.reception,
          passwordHash: defaultHash,
          role: 'RECEPTIONIST',
          status: 'ACTIVE',
          primaryBranchId: branch.id,
          memberships: { create: { branchId: branch.id, role: 'RECEPTIONIST', isPrimary: true } },
        },
      });
    }

    // ------------------------------------------------------------ barbers
    const barbers = [];
    for (const b of cfg.barbers) {
      const user = await prisma.user.create({
        data: {
          fullName: b.fullName,
          fullNameAr: b.fullNameAr,
          email: b.email,
          phone: `+20 1${randInt(10, 55)} ${randInt(100, 999)} ${randInt(1000, 9999)}`,
          passwordHash: defaultHash,
          role: 'BARBER',
          status: 'ACTIVE',
          primaryBranchId: branch.id,
          memberships: { create: { branchId: branch.id, role: 'BARBER', isPrimary: true } },
        },
      });

      const profile = await prisma.barberProfile.create({
        data: {
          userId: user.id,
          branchId: branch.id,
          defaultCommission: b.commission,
          bio: `Professional barber with ${randInt(3, 12)} years of experience.`,
          bioAr: `حلاق محترف بخبرة ${randInt(3, 12)} سنوات.`,
          hiredAt: new Date(Date.now() - randInt(200, 1500) * 86_400_000),
        },
      });

      // Two or three specialties each.
      const specialties = [...services].sort(() => Math.random() - 0.5).slice(0, randInt(2, 4));
      await prisma.barberSpecialty.createMany({
        data: specialties.map((s) => ({ barberProfileId: profile.id, serviceId: s.id })),
        skipDuplicates: true,
      });

      // Base commission rule + a historic change so the audit trail is populated.
      await prisma.commissionRule.create({
        data: {
          branchId: branch.id,
          barberId: user.id,
          serviceId: null,
          percent: b.commission - 5,
          effectiveFrom: new Date(Date.now() - 180 * 86_400_000),
          effectiveTo: new Date(Date.now() - 60 * 86_400_000),
          createdById: manager.id,
          note: 'Starting rate',
        },
      });
      await prisma.commissionRule.create({
        data: {
          branchId: branch.id,
          barberId: user.id,
          serviceId: null,
          percent: b.commission,
          effectiveFrom: new Date(Date.now() - 60 * 86_400_000),
          createdById: manager.id,
          note: 'Performance raise',
        },
      });

      // One service-specific override to demonstrate per-service rates.
      const colorService = services.find((s) => s.name === 'Hair Color');
      if (colorService) {
        await prisma.commissionRule.create({
          data: {
            branchId: branch.id,
            barberId: user.id,
            serviceId: colorService.id,
            percent: 30,
            createdById: manager.id,
            note: 'Lower rate on colouring (product cost)',
          },
        });
      }

      // Weekly shifts: Saturday..Thursday, Friday off.
      for (const day of [0, 1, 2, 3, 4, 6]) {
        await prisma.shift.create({
          data: {
            branchId: branch.id,
            userId: user.id,
            dayOfWeek: day,
            startTime: '11:00',
            endTime: '21:00',
          },
        });
      }

      barbers.push({ user, profile, commission: b.commission });
    }
    console.log(`  ✔ ${barbers.length} barbers + shifts + commission history`);

    // ---------------------------------------------------------- customers
    const customers = [];
    for (const [name, phone] of CUSTOMER_NAMES) {
      customers.push(
        await prisma.customer.create({
          data: {
            branchId: branch.id,
            fullName: name,
            phone: `${phone}-${branch.code.slice(0, 3)}`,
            visits: randInt(1, 12),
          },
        }),
      );
    }

    // -------------------------------------- SEED_DAYS of trading history
    let invoiceSeq = 1;
    const year = new Date().getFullYear();
    let apptCount = 0;

    for (let dayOffset = HISTORY_DAYS; dayOffset >= 0; dayOffset -= 1) {
      const day = new Date();
      day.setDate(day.getDate() - dayOffset);
      day.setHours(0, 0, 0, 0);

      if (day.getDay() === 5) continue; // Friday closed

      // Busier at weekends, quieter mid-week.
      const isWeekend = [4, 6].includes(day.getDay());
      const bookings = isWeekend ? randInt(6, 11) : randInt(3, 7);

      for (let i = 0; i < bookings; i += 1) {
        const barber = pick(barbers);
        const customer = pick(customers);
        const chosen = [...services].sort(() => Math.random() - 0.5).slice(0, randInt(1, 3));

        const hour = randInt(11, 20);
        const startAt = new Date(day);
        startAt.setHours(hour, pick([0, 30]), 0, 0);
        const duration = chosen.reduce((s, x) => s + x.durationMin, 0);
        const endAt = new Date(startAt.getTime() + duration * 60_000);

        const isPast = dayOffset > 0;
        const status = isPast
          ? Math.random() < 0.9 ? 'COMPLETED' : pick(['CANCELLED', 'NO_SHOW'])
          : pick(['CONFIRMED', 'PENDING', 'COMPLETED']);

        const appointment = await prisma.appointment.create({
          data: {
            branchId: branch.id,
            customerId: customer.id,
            barberId: barber.user.id,
            startAt,
            endAt,
            status,
            createdById: manager.id,
            services: {
              create: chosen.map((s) => ({
                serviceId: s.id,
                price: s.price,
                durationMin: s.durationMin,
              })),
            },
          },
        });
        apptCount += 1;

        if (status !== 'COMPLETED') continue;

        // ------- invoice with a frozen commission snapshot per line
        const colorServiceId = services.find((s) => s.name === 'Hair Color')?.id;
        let subtotal = 0;
        let commissionTotal = 0;

        const items = chosen.map((s) => {
          const percent = s.id === colorServiceId ? 30 : barber.commission;
          const lineTotal = round2(Number(s.price));
          const commissionAmount = round2((lineTotal * percent) / 100);
          subtotal = round2(subtotal + lineTotal);
          commissionTotal = round2(commissionTotal + commissionAmount);
          return {
            serviceId: s.id,
            barberId: barber.user.id,
            name: s.name,
            nameAr: s.nameAr,
            unitPrice: s.price,
            quantity: 1,
            lineTotal,
            commissionPercent: percent,
            commissionAmount,
          };
        });

        const discount = Math.random() < 0.15 ? round2(subtotal * 0.1) : 0;
        const total = round2(subtotal - discount);

        await prisma.invoice.create({
          data: {
            branchId: branch.id,
            invoiceNumber: `${branch.code}-${year}-${String(invoiceSeq++).padStart(4, '0')}`,
            appointmentId: appointment.id,
            customerId: customer.id,
            barberId: barber.user.id,
            subtotal,
            discount,
            tax: 0,
            total,
            commissionTotal,
            shopTotal: round2(total - commissionTotal),
            paymentMethod: pick(['CASH', 'CASH', 'CARD', 'WALLET']),
            status: 'PAID',
            paidAt: endAt,
            createdById: manager.id,
            items: { create: items },
          },
        });

        // ------- occasional review
        if (Math.random() < 0.35) {
          await prisma.review.create({
            data: {
              branchId: branch.id,
              appointmentId: appointment.id,
              barberId: barber.user.id,
              customerId: customer.id,
              rating: pick([5, 5, 5, 4, 4, 3]),
              comment: pick([
                'Great service, very professional.',
                'Excellent haircut, will come back.',
                'Good but had to wait a bit.',
                'خدمة ممتازة وسريعة',
                'حلاق محترف جداً',
              ]),
              createdAt: endAt,
            },
          });
        }
      }

      // ------- attendance for that day, inserted as one batch rather than
      //         one round trip per barber (matters over a remote connection)
      await prisma.attendance.createMany({
        data: barbers.map((barber) => {
          const roll = Math.random();
          const status = roll < 0.08 ? 'ABSENT' : roll < 0.2 ? 'LATE' : 'PRESENT';
          const checkIn = new Date(day);
          checkIn.setHours(11, status === 'LATE' ? randInt(15, 50) : randInt(0, 8), 0, 0);
          const checkOut = new Date(day);
          checkOut.setHours(21, randInt(0, 30), 0, 0);

          return {
            branchId: branch.id,
            userId: barber.user.id,
            workDate: new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate())),
            checkIn: status === 'ABSENT' ? null : checkIn,
            checkOut: status === 'ABSENT' ? null : checkOut,
            status,
            minutesLate: status === 'LATE' ? checkIn.getMinutes() : 0,
          };
        }),
        skipDuplicates: true,
      });
    }
    console.log(
      `  ✔ ${apptCount} appointments, ${invoiceSeq - 1} invoices, ${HISTORY_DAYS} days attendance`,
    );

    // ------- refresh cached ratings
    for (const barber of barbers) {
      const agg = await prisma.review.aggregate({
        where: { barberId: barber.user.id },
        _avg: { rating: true },
        _count: true,
      });
      await prisma.barberProfile.update({
        where: { id: barber.profile.id },
        data: {
          ratingAvg: Math.round((agg._avg.rating ?? 0) * 10) / 10,
          ratingCount: agg._count,
        },
      });
    }

    // ------- expenses
    for (const [title, category, amount] of [
      ['Monthly rent', 'RENT', 15000],
      ['Electricity bill', 'UTILITIES', 2200],
      ['Hair products restock', 'SUPPLIES', 4800],
      ['Equipment maintenance', 'MAINTENANCE', 1200],
    ]) {
      await prisma.expense.create({
        data: {
          branchId: branch.id,
          title,
          category,
          amount,
          createdById: manager.id,
          spentAt: new Date(Date.now() - randInt(1, 25) * 86_400_000),
        },
      });
    }

    // ------- two pending join requests to demo the approval flow
    await prisma.joinRequest.createMany({
      data: [
        {
          branchId: branch.id,
          fullName: `Applicant One (${branch.code})`,
          email: `applicant1.${branch.code.toLowerCase()}@barber.local`,
          phone: '+20 115 000 1111',
          yearsExp: 4,
          message: 'I have 4 years of experience in fades and beard styling.',
          status: 'PENDING',
        },
        {
          branchId: branch.id,
          fullName: `Applicant Two (${branch.code})`,
          email: `applicant2.${branch.code.toLowerCase()}@barber.local`,
          phone: '+20 115 000 2222',
          yearsExp: 7,
          message: 'Specialised in hair colouring and treatments.',
          status: 'PENDING',
        },
      ],
    });
    console.log('  ✔ expenses + 2 pending join requests');
  }

  console.log('\n=== Seed complete ===\n');
  console.log('Login credentials');
  console.log('------------------------------------------------');
  console.log(`Owner (all branches) : ${OWNER_EMAIL} / ${OWNER_PASSWORD}`);
  console.log(`Helwan manager       : manager.helwan@barber.local / ${DEFAULT_PASSWORD}`);
  console.log(`Mayo manager         : manager.mayo@barber.local / ${DEFAULT_PASSWORD}`);
  console.log(`Deputy manager       : deputy.helwan@barber.local / ${DEFAULT_PASSWORD}`);
  console.log(`Receptionist         : reception.helwan@barber.local / ${DEFAULT_PASSWORD}`);
  console.log(`Barber               : mostafa@barber.local / ${DEFAULT_PASSWORD}`);
  console.log('------------------------------------------------\n');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
