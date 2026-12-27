import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/prisma/db';

export async function POST(req: NextRequest) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const groupCode = req.headers.get('x-group-code');
  const cartId = groupCode ? 'grp_' + groupCode.toUpperCase() : null;

  const cart = cartId
    ? await db.orm.public.Cart.where({ id: cartId }).first()
    : await db.orm.public.Cart.where({ userId: token }).first();

  if (!cart) return NextResponse.json({ success: true });

  await db.orm.public.CartItem.where({ cartId: cart.id }).deleteAll();
  await db.orm.public.Cart.where({ id: cart.id }).updateFirst({ restaurantId: null });

  return NextResponse.json({ success: true });
}