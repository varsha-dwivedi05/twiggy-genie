import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/prisma/db';

export async function GET(req: NextRequest) {
  try {
    const auth = req.headers.get('authorization') || '';
    const token = auth.replace(/^Bearer\s+/i, '').trim();
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const orders = await db.orm.public.Order.where({ userId: token }).all();
    const restaurants = await db.orm.public.Restaurant.where({}).all();
    const dishes = await db.orm.public.Dish.where({}).all();
    const rMap = new Map(restaurants.map((r: any) => [r.id, r]));
    const dMap = new Map(dishes.map((d: any) => [d.id, d]));

    const sorted = [...orders].sort(
      (a: any, b: any) =>
        new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime()
    );

    const enriched = sorted.map((o: any) => {
      const rawItems = Array.isArray(o.items) ? o.items : [];
      const items = rawItems.map((it: any) => {
        const d: any = dMap.get(it.dishId);
        return {
          dishId: it.dishId,
          name: it.name ?? d?.name ?? 'Dish',
          qty: it.qty ?? 1,
          price: it.price ?? d?.price ?? 0,
          subtotal: it.subtotal ?? (it.price ?? d?.price ?? 0) * (it.qty ?? 1),
          vegType: it.vegType ?? d?.vegType ?? 'veg',
          spiceLevel: it.spiceLevel ?? d?.spiceLevel ?? 2,
          restaurantName:
            it.restaurantName ?? rMap.get(it.restaurantId ?? o.restaurantId)?.name ?? '',
        };
      });

      return {
        id: o.id,
        status: o.status,
        total: o.total,
        etaMinutes: o.etaMinutes,
        placedAt: o.placedAt,
        restaurantId: o.restaurantId,
        restaurantName: rMap.get(o.restaurantId)?.name ?? 'Restaurant',
        items,
      };
    });

    return NextResponse.json(enriched);
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? 'Internal error' }, { status: 500 });
  }
}