import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/prisma/db';
import {
  checkDiet,
  checkAllergens,
  checkRestaurantOpen,
  checkBudget,
} from '@/lib/guardrails';
import crypto from 'crypto';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
    const { confirmation_id, userId } = await req.json();
    const resolvedUserId = bearerToken;
    if (!resolvedUserId || !confirmation_id || (userId && userId !== resolvedUserId)) {
      return NextResponse.json({ error: 'Unauthorized or missing fields' }, { status: 401 });
    }

    const user = await db.orm.public.User.where({ id: resolvedUserId }).first();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const conf = await db.orm.public.Confirmation.where({ id: confirmation_id }).first();
    if (!conf) return NextResponse.json({ error: 'Invalid confirmation id' }, { status: 400 });
    if (conf.userId !== user.id) return NextResponse.json({ error: 'Wrong user' }, { status: 403 });
    if (conf.usedAt) return NextResponse.json({ error: 'Already used' }, { status: 400 });
    if (new Date(conf.expiresAt) < new Date()) return NextResponse.json({ error: 'Expired' }, { status: 400 });

    // Support group cart via x-group-code header (same as /mcp)
    const groupCode = req.headers.get('x-group-code');
    let cart: any = null;
    if (groupCode) {
      cart = await db.orm.public.Cart.where({ id: 'grp_' + groupCode.toUpperCase() }).first();
    }
    if (!cart) {
      cart = await db.orm.public.Cart.where({ userId: user.id }).first();
    }
    if (!cart) {
      console.log('[confirm] no cart for user:', userId);
      return NextResponse.json({ error: 'Empty cart' }, { status: 400 });
    }
    const items = await db.orm.public.CartItem.where({ cartId: cart.id }).all();
    if (!items.length) {
      console.log('[confirm] empty cart items for cart:', cart.id, 'groupCode:', groupCode ?? 'none');
      return NextResponse.json({ error: 'Empty cart' }, { status: 400 });
    }

    const currentHash = crypto
      .createHash('sha256')
      .update(
        JSON.stringify(
          [...items]
            .map((i: any) => ({ dishId: i.dishId, qty: i.qty }))
            .sort((a: any, b: any) => a.dishId.localeCompare(b.dishId))
        )
      )
      .digest('hex');

    if (currentHash !== conf.cartHash) {
      console.log('[confirm] cart changed:', { currentHash, confHash: conf.cartHash });
      return NextResponse.json({ error: 'Cart changed since preview' }, { status: 400 });
    }

    const dishes = await db.orm.public.Dish.where({}).all();
    const restaurants = await db.orm.public.Restaurant.where({}).all();
    const dishMap = new Map(dishes.map((d: any) => [d.id, d]));
    const restMap = new Map(restaurants.map((r: any) => [r.id, r]));

    let total = 0;
    const orderItems: any[] = [];
    for (const i of items) {
      const d: any = dishMap.get(i.dishId);
      const r: any = restMap.get(d?.restaurantId);
      if (!d || !r) return NextResponse.json({ error: 'Cart item missing' }, { status: 400 });
      const closedErr = checkRestaurantOpen(r);
      if (closedErr) return NextResponse.json({ error: closedErr.message }, { status: 400 });
      const dietErr = checkDiet(user, d);
      if (dietErr) return NextResponse.json({ error: dietErr.message }, { status: 400 });
      const allergenErr = checkAllergens(user, d);
      if (allergenErr) return NextResponse.json({ error: allergenErr.message }, { status: 400 });
      const subtotal = d.price * i.qty;
      total += subtotal;
      orderItems.push({
        dishId: i.dishId,
        name: d.name,
        restaurantId: d.restaurantId,
        restaurantName: r.name,
        qty: i.qty,
        price: d.price,
        subtotal,
        vegType: d.vegType,
        spiceLevel: d.spiceLevel,
        jainFriendly: d.jainFriendly,
        cuisine: r.cuisine,
      });
    }

    const budgetErr = checkBudget(user, total);
    if (budgetErr) return NextResponse.json({ error: budgetErr.message }, { status: 400 });

    const orderId = 'ord_' + crypto.randomUUID();
    const placed = await db.transaction(async (tx) => {
      const consumed = await tx.orm.public.Confirmation
        .where({ id: confirmation_id, userId: user.id })
        .where((c) => c.usedAt.isNull())
        .where((c) => c.expiresAt.gt(new Date()))
        .updateAndCount({ usedAt: new Date() });
      if (consumed !== 1) return false;

      await tx.orm.public.Order.create({
        id: orderId,
        userId: user.id,
        restaurantId: cart.restaurantId!,
        status: 'PLACED',
        total,
        etaMinutes: 30,
        items: orderItems as any,
      });

      await tx.orm.public.CartItem.where({ cartId: cart.id }).deleteAll();
      await tx.orm.public.Cart.where({ id: cart.id }).updateFirst({ restaurantId: null });
      return true;
    });

    if (!placed) {
      return NextResponse.json({ error: 'Confirmation already used or expired' }, { status: 400 });
    }

    console.log('[confirm] order placed:', orderId);
    return NextResponse.json({
      orderId,
      status: 'PLACED',
      total,
      restaurantName: restMap.get(cart.restaurantId!)?.name ?? '',
      items: orderItems,
    });
  } catch (e: any) {
    console.error('[confirm] exception:', e);
    return NextResponse.json({ error: e.message ?? 'Internal error' }, { status: 500 });
  }
}