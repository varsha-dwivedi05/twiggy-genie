import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/prisma/db';
import crypto from 'crypto';

function hashPassword(password: string, salt: string) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

export async function POST(req: NextRequest) {
  try {
    const { email, password, name, city = 'Bengaluru', diet = 'veg', allergens = [], budget = 500, address = '' } = await req.json();
    if (!email || !password) return NextResponse.json({ error: 'Email and password required' }, { status: 400 });

    const existing = await db.orm.public.User.where({ email }).first();
    if (existing) return NextResponse.json({ error: 'Email already registered' }, { status: 400 });

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = `${salt}:${hashPassword(password, salt)}`;
    const id = 'usr_' + crypto.randomUUID();

    await db.orm.public.User.create({
      id, email, passwordHash, name: name ?? '', address: address ?? '', city, diet, allergens, budget,
    });

    return NextResponse.json({ token: id, user: { id, email, name: name ?? '', address: address ?? '', city, diet, allergens, budget } });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? 'Internal error' }, { status: 500 });
  }
}