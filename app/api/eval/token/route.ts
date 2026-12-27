import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/prisma/db';
import crypto from 'crypto';
import { z } from 'zod';

const EvalTokenSchema = z.object({
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']),
  allergens: z.array(z.string()).default([]),
  city: z.string().trim().min(1),
  budget: z.number().finite().positive().default(500),
});

export async function POST(req: NextRequest) {
  try {
    const parsed = EvalTokenSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request body', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    const { diet, allergens, city, budget } = parsed.data;

    const id = 'usr_' + crypto.randomUUID();

    await db.orm.public.User.create({
      id,
      email: `${id}@twiggy.test`,
      city,
      diet,
      allergens,
      budget: Math.round(budget),
    });

    return NextResponse.json({ token: id });
  } catch (e: any) {
    console.error('eval token error:', e);
    return NextResponse.json({ error: e.message ?? 'Internal error' }, { status: 500 });
  }
}