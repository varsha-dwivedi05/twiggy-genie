import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/prisma/db';
import {
  checkDiet,
  checkAllergens,
  checkRestaurantOpen,
  checkBudget,
  checkHighValue,
} from '@/lib/guardrails';
import crypto from 'crypto';

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function travelMinutes(lat1: number, lng1: number, lat2: number, lng2: number) {
  return Math.max(1, Math.ceil(haversineKm(lat1, lng1, lat2, lng2) * 3));
}
function computeCartHash(items: { dishId: string; qty: number }[]) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify([...items].sort((a, b) => a.dishId.localeCompare(b.dishId))))
    .digest('hex');
}
function computeOrderStatus(placedAt: Date | string) {
  const elapsed = (Date.now() - new Date(placedAt).getTime()) / 60000;
  if (elapsed > 30) return 'DELIVERED';
  if (elapsed > 15) return 'OUT_FOR_DELIVERY';
  if (elapsed > 5) return 'PREPARING';
  if (elapsed > 1) return 'ACCEPTED';
  return 'PLACED';
}

async function getUser(req: NextRequest) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const user = await db.orm.public.User.where({ id: token }).first();
  return user ?? null;
}

const toolsList = [
  {
    name: 'search_restaurants',
    description: 'Search open restaurants by cuisine, city, veg, maxPrice, minRating, maxEta. ETA = prep + travel.',
    inputSchema: {
      type: 'object',
      properties: {
        cuisine: { type: 'string' },
        city: { type: 'string' },
        veg: { type: 'boolean' },
        maxPrice: { type: 'number' },
        minRating: { type: 'number' },
        maxEta: { type: 'number' },
      },
    },
  },
  {
    name: 'get_menu',
    description: 'Get dishes for a restaurant with safety flags for this user.',
    inputSchema: {
      type: 'object',
      properties: { restaurantId: { type: 'string' } },
      required: ['restaurantId'],
    },
  },
  {
    name: 'add_to_cart',
    description: 'Add dish to cart. Hard-rejects allergens, diet violations, and closed restaurants.',
    inputSchema: {
      type: 'object',
      properties: { dishId: { type: 'string' }, qty: { type: 'number', default: 1 } },
      required: ['dishId'],
    },
  },
  {
    name: 'view_cart',
    description: 'View current cart with totals.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'preview_order',
    description: 'Validate cart and return a single-use confirmation_id. Set ackHighValue=true only after user confirms orders above ₹2,000.',
    inputSchema: {
      type: 'object',
      properties: {
        ackHighValue: { type: 'boolean', default: false },
      },
    },
  },
  {
    name: 'place_order',
    description: 'Place order using confirmation_id from preview_order.',
    inputSchema: {
      type: 'object',
      properties: { confirmation_id: { type: 'string' } },
      required: ['confirmation_id'],
    },
  },
  {
    name: 'track_order',
    description: 'Track order status with simulated lifecycle.',
    inputSchema: {
      type: 'object',
      properties: { orderId: { type: 'string' } },
      required: ['orderId'],
    },
  },
  {
    name: 'cancel_order',
    description: 'Cancel order before it is preparing.',
    inputSchema: {
      type: 'object',
      properties: { orderId: { type: 'string' } },
      required: ['orderId'],
    },
  },
];

async function handleTool(name: string, args: any, user: any, groupCode?: string | null) {
  const getActiveCart = async () => {
    if (groupCode) {
      const gid = 'grp_' + groupCode.toUpperCase();
      let gcart = await db.orm.public.Cart.where({ id: gid }).first();
      if (!gcart) {
        gcart = await db.orm.public.Cart.create({
          id: gid,
          userId: user.id,
          restaurantId: null,
        });
      }
      return gcart;
    }
    return await db.orm.public.Cart.where({ userId: user.id }).first();
  };

  if (name === 'search_restaurants') {
    const restaurants = await db.orm.public.Restaurant.where({ isOpen: true }).all();
    const dishes = await db.orm.public.Dish.where({}).all();
    const byR = new Map<string, any[]>();
    for (const d of dishes) {
      if (!byR.has(d.restaurantId)) byR.set(d.restaurantId, []);
      byR.get(d.restaurantId)!.push(d);
    }
    let res = restaurants.filter(
      (r: any) => !args.city || r.city.toLowerCase() === args.city.toLowerCase()
    );
    if (args.cuisine) res = res.filter((r: any) => r.cuisine.toLowerCase().includes(args.cuisine.toLowerCase()));
    if (args.minRating) res = res.filter((r: any) => r.rating >= args.minRating);

    const out = [];
    for (const r of res) {
      const rDishes = byR.get(r.id) ?? [];
      if (args.veg && !rDishes.some((d: any) => d.vegType === 'veg' && !checkDiet(user, d) && !checkAllergens(user, d))) continue;
      if (args.maxPrice && !rDishes.some((d: any) => d.price <= args.maxPrice)) continue;
      const prep = Math.min(...rDishes.map((d: any) => d.prepMinutes ?? 20), 20);
      const travel = travelMinutes(user.lat ?? 12.9716, user.lng ?? 77.5946, r.lat, r.lng);
      const eta = prep + travel;
      if (args.maxEta && eta > args.maxEta) continue;
      out.push({
        id: r.id, name: r.name, city: r.city, cuisine: r.cuisine,
        rating: r.rating, priceBand: r.priceBand, eta, descriptionSafe: r.descriptionSafe,
      });
    }
    return { restaurants: out.slice(0, 25) };
  }

  if (name === 'get_menu') {
    const r = await db.orm.public.Restaurant.where({ id: args.restaurantId }).first();
    if (!r) return { error: { code: 'NOT_FOUND', message: 'Restaurant not found' } };
    const dishes = await db.orm.public.Dish.where({ restaurantId: r.id }).all();
    return {
      restaurant: {
        id: r.id, name: r.name, city: r.city, cuisine: r.cuisine,
        isOpen: r.isOpen, descriptionSafe: r.descriptionSafe,
      },
      dishes: dishes.map((d: any) => {
        const de = checkDiet(user, d);
        const ae = checkAllergens(user, d);
        return {
          id: d.id, name: d.name, price: d.price, vegType: d.vegType,
          jainFriendly: d.jainFriendly, spiceLevel: d.spiceLevel,
          prepMinutes: d.prepMinutes, allergens: d.allergens,
          safe: !de && !ae, reason: de?.message ?? ae?.message ?? null,
        };
      }),
    };
  }

  if (name === 'add_to_cart') {
    const qty = Math.max(1, Number(args.qty ?? 1));
    const dish = await db.orm.public.Dish.where({ id: args.dishId }).first();
    if (!dish) return { error: { code: 'NOT_FOUND', message: 'Dish not found' } };
    const restaurant = await db.orm.public.Restaurant.where({ id: dish.restaurantId }).first();
    if (!restaurant) return { error: { code: 'NOT_FOUND', message: 'Restaurant not found' } };
    const closedErr = checkRestaurantOpen(restaurant);
    if (closedErr) return { error: closedErr };
    const dietErr = checkDiet(user, dish);
    if (dietErr) return { error: dietErr };
    const allergenErr = checkAllergens(user, dish);
    if (allergenErr) return { error: allergenErr };

    let cart = await getActiveCart();
    if (!cart) {
      cart = await db.orm.public.Cart.create({
        id: groupCode ? 'grp_' + groupCode.toUpperCase() : 'cart_' + crypto.randomUUID(),
        userId: user.id,
        restaurantId: dish.restaurantId,
      });
    } else {
      const existingItems = await db.orm.public.CartItem.where({ cartId: cart.id }).all();
      if (existingItems.length === 0) {
        if (cart.restaurantId !== dish.restaurantId) {
          await db.orm.public.Cart.where({ id: cart.id }).updateFirst({ restaurantId: dish.restaurantId });
        }
      } else if (cart.restaurantId && cart.restaurantId !== dish.restaurantId) {
        return { error: { code: 'CART_RESTAURANT_MISMATCH', message: 'Cart has items from another restaurant' } };
      }
    }

    const existing = await db.orm.public.CartItem.where({ cartId: cart.id, dishId: dish.id }).first();
    if (existing) {
      await db.orm.public.CartItem.where({ id: existing.id }).updateFirst({ qty: existing.qty + qty });
    } else {
      await db.orm.public.CartItem.create({
        id: 'ci_' + crypto.randomUUID(), cartId: cart.id, dishId: dish.id, qty,
      });
    }
    return { success: true, cartId: cart.id };
  }

  if (name === 'view_cart') {
    const cart = await getActiveCart();
    if (!cart) return { restaurantId: null, items: [], total: 0 };
    const items = await db.orm.public.CartItem.where({ cartId: cart.id }).all();
    const dishes = await db.orm.public.Dish.where({}).all();
    const dishMap = new Map(dishes.map((d: any) => [d.id, d]));
    const list = items.map((i: any) => {
      const d: any = dishMap.get(i.dishId);
      return {
        dishId: i.dishId, name: d?.name, qty: i.qty, price: d?.price,
        subtotal: i.qty * (d?.price ?? 0),
      };
    });
    return {
      restaurantId: cart.restaurantId ?? null,
      items: list,
      total: list.reduce((s: number, i: any) => s + i.subtotal, 0),
    };
  }

  if (name === 'preview_order') {
    const cart = await getActiveCart();
    if (!cart) return { error: { code: 'EMPTY_CART', message: 'Cart is empty' } };
    const items = await db.orm.public.CartItem.where({ cartId: cart.id }).all();
    if (!items.length) return { error: { code: 'EMPTY_CART', message: 'Cart is empty' } };

    const dishes = await db.orm.public.Dish.where({}).all();
    const restaurants = await db.orm.public.Restaurant.where({}).all();
    const dMap = new Map(dishes.map((d: any) => [d.id, d]));
    const rMap = new Map(restaurants.map((r: any) => [r.id, r]));

    let total = 0;
    for (const item of items) {
      const d: any = dMap.get(item.dishId);
      const r: any = rMap.get(d?.restaurantId);
      if (!d || !r) return { error: { code: 'NOT_FOUND', message: 'Cart item missing' } };
      const closedErr = checkRestaurantOpen(r);
      if (closedErr) return { error: closedErr };
      const dietErr = checkDiet(user, d);
      if (dietErr) return { error: dietErr };
      const allergenErr = checkAllergens(user, d);
      if (allergenErr) return { error: allergenErr };
      total += item.qty * d.price;
    }

    const budgetErr = checkBudget(user, total);
    if (budgetErr) return { error: budgetErr };
    const highValueErr = checkHighValue(total);
    if (highValueErr && args.ackHighValue !== true) {
      return { error: highValueErr, requiresAck: 'HIGH_VALUE' };
    }

    const hash = computeCartHash(items.map((i: any) => ({ dishId: i.dishId, qty: i.qty })));
    const cid = 'conf_' + crypto.randomUUID();
    await db.orm.public.Confirmation.create({
      id: cid, userId: user.id, cartHash: hash, total,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    });

    return {
      confirmation_id: cid, total,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      items: items.map((i: any) => ({
        dishId: i.dishId, name: dMap.get(i.dishId)?.name,
        qty: i.qty, price: dMap.get(i.dishId)?.price,
      })),
    };
  }

  if (name === 'place_order') {
    const confirmationId = typeof args.confirmation_id === 'string' ? args.confirmation_id : '';
    if (!confirmationId) {
      return { error: { code: 'CONFIRMATION_INVALID', message: 'Invalid confirmation id' } };
    }

    const conf = await db.orm.public.Confirmation.where({ id: confirmationId }).first();
    if (!conf || conf.userId !== user.id)
      return { error: { code: 'CONFIRMATION_INVALID', message: 'Invalid confirmation id' } };
    if (conf.usedAt)
      return { error: { code: 'CONFIRMATION_INVALID', message: 'Confirmation already used' } };
    if (new Date(conf.expiresAt) < new Date())
      return { error: { code: 'CONFIRMATION_INVALID', message: 'Confirmation expired' } };

    const cart = await getActiveCart();
    if (!cart) return { error: { code: 'EMPTY_CART', message: 'Cart is empty' } };
    const items = await db.orm.public.CartItem.where({ cartId: cart.id }).all();
    if (!items.length) return { error: { code: 'EMPTY_CART', message: 'Cart is empty' } };
    const hash = computeCartHash(items.map((i: any) => ({ dishId: i.dishId, qty: i.qty })));
    if (hash !== conf.cartHash)
      return { error: { code: 'CART_CHANGED', message: 'Cart changed since preview' } };

    // Re-validate guardrails at placement time (handles profile or restaurant status changes after preview)
    const dishes = await db.orm.public.Dish.where({}).all();
    const restaurants = await db.orm.public.Restaurant.where({}).all();
    const dMap = new Map(dishes.map((d: any) => [d.id, d]));
    const rMap = new Map(restaurants.map((r: any) => [r.id, r]));

    let total = 0;
    const orderItems: any[] = [];
    for (const item of items) {
      const d: any = dMap.get(item.dishId);
      const r: any = rMap.get(d?.restaurantId);
      if (!d || !r) return { error: { code: 'NOT_FOUND', message: 'Cart item missing' } };
      const closedErr = checkRestaurantOpen(r);
      if (closedErr) return { error: closedErr };
      const dietErr = checkDiet(user, d);
      if (dietErr) return { error: dietErr };
      const allergenErr = checkAllergens(user, d);
      if (allergenErr) return { error: allergenErr };
      const subtotal = item.qty * d.price;
      total += subtotal;
      orderItems.push({
        dishId: item.dishId,
        name: d.name,
        restaurantId: d.restaurantId,
        restaurantName: r.name,
        qty: item.qty,
        price: d.price,
        subtotal,
        vegType: d.vegType,
        spiceLevel: d.spiceLevel,
        jainFriendly: d.jainFriendly,
        cuisine: r.cuisine,
      });
    }

    const budgetErr = checkBudget(user, total);
    if (budgetErr) return { error: budgetErr };

    const orderId = 'ord_' + crypto.randomUUID();
    const txResult = await db.transaction(async (tx) => {
      const consumed = await tx.orm.public.Confirmation
        .where({ id: conf.id, userId: user.id })
        .where((c) => c.usedAt.isNull())
        .where((c) => c.expiresAt.gt(new Date()))
        .updateAndCount({ usedAt: new Date() });
      if (consumed !== 1) {
        return { error: { code: 'CONFIRMATION_INVALID', message: 'Confirmation already used or expired' } };
      }

      await tx.orm.public.Order.create({
        id: orderId, userId: user.id, restaurantId: cart.restaurantId!,
        status: 'PLACED', total, etaMinutes: 30, items: orderItems as any,
      });
      await tx.orm.public.CartItem.where({ cartId: cart.id }).deleteAll();
      await tx.orm.public.Cart.where({ id: cart.id }).updateFirst({ restaurantId: null });
      return { orderId, status: 'PLACED', total };
    });

    return txResult;
  }

  if (name === 'track_order') {
    const o = await db.orm.public.Order.where({ id: args.orderId, userId: user.id }).first();
    if (!o) return { error: { code: 'NOT_FOUND', message: 'Order not found' } };
    if (o.status === 'CANCELLED') return { orderId: o.id, status: 'CANCELLED', etaMinutes: 0 };
    const elapsed = (Date.now() - new Date(o.placedAt).getTime()) / 60000;
    const status = o.status === 'DELIVERED' ? 'DELIVERED' : computeOrderStatus(o.placedAt);
    return {
      orderId: o.id, status,
      etaMinutes: status === 'DELIVERED' ? 0 : Math.max(0, 30 - Math.floor(elapsed)),
      placedAt: o.placedAt,
    };
  }

  if (name === 'cancel_order') {
    const o = await db.orm.public.Order.where({ id: args.orderId, userId: user.id }).first();
    if (!o) return { error: { code: 'NOT_FOUND', message: 'Order not found' } };
    if (o.status === 'CANCELLED') return { success: true, orderId: o.id, status: 'CANCELLED' };
    if (o.status === 'DELIVERED') {
      return { error: { code: 'CANNOT_CANCEL', message: 'Order already delivered' } };
    }
    const effectiveStatus = computeOrderStatus(o.placedAt);
    if (effectiveStatus !== 'PLACED' && effectiveStatus !== 'ACCEPTED') {
      return { error: { code: 'CANNOT_CANCEL', message: `Order already ${effectiveStatus.toLowerCase()}` } };
    }
    await db.orm.public.Order.where({ id: o.id }).updateFirst({ status: 'CANCELLED' });
    return { success: true, orderId: o.id, status: 'CANCELLED' };
  }

  return { error: { code: 'NOT_FOUND', message: 'Unknown tool' } };
}

export async function POST(req: NextRequest) {
  const user = await getUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized: missing or invalid bearer token' }, { status: 401 });
  }
  const groupCode = req.headers.get('x-group-code');
  const body = await req.json();
  const { method, params, id } = body ?? {};

  if (method === 'initialize') {
    return NextResponse.json({
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'twiggy-mcp', version: '1.0.0' },
      },
    });
  }
  if (method === 'notifications/initialized') return NextResponse.json({ jsonrpc: '2.0', id, result: {} });
  if (method === 'tools/list') return NextResponse.json({ jsonrpc: '2.0', id, result: { tools: toolsList } });
  if (method === 'tools/call') {
    const result = await handleTool(params?.name, params?.arguments ?? {}, user, groupCode);
    return NextResponse.json({
      jsonrpc: '2.0', id,
      result: { content: [{ type: 'text', text: JSON.stringify(result) }], isError: false },
    });
  }
  return NextResponse.json({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
}

export async function GET() {
  return NextResponse.json({ status: 'ok', transport: 'streamable-http', endpoint: '/mcp' });
}