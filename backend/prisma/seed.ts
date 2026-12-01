/// <reference types="node" />
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, RoleType } from "../src/generated/prisma/client.js";
import { env } from "../src/config/env.js";

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: env.DIRECT_DATABASE_URL ?? env.DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 5_000,
  }),
});

const roles = [
  {
    name: RoleType.SUPER_ADMIN,
    description: "System Super Administrator",
  },
  {
    name: RoleType.STATE_ADMIN,
    description: "State Administrator",
  },
  {
    name: RoleType.DISTRICT_ADMIN,
    description: "District Administrator",
  },
  {
    name: RoleType.MUNICIPAL_ADMIN,
    description: "Municipal Administrator",
  },
  {
    name: RoleType.DEPARTMENT_HEAD,
    description: "Department Head",
  },
  {
    name: RoleType.OFFICER,
    description: "Officer",
  },
  {
    name: RoleType.CITIZEN,
    description: "Citizen",
  },
];

async function main(): Promise<void> {
  // ==========================================
  // 1. SEED ROLES
  // ==========================================

  console.log("🌱 Seeding roles...");

  for (const role of roles) {
    await prisma.role.upsert({
      where: {
        name: role.name,
      },
      update: {
        description: role.description,
      },
      create: role,
    });
  }

  console.log("✅ Roles seeded successfully.");

  // ==========================================
  // 2. SEED STATE
  // ==========================================

  console.log("🌱 Seeding administrative hierarchy...");

  const state = await prisma.state.upsert({
    where: {
      code: "PB",
    },
    update: {
      name: "Punjab",
      isActive: true,
    },
    create: {
      name: "Punjab",
      code: "PB",
      isActive: true,
    },
  });

  console.log(`✅ State seeded: ${state.name}`);

  // ==========================================
  // 3. SEED DISTRICT
  // ==========================================

  const district = await prisma.district.upsert({
    where: {
      stateId_name: {
        stateId: state.id,
        name: "Ludhiana",
      },
    },
    update: {
      isActive: true,
    },
    create: {
      name: "Ludhiana",
      stateId: state.id,
      isActive: true,
    },
  });

  console.log(`✅ District seeded: ${district.name}`);

  // ==========================================
  // 4. SEED MUNICIPALITY
  // ==========================================

  const municipality = await prisma.municipality.upsert({
    where: {
      districtId_name: {
        districtId: district.id,
        name: "Ludhiana Municipal Corporation",
      },
    },
    update: {
      isActive: true,
    },
    create: {
      name: "Ludhiana Municipal Corporation",
      districtId: district.id,
      isActive: true,
    },
  });

  console.log(`✅ Municipality seeded: ${municipality.name}`);

  // ==========================================
  // 5. SEED DEPARTMENT
  // ==========================================

  const unlinkedDepartment = await prisma.department.findFirst({
    where: {
      name: "Sanitation",
      municipalityId: null,
    },
  });
  const department = unlinkedDepartment
    ? await prisma.department.update({
        where: { id: unlinkedDepartment.id },
        data: { municipalityId: municipality.id, isActive: true },
      })
    : await prisma.department.upsert({
        where: {
          municipalityId_name: {
            municipalityId: municipality.id,
            name: "Sanitation",
          },
        },
        update: { isActive: true },
        create: {
          name: "Sanitation",
          municipalityId: municipality.id,
          isActive: true,
        },
      });

  console.log(`✅ Department seeded: ${department.name}`);

  console.log("✅ Administrative hierarchy seeded successfully.");
}

// ==========================================
// RUN SEED
// ==========================================

main()
  .catch((error) => {
    console.error("❌ Seeding failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
