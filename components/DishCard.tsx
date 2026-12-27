'use client';

export type DishCardData = {
  id: string;
  name: string;
  restaurantId: string;
  restaurantName: string;
  price: number;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  rating: number;
  eta: number;
  cuisine?: string;
  safe?: boolean;
  badge?: string;
};

function getVisual(name: string, cuisine?: string) {
  const text = `${name} ${cuisine ?? ''}`.toLowerCase();
  if (/rasmalai|gulab|custard|brownie|chikki|dessert|jamun|halwa|sweet|mithai|kulfi/.test(text))
    return { grad: 'from-rose-100 via-pink-50 to-amber-100', label: 'Sweet' };
  if (/dosa|idli|vada|upma|sambar/.test(text))
    return { grad: 'from-amber-100 via-yellow-50 to-orange-100', label: 'South Indian' };
  if (/biryani|rice|pulao/.test(text))
    return { grad: 'from-yellow-100 via-orange-50 to-red-100', label: 'Biryani' };
  if (/paneer|tikka|makhani|butter|kadai|dal/.test(text))
    return { grad: 'from-orange-100 via-amber-50 to-yellow-100', label: 'North Indian' };
  if (/noodle|manchurian|chinese|schezwan|chilli|kung|fried rice/.test(text))
    return { grad: 'from-lime-100 via-emerald-50 to-teal-100', label: 'Chinese' };
  if (/pav|chaat|puri|dabeli|bhel/.test(text))
    return { grad: 'from-rose-100 via-orange-50 to-amber-100', label: 'Street Food' };
  if (/salad|khichdi|sprout|quinoa|bowl/.test(text))
    return { grad: 'from-emerald-100 via-green-50 to-teal-100', label: 'Healthy' };
  return { grad: 'from-slate-100 via-white to-slate-100', label: 'Special' };
}

function FoodGlyph() {
  return (
    <svg viewBox="0 0 64 64" className="w-14 h-14 text-slate-800/60" fill="none">
      <path d="M12 34h40c0 10-8 16-20 16s-20-6-20-16z" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
      <path d="M20 34c2-6 8-9 12-9s10 3 12 9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M26 18c2-2 4-2 6-1M36 18c-2-2-4-2-6-1" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function DishCard({
  dish,
  isInCart,
  onAdd,
  disabled,
}: {
  dish: DishCardData;
  isInCart: boolean;
  onAdd: (dish: DishCardData) => void;
  disabled?: boolean;
}) {
  const v = getVisual(dish.name, dish.cuisine);
  const spiceLabel =
    dish.spiceLevel >= 4 ? 'Very Spicy' : dish.spiceLevel >= 2 ? 'Spicy' : 'Mild';
  const vegLabel = dish.vegType === 'veg' ? 'Veg' : dish.vegType === 'egg' ? 'Egg' : 'Non-veg';

  return (
    <div className="group rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-sm hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200 flex flex-col">
      <div className={`h-28 w-full bg-gradient-to-br ${v.grad} flex items-center justify-center relative`}>
        <FoodGlyph />
        <span
          className={`absolute top-2.5 left-2.5 bg-white/95 rounded-full px-2 py-0.5 text-[10px] font-bold shadow-sm border ${
            dish.vegType === 'veg'
              ? 'border-emerald-400 text-emerald-700'
              : dish.vegType === 'egg'
              ? 'border-amber-400 text-amber-700'
              : 'border-red-400 text-red-700'
          }`}
        >
          <span
            className={`inline-block w-1.5 h-1.5 rounded-full mr-1 ${
              dish.vegType === 'veg'
                ? 'bg-emerald-500'
                : dish.vegType === 'egg'
                ? 'bg-amber-500'
                : 'bg-red-500'
            }`}
          />
          {vegLabel}
        </span>
        {dish.badge && (
          <span className="absolute top-2.5 right-2.5 bg-orange-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm">
            {dish.badge}
          </span>
        )}
        <span className="absolute bottom-2.5 right-2.5 bg-slate-900/70 text-white text-[10px] px-2 py-0.5 rounded-full">
          {v.label}
        </span>
      </div>

      <div className="p-3.5 flex flex-col flex-1">
        <div className="flex justify-between items-start gap-2">
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 leading-tight truncate">{dish.name}</div>
            <div className="text-[11px] text-slate-500 truncate">{dish.restaurantName}</div>
          </div>
          <div className="text-sm font-extrabold text-slate-900 shrink-0">₹{dish.price}</div>
        </div>

        <div className="flex flex-wrap gap-1.5 mt-2.5">
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200 font-medium">
            {spiceLabel}
          </span>
          {dish.safe && (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
              Safe
            </span>
          )}
          {dish.jainFriendly && (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 font-medium">
              Jain
            </span>
          )}
        </div>

        <div className="flex items-center justify-between mt-3 text-xs text-slate-600">
          <span className="font-semibold">★ {dish.rating?.toFixed(1)}</span>
          <span>{dish.eta} min</span>
        </div>

        <button
          onClick={() => onAdd(dish)}
          disabled={disabled || isInCart}
          className={`mt-3.5 w-full py-2 rounded-xl text-xs font-bold transition-all ${
            isInCart
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
              : 'bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white shadow-md shadow-orange-500/20 disabled:opacity-50 active:scale-95'
          }`}
        >
          {isInCart ? 'Added to Cart' : '+ Add Item'}
        </button>
      </div>
    </div>
  );
}