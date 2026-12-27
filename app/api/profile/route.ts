import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/prisma/db';

async function getUser(req: NextRequest) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  return await db.orm.public.User.where({ id: token }).first();
}

export async function GET(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({
    id: user.id, email: user.email, name: user.name, address: user.address, city: user.city,
    diet: user.diet, allergens: user.allergens, budget: user.budget,
  });
}

export async function PATCH(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();
  const update: any = {};
  if (typeof body.address === 'string') update.address = body.address;
  if (typeof body.city === 'string') update.city = body.city;
  if (typeof body.diet === 'string') update.diet = body.diet;
  if (Array.isArray(body.allergens)) update.allergens = body.allergens;
  if (typeof body.budget === 'number') update.budget = body.budget;
  if (typeof body.name === 'string') update.name = body.name;

  await db.orm.public.User.where({ id: user.id }).updateFirst(update);
  return NextResponse.json({ success: true });
}