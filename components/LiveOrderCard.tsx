'use client';

const STEPS = [
  { key: 'PLACED', label: 'Placed' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'PREPARING', label: 'Preparing' },
  { key: 'OUT_FOR_DELIVERY', label: 'On the way' },
  { key: 'DELIVERED', label: 'Delivered' },
];

export function LiveOrderCard({
  orderId,
  status,
  etaMinutes,
  total,
  onCancel,
  cancelling,
}: {
  orderId: string;
  status: string;
  etaMinutes: number;
  total?: number;
  onCancel?: () => void;
  cancelling?: boolean;
}) {
  const cancelled = status === 'CANCELLED';
  const delivered = status === 'DELIVERED';
  const cancellable = status === 'PLACED' || status === 'ACCEPTED';
  const currentIdx = cancelled ? -1 : STEPS.findIndex((s) => s.key === status);

  return (
    <div
      className={`border rounded-2xl shadow-lg overflow-hidden ${
        cancelled
          ? 'border-red-200 shadow-red-500/10 bg-white'
          : 'border-emerald-200 shadow-emerald-500/10 bg-white'
      }`}
    >
      <div
        className={`px-4 py-3 flex items-center justify-between text-white ${
          cancelled
            ? 'bg-gradient-to-r from-red-600 to-rose-500'
            : 'bg-gradient-to-r from-emerald-600 to-teal-500'
        }`}
      >
        <div>
          <div className="font-bold text-sm">
            {cancelled ? 'Order Cancelled' : 'Live Order Tracking'}
          </div>
          <div className="text-[10px] opacity-90 font-mono mt-0.5">
            {orderId.slice(0, 18)}…{total ? ` · ₹${total}` : ''}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] uppercase tracking-wider opacity-80">ETA</div>
          <div className="font-extrabold text-base leading-tight">
            {cancelled ? '—' : delivered ? 'Arrived' : `${Math.max(0, etaMinutes)} min`}
          </div>
        </div>
      </div>

      <div className="p-4">
        {!cancelled ? (
          <>
            <div className="flex items-center justify-between relative">
              {STEPS.map((step, idx) => {
                const done = idx < currentIdx;
                const active = idx === currentIdx;
                return (
                  <div key={step.key} className="flex flex-col items-center flex-1 relative">
                    {idx > 0 && (
                      <div
                        className={`absolute top-3 h-0.5 ${
                          idx <= currentIdx ? 'bg-emerald-500' : 'bg-slate-200'
                        }`}
                        style={{ right: '50%', width: '100%' }}
                      />
                    )}
                    <div
                      className={`relative z-10 w-7 h-7 rounded-full flex items-center justify-center text-xs border-2 transition-all ${
                        done
                          ? 'bg-emerald-500 border-emerald-500 text-white'
                          : active
                          ? 'bg-white border-emerald-600 text-emerald-700 animate-pulse ring-4 ring-emerald-100'
                          : 'bg-slate-50 border-slate-300 text-slate-400'
                      }`}
                    >
                      {done ? '✓' : idx + 1}
                    </div>
                    <span
                      className={`mt-1.5 text-[9px] font-semibold text-center leading-tight ${
                        done || active ? 'text-emerald-800' : 'text-slate-400'
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-600 flex items-center justify-between">
              <span>
                {status === 'DELIVERED'
                  ? 'Order delivered. Enjoy your meal!'
                  : status === 'OUT_FOR_DELIVERY'
                  ? 'Rider is on the way'
                  : status === 'PREPARING'
                  ? 'Kitchen is preparing your food'
                  : status === 'ACCEPTED'
                  ? 'Restaurant accepted your order'
                  : 'Order placed successfully'}
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" /> Live
              </span>
            </div>

            {onCancel && cancellable && (
              <button
                onClick={onCancel}
                disabled={cancelling}
                className="mt-3 w-full py-2 rounded-xl text-xs font-bold border border-red-200 text-red-700 bg-red-50 hover:bg-red-100 transition disabled:opacity-50"
              >
                {cancelling ? 'Cancelling…' : 'Cancel Order'}
              </button>
            )}
          </>
        ) : (
          <div className="text-xs text-red-700 font-medium py-2">
            This order was cancelled. You can place a new order anytime from the dish cards or cart.
          </div>
        )}
      </div>
    </div>
  );
}