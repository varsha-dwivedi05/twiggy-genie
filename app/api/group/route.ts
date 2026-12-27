import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/prisma/db';
import crypto from 'crypto';

export async function POST(req: NextRequest) {
  try {
    const auth = req.headers.get('authorization') || '';
    const token = auth.replace(/^Bearer\s+/i, '').trim();
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    const gid = 'grp_' + code;

    const existing = await db.orm.public.Cart.where({ id: gid }).first();
    if (!existing) {
      await db.orm.public.Cart.create({
        id: gid,
        userId: token,
        restaurantId: null,
      });
    }

    const shareUrl = `${req.nextUrl.origin}/?group=${code}`;
    return NextResponse.json({ code, shareUrl });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? 'Internal error' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const code = req.nextUrl.searchParams.get('code');
    if (!code) return NextResponse.json({ error: 'code required' }, { status: 400 });

    const gid = 'grp_' + code.toUpperCase();
    const cart = await db.orm.public.Cart.where({ id: gid }).first();
    if (!cart) return NextResponse.json({ error: 'Group not found' }, { status: 404 });

    const items = await db.orm.public.CartItem.where({ cartId: gid }).all();
    return NextResponse.json({
      code: code.toUpperCase(),
      restaurantId: cart.restaurantId,
      items,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? 'Internal error' }, { status: 500 });
  }
}