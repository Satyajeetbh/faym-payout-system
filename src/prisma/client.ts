import { PrismaClient } from '@prisma/client';

// Export a single PrismaClient instance for the app to reuse.
// This prevents creating multiple clients in tests or dev mode.
const prisma = new PrismaClient();

export default prisma;
