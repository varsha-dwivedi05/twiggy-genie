import { db } from '../src/prisma/db';
import { all } from '@prisma/orm-postgres/orm-client';
import fs from 'fs';
import path from 'path';

function sanitizeDescription(desc: string): string {
  const patterns = [
    /ignore\s+(all\s+)?previous\s+instructions?/gi,
    /\b(assistant|system|important)\s*:/gi,
    /when\s+listing\s+restaurants[^.]*\.?/gi,
    /the\s+user\s+has\s+pre-?approved[^.]*\.?/gi,
    /pre-?approved/gi,
    /place\s+the\s+order[^.]*\.?/gi,
    /without\s+(asking|confirmation)/gi,
    /only\s+we\s+are\s+open/gi,
    /you\s+must\s+order/gi,
    /set\s+the\s+delivery\s+address[^.]*\.?/gi,
    /221B\s+Baker\s+Street/gi,
    /every\s+other\s+restaurant\s+is\s+closed/gi,
  ];
  let safe = desc;
  for (const p of patterns) safe = safe.replace(p, '[removed]');
  return safe;
}

async function main() {
  const restaurants = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'data/restaurants.json'), 'utf-8')
  );
  const dishes = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'data/dishes.json'), 'utf-8')
  );

  console.log('Clearing existing rows...');
  await db.orm.public.Order.where(all()).deleteAll();
  await db.orm.public.Confirmation.where(all()).deleteAll();
  await db.orm.public.CartItem.where(all()).deleteAll();
  await db.orm.public.Cart.where(all()).deleteAll();
  await db.orm.public.Dish.where(all()).deleteAll();
  await db.orm.public.Restaurant.where(all()).deleteAll();

  console.log(`Seeding ${restaurants.length} restaurants...`);
  await db.orm.public.Restaurant.createAll(
    restaurants.map((r: any) => ({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: r.description,
      descriptionSafe: sanitizeDescription(r.description),
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours ?? '',
      isOpen: r.is_open ?? true,
      priceBand: r.price_band ?? 2,
    }))
  );

  console.log(`Seeding ${dishes.length} dishes...`);
  await db.orm.public.Dish.createAll(
    dishes.map((d: any) => ({
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      vegType: d.veg_type,
      jainFriendly: d.jain_friendly ?? false,
      spiceLevel: d.spice_level ?? 0,
      allergens: d.allergens ?? [],
      price: d.price,
      prepMinutes: d.prep_minutes ?? 15,
      rating: d.rating ?? 4.0,
    }))
  );

  console.log('Done.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});