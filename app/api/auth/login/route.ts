import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/prisma/db';
import crypto from 'crypto';

function hashPassword(password: string, salt: string) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await req.json();
    if (!email || !password) return NextResponse.json({ error: 'Email and password required' }, { status: 400 });

    const user = await db.orm.public.User.where({ email }).first();
    if (!user || !user.passwordHash) return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });

    const [salt, stored] = user.passwordHash.split(':');
    if (!salt || !stored) return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    const attemptBuf = Buffer.from(hashPassword(password, salt), 'hex');
    const storedBuf = Buffer.from(stored, 'hex');
    if (attemptBuf.length !== storedBuf.length || !crypto.timingSafeEqual(attemptBuf, storedBuf)) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    return NextResponse.json({ token: user.id, user: { id: user.id, email: user.email, name: user.name, address: user.address, city: user.city, diet: user.diet, allergens: user.allergens, budget: user.budget } });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? 'Internal error' }, { status: 500 });
  }
}