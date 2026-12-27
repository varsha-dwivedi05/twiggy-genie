import { NextRequest } from 'next/server';
import { db } from '@/src/prisma/db';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  const authHeader = req.headers.get('authorization') || '';
  const headerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  const queryToken = req.nextUrl.searchParams.get('token') || '';
  const token = headerToken || queryToken.trim();
  if (!token) return new Response('Unauthorized', { status: 401 });

  const { orderId } = await context.params;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (data: any) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch {}
      };

      const computeStatus = (order: any) => {
        if (order.status === 'CANCELLED') return { status: 'CANCELLED', etaMinutes: 0 };
        const elapsed = (Date.now() - new Date(order.placedAt).getTime()) / 60000;
        if (elapsed > 30) return { status: 'DELIVERED', etaMinutes: 0 };
        if (elapsed > 15) return { status: 'OUT_FOR_DELIVERY', etaMinutes: Math.max(0, 30 - Math.floor(elapsed)) };
        if (elapsed > 5) return { status: 'PREPARING', etaMinutes: Math.max(0, 30 - Math.floor(elapsed)) };
        if (elapsed > 1) return { status: 'ACCEPTED', etaMinutes: Math.max(0, 30 - Math.floor(elapsed)) };
        return { status: 'PLACED', etaMinutes: 30 };
      };

      req.signal.addEventListener('abort', () => {
        closed = true;
        try { controller.close(); } catch {}
      });

      const pushUpdate = async () => {
        try {
          const order = await db.orm.public.Order.where({ id: orderId, userId: token }).first();
          if (!order) { send({ error: 'Order not found' }); return; }
          const computed = computeStatus(order);
          send({
            orderId: order.id,
            status: computed.status,
            etaMinutes: computed.etaMinutes,
            total: order.total,
            placedAt: order.placedAt,
          });
          if (computed.status === 'DELIVERED' || computed.status === 'CANCELLED') {
            closed = true;
            try { controller.close(); } catch {}
          }
        } catch (e: any) {
          send({ error: e?.message ?? 'stream error' });
        }
      };

      await pushUpdate();
      const interval = setInterval(() => { if (closed) { clearInterval(interval); return; } pushUpdate(); }, 5000);
      req.signal.addEventListener('abort', () => clearInterval(interval));
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}