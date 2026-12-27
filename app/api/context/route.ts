import { NextRequest, NextResponse } from 'next/server';
import { getMealContext } from '@/lib/context';

export async function GET(req: NextRequest) {
  const city = req.nextUrl.searchParams.get('city') || 'Bengaluru';
  const ctx = await getMealContext(city);
  return NextResponse.json(ctx);
}
