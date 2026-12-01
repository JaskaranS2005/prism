import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import test from "node:test";

import { RoleType } from "../generated/prisma/client.js";

import app from "../app.js";
import { generateAccessToken } from "../config/jwt.js";
import { prisma } from "../lib/prisma.js";
import { hashPassword } from "../utils/password.js";

test("protected administration and complaint routes reject missing authentication", async () => {
  const server = createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  try {
    const address = server.address();

    if (!address || typeof address === "string") {
      throw new Error("Test server did not expose a TCP address.");
    }

    const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
    const [administrationResponse, managedComplaintsResponse] = await Promise.all([
      fetch(`${baseUrl}/administration/users`),
      fetch(`${baseUrl}/complaints/managed`),
    ]);

    assert.equal(administrationResponse.status, 401);
    assert.equal(managedComplaintsResponse.status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test("protected routes reject invalid and malformed bearer tokens", async () => {
  const server = createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  try {
    const address = server.address();

    if (!address || typeof address === "string") {
      throw new Error("Test server did not expose a TCP address.");
    }

    const url = `http://127.0.0.1:${address.port}/api/v1/administration/users`;
    const [invalidTokenResponse, malformedTokenResponse] = await Promise.all([
      fetch(url, { headers: { Authorization: "Bearer invalid-token" } }),
      fetch(url, { headers: { Authorization: "Bearer token extra" } }),
    ]);

    assert.equal(invalidTokenResponse.status, 401);
    assert.equal(malformedTokenResponse.status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test("authenticated citizens can access their queue but not administration", async () => {
  const role = await prisma.role.findUniqueOrThrow({ where: { name: RoleType.CITIZEN } });
  const user = await prisma.user.create({
    data: {
      fullName: "Route Integration Citizen",
      email: `route-integration-${randomUUID()}@example.invalid`,
      phone: randomUUID(),
      passwordHash: await hashPassword("ValidPass1!"),
      roleId: role.id,
    },
    select: { id: true },
  });
  const server = createServer(app);

  try {
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();

    if (!address || typeof address === "string") {
      throw new Error("Test server did not expose a TCP address.");
    }

    const token = generateAccessToken({ userId: user.id, role: RoleType.CITIZEN });
    const forgedRoleToken = generateAccessToken({
      userId: user.id,
      role: RoleType.SUPER_ADMIN,
    });
    const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
    const headers = { Authorization: `Bearer ${token}` };
    const [profileResponse, complaintResponse, administrationResponse] = await Promise.all([
      fetch(`${baseUrl}/auth/me`, { headers }),
      fetch(`${baseUrl}/complaints/my`, { headers }),
      fetch(`${baseUrl}/administration/users`, { headers }),
    ]);

    assert.equal(profileResponse.status, 200);
    assert.equal(complaintResponse.status, 200);
    assert.equal(administrationResponse.status, 403);

    const forgedRoleResponse = await fetch(`${baseUrl}/administration/users`, {
      headers: { Authorization: `Bearer ${forgedRoleToken}` },
    });
    assert.equal(forgedRoleResponse.status, 403);

    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    const inactiveResponse = await fetch(`${baseUrl}/complaints/my`, { headers });
    assert.equal(inactiveResponse.status, 403);

    const profile = (await profileResponse.json()) as { data?: { id?: string; role?: string } };
    assert.deepEqual(profile.data, { id: user.id, role: RoleType.CITIZEN });
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await prisma.user.delete({ where: { id: user.id } });
  }
});

test("authenticated super administrators can access administration reads", async () => {
  const role = await prisma.role.findUniqueOrThrow({ where: { name: RoleType.SUPER_ADMIN } });
  const user = await prisma.user.create({
    data: {
      fullName: "Route Integration Super Admin",
      email: `route-integration-admin-${randomUUID()}@example.invalid`,
      phone: randomUUID(),
      passwordHash: await hashPassword("ValidPass1!"),
      roleId: role.id,
    },
    select: { id: true },
  });
  const server = createServer(app);

  try {
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();

    if (!address || typeof address === "string") {
      throw new Error("Test server did not expose a TCP address.");
    }

    const token = generateAccessToken({ userId: user.id, role: RoleType.SUPER_ADMIN });
    const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
    const headers = { Authorization: `Bearer ${token}` };
    const [hierarchyResponse, usersResponse] = await Promise.all([
      fetch(`${baseUrl}/administration/hierarchy`, { headers }),
      fetch(`${baseUrl}/administration/users`, { headers }),
    ]);

    assert.equal(hierarchyResponse.status, 200);
    assert.equal(usersResponse.status, 200);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await prisma.user.delete({ where: { id: user.id } });
  }
});

test("auth routes rotate and revoke refresh tokens over HTTP", async () => {
  const role = await prisma.role.findUniqueOrThrow({ where: { name: RoleType.CITIZEN } });
  const user = await prisma.user.create({
    data: {
      fullName: "Route Integration Auth User",
      email: `route-auth-${randomUUID()}@example.invalid`,
      phone: randomUUID(),
      passwordHash: await hashPassword("ValidPass1!"),
      roleId: role.id,
    },
  });
  const server = createServer(app);

  try {
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();

    if (!address || typeof address === "string") {
      throw new Error("Test server did not expose a TCP address.");
    }

    const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
    const loginResponse = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: user.email, password: "ValidPass1!" }),
    });
    const loginBody = (await loginResponse.json()) as {
      data: { refreshToken: string };
    };

    assert.equal(loginResponse.status, 200);
    assert.equal(loginResponse.headers.get("cache-control"), "no-store");
    assert.ok(loginBody.data.refreshToken);

    const refreshResponse = await fetch(`${baseUrl}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: loginBody.data.refreshToken }),
    });
    const refreshBody = (await refreshResponse.json()) as {
      data: { refreshToken: string };
    };

    assert.equal(refreshResponse.status, 200);
    assert.notEqual(refreshBody.data.refreshToken, loginBody.data.refreshToken);

    const logoutResponse = await fetch(`${baseUrl}/auth/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: refreshBody.data.refreshToken }),
    });

    assert.equal(logoutResponse.status, 200);

    const rejectedRefreshResponse = await fetch(`${baseUrl}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: refreshBody.data.refreshToken }),
    });

    assert.equal(rejectedRefreshResponse.status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await prisma.user.delete({ where: { id: user.id } });
  }
});

test("password change route invalidates the old password and refresh session", async () => {
  const role = await prisma.role.findUniqueOrThrow({ where: { name: RoleType.CITIZEN } });
  const email = `route-password-${randomUUID()}@example.invalid`;
  const user = await prisma.user.create({
    data: {
      fullName: "Route Integration Password User",
      email,
      phone: randomUUID(),
      passwordHash: await hashPassword("ValidPass1!"),
      roleId: role.id,
    },
    select: { id: true },
  });
  const server = createServer(app);

  try {
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();

    if (!address || typeof address === "string") {
      throw new Error("Test server did not expose a TCP address.");
    }

    const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
    const loginResponse = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "ValidPass1!" }),
    });
    const loginBody = (await loginResponse.json()) as {
      data: { accessToken: string; refreshToken: string };
    };
    const changeResponse = await fetch(`${baseUrl}/auth/password`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${loginBody.data.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ currentPassword: "ValidPass1!", newPassword: "NewValidPass2!" }),
    });

    assert.equal(loginResponse.status, 200);
    assert.equal(changeResponse.status, 200);

    const oldLoginResponse = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "ValidPass1!" }),
    });
    assert.equal(oldLoginResponse.status, 401);

    const newLoginResponse = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "NewValidPass2!" }),
    });
    assert.equal(newLoginResponse.status, 200);

    const oldRefreshResponse = await fetch(`${baseUrl}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: loginBody.data.refreshToken }),
    });
    assert.equal(oldRefreshResponse.status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await prisma.user.delete({ where: { id: user.id } });
  }
});

test("notification routes enforce user ownership and active-user access", async () => {
  const role = await prisma.role.findUniqueOrThrow({ where: { name: RoleType.CITIZEN } });
  const user = await prisma.user.create({
    data: {
      fullName: "Route Integration Notification User",
      email: `route-notification-${randomUUID()}@example.invalid`,
      phone: randomUUID(),
      passwordHash: await hashPassword("ValidPass1!"),
      roleId: role.id,
    },
    select: { id: true },
  });
  const otherUser = await prisma.user.create({
    data: {
      fullName: "Route Integration Other User",
      email: `route-notification-other-${randomUUID()}@example.invalid`,
      phone: randomUUID(),
      passwordHash: await hashPassword("ValidPass1!"),
      roleId: role.id,
    },
    select: { id: true },
  });
  const [notification, otherNotification] = await prisma.$transaction([
    prisma.notification.create({
      data: {
        userId: user.id,
        type: "COMPLAINT_UPDATE",
        title: "Complaint updated",
        message: "Your complaint was updated.",
      },
    }),
    prisma.notification.create({
      data: {
        userId: otherUser.id,
        type: "COMPLAINT_UPDATE",
        title: "Private update",
        message: "This notification belongs to another user.",
      },
    }),
  ]);
  const server = createServer(app);

  try {
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();

    if (!address || typeof address === "string") {
      throw new Error("Test server did not expose a TCP address.");
    }

    const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
    const headers = {
      Authorization: `Bearer ${generateAccessToken({ userId: user.id, role: RoleType.CITIZEN })}`,
    };
    const [listResponse, countResponse] = await Promise.all([
      fetch(`${baseUrl}/notifications`, { headers }),
      fetch(`${baseUrl}/notifications/unread-count`, { headers }),
    ]);
    const listBody = (await listResponse.json()) as { data: { items: Array<{ id: string }> } };
    const countBody = (await countResponse.json()) as { data: { unreadCount: number } };

    assert.equal(listResponse.status, 200);
    assert.deepEqual(
      listBody.data.items.map((item) => item.id),
      [notification.id]
    );
    assert.equal(countResponse.status, 200);
    assert.equal(countBody.data.unreadCount, 1);

    const crossUserResponse = await fetch(`${baseUrl}/notifications/${otherNotification.id}/read`, {
      method: "PATCH",
      headers,
    });
    assert.equal(crossUserResponse.status, 404);

    const markAllResponse = await fetch(`${baseUrl}/notifications/read-all`, {
      method: "PATCH",
      headers,
    });
    assert.equal(markAllResponse.status, 200);

    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    const inactiveResponse = await fetch(`${baseUrl}/notifications`, { headers });
    assert.equal(inactiveResponse.status, 403);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await prisma.user.deleteMany({ where: { id: { in: [user.id, otherUser.id] } } });
  }
});

test("complaint routes enforce citizen ownership over HTTP", async () => {
  const role = await prisma.role.findUniqueOrThrow({ where: { name: RoleType.CITIZEN } });
  const fixtureTag = randomUUID().replace(/-/g, "").slice(0, 10);
  const state = await prisma.state.create({
    data: { name: `Route Complaint State ${fixtureTag}`, code: `C${fixtureTag}` },
  });
  const district = await prisma.district.create({
    data: { name: `Route Complaint District ${fixtureTag}`, stateId: state.id },
  });
  const municipality = await prisma.municipality.create({
    data: { name: `Route Complaint Municipality ${fixtureTag}`, districtId: district.id },
  });
  const department = await prisma.department.create({
    data: { name: `Route Complaint Department ${fixtureTag}`, municipalityId: municipality.id },
    select: { id: true },
  });
  const [owner, otherUser] = await prisma.$transaction([
    prisma.user.create({
      data: {
        fullName: "Route Integration Complaint Owner",
        email: `route-complaint-owner-${randomUUID()}@example.invalid`,
        phone: randomUUID(),
        passwordHash: await hashPassword("ValidPass1!"),
        roleId: role.id,
      },
      select: { id: true },
    }),
    prisma.user.create({
      data: {
        fullName: "Route Integration Complaint Other",
        email: `route-complaint-other-${randomUUID()}@example.invalid`,
        phone: randomUUID(),
        passwordHash: await hashPassword("ValidPass1!"),
        roleId: role.id,
      },
      select: { id: true },
    }),
  ]);
  const server = createServer(app);
  let complaintId: string | undefined;

  try {
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();

    if (!address || typeof address === "string") {
      throw new Error("Test server did not expose a TCP address.");
    }

    const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
    const ownerHeaders = {
      Authorization: `Bearer ${generateAccessToken({ userId: owner.id, role: RoleType.CITIZEN })}`,
      "Content-Type": "application/json",
    };
    const createResponse = await fetch(`${baseUrl}/complaints`, {
      method: "POST",
      headers: ownerHeaders,
      body: JSON.stringify({
        title: "Streetlight needs repair",
        description: "The streetlight near the public park has been out for several nights.",
        departmentId: department.id,
      }),
    });
    const createBody = (await createResponse.json()) as { data: { id: string } };
    complaintId = createBody.data.id;

    assert.equal(createResponse.status, 201);

    const ownerResponse = await fetch(`${baseUrl}/complaints/${complaintId}`, {
      headers: ownerHeaders,
    });
    assert.equal(ownerResponse.status, 200);

    const otherResponse = await fetch(`${baseUrl}/complaints/${complaintId}`, {
      headers: {
        Authorization: `Bearer ${generateAccessToken({ userId: otherUser.id, role: RoleType.CITIZEN })}`,
      },
    });
    assert.equal(otherResponse.status, 403);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    if (complaintId) {
      await prisma.complaint.delete({ where: { id: complaintId } });
    }
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, otherUser.id] } } });
    await prisma.department.delete({ where: { id: department.id } });
    await prisma.municipality.delete({ where: { id: municipality.id } });
    await prisma.district.delete({ where: { id: district.id } });
    await prisma.state.delete({ where: { id: state.id } });
  }
});

test("complaint directory is public and officer queues contain only assigned work", async () => {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
  const [officerRole, citizenRole] = await Promise.all([
    prisma.role.findUniqueOrThrow({ where: { name: RoleType.OFFICER } }),
    prisma.role.findUniqueOrThrow({ where: { name: RoleType.CITIZEN } }),
  ]);
  const state = await prisma.state.create({
    data: { name: `Route ${suffix} State`, code: `R${suffix.slice(0, 5).toUpperCase()}` },
  });
  const district = await prisma.district.create({
    data: { name: `Route ${suffix} District`, stateId: state.id },
  });
  const municipality = await prisma.municipality.create({
    data: { name: `Route ${suffix} Municipality`, districtId: district.id },
  });
  const department = await prisma.department.create({
    data: { name: `Route ${suffix} Department`, municipalityId: municipality.id },
  });
  const [officer, otherOfficer, citizen] = await Promise.all([
    prisma.user.create({
      data: {
        fullName: "Assigned Queue Officer",
        email: `route-${suffix}-officer@example.invalid`,
        phone: randomUUID(),
        passwordHash: await hashPassword("ValidPass1!"),
        roleId: officerRole.id,
        administrativeAssignment: {
          create: {
            stateId: state.id,
            districtId: district.id,
            municipalityId: municipality.id,
            departmentId: department.id,
          },
        },
      },
      select: { id: true },
    }),
    prisma.user.create({
      data: {
        fullName: "Other Queue Officer",
        email: `route-${suffix}-other@example.invalid`,
        phone: randomUUID(),
        passwordHash: await hashPassword("ValidPass1!"),
        roleId: officerRole.id,
        administrativeAssignment: {
          create: {
            stateId: state.id,
            districtId: district.id,
            municipalityId: municipality.id,
            departmentId: department.id,
          },
        },
      },
      select: { id: true },
    }),
    prisma.user.create({
      data: {
        fullName: "Queue Route Citizen",
        email: `route-${suffix}-citizen@example.invalid`,
        phone: randomUUID(),
        passwordHash: await hashPassword("ValidPass1!"),
        roleId: citizenRole.id,
      },
      select: { id: true },
    }),
  ]);
  const [officerComplaint, otherComplaint] = await Promise.all([
    prisma.complaint.create({
      data: {
        title: "Assigned route complaint",
        description: "This complaint verifies that an officer queue is private to its assignee.",
        createdById: citizen.id,
        assignedOfficerId: officer.id,
        departmentId: department.id,
      },
    }),
    prisma.complaint.create({
      data: {
        title: "Other officer route complaint",
        description: "This complaint must not appear in the first officer's assigned queue.",
        createdById: citizen.id,
        assignedOfficerId: otherOfficer.id,
        departmentId: department.id,
      },
    }),
  ]);
  const server = createServer(app);

  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Test server did not expose a TCP address.");
    const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
    const directoryResponse = await fetch(`${baseUrl}/complaints/departments`);
    const directoryBody = (await directoryResponse.json()) as {
      data: { items: Array<{ id: string }> };
    };
    assert.equal(directoryResponse.status, 200);
    assert.ok(directoryBody.data.items.some((item) => item.id === department.id));

    const queueResponse = await fetch(`${baseUrl}/complaints/assigned`, {
      headers: {
        Authorization: `Bearer ${generateAccessToken({ userId: officer.id, role: RoleType.OFFICER })}`,
      },
    });
    const queueBody = (await queueResponse.json()) as {
      data: { items: Array<{ id: string }> };
    };
    assert.equal(queueResponse.status, 200);
    assert.ok(queueBody.data.items.some((item) => item.id === officerComplaint.id));
    assert.ok(!queueBody.data.items.some((item) => item.id === otherComplaint.id));

    const citizenQueueResponse = await fetch(`${baseUrl}/complaints/assigned`, {
      headers: {
        Authorization: `Bearer ${generateAccessToken({ userId: citizen.id, role: RoleType.CITIZEN })}`,
      },
    });
    assert.equal(citizenQueueResponse.status, 403);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await prisma.complaint.deleteMany({
      where: { id: { in: [officerComplaint.id, otherComplaint.id] } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [officer.id, otherOfficer.id, citizen.id] } },
    });
    await prisma.department.delete({ where: { id: department.id } });
    await prisma.municipality.delete({ where: { id: municipality.id } });
    await prisma.district.delete({ where: { id: district.id } });
    await prisma.state.delete({ where: { id: state.id } });
  }
});

test("administration user creation rejects escalation and cross-scope targets over HTTP", async () => {
  const tag = randomUUID().replace(/-/g, "").slice(0, 10);
  const [stateA, stateB] = await prisma.$transaction([
    prisma.state.create({ data: { name: `Route State ${tag}A`, code: `R${tag}A` } }),
    prisma.state.create({ data: { name: `Route State ${tag}B`, code: `R${tag}B` } }),
  ]);
  const [districtA, districtB] = await prisma.$transaction([
    prisma.district.create({ data: { name: `Route District ${tag}A`, stateId: stateA.id } }),
    prisma.district.create({ data: { name: `Route District ${tag}B`, stateId: stateB.id } }),
  ]);
  const [municipalityA, municipalityB] = await prisma.$transaction([
    prisma.municipality.create({
      data: { name: `Route Municipality ${tag}A`, districtId: districtA.id },
    }),
    prisma.municipality.create({
      data: { name: `Route Municipality ${tag}B`, districtId: districtB.id },
    }),
  ]);
  const [departmentA, departmentB] = await prisma.$transaction([
    prisma.department.create({
      data: { name: `Route Department ${tag}A`, municipalityId: municipalityA.id },
    }),
    prisma.department.create({
      data: { name: `Route Department ${tag}B`, municipalityId: municipalityB.id },
    }),
  ]);
  const roleRecords = await prisma.role.findMany({
    where: {
      name: {
        in: [
          RoleType.STATE_ADMIN,
          RoleType.DISTRICT_ADMIN,
          RoleType.MUNICIPAL_ADMIN,
          RoleType.DEPARTMENT_HEAD,
          RoleType.OFFICER,
          RoleType.CITIZEN,
        ],
      },
    },
  });
  const roleByName = new Map(roleRecords.map((role) => [role.name, role.id]));
  const createdUserIds: string[] = [];

  async function createScopedUser(role: RoleType, scope: Record<string, string>) {
    const user = await prisma.user.create({
      data: {
        fullName: `Route ${role} ${tag}`,
        email: `route-${role.toLowerCase()}-${tag}@example.invalid`,
        phone: `9${randomUUID().replace(/\D/g, "").slice(0, 9)}`,
        passwordHash: await hashPassword("ValidPass1!"),
        roleId: roleByName.get(role)!,
        ...(role === RoleType.CITIZEN ? {} : { administrativeAssignment: { create: scope } }),
      },
      select: { id: true },
    });
    createdUserIds.push(user.id);
    return user.id;
  }

  const stateAdmin = await createScopedUser(RoleType.STATE_ADMIN, { stateId: stateA.id });
  const districtAdmin = await createScopedUser(RoleType.DISTRICT_ADMIN, {
    stateId: stateA.id,
    districtId: districtA.id,
  });
  const municipalAdmin = await createScopedUser(RoleType.MUNICIPAL_ADMIN, {
    stateId: stateA.id,
    districtId: districtA.id,
    municipalityId: municipalityA.id,
  });
  const departmentHead = await createScopedUser(RoleType.DEPARTMENT_HEAD, {
    stateId: stateA.id,
    districtId: districtA.id,
    municipalityId: municipalityA.id,
    departmentId: departmentA.id,
  });
  const officer = await createScopedUser(RoleType.OFFICER, {
    stateId: stateA.id,
    districtId: districtA.id,
    municipalityId: municipalityA.id,
    departmentId: departmentA.id,
  });
  const citizen = await createScopedUser(RoleType.CITIZEN, {});
  const server = createServer(app);

  try {
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();

    if (!address || typeof address === "string") {
      throw new Error("Test server did not expose a TCP address.");
    }

    const url = `http://127.0.0.1:${address.port}/api/v1/administration/users`;
    const request = async (userId: string, role: RoleType, body: Record<string, string>) =>
      fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${generateAccessToken({ userId, role })}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          fullName: "Rejected Route User",
          email: `rejected-${randomUUID()}@example.invalid`,
          phone: `8${randomUUID().replace(/\D/g, "").slice(0, 9)}`,
          password: "ValidPass1!",
          ...body,
        }),
      });

    assert.equal(
      (await request(districtAdmin, RoleType.DISTRICT_ADMIN, { role: RoleType.STATE_ADMIN }))
        .status,
      403
    );
    assert.equal(
      (
        await request(stateAdmin, RoleType.STATE_ADMIN, {
          role: RoleType.DISTRICT_ADMIN,
          stateId: stateB.id,
          districtId: districtB.id,
        })
      ).status,
      403
    );
    assert.equal(
      (
        await request(districtAdmin, RoleType.DISTRICT_ADMIN, {
          role: RoleType.MUNICIPAL_ADMIN,
          stateId: stateB.id,
          districtId: districtB.id,
          municipalityId: municipalityB.id,
        })
      ).status,
      403
    );
    assert.equal(
      (
        await request(municipalAdmin, RoleType.MUNICIPAL_ADMIN, {
          role: RoleType.DEPARTMENT_HEAD,
          stateId: stateB.id,
          districtId: districtB.id,
          municipalityId: municipalityB.id,
          departmentId: departmentB.id,
        })
      ).status,
      403
    );
    assert.equal(
      (
        await request(departmentHead, RoleType.DEPARTMENT_HEAD, {
          role: RoleType.OFFICER,
          stateId: stateB.id,
          districtId: districtB.id,
          municipalityId: municipalityB.id,
          departmentId: departmentB.id,
        })
      ).status,
      403
    );
    assert.equal(
      (
        await request(stateAdmin, RoleType.STATE_ADMIN, {
          role: RoleType.DISTRICT_ADMIN,
          stateId: stateA.id,
          districtId: districtB.id,
        })
      ).status,
      400
    );
    assert.equal(
      (await request(officer, RoleType.OFFICER, { role: RoleType.OFFICER })).status,
      403
    );
    assert.equal(
      (await request(citizen, RoleType.CITIZEN, { role: RoleType.OFFICER })).status,
      403
    );
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await prisma.department.deleteMany({ where: { id: { in: [departmentA.id, departmentB.id] } } });
    await prisma.municipality.deleteMany({
      where: { id: { in: [municipalityA.id, municipalityB.id] } },
    });
    await prisma.district.deleteMany({ where: { id: { in: [districtA.id, districtB.id] } } });
    await prisma.state.deleteMany({ where: { id: { in: [stateA.id, stateB.id] } } });
  }
});
